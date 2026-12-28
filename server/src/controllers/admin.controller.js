import { z } from 'zod';
import bcrypt from 'bcryptjs';
import mongoose from 'mongoose';
import User from '../models/User.js';
import Role from '../models/Role.js';
import Settings from '../models/Settings.js';
import AuditLog from '../models/AuditLog.js';
import Product from '../models/Product.js';
import Customer from '../models/Customer.js';
import Invoice from '../models/Invoice.js';
import TailoringOrder from '../models/TailoringOrder.js';
import JobCard from '../models/JobCard.js';
import Tailor from '../models/Tailor.js';
import Fabric from '../models/Fabric.js';
import Supplier from '../models/Supplier.js';
import { ALL_PERMISSIONS } from '../config/permissions.js';
import { asyncHandler } from '../utils/async-handler.js';
import { conflict, notFound } from '../utils/app-error.js';
import { buildMeta, escapeRegex, parsePagination } from '../utils/query.js';
import { recordAudit } from '../services/audit.service.js';

const optionalGstin = z.union([z.string().trim().toUpperCase().length(15, 'GSTIN must be 15 characters'), z.literal('')]).optional();
const addressUpdate = z
  .object({
    line1: z.string().optional(),
    line2: z.string().optional(),
    city: z.string().optional(),
    state: z.string().optional(),
    stateCode: z.string().max(2).optional(),
    pincode: z.string().optional(),
    country: z.string().optional(),
  })
  .optional();

const settingsUpdateSchema = z.object({
  companyName: z.string().trim().min(2).optional(),
  legalName: z.string().trim().min(2).optional(),
  tagline: z.string().optional(),
  gstin: optionalGstin,
  pan: z.string().optional(),
  phone: z.string().optional(),
  email: z.union([z.string().email(), z.literal('')]).optional(),
  website: z.string().optional(),
  address: addressUpdate,
  branch: z.object({ name: z.string().optional(), code: z.string().optional() }).optional(),
  financialYear: z.object({ start: z.string().optional(), currentLabel: z.string().optional() }).optional(),
  invoicePrefix: z.string().min(2).optional(),
  creditNotePrefix: z.string().min(2).optional(),
  orderPrefix: z.string().min(2).optional(),
  tax: z
    .object({
      gstEnabled: z.boolean().optional(),
      pricesIncludeTax: z.boolean().optional(),
      defaultGstRate: z.number().optional(),
      rates: z.array(z.number()).optional(),
      placeOfSupply: z.string().optional(),
      roundOffInvoice: z.boolean().optional(),
    })
    .optional(),
  discountLimits: z
    .object({
      owner: z.number().min(0).max(100).optional(),
      manager: z.number().min(0).max(100).optional(),
      sales: z.number().min(0).max(100).optional(),
    })
    .optional(),
  paymentModes: z.array(z.enum(['cash', 'upi', 'card', 'bank_transfer'])).optional(),
  allowNegativeStock: z.boolean().optional(),
  lowStockAlerts: z.boolean().optional(),
  invoiceTerms: z.string().optional(),
  invoiceFooter: z.string().optional(),
  bank: z
    .object({
      name: z.string().optional(),
      accountName: z.string().optional(),
      accountNumber: z.string().optional(),
      ifsc: z.string().optional(),
    })
    .optional(),
  notificationProviders: z
    .object({
      whatsapp: z.string().optional(),
      sms: z.string().optional(),
      email: z.string().optional(),
      enabled: z.boolean().optional(),
    })
    .optional(),
});

const userCreateSchema = z.object({
  name: z.string().trim().min(2, 'Staff name is required'),
  email: z.string().trim().email('Enter a valid email'),
  role: z.enum(['owner', 'manager', 'sales', 'inventory', 'tailor', 'accountant']),
  phone: z.string().default(''),
  password: z
    .string()
    .min(10, 'Use at least 10 characters')
    .regex(/[A-Z]/, 'Include an uppercase letter')
    .regex(/[a-z]/, 'Include a lowercase letter')
    .regex(/[0-9]/, 'Include a number'),
});

