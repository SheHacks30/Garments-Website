import { z } from 'zod';
import mongoose from 'mongoose';
import Customer from '../models/Customer.js';
import MeasurementProfile from '../models/MeasurementProfile.js';
import Invoice from '../models/Invoice.js';
import TailoringOrder from '../models/TailoringOrder.js';
import Payment from '../models/Payment.js';
import Appointment from '../models/Appointment.js';
import ClientAccount from '../models/ClientAccount.js';
import { asyncHandler } from '../utils/async-handler.js';
import { conflict, notFound } from '../utils/app-error.js';
import { buildMeta, escapeRegex, parsePagination } from '../utils/query.js';
import { nextSequence } from '../services/counter.service.js';
import { getCustomerStats } from '../services/customer.service.js';
import { recordAudit } from '../services/audit.service.js';
import { logNotification } from '../services/notification.service.js';
import { provisionClientAccount, syncClientAccountEmail } from '../services/client-portal.service.js';
import {
  assignedCustomerIds,
  assignedOrderIds,
  assertCustomerAssignedToTailor,
  getTailorForUser,
  isCustomerAssignedToTailor,
} from '../services/tailor-access.service.js';

const canViewFinancials = (req) =>
  Boolean(req.permissions?.includes('sales.view') || req.permissions?.includes('finance.view'));

const clientSafeOrder = (order) => ({
  _id: order._id,
  orderNumber: order.orderNumber,
  garmentType: order.garmentType,
  style: order.style ? { name: order.style.name, description: order.style.description } : undefined,
  quantity: order.quantity,
  measurementVersion: order.measurementVersion,
  deliveryDate: order.deliveryDate,
  status: order.status,
  tailorName: order.tailorName,
  createdAt: order.createdAt,
  updatedAt: order.updatedAt,
});

const addressSchema = z
  .object({
    line1: z.string().default(''),
    line2: z.string().default(''),
    city: z.string().default(''),
    state: z.string().default(''),
    stateCode: z.string().max(2).default(''),
    pincode: z.string().default(''),
    country: z.string().default('India'),
  })
  .default({});

const customerSchema = z.object({
  name: z.string().trim().min(2, 'Client name is required'),
  mobile: z.string().trim().min(8, 'Enter a valid mobile number').max(20),
  email: z.union([z.string().trim().email('Enter a valid email'), z.literal('')]).default(''),
  address: addressSchema,
  gstin: z
    .union([z.string().trim().toUpperCase().length(15, 'GSTIN must be 15 characters'), z.literal('')])
    .default(''),
  notes: z.string().default(''),
  preferences: z.array(z.string()).default([]),
  consent: z
    .object({
      marketing: z.boolean().default(false),
      channels: z.array(z.enum(['whatsapp', 'sms', 'email'])).default([]),
    })
    .default({}),
  birthday: z.union([z.coerce.date(), z.null()]).optional(),
});

// PATCH must never apply create-time defaults. A partial update that only
// changes a name must not silently blank the email, address or consent.
const addressUpdateSchema = z.object({
  line1: z.string().optional(),
  line2: z.string().optional(),
  city: z.string().optional(),
  state: z.string().optional(),
  stateCode: z.string().max(2).optional(),
  pincode: z.string().optional(),
  country: z.string().optional(),
});

const customerUpdateSchema = z.object({
  name: z.string().trim().min(2, 'Client name is required').optional(),
  mobile: z.string().trim().min(8, 'Enter a valid mobile number').max(20).optional(),
  email: z.union([z.string().trim().email('Enter a valid email'), z.literal('')]).optional(),
  address: addressUpdateSchema.optional(),
  gstin: z
    .union([z.string().trim().toUpperCase().length(15, 'GSTIN must be 15 characters'), z.literal('')])
    .optional(),
  notes: z.string().optional(),
  preferences: z.array(z.string()).optional(),
  consent: z
    .object({
      marketing: z.boolean().optional(),
      channels: z.array(z.enum(['whatsapp', 'sms', 'email'])).optional(),
    })
    .optional(),
  birthday: z.union([z.coerce.date(), z.null()]).optional(),
  active: z.boolean().optional(),
});

const measurementSchema = z.object({
  garmentType: z.enum(['Shirt', 'Blazer', 'Trouser']),
  unit: z.enum(['cm', 'inch']).default('inch'),
  values: z.record(z.string(), z.number().min(0).max(500)),
  fitPreference: z.string().default('Classic'),
  notes: z.string().default(''),
});

