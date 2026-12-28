import { z } from 'zod';
import JobCard from '../models/JobCard.js';
import TailoringOrder from '../models/TailoringOrder.js';
import Tailor from '../models/Tailor.js';
import Payment from '../models/Payment.js';
import FabricMovement from '../models/FabricMovement.js';
import Appointment from '../models/Appointment.js';
import FabricRoll from '../models/FabricRoll.js';
import { asyncHandler } from '../utils/async-handler.js';
import { conflict, forbidden, notFound } from '../utils/app-error.js';
import { getStage, isForwardTransition, stageIndex, stageLabel } from '../utils/stage.js';
import { issueFabric, releaseFabric } from '../services/fabric.service.js';
import { withTransaction } from '../utils/transaction.js';
import { recordAudit } from '../services/audit.service.js';
import { logNotification, templates } from '../services/notification.service.js';
import { escapeRegex } from '../utils/query.js';

const stageSchema = z.object({
  stage: z.enum([
    'booked',
    'fabric_issued',
    'cutting',
    'stitching',
    'trial',
    'alteration',
    'quality_check',
    'ready',
    'delivered',
    'cancelled',
  ]),
  notes: z.string().default(''),
  trialDate: z.coerce.date().optional().nullable(),
  qualityNotes: z.string().optional().default(''),
});

const assignSchema = z.object({
  tailorId: z.string().min(1),
});

async function assertTailorScope(req, jobCard) {
  if (req.user.role !== 'tailor') return;
  const tailor = await Tailor.findOne({ userId: req.user._id });
  if (!tailor) throw forbidden('No tailor profile is linked to this account');
  if (!jobCard.tailor?.equals(tailor._id)) throw forbidden('You can only update work assigned to you');
}

export const getProductionBoard = asyncHandler(async (req, res) => {
  const filter = { status: 'active' };
  if (req.query.q) {
    const regex = new RegExp(escapeRegex(req.query.q), 'i');
    filter.$or = [
      { jobNumber: regex },
      { orderNumber: regex },
      { customerName: regex },
      { tailorName: regex },
      { garmentType: regex },
    ];
  }
  if (req.user.role === 'tailor') {
    const tailor = await Tailor.findOne({ userId: req.user._id });
    if (!tailor) throw forbidden('No tailor profile is linked to this account');
    filter.tailor = tailor._id;
  } else if (req.query.tailorId) {
    filter.tailor = req.query.tailorId;
  }

  const [jobs, tailors, paymentsAgg] = await Promise.all([
    JobCard.find(filter)
      .sort({ priority: -1, dueDate: 1 })
      .populate({
        path: 'tailoringOrder',
        select:
          'orderNumber garmentType style measurementVersion fabric customerSnapshot priority deliveryDate status balance total paid',
      })
      .lean(),
    Tailor.find({ active: true }).sort({ name: 1 }).lean(),
    Payment.aggregate([
      { $match: { tailoringOrder: { $ne: null } } },
      { $group: { _id: '$tailoringOrder', collected: { $sum: '$amount' } } },
    ]),
  ]);
  const collectedMap = new Map(paymentsAgg.map((row) => [String(row._id), row.collected]));
  const now = new Date();
  const enriched = jobs.map((job) => {
    const dueDate = new Date(job.dueDate);
    const daysToDue = Math.ceil((dueDate - now) / (1000 * 60 * 60 * 24));
    return {
      ...job,
      daysToDue,
      overdue: daysToDue < 0,
      collected: collectedMap.get(String(job.tailoringOrder?._id)) || 0,
    };
  });

  res.json({ success: true, data: { jobs: enriched, tailors } });
});

export const getJobCard = asyncHandler(async (req, res) => {
  const jobCard = await JobCard.findById(req.params.id);
  if (!jobCard) throw notFound('Job card not found');
  await assertTailorScope(req, jobCard);
  const [order, payments, fabricMovements, appointments] = await Promise.all([
    TailoringOrder.findById(jobCard.tailoringOrder),
    Payment.find({ tailoringOrder: jobCard.tailoringOrder }).sort({ date: -1 }),
    FabricMovement.find({ tailoringOrder: jobCard.tailoringOrder }).sort({ createdAt: -1 }),
    Appointment.find({ tailoringOrder: jobCard.tailoringOrder }).sort({ scheduledAt: 1 }),
  ]);
  if (!order) throw notFound('Tailoring order not found');
  res.json({ success: true, data: { jobCard, order, payments, fabricMovements, appointments } });
});

