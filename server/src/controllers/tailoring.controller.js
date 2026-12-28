import { z } from 'zod';
import mongoose from 'mongoose';
import Customer from '../models/Customer.js';
import MeasurementProfile from '../models/MeasurementProfile.js';
import TailoringOrder from '../models/TailoringOrder.js';
import JobCard from '../models/JobCard.js';
import Tailor from '../models/Tailor.js';
import FabricRoll from '../models/FabricRoll.js';
import FabricMovement from '../models/FabricMovement.js';
import Payment from '../models/Payment.js';
import Appointment from '../models/Appointment.js';
import Settings from '../models/Settings.js';
import { asyncHandler } from '../utils/async-handler.js';
import { conflict, notFound } from '../utils/app-error.js';
import { buildMeta, escapeRegex, parsePagination } from '../utils/query.js';
import { validateDiscount } from '../services/pricing.service.js';
import { nextSequence } from '../services/counter.service.js';
import { issueFabric, recordFabricUse, returnIssuedFabric } from '../services/fabric.service.js';
import { recordAudit } from '../services/audit.service.js';
import { withTransaction } from '../utils/transaction.js';
import { financialYearLabel } from '../utils/dateline.js';
import { logNotification, templates } from '../services/notification.service.js';

const measurementsSchema = z.record(z.string(), z.number().min(0).max(500));

const tailorOrderSchema = z.object({
  customerId: z.string().min(1),
  garmentType: z.enum(['Shirt', 'Blazer', 'Trouser']),
  style: z.object({
    name: z.string().trim().min(2, 'Name this commission'),
    description: z.string().default(''),
    collar: z.string().default(''),
    lapel: z.string().default(''),
    monogram: z.string().default(''),
    notes: z.string().default(''),
  }),
  quantity: z.number().int().min(1).max(20).default(1),
  measurementProfileId: z.string().optional().nullable(),
  measurementVersion: z.number().int().min(1).optional().nullable(),
  newMeasurement: z
    .object({
      unit: z.enum(['cm', 'inch']).default('inch'),
      values: measurementsSchema,
      fitPreference: z.string().default('Classic'),
      notes: z.string().default(''),
    })
    .optional()
    .nullable(),
  fabricRollId: z.string().optional().nullable(),
  fabricMeters: z.number().min(0.1).max(100).optional().nullable(),
  tailorId: z.string().optional().nullable(),
  price: z.number().int().min(1, 'Set the tailoring price'),
  discountPercent: z.number().min(0).max(100).default(0),
  advance: z.number().int().min(0).default(0),
  paymentMode: z.enum(['cash', 'upi', 'card', 'bank_transfer']).default('cash'),
  paymentReference: z.string().default(''),
  deliveryDate: z.coerce.date(),
  instructions: z.string().default(''),
  priority: z.enum(['standard', 'priority', 'urgent']).default('standard'),
});

const paymentSchema = z.object({
  amount: z.number().int().min(1, 'Enter the amount collected'),
  method: z.enum(['cash', 'upi', 'card', 'bank_transfer']),
  reference: z.string().default(''),
  notes: z.string().default(''),
});

const scheduleSchema = z.object({
  deliveryDate: z.coerce.date().optional(),
  priority: z.enum(['standard', 'priority', 'urgent']).optional(),
  instructions: z.string().optional(),
});