export const listCustomers = asyncHandler(async (req, res) => {
  const { page, limit, skip } = parsePagination(req.query);
  const showFinancials = canViewFinancials(req);
  const filter = {};
  if (req.query.active !== 'all') filter.active = req.query.active !== 'false';
  if (req.query.q) {
    const regex = new RegExp(escapeRegex(req.query.q), 'i');
    filter.$or = [{ name: regex }, { mobile: regex }, { email: regex }, { code: regex }];
  }
  if (req.query.hasOutstanding === 'true' && showFinancials) {
    const ids = await Invoice.distinct('customer', { balance: { $gt: 0 } });
    const orderIds = await TailoringOrder.distinct('customer', { balance: { $gt: 0 } });
    filter._id = { $in: [...ids, ...orderIds] };
  }

  let query = Customer.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit);
  if (req.query.forPos === 'true') query = Customer.find(filter).select('code name mobile email address gstin').sort({ name: 1 }).limit(12);

  const [items, total] = await Promise.all([query.lean(), Customer.countDocuments(filter)]);
  if (!showFinancials || req.query.forPos === 'true') {
    res.json({ success: true, data: { items, meta: buildMeta({ page, limit, total }), financialsRestricted: !showFinancials } });
    return;
  }

  const stats = await getCustomerStats(items.map((item) => item._id));
  const enriched = items.map((item) => ({ ...item, stats: stats.get(String(item._id)) }));
  res.json({ success: true, data: { items: enriched, meta: buildMeta({ page, limit, total }), financialsRestricted: false } });
});

export const listMeasurementProfiles = asyncHandler(async (req, res) => {
  const filter = {};
  if (req.query.garmentType && req.query.garmentType !== 'all') filter.garmentType = req.query.garmentType;

  // A tailor's measurement book only contains clients on their own bench.
  let scopedCustomerIds = null;
  if (req.user.role === 'tailor') {
    const tailor = await getTailorForUser(req.user);
    scopedCustomerIds = (await assignedCustomerIds(tailor._id)).map(String);
  }

  if (req.query.q) {
    const regex = new RegExp(escapeRegex(req.query.q), 'i');
    let customerIds = await Customer.distinct('_id', {
      $or: [{ name: regex }, { mobile: regex }, { email: regex }, { code: regex }],
    });
    if (scopedCustomerIds) {
      const allowed = new Set(scopedCustomerIds);
      customerIds = customerIds.filter((id) => allowed.has(String(id)));
    }
    filter.customer = { $in: customerIds };
  } else if (scopedCustomerIds) {
    filter.customer = { $in: scopedCustomerIds };
  }
  const profiles = await MeasurementProfile.find(filter)
    .populate('customer', 'code name mobile email')
    .sort({ updatedAt: -1 })
    .lean();
  const items = profiles
    .filter((profile) => profile.customer)
    .map((profile) => {
      const versions = profile.versions || [];
      const latest = versions[versions.length - 1] || null;
      return {
        ...profile,
        latestVersion: latest,
        versionCount: versions.length,
      };
    });

  // Clients with no measurement profile yet must still appear in the
  // measuring book so staff can open their first measurement. The awaiting
  // strip is deliberately broader than a tailor's assigned bench: a client
  // entered by sales must be visible to the atelier immediately.
  const profiledCustomerIds = new Set(items.map((item) => String(item.customer._id)));
  const allProfiledCustomerIds = await MeasurementProfile.distinct('customer');
  const awaitingFilter = {
    active: true,
    _id: { $nin: allProfiledCustomerIds },
  };
  if (req.query.q) {
    const regex = new RegExp(escapeRegex(req.query.q), 'i');
    awaitingFilter.$or = [{ name: regex }, { mobile: regex }, { email: regex }, { code: regex }];
  }
  const awaitingCustomers = await Customer.find(awaitingFilter)
    .select('code name mobile email address createdAt')
    .sort({ createdAt: -1 })
    .limit(60)
    .lean();
  const awaiting = awaitingCustomers.map((customer) => ({ customer }));
  const clientCount = new Set([...profiledCustomerIds, ...awaitingCustomers.map((customer) => String(customer._id))]).size;

  const stats = {
    profiles: items.length,
    clients: clientCount,
    awaiting: awaiting.length,
    shirt: items.filter((item) => item.garmentType === 'Shirt').length,
    blazer: items.filter((item) => item.garmentType === 'Blazer').length,
    trouser: items.filter((item) => item.garmentType === 'Trouser').length,
  };
  res.json({ success: true, data: { items, awaiting, stats } });
});

