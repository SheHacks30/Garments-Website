import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import User from '../models/User.js';
import Role from '../models/Role.js';
import ClientAccount from '../models/ClientAccount.js';
import Customer from '../models/Customer.js';
import { PORTAL_PERMISSIONS } from '../services/client-portal.service.js';
import { asyncHandler } from '../utils/async-handler.js';
import { forbidden, unauthorized } from '../utils/app-error.js';

export const ACCESS_COOKIE = 'atelier_access';
export const REFRESH_COOKIE = 'atelier_refresh';

export const signAccessToken = (user, kind = 'staff') =>
  jwt.sign(
    {
      sub: String(user._id),
      role: kind === 'client' ? 'client' : user.role,
      version: user.tokenVersion,
      type: 'access',
      ...(kind === 'client' ? { kind: 'client' } : {}),
    },
    env.accessSecret,
    { expiresIn: env.accessTtl, issuer: 'automora-atelier' },
  );

export const signRefreshToken = (user, jti, remember = false, kind = 'staff') =>
  jwt.sign(
    {
      sub: String(user._id),
      version: user.tokenVersion,
      type: 'refresh',
      jti,
      remember,
      ...(kind === 'client' ? { kind: 'client' } : {}),
    },
    env.refreshSecret,
    { expiresIn: remember ? '30d' : env.refreshTtl, issuer: 'automora-atelier' },
  );

export const setAuthCookies = (res, user, jti, remember = false, kind = 'staff') => {
  const accessToken = signAccessToken(user, kind);
  const refreshToken = signRefreshToken(user, jti, remember, kind);
  const base = {
    httpOnly: true,
    secure: env.isProduction,
    sameSite: 'strict',
  };
  res.cookie(ACCESS_COOKIE, accessToken, { ...base, maxAge: 30 * 60 * 1000, path: '/' });
  res.cookie(REFRESH_COOKIE, refreshToken, {
    ...base,
    maxAge: (remember ? 30 : 7) * 24 * 60 * 60 * 1000,
    path: '/api/auth',
  });
};

export const clearAuthCookies = (res) => {
  res.clearCookie(ACCESS_COOKIE, { path: '/' });
  res.clearCookie(REFRESH_COOKIE, { path: '/api/auth' });
};

const readAccessPayload = (req) => {
  let token = req.cookies?.[ACCESS_COOKIE];
  if (!token && req.headers.authorization?.startsWith('Bearer ')) {
    token = req.headers.authorization.slice(7);
  }
  if (!token) throw unauthorized();

  let payload;
  try {
    payload = jwt.verify(token, env.accessSecret, { issuer: 'automora-atelier' });
  } catch {
    throw unauthorized('Your session has expired');
  }
  if (payload.type !== 'access') throw unauthorized();
  return payload;
};

const loadStaff = async (req, payload) => {
  const user = await User.findById(payload.sub).select('-passwordHash');
  if (!user || !user.active) throw unauthorized('This account is not active');
  if (Number(payload.version) !== Number(user.tokenVersion)) throw unauthorized('Your session is no longer valid');

  const role = await Role.findOne({ key: user.role });
  if (!role) throw forbidden('Your role is not configured');

  req.user = user;
  req.role = role;
  req.permissions = role.permissions || [];
  req.auth = payload;
};

const loadClient = async (req, payload) => {
  const account = await ClientAccount.findById(payload.sub);
  if (!account || !account.active) throw unauthorized('This account is not active');
  if (Number(payload.version) !== Number(account.tokenVersion)) throw unauthorized('Your session is no longer valid');

  const customer = await Customer.findById(account.customer);
  if (!customer || !customer.active) throw unauthorized('This account is not active');

  req.clientAccount = account;
  req.customer = customer;
  // Synthetic actor used by audit logging and policy checks. The portal's
  // customer scope always comes from the account link, never the request.
  req.user = {
    _id: account._id,
    name: customer.name,
    email: account.email,
    role: 'client',
    customerId: customer._id,
  };
  req.role = { key: 'client', name: 'Client Atelier', permissions: PORTAL_PERMISSIONS };
  req.permissions = PORTAL_PERMISSIONS;
  req.auth = payload;
};

export const authenticate = asyncHandler(async (req, _res, next) => {
  const payload = readAccessPayload(req);
  if (payload.kind === 'client') throw forbidden('This area is for house staff');
  await loadStaff(req, payload);
  next();
});

// Used only by session endpoints shared by staff and portal accounts.
export const authenticateAny = asyncHandler(async (req, _res, next) => {
  const payload = readAccessPayload(req);
  if (payload.kind === 'client') await loadClient(req, payload);
  else await loadStaff(req, payload);
  next();
});

export const authenticateClient = asyncHandler(async (req, _res, next) => {
  const payload = readAccessPayload(req);
  if (payload.kind !== 'client') throw forbidden('This area is for clients');
  await loadClient(req, payload);
  next();
});

export const requirePermission = (...permissions) =>
  asyncHandler(async (req, _res, next) => {
    if (!req.user) throw unauthorized();
    const missing = permissions.filter((permission) => !req.permissions?.includes(permission));
    if (missing.length) throw forbidden('This action is outside your house permissions');
    next();
  });

export const requireAnyPermission = (...permissions) =>
  asyncHandler(async (req, _res, next) => {
    if (!req.user) throw unauthorized();
    if (!permissions.some((permission) => req.permissions?.includes(permission))) {
      throw forbidden('This action is outside your house permissions');
    }
    next();
  });

export const requireRole = (...allowedRoles) =>
  asyncHandler(async (req, _res, next) => {
    if (!req.user) throw unauthorized();
    if (!allowedRoles.includes(req.user.role)) {
      throw forbidden('This action is outside your house permissions');
    }
    next();
  });