async function resolveMeasurementVersion({ customerId, garmentType, profileId, version, newMeasurement, req, session }) {
  let profile;
  if (profileId) {
    profile = await MeasurementProfile.findOne({ _id: profileId, customer: customerId, garmentType }).session(session);
    if (!profile) throw conflict('The selected measurement profile does not match this client and garment');
  } else {
    profile = await MeasurementProfile.findOne({ customer: customerId, garmentType }).session(session);
  }

  if (newMeasurement) {
    if (Object.keys(newMeasurement.values).length < 3) throw conflict('Provide at least three measurements');
    if (!profile) {
      const created = await MeasurementProfile.create(
        [
          {
            customer: customerId,
            garmentType,
            currentVersion: 0,
            versions: [],
          },
        ],
        session ? { session } : undefined,
      );
      profile = Array.isArray(created) ? created[0] : created;
    }
    const nextVersion = (profile.currentVersion || 0) + 1;
    profile.versions.push({
      version: nextVersion,
      unit: newMeasurement.unit,
      values: newMeasurement.values,
      fitPreference: newMeasurement.fitPreference,
      notes: newMeasurement.notes,
      recordedAt: new Date(),
      recordedBy: req.user._id,
      recordedByName: req.user.name,
    });
    profile.currentVersion = nextVersion;
    await profile.save({ session });
    return { profile, versionDoc: profile.versions[profile.versions.length - 1] };
  }

  if (!profile || !version) throw conflict('Select an existing measurement version or capture a new one');
  const versionDoc = profile.versions.find((entry) => entry.version === version);
  if (!versionDoc) throw conflict('That measurement version no longer exists');
  return { profile, versionDoc };
}

const measurementSnapshot = (profile, versionDoc) => ({
  garmentType: profile.garmentType,
  version: versionDoc.version,
  unit: versionDoc.unit,
  values: versionDoc.values,
  fitPreference: versionDoc.fitPreference,
  notes: versionDoc.notes,
  recordedAt: versionDoc.recordedAt,
  recordedByName: versionDoc.recordedByName,
});

export const listTailoringOrders = asyncHandler(async (req, res) => {
  const { page, limit, skip } = parsePagination(req.query);
  const filter = {};
  if (req.query.status && req.query.status !== 'all') filter.status = req.query.status;
  if (req.query.due === 'overdue') {
    filter.deliveryDate = { $lt: new Date() };
    filter.status = { $nin: ['delivered', 'cancelled'] };
  }
  if (req.query.due === 'upcoming') {
    const from = new Date();
    const to = new Date();
    to.setDate(to.getDate() + 7);
    filter.deliveryDate = { $gte: from, $lte: to };
    filter.status = { $nin: ['delivered', 'cancelled'] };
  }
  if (req.query.customer) filter.customer = req.query.customer;
  if (req.query.q) {
    const regex = new RegExp(escapeRegex(req.query.q), 'i');
    filter.$or = [
      { orderNumber: regex },
      { 'customerSnapshot.name': regex },
      { 'customerSnapshot.mobile': regex },
      { tailorName: regex },
    ];
  }
  if (req.user.role === 'tailor') {
    const tailor = await Tailor.findOne({ userId: req.user._id });
    const assignedJobOrders = await JobCard.distinct('tailoringOrder', { tailor: tailor?._id });
    filter._id = { $in: assignedJobOrders };
  }

  const [items, total, aggregate] = await Promise.all([
    TailoringOrder.find(filter).sort({ deliveryDate: 1 }).skip(skip).limit(limit).lean(),
    TailoringOrder.countDocuments(filter),
    TailoringOrder.aggregate([
      { $match: filter },
      {
        $group: {
          _id: null,
          value: { $sum: '$total' },
          collected: { $sum: '$paid' },
          outstanding: { $sum: '$balance' },
          active: { $sum: { $cond: [{ $in: ['$status', ['delivered', 'cancelled']] }, 0, 1] } },
          overdue: {
            $sum: {
              $cond: [
                {
                  $and: [
                    { $lt: ['$deliveryDate', new Date()] },
                    { $not: { $in: ['$status', ['delivered', 'cancelled']] } },
                  ],
                },
                1,
                0,
              ],
            },
          },
        },
      },
    ]),
  ]);
  const summary = aggregate[0] || { value: 0, collected: 0, outstanding: 0, active: 0, overdue: 0 };
  res.json({ success: true, data: { items, meta: buildMeta({ page, limit, total }), summary } });
});

