import { z } from 'zod';
import Appointment from '../models/Appointment.js';
import Customer from '../models/Customer.js';
import Tailor from '../models/Tailor.js';
import JobCard from '../models/JobCard.js';
import { asyncHandler } from '../utils/async-handler.js';
import { conflict, forbidden, notFound } from '../utils/app-error.js';
import { buildMeta, parsePagination } from '../utils/query.js';
import { nextNumber } from '../services/counter.service.js';
import { recordAudit } from '../services/audit.service.js';
import {
  assertCustomerAssignedToTailor,
  assertOrderAssignedToTailor,
  getTailorForUser,
} from '../services/tailor-access.service.js';

const appointmentSchema = z.object({
  customerId: z.string().min(1),
  tailoringOrderId: z.string().optional().nullable(),
  type: z.enum(['trial', 'fitting', 'alteration', 'delivery']).default('trial'),
  scheduledAt: z.coerce.date(),
  durationMinutes: z.number().int().min(15).max(240).default(45),
  tailorId: z.string().optional().nullable(),
  notes: z.string().default(''),
});

const updateSchema = z.object({
  status: z.enum(['scheduled', 'completed', 'cancelled', 'no_show']).optional(),
  scheduledAt: z.coerce.date().optional(),
  durationMinutes: z.number().int().min(15).max(240).optional(),
  notes: z.string().optional(),
  fittingNotes: z.string().optional(),
  tailorId: z.string().nullable().optional(),
});

export const listAppointments = asyncHandler(async (req, res) => {
  const { page, limit, skip } = parsePagination(req.query);
  const filter = {};
  if (req.query.status && req.query.status !== 'all') filter.status = req.query.status;
  if (req.query.from || req.query.to) {
    filter.scheduledAt = {};
    if (req.query.from) filter.scheduledAt.$gte = new Date(req.query.from);
    if (req.query.to) filter.scheduledAt.$lte = new Date(`${req.query.to}T23:59:59.999Z`);
  }
  if (req.user.role === 'tailor') {
    const tailor = await Tailor.findOne({ userId: req.user._id });
    if (!tailor) throw forbidden('No tailor profile linked to this account');
    filter.tailor = tailor._id;
  } else if (req.query.tailor) {
    filter.tailor = req.query.tailor;
  }
  const [items, total] = await Promise.all([
    Appointment.find(filter).sort({ scheduledAt: 1 }).skip(skip).limit(limit).lean(),
    Appointment.countDocuments(filter),
  ]);
  res.json({ success: true, data: { items, meta: buildMeta({ page, limit, total }) } });
});

export const createAppointment = asyncHandler(async (req, res) => {
  const payload = appointmentSchema.parse(req.body);
  const customer = await Customer.findById(payload.customerId);
  if (!customer) throw notFound('Client not found');

  let tailor = null;
  if (req.user.role === 'tailor') {
    const ownProfile = await getTailorForUser(req.user);
    if (payload.tailorId && String(payload.tailorId) !== String(ownProfile._id)) {
      throw forbidden('You can only schedule fittings on your own bench');
    }
    await assertCustomerAssignedToTailor(ownProfile._id, customer._id);
    if (payload.tailoringOrderId) {
      await assertOrderAssignedToTailor(ownProfile._id, payload.tailoringOrderId);
    }
    tailor = ownProfile;
  } else if (payload.tailorId) {
    tailor = await Tailor.findById(payload.tailorId);
    if (!tailor) throw notFound('Tailor not found');
  }

  if (tailor) {
    const start = new Date(payload.scheduledAt);
    const end = new Date(start.getTime() + payload.durationMinutes * 60000);
    const overlapping = await Appointment.findOne({
      tailor: tailor._id,
      status: 'scheduled',
      scheduledAt: { $lt: end, $gte: new Date(start.getTime() - 240 * 60000) },
    });
    if (overlapping) {
      const overlapEnd = new Date(overlapping.scheduledAt.getTime() + overlapping.durationMinutes * 60000);
      if (overlapEnd > start) throw conflict('This tailor already has a fitting at that time');
    }
  }

  let orderNumber = '';
  if (payload.tailoringOrderId) {
    const job = await JobCard.findOne({ tailoringOrder: payload.tailoringOrderId });
    orderNumber = job?.orderNumber || '';
  }
  const year = new Date().getFullYear();
  const appointmentNumber = await nextNumber('appointment', `ATL/APT/${year}/`, { width: 4 });
  const appointment = await Appointment.create({
    appointmentNumber,
    customer: customer._id,
    customerName: customer.name,
    tailoringOrder: payload.tailoringOrderId || null,
    orderNumber,
    type: payload.type,
    scheduledAt: payload.scheduledAt,
    durationMinutes: payload.durationMinutes,
    tailor: tailor?._id || null,
    tailorName: tailor?.name || '',
    notes: payload.notes,
    createdBy: req.user._id,
    createdByName: req.user.name,
  });

  if (payload.tailoringOrderId && tailor) {
    await JobCard.updateOne({ tailoringOrder: payload.tailoringOrderId }, { trialDate: payload.scheduledAt });
  }

  await recordAudit(req, {
    action: 'appointment.scheduled',
    entityType: 'Appointment',
    entityId: appointment._id,
    entityLabel: `${customer.name} · ${payload.type}`,
    after: appointment,
  });
  res.status(201).json({ success: true, data: { appointment } });
});

export const updateAppointment = asyncHandler(async (req, res) => {
  const payload = updateSchema.parse(req.body);
  const appointment = await Appointment.findById(req.params.id);
  if (!appointment) throw notFound('Appointment not found');
  if (req.user.role === 'tailor') {
    const tailor = await getTailorForUser(req.user);
    if (!appointment.tailor?.equals(tailor._id)) throw forbidden('This appointment is not assigned to you');
    if (payload.tailorId !== undefined && String(payload.tailorId) !== String(tailor._id)) {
      throw forbidden('You cannot reassign a fitting');
    }
    delete payload.tailorId;
  }
  const before = appointment.toObject();
  Object.entries(payload).forEach(([key, value]) => {
    if (key === 'tailorId') {
      if (!value) {
        appointment.tailor = null;
        appointment.tailorName = '';
      }
    } else if (value !== undefined) {
      appointment[key] = value;
    }
  });
  if (payload.tailorId) {
    const tailor = await Tailor.findById(payload.tailorId);
    if (!tailor) throw notFound('Tailor not found');
    appointment.tailor = tailor._id;
    appointment.tailorName = tailor.name;
  }
  await appointment.save();

  if (payload.fittingNotes && appointment.tailoringOrder) {
    await JobCard.updateOne(
      { tailoringOrder: appointment.tailoringOrder },
      { fittingNotes: payload.fittingNotes, trialDate: appointment.scheduledAt },
    );
  }

  await recordAudit(req, {
    action: 'appointment.updated',
    entityType: 'Appointment',
    entityId: appointment._id,
    entityLabel: appointment.appointmentNumber,
    before,
    after: appointment,
  });
  res.json({ success: true, data: { appointment } });
});