export const getCustomer = asyncHandler(async (req, res) => {
  const customer = await Customer.findById(req.params.id);
  if (!customer) throw notFound('Client not found');

  const permissions = req.permissions || [];
  const showFinancials = canViewFinancials(req);
  const canViewMeasurements = permissions.includes('measurements.view');
  const canViewTailoring = permissions.includes('tailoring.view');
  const canViewAppointments = permissions.includes('appointments.manage');
  const isTailor = req.user.role === 'tailor';
  const tailor = isTailor ? await getTailorForUser(req.user) : null;
  const assignedToTailor = tailor ? await isCustomerAssignedToTailor(tailor._id, customer._id) : true;
  const measurementsRestricted = !canViewMeasurements || !assignedToTailor;

  const profilesPromise = measurementsRestricted
    ? Promise.resolve([])
    : MeasurementProfile.find({ customer: customer._id }).sort({ garmentType: 1 });

  let ordersPromise = Promise.resolve([]);
  if (canViewTailoring) {
    const filter = { customer: customer._id };
    if (tailor) filter._id = { $in: await assignedOrderIds(tailor._id) };
    ordersPromise = TailoringOrder.find(filter).sort({ createdAt: -1 }).limit(20).lean();
  }

  const [profiles, invoices, orders, payments, appointments] = await Promise.all([
    profilesPromise,
    showFinancials
      ? Invoice.find({ customer: customer._id }).sort({ invoiceDate: -1 }).limit(20).lean()
      : Promise.resolve([]),
    ordersPromise,
    showFinancials
      ? Payment.find({ customer: customer._id }).sort({ date: -1 }).limit(40).lean()
      : Promise.resolve([]),
    canViewAppointments
      ? Appointment.find({ customer: customer._id, ...(tailor ? { tailor: tailor._id } : {}) })
          .sort({ scheduledAt: -1 })
          .limit(10)
          .lean()
      : Promise.resolve([]),
  ]);
  const stats = showFinancials ? (await getCustomerStats([customer._id])).get(String(customer._id)) : null;
  const portalAccount = permissions.includes('customers.manage')
    ? await ClientAccount.findOne({ customer: customer._id }).select('email active lastLoginAt').lean()
    : null;

  res.json({
    success: true,
    data: {
      customer,
      measurementProfiles: profiles,
      measurementsRestricted,
      invoices,
      tailoringOrders: showFinancials ? orders : orders.map(clientSafeOrder),
      payments,
      appointments,
      stats,
      financialsRestricted: !showFinancials,
      assignedToTailor: tailor ? assignedToTailor : null,
      portal: portalAccount
        ? { login: portalAccount.email, active: portalAccount.active, lastLoginAt: portalAccount.lastLoginAt }
        : null,
    },
  });
});

export const createCustomer = asyncHandler(async (req, res) => {
  const payload = customerSchema.parse(req.body);
  const code = `ATL-C${await nextSequence('customer', { width: 4 })}`;
  const customer = await Customer.create({
    ...payload,
    code,
    consent: { ...payload.consent, updatedAt: new Date(), capturedBy: req.user._id },
    createdBy: req.user._id,
    updatedBy: req.user._id,
  });
  await recordAudit(req, {
    action: 'customer.created',
    entityType: 'Customer',
    entityId: customer._id,
    entityLabel: `${customer.name} (${customer.code})`,
    after: customer,
  });

  // Every new client receives a portal login automatically. The password is
  // returned once to the creating staff member for the demo invite hand-off;
  // only its hash is stored. Delivery is logged as simulated in this build.
  let provisioned;
  try {
    provisioned = await provisionClientAccount(customer);
  } catch (error) {
    await Customer.deleteOne({ _id: customer._id });
    throw error;
  }
  const { account, password } = provisioned;
  await recordAudit(req, {
    action: 'client_portal.provisioned',
    entityType: 'ClientAccount',
    entityId: account._id,
    entityLabel: `${customer.name} · ${account.email}`,
    metadata: { customerId: customer._id, login: account.email, delivery: 'simulated' },
  });

  const deliveryChannel = customer.email ? 'email' : 'whatsapp';
  let notification = null;
  try {
    notification = await logNotification({
      type: 'custom',
      customer,
      channel: deliveryChannel,
      recipient: customer.email || customer.mobile,
      message: `Dear ${customer.name}, your Automora Atelier client portal is ready. Sign in with ${account.email} to follow your orders, payments and conversations with your tailor. — Automora Atelier`,
      template: 'client_portal_invite',
      consentBasis: 'transactional',
      req,
    });
  } catch (error) {
    console.error('[client-portal] invite notification failed:', error.message);
  }

  res.status(201).json({
    success: true,
    data: {
      customer,
      portal: {
        created: provisioned.created,
        login: account.email,
        password,
        deliveryChannel,
        deliveryStatus: notification?.status || 'simulated',
      },
    },
  });
});

