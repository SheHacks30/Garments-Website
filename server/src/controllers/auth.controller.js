import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import User from '../models/User.js';
import Role from '../models/Role.js';
import ClientAccount from '../models/ClientAccount.js';
import Customer from '../models/Customer.js';
import { env } from '../config/env.js';
import { asyncHandler } from '../utils/async-handler.js';
import { badRequest, unauthorized } from '../utils/app-error.js';
import { clearAuthCookies, REFRESH_COOKIE, setAuthCookies } from '../middleware/auth.js';
import { recordAudit } from '../services/audit.service.js';
import { clientPublicUser } from '../services/client-portal.service.js';

const loginSchema = z.object({
  email: z.string().trim().email('Enter a valid email address').transform((value) => value.toLowerCase()),
  password: z.string().min(1, 'Enter your password'),
  remember: z.boolean().optional().default(false),
});

const passwordSchema = z
  .string()
  .min(10, 'Use at least 10 characters')
  .max(128)
  .regex(/[A-Z]/, 'Include an uppercase letter')
  .regex(/[a-z]/, 'Include a lowercase letter')
  .regex(/[0-9]/, 'Include a number');

const changePasswordSchema = z.object({
  currentPassword: z.string().min(1),
  newPassword: passwordSchema,
});

const publicUser = (user, role) => ({
  id: user._id,
  name: user.name,
  email: user.email,
  phone: user.phone,
  role: user.role,
  roleName: role?.name || user.role,
  initials: user.initials,
  accent: user.accent,
  permissions: role?.permissions || [],
  maxDiscountPercent: role?.maxDiscountPercent || 0,
  lastLoginAt: user.lastLoginAt,
});

export const login = asyncHandler(async (req, res) => {
  const { email, password, remember } = loginSchema.parse(req.body);

  const user = await User.findOne({ email }).select('+passwordHash');
  if (user) {
    if (!user.active) throw unauthorized('Email or password is incorrect');

    const matches = await bcrypt.compare(password, user.passwordHash);
    if (!matches) {
      await recordAudit(req, {
        action: 'auth.login_failed',
        entityType: 'User',
        entityId: user._id,
        entityLabel: user.email,
        metadata: { reason: 'invalid_password' },
      });
      throw unauthorized('Email or password is incorrect');
    }

    const role = await Role.findOne({ key: user.role });
    if (!role) throw unauthorized('Your role is not configured');

    user.lastLoginAt = new Date();
    const refreshJti = randomUUID();
    user.refreshJti = refreshJti;
    await user.save({ validateBeforeSave: false });
    setAuthCookies(res, user, refreshJti, remember);

    await recordAudit(req, {
      action: 'auth.login',
      entityType: 'User',
      entityId: user._id,
      entityLabel: user.email,
      metadata: { role: user.role },
    });

    res.json({ success: true, data: { user: publicUser(user, role) } });
    return;
  }

  // Client portal account. Same endpoint, same rate limiter, isolated session.
  const account = await ClientAccount.findOne({ email }).select('+passwordHash');
  if (!account) throw unauthorized('Email or password is incorrect');
  const customer = await Customer.findById(account.customer);
  if (!account.active || !customer || !customer.active) {
    throw unauthorized('Email or password is incorrect');
  }

  const matches = await bcrypt.compare(password, account.passwordHash);
  if (!matches) {
    await recordAudit(req, {
      action: 'auth.login_failed',
      entityType: 'ClientAccount',
      entityId: account._id,
      entityLabel: account.email,
      metadata: { reason: 'invalid_password', role: 'client' },
    });
    throw unauthorized('Email or password is incorrect');
  }

  account.lastLoginAt = new Date();
  const refreshJti = randomUUID();
  account.refreshJti = refreshJti;
  await account.save({ validateBeforeSave: false });
  setAuthCookies(res, account, refreshJti, remember, 'client');

  await recordAudit(req, {
    action: 'auth.login',
    entityType: 'ClientAccount',
    entityId: account._id,
    entityLabel: account.email,
    metadata: { role: 'client', customerId: String(customer._id) },
  });

  res.json({ success: true, data: { user: clientPublicUser(account, customer) } });
});

export const me = asyncHandler(async (req, res) => {
  if (req.clientAccount) {
    res.json({ success: true, data: { user: clientPublicUser(req.clientAccount, req.customer) } });
    return;
  }
  res.json({ success: true, data: { user: publicUser(req.user, req.role) } });
});