const userUpdateSchema = z.object({
  name: z.string().trim().min(2).optional(),
  phone: z.string().optional(),
  role: z.enum(['owner', 'manager', 'sales', 'inventory', 'tailor', 'accountant']).optional(),
  active: z.boolean().optional(),
});

const passwordResetSchema = z.object({
  newPassword: z
    .string()
    .min(10, 'Use at least 10 characters')
    .regex(/[A-Z]/, 'Include an uppercase letter')
    .regex(/[a-z]/, 'Include a lowercase letter')
    .regex(/[0-9]/, 'Include a number'),
});

const roleUpdateSchema = z.object({
  permissions: z.array(z.string()).optional(),
  maxDiscountPercent: z.number().min(0).max(100).optional(),
  description: z.string().optional(),
});

const initials = (name) =>
  name
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0])
    .join('')
    .toUpperCase();

export const getSettings = asyncHandler(async (_req, res) => {
  const settings = await Settings.getHouse();
  res.json({ success: true, data: { settings } });
});

export const updateSettings = asyncHandler(async (req, res) => {
  const payload = settingsUpdateSchema.parse(req.body);
  const settings = await Settings.getHouse();
  const before = settings.toObject();
  Object.entries(payload).forEach(([key, value]) => {
    if (value === undefined) return;
    if (['address', 'branch', 'financialYear', 'tax', 'discountLimits', 'bank', 'notificationProviders'].includes(key)) {
      const existing = settings[key]?.toObject ? settings[key].toObject() : settings[key] || {};
      settings[key] = { ...existing, ...value };
      settings.markModified(key);
    } else {
      settings[key] = value;
    }
  });
  settings.updatedBy = req.user._id;
  await settings.save();
  await recordAudit(req, {
    action: 'settings.updated',
    entityType: 'Settings',
    entityId: settings._id,
    entityLabel: 'House configuration',
    before,
    after: settings,
  });
  res.json({ success: true, message: 'House configuration saved.', data: { settings } });
});

export const listUsers = asyncHandler(async (_req, res) => {
  const [users, roles] = await Promise.all([User.find().sort({ role: 1, name: 1 }), Role.find().sort({ name: 1 })]);
  const roleMap = new Map(roles.map((role) => [role.key, role]));
  const items = users.map((user) => ({
    ...user.toJSON(),
    roleName: roleMap.get(user.role)?.name || user.role,
    roleAccent: roleMap.get(user.role)?.accent,
  }));
  res.json({ success: true, data: { items, roles } });
});

export const createUser = asyncHandler(async (req, res) => {
  const payload = userCreateSchema.parse(req.body);
  const role = await Role.findOne({ key: payload.role });
  if (!role) throw conflict('Selected role does not exist');
  const passwordHash = await bcrypt.hash(payload.password, 12);
  const user = await User.create({
    name: payload.name,
    email: payload.email.toLowerCase(),
    role: payload.role,
    phone: payload.phone,
    initials: initials(payload.name),
    accent: role.accent,
    passwordHash,
  });
  await recordAudit(req, {
    action: 'user.created',
    entityType: 'User',
    entityId: user._id,
    entityLabel: `${user.name} (${user.email})`,
    after: { name: user.name, email: user.email, role: user.role, active: user.active },
  });
  res.status(201).json({ success: true, data: { user } });
});

export const updateUser = asyncHandler(async (req, res) => {
  const payload = userUpdateSchema.parse(req.body);
  const user = await User.findById(req.params.id);
  if (!user) throw notFound('Staff account not found');
  if (user._id.equals(req.user._id)) {
    if (payload.active === false) throw conflict('You cannot deactivate your own account');
    if (payload.role && payload.role !== req.user.role) throw conflict('You cannot change your own role');
  }
  if (user.role === 'owner' && payload.role && payload.role !== 'owner') {
    const ownerCount = await User.countDocuments({ role: 'owner', active: true });
    if (ownerCount <= 1) throw conflict('The house must retain at least one active owner');
  }
  if (user.role === 'owner' && payload.active === false) {
    const ownerCount = await User.countDocuments({ role: 'owner', active: true });
    if (ownerCount <= 1) throw conflict('The house must retain at least one active owner');
  }
  if (payload.role) {
    const role = await Role.findOne({ key: payload.role });
    if (!role) throw conflict('Selected role does not exist');
    user.accent = role.accent;
  }
  const before = user.toObject();
  Object.entries(payload).forEach(([key, value]) => {
    if (value !== undefined) user[key] = value;
  });
  if (payload.name) user.initials = initials(payload.name);
  await user.save();

  await recordAudit(req, {
    action: 'user.updated',
    entityType: 'User',
    entityId: user._id,
    entityLabel: `${user.name} (${user.email})`,
    before: { role: before.role, active: before.active, name: before.name, phone: before.phone },
    after: { role: user.role, active: user.active, name: user.name, phone: user.phone },
  });
  res.json({ success: true, data: { user } });
});