export const getTailoringOrder = asyncHandler(async (req, res) => {
  const order = await TailoringOrder.findById(req.params.id);
  if (!order) throw notFound('Tailoring order not found');

  if (req.user.role === 'tailor') {
    const tailor = await Tailor.findOne({ userId: req.user._id });
    const assigned = await JobCard.exists({ tailoringOrder: order._id, tailor: tailor?._id });
    if (!assigned) throw notFound('This order is not assigned to you');
  }

  const [jobCard, payments, fabricMovements, appointments] = await Promise.all([
    JobCard.findOne({ tailoringOrder: order._id }),
    Payment.find({ tailoringOrder: order._id }).sort({ date: -1 }),
    FabricMovement.find({ tailoringOrder: order._id }).sort({ createdAt: -1 }),
    Appointment.find({ tailoringOrder: order._id }).sort({ scheduledAt: 1 }),
  ]);
  res.json({
    success: true,
    data: { order, jobCard, payments, fabricMovements, appointments },
  });
});

export const createTailoringOrder = asyncHandler(async (req, res) => {
  const payload = tailorOrderSchema.parse(req.body);
  const settings = await Settings.getHouse();
  const customer = await Customer.findById(payload.customerId);
  if (!customer) throw notFound('Client not found');
  if (payload.deliveryDate < new Date(new Date().setHours(0, 0, 0, 0))) {
    throw conflict('The delivery date cannot be in the past');
  }
  validateDiscount(req.role, settings, payload.discountPercent);
  if (payload.advance > payload.price) throw conflict('Advance cannot exceed the commission value');
  if ((payload.fabricRollId && !payload.fabricMeters) || (!payload.fabricRollId && payload.fabricMeters)) {
    throw conflict('Select a fabric roll and the metres required together');
  }

  const [tailor, fabricRoll] = await Promise.all([
    payload.tailorId ? Tailor.findById(payload.tailorId) : null,
    payload.fabricRollId ? FabricRoll.findById(payload.fabricRollId) : null,
  ]);
  if (payload.tailorId && (!tailor || !tailor.active)) throw notFound('Selected tailor is not available');
  if (tailor && !tailor.skills.includes(payload.garmentType)) {
    throw conflict(`${tailor.name} is not skilled for ${payload.garmentType.toLowerCase()} commissions`);
  }
  if (payload.fabricRollId && !fabricRoll) throw notFound('Fabric roll not found');
  if (!payload.measurementProfileId && !payload.newMeasurement) {
    throw conflict('Choose a measurement version or capture a new one');
  }

  const discountAmount = Math.round((payload.price * payload.discountPercent) / 100);
  const total = payload.price - discountAmount;
  if (payload.advance > total) throw conflict('Advance cannot exceed the discounted total');

  const fiscal = financialYearLabel();
  const sequence = await nextSequence(`tailoring_order_${fiscal}`, { width: 4 });
  const orderNumber = `ATL/ORD/${fiscal}/${sequence}`;
  const jobNumber = `ATL/JOB/${fiscal}/${sequence}`;

  let order;
  let versionForSnapshot;
  const createdPayments = [];
  await withTransaction(async (session) => {
    const resolved = await resolveMeasurementVersion({
      customerId: customer._id,
      garmentType: payload.garmentType,
      profileId: payload.measurementProfileId,
      version: payload.measurementVersion,
      newMeasurement: payload.newMeasurement,
      req,
      session,
    });
    versionForSnapshot = resolved.versionDoc;

    const customerSnapshotData = {
      code: customer.code,
      name: customer.name,
      mobile: customer.mobile,
      email: customer.email,
      gstin: customer.gstin,
      address: customer.address,
    };

    const [createdOrder] = await TailoringOrder.create(
      [
        {
          orderNumber,
          customer: customer._id,
          customerSnapshot: customerSnapshotData,
          garmentType: payload.garmentType,
          style: payload.style,
          quantity: payload.quantity,
          measurementProfile: resolved.profile._id,
          measurementVersion: resolved.versionDoc.version,
          measurementSnapshot: measurementSnapshot(resolved.profile, resolved.versionDoc),
          fabric: fabricRoll
            ? {
                fabric: fabricRoll.fabric,
                roll: fabricRoll._id,
                name: fabricRoll.fabricSnapshot?.name,
                color: fabricRoll.fabricSnapshot?.color,
                rollNumber: fabricRoll.rollNumber,
                reservedMeters: payload.fabricMeters || 0,
              }
            : {},
          price: payload.price,
          discountPercent: payload.discountPercent,
          discountAmount,
          total,
          advance: payload.advance,
          paid: payload.advance,
          balance: total - payload.advance,
          bookingDate: new Date(),
          deliveryDate: payload.deliveryDate,
          instructions: payload.instructions,
          priority: payload.priority,
          status: 'booked',
          tailorName: tailor?.name || 'Atelier queue',
          createdBy: req.user._id,
          createdByName: req.user.name,
        },
      ],
      session ? { session } : undefined,
    );
    order = createdOrder;

    const [jobCard] = await JobCard.create(
      [
        {
          jobNumber,
          tailoringOrder: order._id,
          orderNumber,
          customerName: customer.name,
          garmentType: payload.garmentType,
          tailor: tailor?._id || null,
          tailorName: tailor?.name || 'Unassigned',
          currentStage: 'booked',
          status: 'active',
          priority: payload.priority,
          dueDate: payload.deliveryDate,
          stages: [
            {
              key: 'booked',
              label: 'Booked',
              enteredAt: new Date(),
              enteredBy: req.user._id,
              enteredByName: req.user.name,
              notes: 'Commission booked at the atelier.',
            },
          ],
          createdBy: req.user._id,
        },
      ],
      session ? { session } : undefined,
    );
    order.jobCard = jobCard._id;
    await order.save({ session });

    if (fabricRoll && payload.fabricMeters > 0) {
      const { reserveFabric } = await import('../services/fabric.service.js');
      await reserveFabric({
        rollId: fabricRoll._id,
        quantity: payload.fabricMeters,
        order,
        req,
        session,
        notes: `Reserved for ${orderNumber}`,
      });
    }

    if (payload.advance > 0) {
      const receiptNumber = await nextSequence(`receipt:${fiscal}`, { width: 5 });
      const [payment] = await Payment.create(
        [
          {
            receiptNumber: `ATL/RCPT/${fiscal}/${receiptNumber}`,
            type: 'tailoring_advance',
            amount: payload.advance,
            method: payload.paymentMode,
            reference: payload.paymentReference,
            customer: customer._id,
            customerName: customer.name,
            tailoringOrder: order._id,
            orderNumber,
            notes: 'Advance collected with bespoke order',
            createdBy: req.user._id,
            createdByName: req.user.name,
          },
        ],
        session ? { session } : undefined,
      );
      createdPayments.push(payment);
    }
  });

  await recordAudit(req, {
    action: 'tailoring_order.created',
    entityType: 'TailoringOrder',
    entityId: order._id,
    entityLabel: orderNumber,
    after: {
      orderNumber,
      customer: customer.name,
      garmentType: order.garmentType,
      total: order.total,
      advance: order.advance,
      measurementVersion: order.measurementVersion,
      fabric: order.fabric,
      deliveryDate: order.deliveryDate,
      tailor: order.tailorName,
    },
  });

  try {
    await logNotification({
      type: 'order_confirmation',
      customer,
      channel: customer.consent?.channels?.[0],
      message: templates.orderConfirmed(order),
      orderReference: orderNumber,
      req,
    });
  } catch (error) {
    console.error('[notification] order confirmation log failed:', error.message);
  }

  res.status(201).json({
    success: true,
    data: { order, jobCard: await JobCard.findOne({ tailoringOrder: order._id }), payments: createdPayments },
  });
});