export const updateProductionStage = asyncHandler(async (req, res) => {
  const payload = stageSchema.parse(req.body);
  const jobCard = await JobCard.findById(req.params.id);
  if (!jobCard) throw notFound('Job card not found');
  await assertTailorScope(req, jobCard);
  if (jobCard.status === 'completed') throw conflict('This job card is already complete');
  if (jobCard.currentStage === payload.stage) throw conflict(`This commission is already at ${stageLabel(payload.stage)}`);

  const order = await TailoringOrder.findById(jobCard.tailoringOrder);
  if (!order) throw notFound('Tailoring order not found');
  if (order.status === 'delivered') throw conflict('This order has already been delivered');
  if (!isForwardTransition(jobCard.currentStage, payload.stage)) {
    throw conflict(`A move from ${stageLabel(jobCard.currentStage)} to ${stageLabel(payload.stage)} is not permitted`);
  }
  if (payload.stage === 'delivered' && order.balance > 0) {
    throw conflict(`Collect the remaining ₹${(order.balance / 100).toFixed(2)} before marking this commission delivered`);
  }
  if (req.user.role === 'tailor' && payload.stage === 'cancelled') {
    throw forbidden('Only a manager or owner can cancel a commission');
  }

  const movingBackwards = stageIndex(payload.stage) < stageIndex(jobCard.currentStage);
  const isRework = movingBackwards || payload.stage === 'alteration';
  if (isRework && payload.notes.trim().length < 4) {
    throw conflict('Record a clear alteration or rework note before moving this commission');
  }

  let rollAfter = null;
  await withTransaction(async (session) => {
    if (payload.stage === 'fabric_issued' && order.fabric?.roll) {
      const remaining = Number(order.fabric.reservedMeters || 0) - Number(order.fabric.issuedMeters || 0);
      if (remaining > 0) {
        if (!req.permissions.includes('fabrics.manage')) {
          throw conflict('Materials must be issued by inventory before production can begin');
        }
        await issueFabric({
          rollId: order.fabric.roll,
          quantity: remaining,
          order,
          req,
          session,
          notes: 'Issued on production stage update',
        });
        order.fabric.issuedMeters = Number(order.fabric.issuedMeters || 0) + remaining;
      }
    }

    if (payload.stage === 'cancelled') {
      if (order.fabric?.roll) {
        const releasable = Math.max(0, Number(order.fabric.reservedMeters || 0) - Number(order.fabric.issuedMeters || 0));
        if (releasable > 0) {
          await releaseFabric({
            rollId: order.fabric.roll,
            quantity: releasable,
            order,
            req,
            session,
            notes: 'Order cancelled — unused reservation released',
          });
          order.fabric.reservedMeters = Number(order.fabric.issuedMeters || 0);
        }
        rollAfter = await FabricRoll.findById(order.fabric.roll).session(session);
      }
      order.status = 'cancelled';
      order.cancelledAt = new Date();
      order.cancellationReason = payload.notes;
      jobCard.status = 'cancelled';
    } else if (payload.stage === 'delivered') {
      order.status = 'delivered';
      order.deliveredAt = new Date();
      jobCard.status = 'completed';
    } else {
      order.status = payload.stage;
    }

    if (payload.trialDate) {
      order.deliveryDate = order.deliveryDate;
      jobCard.trialDate = payload.trialDate;
    }
    if (payload.qualityNotes) jobCard.qualityNotes = payload.qualityNotes;
    if (payload.notes && payload.stage === 'trial') jobCard.fittingNotes = payload.notes;

    jobCard.currentStage = payload.stage;
    jobCard.stages.push({
      key: payload.stage,
      label: getStage(payload.stage)?.label || payload.stage,
      enteredAt: new Date(),
      enteredBy: req.user._id,
      enteredByName: req.user.name,
      notes: payload.notes,
      rework: isRework,
    });
    await jobCard.save({ session });
    await order.save({ session });
  });

  await recordAudit(req, {
    action: 'production.stage_updated',
    entityType: 'JobCard',
    entityId: jobCard._id,
    entityLabel: jobCard.jobNumber,
    after: {
      from: stageLabel(jobCard.stages[jobCard.stages.length - 2]?.key || 'booked'),
      to: payload.stage,
      notes: payload.notes,
      rework: isRework,
      orderNumber: order.orderNumber,
      fabricReleased: payload.stage === 'cancelled' ? true : undefined,
    },
  });

  if (['ready', 'delivered'].includes(payload.stage)) {
    try {
      await logNotification({
        type: payload.stage === 'ready' ? 'ready_for_delivery' : 'production_update',
        customer: {
          _id: order.customer,
          name: order.customerSnapshot?.name,
          mobile: order.customerSnapshot?.mobile,
          email: order.customerSnapshot?.email,
        },
        channel: 'whatsapp',
        message:
          payload.stage === 'ready'
            ? templates.readyForDelivery(order)
            : `Dear ${order.customerSnapshot?.name}, your commission ${order.orderNumber} has been delivered. We hope it serves you beautifully.`,
        orderReference: order.orderNumber,
        req,
      });
    } catch (error) {
      console.error('[notification] stage notification failed:', error.message);
    }
  }

  res.json({
    success: true,
    data: {
      jobCard,
      order,
      ...(rollAfter ? { fabricRoll: rollAfter } : {}),
    },
  });
});

export const assignTailor = asyncHandler(async (req, res) => {
  const payload = assignSchema.parse(req.body);
  const [jobCard, tailor] = await Promise.all([JobCard.findById(req.params.id), Tailor.findById(payload.tailorId)]);
  if (!jobCard) throw notFound('Job card not found');
  if (!tailor || !tailor.active) throw notFound('Tailor not found');
  if (!tailor.skills.includes(jobCard.garmentType)) {
    throw conflict(`${tailor.name} is not skilled for ${jobCard.garmentType.toLowerCase()} work`);
  }
  const activeJobs = await JobCard.countDocuments({ tailor: tailor._id, status: 'active', _id: { $ne: jobCard._id } });
  if (activeJobs >= tailor.capacity) {
    throw conflict(`${tailor.name} is at capacity with ${activeJobs} active job cards`);
  }

  const before = { tailor: jobCard.tailorName };
  jobCard.tailor = tailor._id;
  jobCard.tailorName = tailor.name;
  await jobCard.save();
  await TailoringOrder.updateOne({ _id: jobCard.tailoringOrder }, { tailorName: tailor.name });

  await recordAudit(req, {
    action: 'production.tailor_assigned',
    entityType: 'JobCard',
    entityId: jobCard._id,
    entityLabel: jobCard.jobNumber,
    before,
    after: { tailor: tailor.name },
  });
  res.json({ success: true, data: { jobCard } });
});