export const refresh = asyncHandler(async (req, res) => {
  const token = req.cookies?.[REFRESH_COOKIE];
  if (!token) throw unauthorized('Session expired');

  let payload;
  try {
    payload = jwt.verify(token, env.refreshSecret, { issuer: 'automora-atelier' });
  } catch {
    clearAuthCookies(res);
    throw unauthorized('Session expired');
  }
  if (payload.type !== 'refresh') throw unauthorized('Session expired');

  if (payload.kind === 'client') {
    const account = await ClientAccount.findById(payload.sub).select('+refreshJti');
    if (!account || !account.active) throw unauthorized('This account is not active');
    if (Number(payload.version) !== Number(account.tokenVersion)) throw unauthorized('Session expired');

    const customer = await Customer.findById(account.customer);
    if (!customer || !customer.active) throw unauthorized('This account is not active');

    const tokenJti = String(payload.jti || '');
    if (!tokenJti || tokenJti !== String(account.refreshJti || '')) {
      throw unauthorized('Session expired');
    }

    const nextJti = randomUUID();
    const rotated = await ClientAccount.findOneAndUpdate(
      { _id: account._id, active: true, refreshJti: tokenJti, tokenVersion: Number(payload.version) },
      { $set: { refreshJti: nextJti } },
      { new: true },
    );
    if (!rotated) throw unauthorized('Session expired');

    setAuthCookies(res, rotated, nextJti, Boolean(payload.remember), 'client');
    res.json({ success: true, data: { user: clientPublicUser(rotated, customer) } });
    return;
  }

  const user = await User.findById(payload.sub).select('+refreshJti');
  if (!user || !user.active) throw unauthorized('This account is not active');
  if (Number(payload.version) !== Number(user.tokenVersion)) throw unauthorized('Session expired');

  // A refresh token is single-use. Only the generation stored on the user may
  // rotate; a previously rotated token can never mint another session.
  const tokenJti = String(payload.jti || '');
  if (!tokenJti || tokenJti !== String(user.refreshJti || '')) {
    throw unauthorized('Session expired');
  }

  const role = await Role.findOne({ key: user.role });
  if (!role) throw unauthorized('Your role is not configured');

  // Rotate atomically: two concurrent requests cannot both receive a session.
  const nextJti = randomUUID();
  const rotated = await User.findOneAndUpdate(
    { _id: user._id, active: true, refreshJti: tokenJti, tokenVersion: Number(payload.version) },
    { $set: { refreshJti: nextJti } },
    { new: true },
  );
  if (!rotated) throw unauthorized('Session expired');

  setAuthCookies(res, rotated, nextJti, Boolean(payload.remember));
  res.json({ success: true, data: { user: publicUser(rotated, role) } });
});

export const logout = asyncHandler(async (req, res) => {
  if (req.clientAccount) {
    await ClientAccount.updateOne(
      { _id: req.clientAccount._id },
      { $inc: { tokenVersion: 1 }, $set: { refreshJti: null } },
    );
    await recordAudit(req, {
      action: 'auth.logout',
      entityType: 'ClientAccount',
      entityId: req.clientAccount._id,
      entityLabel: req.clientAccount.email,
      metadata: { role: 'client' },
    });
  } else if (req.user) {
    await User.updateOne(
      { _id: req.user._id },
      { $inc: { tokenVersion: 1 }, $set: { refreshJti: null } },
    );
    await recordAudit(req, {
      action: 'auth.logout',
      entityType: 'User',
      entityId: req.user._id,
      entityLabel: req.user.email,
    });
  }
  clearAuthCookies(res);
  res.json({ success: true, message: 'You have been signed out.' });
});

export const forgotPassword = asyncHandler(async (req, res) => {
  const { email } = z.object({ email: z.string().email() }).parse(req.body);
  const normalized = email.toLowerCase().trim();
  const [user, clientAccount] = await Promise.all([
    User.findOne({ email: normalized, active: true }),
    ClientAccount.findOne({ email: normalized, active: true }),
  ]);
  if (user || clientAccount) {
    await recordAudit(req, {
      action: 'auth.password_reset_requested',
      entityType: user ? 'User' : 'ClientAccount',
      entityId: user?._id || clientAccount._id,
      entityLabel: normalized,
      metadata: {
        role: user ? user.role : 'client',
        delivery: 'simulated — email provider not configured',
      },
    });
  }
  res.json({
    success: true,
    message: 'If that address belongs to an active account, the house administrator will be notified securely.',
  });
});

export const changePassword = asyncHandler(async (req, res) => {
  const parsed = changePasswordSchema.safeParse(req.body);
  if (!parsed.success) {
    throw badRequest('Please review the password requirements', parsed.error.issues.map((i) => ({
      field: i.path.join('.'),
      message: i.message,
    })));
  }
  const user = await User.findById(req.user._id).select('+passwordHash');
  const valid = await bcrypt.compare(parsed.data.currentPassword, user.passwordHash);
  if (!valid) throw badRequest('Your current password is incorrect');

  user.passwordHash = await bcrypt.hash(parsed.data.newPassword, 12);
  user.passwordChangedAt = new Date();
  user.tokenVersion += 1;
  const refreshJti = randomUUID();
  user.refreshJti = refreshJti;
  await user.save();
  setAuthCookies(res, user, refreshJti, false);
  await recordAudit(req, {
    action: 'auth.password_changed',
    entityType: 'User',
    entityId: user._id,
    entityLabel: user.email,
  });
  res.json({ success: true, message: 'Password updated. Other sessions have been signed out.' });
});