export const collectTailoringPayment = asyncHandler(async (req, res) => {
  const payload = paymentSchema.parse(req.body);
  const order = await TailoringOrder.findById(req.params.id);
  if (!order) throw notFound('Tailoring order not found');
  if (['cancelled'].includes(order.status)) throw conflict('This order is cancelled');
  if (order.balance <= 0) throw conflict('This commission is already settled');
  if (payload.amount > order.balance) throw conflict(`Collection exceeds the outstanding balance of ₹${(order.balance / 100).toFixed(2)}`);

  const receiptSequence = await nextSequence(`receipt:${financialYearLabel()}`, { width: 5 });
  const method = payload.method;
  const payment = await Payment.create({
    receiptNumber: `ATL/RCPT/${financialYearLabel()}/${receiptSequence}`,
    type: order.paid > 0 ? 'tailoring_balance' : 'tailoring_advance',
    amount: payload.amount,
    method,
    reference: payload.reference,
    customer: order.customer,
    customerName: order.customerSnapshot?.name,
    tailoringOrder: order._id,
    orderNumber: order.orderNumber,
    notes: payload.notes || 'Tailoring collection',
    createdBy: req.user._id,
    createdByName: req.user.name,
  });
  order.paid += payload.amount;
  order.balance = Math.max(0, order.total - order.paid);
  await order.save();

  await recordAudit(req, {
    action: 'tailoring.payment_collected',
    entityType: 'TailoringOrder',
    entityId: order._id,
    entityLabel: order.orderNumber,
    after: { amount: payload.amount, method, remainingBalance: order.balance, receiptNumber: payment.receiptNumber },
  });

  res.status(201).json({ success: true, data: { payment, order } });
});