export const resetUserPassword = asyncHandler(async (req, res) => {
  const payload = passwordResetSchema.parse(req.body);
  const user = await User.findById(req.params.id);
  if (!user) throw notFound('Staff account not found');
  user.passwordHash = await bcrypt.hash(payload.newPassword, 12);
  user.passwordChangedAt = new Date();
  user.tokenVersion += 1;
  await user.save();
  await recordAudit(req, {
    action: 'user.password_reset',
    entityType: 'User',
    entityId: user._id,
    entityLabel: user.email,
  });
  res.json({ success: true, message: 'Password reset. The staff member has been signed out of existing sessions.' });
});

export const listRoles = asyncHandler(async (_req, res) => {
  const roles = await Role.find().sort({ name: 1 });
  res.json({ success: true, data: { roles, permissions: ALL_PERMISSIONS } });
});

export const updateRole = asyncHandler(async (req, res) => {
  const role = await Role.findOne({ key: req.params.key });
  if (!role) throw notFound('Role not found');
  if (role.protected) throw conflict('The owner role is protected and cannot be reduced');
  const payload = roleUpdateSchema.parse(req.body);
  if (payload.permissions) {
    const invalid = payload.permissions.filter((permission) => !ALL_PERMISSIONS.includes(permission));
    if (invalid.length) throw conflict(`Unknown permissions: ${invalid.join(', ')}`);
    role.permissions = [...new Set(payload.permissions)];
  }
  if (payload.maxDiscountPercent !== undefined) role.maxDiscountPercent = payload.maxDiscountPercent;
  if (payload.description !== undefined) role.description = payload.description;
  const before = role.toObject();
  await role.save();
  await recordAudit(req, {
    action: 'role.permissions_updated',
    entityType: 'Role',
    entityId: role._id,
    entityLabel: role.name,
    before: { permissions: before.permissions, maxDiscountPercent: before.maxDiscountPercent },
    after: { permissions: role.permissions, maxDiscountPercent: role.maxDiscountPercent },
  });
  res.json({ success: true, data: { role } });
});

export const listAuditLogs = asyncHandler(async (req, res) => {
  const { page, limit, skip } = parsePagination(req.query);
  const filter = {};
  if (req.query.action) filter.action = new RegExp(escapeRegex(req.query.action), 'i');
  if (req.query.entityType) filter.entityType = req.query.entityType;
  if (req.query.actor) filter.actorName = new RegExp(escapeRegex(req.query.actor), 'i');
  if (req.query.from || req.query.to) {
    filter.createdAt = {};
    if (req.query.from) filter.createdAt.$gte = new Date(req.query.from);
    if (req.query.to) filter.createdAt.$lte = new Date(`${req.query.to}T23:59:59.999Z`);
  }
  if (req.query.q) {
    const regex = new RegExp(escapeRegex(req.query.q), 'i');
    filter.$or = [{ action: regex }, { entityLabel: regex }, { actorName: regex }, { entityType: regex }];
  }
  const [items, total] = await Promise.all([
    AuditLog.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
    AuditLog.countDocuments(filter),
  ]);
  res.json({ success: true, data: { items, meta: buildMeta({ page, limit, total }) } });
});