export const updateCustomer = asyncHandler(async (req, res) => {
  const payload = customerUpdateSchema.parse(req.body);
  const customer = await Customer.findById(req.params.id);
  if (!customer) throw notFound('Client not found');
  const before = customer.toObject();

  const fields = ['name', 'mobile', 'email', 'gstin', 'notes', 'preferences', 'birthday', 'active'];
  fields.forEach((field) => {
    if (payload[field] !== undefined) customer[field] = payload[field];
  });
  if (payload.address) {
    const current = customer.address?.toObject?.() || customer.address || {};
    customer.address = { ...current, ...payload.address };
  }
  if (payload.consent) {
    const current = customer.consent?.toObject?.() || customer.consent || {};
    customer.consent = {
      ...current,
      ...payload.consent,
      updatedAt: new Date(),
      capturedBy: req.user._id,
    };
  }
  customer.updatedBy = req.user._id;
  await customer.save();

  await recordAudit(req, {
    action: 'customer.updated',
    entityType: 'Customer',
    entityId: customer._id,
    entityLabel: customer.name,
    before,
    after: customer,
  });

  let portalAccount = null;
  if (payload.email !== undefined || payload.mobile !== undefined) {
    try {
      portalAccount = await syncClientAccountEmail(customer);
    } catch (error) {
      console.error('[client-portal] login sync failed:', error.message);
    }
  }
  res.json({
    success: true,
    data: {
      customer,
      ...(portalAccount ? { portal: { login: portalAccount.email, active: portalAccount.active } } : {}),
    },
  });
});

export const getMeasurements = asyncHandler(async (req, res) => {
  const customer = await Customer.findById(req.params.id).select('_id');
  if (!customer) throw notFound('Client not found');
  if (req.user.role === 'tailor') {
    const tailor = await getTailorForUser(req.user);
    await assertCustomerAssignedToTailor(tailor._id, customer._id);
  }
  const profiles = await MeasurementProfile.find({ customer: customer._id }).sort({ garmentType: 1 });
  res.json({ success: true, data: { profiles } });
});

export const addMeasurementVersion = asyncHandler(async (req, res) => {
  const payload = measurementSchema.parse(req.body);
  if (Object.keys(payload.values).length < 3) {
    throw conflict('Provide at least three measurement values');
  }
  const customer = await Customer.findById(req.params.id);
  if (!customer) throw notFound('Client not found');

  let profile = await MeasurementProfile.findOne({ customer: customer._id, garmentType: payload.garmentType });
  if (!profile) {
    profile = await MeasurementProfile.create({
      customer: customer._id,
      garmentType: payload.garmentType,
      currentVersion: 0,
      versions: [],
    });
  }
  const versionNumber = (profile.currentVersion || 0) + 1;
  profile.versions.push({
    version: versionNumber,
    unit: payload.unit,
    values: payload.values,
    fitPreference: payload.fitPreference,
    notes: payload.notes,
    recordedAt: new Date(),
    recordedBy: req.user._id,
    recordedByName: req.user.name,
  });
  profile.currentVersion = versionNumber;
  await profile.save();

  await recordAudit(req, {
    action: 'measurement.version_created',
    entityType: 'MeasurementProfile',
    entityId: profile._id,
    entityLabel: `${customer.name} · ${payload.garmentType} v${versionNumber}`,
    metadata: {
      customerId: customer._id,
      garmentType: payload.garmentType,
      version: versionNumber,
      values: payload.values,
      unit: payload.unit,
      immutable: true,
    },
  });

  res.status(201).json({ success: true, data: { profile } });
});