export const issueTailoringFabric = asyncHandler(async (req, res) => {
  const payload = z
    .object({ quantity: z.number().min(0.1), notes: z.string().default('') })
    .parse(req.body);
  const order = await TailoringOrder.findById(req.params.id);
  if (!order) throw notFound('Tailoring order not found');
  if (!order.fabric?.roll) throw conflict('No fabric is reserved against this order');
  if (payload.quantity > order.fabric.reservedMeters - order.fabric.issuedMeters) {
    throw conflict('Issue quantity exceeds the fabric reserved for this commission');
  }
  const roll = await FabricRoll.findById(order.fabric.roll);
  if (!roll) throw notFound('Fabric roll no longer exists');

  await withTransaction(async (session) => {
    await issueFabric({
      rollId: roll._id,
      quantity: payload.quantity,
      order,
      req,
      session,
      notes: payload.notes || 'Issued to atelier',
    });
    order.fabric.issuedMeters = Number(order.fabric.issuedMeters || 0) + payload.quantity;
    await order.save({ session });
  });

  await recordAudit(req, {
    action: 'fabric.issued_to_order',
    entityType: 'TailoringOrder',
    entityId: order._id,
    entityLabel: order.orderNumber,
    after: { quantity: payload.quantity, rollNumber: roll.rollNumber },
  });
  res.json({ success: true, data: { order, roll: await FabricRoll.findById(roll._id) } });
});

export const returnTailoringFabric = asyncHandler(async (req, res) => {
  const payload = z
    .object({ quantity: z.number().min(0.001), notes: z.string().default('') })
    .parse(req.body);
  const quantity = Math.round(payload.quantity * 1000) / 1000;
  const existing = await TailoringOrder.findById(req.params.id);
  if (!existing) throw notFound('Tailoring order not found');
  if (!existing.fabric?.roll) throw conflict('No fabric is linked to this commission');

  let order = existing;
  let roll = null;
  let usedSession = false;
  let compensation = null;
  try {
    await withTransaction(async (session) => {
      usedSession = Boolean(session);
      order = await TailoringOrder.findById(req.params.id).session(session);
      if (!order) throw notFound('Tailoring order not found');
      const outstanding =
        Number(order.fabric?.issuedMeters || 0) -
        Number(order.fabric?.consumedMeters || 0) -
        Number(order.fabric?.wastageMeters || 0) -
        Number(order.fabric?.returnedMeters || 0);
      if (quantity > outstanding + 0.0005) {
        throw conflict(`Only ${Math.max(0, outstanding).toFixed(3)} issued metre(s) remain returnable`, {
          returnable: Math.max(0, outstanding),
          requested: quantity,
        });
      }

      const result = await returnIssuedFabric({
        rollId: order.fabric.roll,
        quantity,
        order,
        req,
        session,
        notes: payload.notes || `Returned unused fabric from ${order.orderNumber}`,
      });
      roll = result.roll;
      compensation = {
        rollId: order.fabric.roll,
        movementId: result.movement?._id,
        previousStatus: result.previousStatus,
      };

      order.fabric.returnedMeters = Number(order.fabric.returnedMeters || 0) + quantity;
      await order.save({ session });
      compensation.orderSaved = true;
    });
  } catch (error) {
    // Standalone development fallback only: undo partial writes.
    if (!usedSession && compensation) {
      const update = { $inc: { availableQty: -quantity, returnedQty: -quantity } };
      if (compensation.previousStatus === 'exhausted') update.$set = { status: 'exhausted' };
      await FabricRoll.updateOne({ _id: compensation.rollId }, update).catch(() => {});
      if (compensation.movementId) {
        await FabricMovement.deleteOne({ _id: compensation.movementId }).catch(() => {});
      }
      if (compensation.orderSaved) {
        await TailoringOrder.updateOne(
          { _id: req.params.id },
          { $inc: { 'fabric.returnedMeters': -quantity } },
        ).catch(() => {});
      }
    }
    throw error;
  }

  await recordAudit(req, {
    action: 'fabric.returned_to_stock',
    entityType: 'TailoringOrder',
    entityId: order._id,
    entityLabel: order.orderNumber,
    after: {
      quantity,
      rollNumber: roll?.rollNumber,
      issuedMeters: order.fabric?.issuedMeters,
      consumedMeters: order.fabric?.consumedMeters,
      wastageMeters: order.fabric?.wastageMeters,
      returnedMeters: order.fabric?.returnedMeters,
      availableQty: roll?.availableQty,
      returnedQty: roll?.returnedQty,
    },
  });

  res.json({ success: true, data: { order, roll } });
});