export const globalSearch = asyncHandler(async (req, res) => {
  const q = String(req.query.q || '').trim();
  if (q.length < 2) return res.json({ success: true, data: { groups: [] } });
  const regex = new RegExp(escapeRegex(q), 'i');
  const groups = [];

  if (req.permissions.includes('products.view')) {
    const products = await Product.find({
      $or: [{ name: regex }, { code: regex }, { 'variants.sku': regex }, { category: regex }],
    })
      .select('name code category variants.sku variants.size variants.color active')
      .limit(5)
      .lean();
    if (products.length) {
      groups.push({
        group: 'Catalogue',
        items: products.map((product) => ({
          id: product._id,
          title: product.name,
          subtitle: `${product.code} · ${product.category}`,
          to: `/products/${product._id}`,
          kind: 'product',
        })),
      });
    }
  }

  if (req.permissions.includes('customers.view') || req.permissions.includes('pos.sell')) {
    const customers = await Customer.find({ $or: [{ name: regex }, { mobile: regex }, { code: regex }, { email: regex }] })
      .select('name code mobile')
      .limit(5)
      .lean();
    if (customers.length) {
      groups.push({
        group: 'Clients',
        items: customers.map((customer) => ({
          id: customer._id,
          title: customer.name,
          subtitle: `${customer.code} · ${customer.mobile}`,
          to: `/customers/${customer._id}`,
          kind: 'customer',
        })),
      });
    }
  }

  if (req.permissions.includes('sales.view')) {
    const invoices = await Invoice.find({
      $or: [{ invoiceNumber: regex }, { 'customerSnapshot.name': regex }, { 'customerSnapshot.mobile': regex }],
    })
      .select('invoiceNumber customerSnapshot total invoiceDate')
      .sort({ invoiceDate: -1 })
      .limit(5)
      .lean();
    if (invoices.length) {
      groups.push({
        group: 'Invoices',
        items: invoices.map((invoice) => ({
          id: invoice._id,
          title: invoice.invoiceNumber,
          subtitle: `${invoice.customerSnapshot?.name || 'Walk-in'} · ${new Date(invoice.invoiceDate).toLocaleDateString('en-IN')}`,
          to: `/invoices?invoice=${invoice._id}`,
          kind: 'invoice',
        })),
      });
    }
  }

  if (req.permissions.includes('tailoring.view')) {
    const filter = {
      $or: [{ orderNumber: regex }, { 'customerSnapshot.name': regex }, { 'customerSnapshot.mobile': regex }],
    };
    if (req.user.role === 'tailor') {
      const tailor = await Tailor.findOne({ userId: req.user._id });
      const orderIds = await JobCard.distinct('tailoringOrder', { tailor: tailor?._id });
      filter._id = { $in: orderIds };
    }
    const orders = await TailoringOrder.find(filter)
      .select('orderNumber customerSnapshot garmentType deliveryDate status')
      .sort({ createdAt: -1 })
      .limit(5)
      .lean();
    if (orders.length) {
      groups.push({
        group: 'Bespoke orders',
        items: orders.map((order) => ({
          id: order._id,
          title: order.orderNumber,
          subtitle: `${order.customerSnapshot?.name} · ${order.garmentType} · ${order.status}`,
          to: `/tailoring/${order._id}`,
          kind: 'tailoring',
        })),
      });
    }
  }

  if (req.permissions.includes('fabrics.view')) {
    const fabrics = await Fabric.find({ $or: [{ name: regex }, { code: regex }, { color: regex }] })
      .select('name code color')
      .limit(4)
      .lean();
    if (fabrics.length) {
      groups.push({
        group: 'Fabrics',
        items: fabrics.map((fabric) => ({
          id: fabric._id,
          title: fabric.name,
          subtitle: `${fabric.code} · ${fabric.color}`,
          to: `/fabrics?fabric=${fabric._id}`,
          kind: 'fabric',
        })),
      });
    }
  }

  if (req.permissions.includes('suppliers.view')) {
    const suppliers = await Supplier.find({ $or: [{ name: regex }, { code: regex }, { city: regex }] })
      .select('name code city')
      .limit(4)
      .lean();
    if (suppliers.length) {
      groups.push({
        group: 'Suppliers',
        items: suppliers.map((supplier) => ({
          id: supplier._id,
          title: supplier.name,
          subtitle: `${supplier.code}${supplier.city ? ` · ${supplier.city}` : ''}`,
          to: `/procurement?supplier=${supplier._id}`,
          kind: 'supplier',
        })),
      });
    }
  }

  res.json({ success: true, data: { groups } });
});
