import { z } from 'zod';
import Customer from '../models/Customer.js';
import NotificationLog from '../models/NotificationLog.js';
import Settings from '../models/Settings.js';
import { asyncHandler } from '../utils/async-handler.js';
import { badRequest, conflict, notFound } from '../utils/app-error.js';
import { buildMeta, escapeRegex, parsePagination } from '../utils/query.js';
import { logNotification } from '../services/notification.service.js';
import { recordAudit } from '../services/audit.service.js';

const sendSchema = z.object({
  type: z
    .enum([
      'order_confirmation',
      'payment_receipt',
      'production_update',
      'trial_reminder',
      'ready_for_delivery',
      'payment_reminder',
      'custom',
    ])
    .default('custom'),
  channel: z.enum(['whatsapp', 'sms', 'email', 'in_app']).default('whatsapp'),
  customerId: z.string().min(1),
  message: z.string().trim().min(2, 'Write a message').max(2000),
  orderReference: z.string().default(''),
  purpose: z.enum(['transactional', 'marketing']).default('transactional'),
});

export const listNotifications = asyncHandler(async (req, res) => {
  const { page, limit, skip } = parsePagination(req.query);
  const filter = {};
  if (req.query.type && req.query.type !== 'all') filter.type = req.query.type;
  if (req.query.status && req.query.status !== 'all') filter.status = req.query.status;
  if (req.query.channel && req.query.channel !== 'all') filter.channel = req.query.channel;
  if (req.query.q) {
    const regex = new RegExp(escapeRegex(req.query.q), 'i');
    filter.$or = [{ customerName: regex }, { recipient: regex }, { message: regex }, { orderReference: regex }];
  }
  const [items, total, stats, settings] = await Promise.all([
    NotificationLog.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
    NotificationLog.countDocuments(filter),
    NotificationLog.aggregate([
      { $group: { _id: '$status', count: { $sum: 1 } } },
    ]),
    Settings.getHouse(),
  ]);
  const statusMap = Object.fromEntries(stats.map((row) => [row._id, row.count]));
  res.json({
    success: true,
    data: {
      items,
      meta: buildMeta({ page, limit, total }),
      stats: statusMap,
      providerConfigured: Boolean(settings.notificationProviders?.enabled),
    },
  });
});

export const sendNotification = asyncHandler(async (req, res) => {
  const payload = sendSchema.parse(req.body);
  const customer = await Customer.findById(payload.customerId);
  if (!customer) throw notFound('Client not found');

  if (payload.channel === 'email' && !customer.email) throw badRequest('This client has no email address');
  if (['whatsapp', 'sms', 'in_app'].includes(payload.channel) && !customer.mobile) {
    throw badRequest('This client has no mobile number');
  }
  if (payload.purpose === 'marketing') {
    if (!customer.consent?.marketing || !customer.consent?.channels?.includes(payload.channel)) {
      throw conflict('This client has not consented to marketing on the selected channel');
    }
  }

  const log = await logNotification({
    type: payload.type,
    customer,
    channel: payload.channel,
    message: payload.message,
    orderReference: payload.orderReference,
    template: payload.type,
    consentBasis: payload.purpose === 'marketing' ? 'marketing_consent' : 'transactional',
    req,
  });

  await recordAudit(req, {
    action: 'notification.queued',
    entityType: 'NotificationLog',
    entityId: log._id,
    entityLabel: `${payload.channel} → ${customer.name}`,
    after: { type: payload.type, channel: payload.channel, purpose: payload.purpose, orderReference: payload.orderReference },
  });
  res.status(201).json({ success: true, data: { notification: log } });
});