export const recordTailoringFabricUse = asyncHandler(async (req, res) => {
  const payload = z
    .object({
      type: z.enum(['consumption', 'wastage']),
      quantity: z.number().min(0.001),
      notes: z.string().default(''),
    })
    .parse(req.body);
  const order = await TailoringOrder.findById(req.params.id);
  if (!order) throw notFound('Tailoring order not found');
  if (!order.fabric?.roll) throw conflict('No fabric is linked to this commission');

  const roll = await recordFabricUse({
    rollId: order.fabric.roll,
    type: payload.type,
    quantity: payload.quantity,
    order,
    req,
    notes: payload.notes,
  });
  if (payload.type === 'consumption') order.fabric.consumedMeters = Number(order.fabric.consumedMeters || 0) + payload.quantity;
  else order.fabric.wastageMeters = Number(order.fabric.wastageMeters || 0) + payload.quantity;
  await order.save();

  await recordAudit(req, {
    action: `fabric.${payload.type}_recorded`,
    entityType: 'TailoringOrder',
    entityId: order._id,
    entityLabel: order.orderNumber,
    after: { type: payload.type, quantity: payload.quantity, rollNumber: roll.rollNumber },
  });
  res.json({ success: true, data: { order, roll } });
});

export const rescheduleOrder = asyncHandler(async (req, res) => {
  const payload = scheduleSchema.parse(req.body);
  const order = await TailoringOrder.findById(req.params.id);
  if (!order) throw notFound('Tailoring order not found');
  if (['delivered', 'cancelled'].includes(order.status)) throw conflict('This order can no longer be rescheduled');
  if (payload.deliveryDate) {
    if (payload.deliveryDate < new Date(new Date().setHours(0, 0, 0, 0))) {
      throw conflict('The delivery date cannot be in the past');
    }
    order.deliveryDate = payload.deliveryDate;
    await JobCard.updateOne({ tailoringOrder: order._id }, { dueDate: payload.deliveryDate });
  }
  if (payload.priority) {
    order.priority = payload.priority;
    await JobCard.updateOne({ tailoringOrder: order._id }, { priority: payload.priority });
  }
  if (payload.instructions !== undefined) order.instructions = payload.instructions;
  await order.save();
  await recordAudit(req, {
    action: 'tailoring_order.rescheduled',
    entityType: 'TailoringOrder',
    entityId: order._id,
    entityLabel: order.orderNumber,
    after: payload,
  });
  res.json({ success: true, data: { order } });
});

export const getMeasurementOptions = asyncHandler(async (req, res) => {
  const customer = await Customer.findById(req.params.customerId);
  if (!customer) throw notFound('Client not found');
  const profiles = await MeasurementProfile.find({ customer: customer._id });
  res.json({ success: true, data: { profiles } });
});
