import { z } from 'zod';
import mongoose from 'mongoose';
import Fabric from '../models/Fabric.js';
import FabricRoll from '../models/FabricRoll.js';
import FabricMovement from '../models/FabricMovement.js';
import TailoringOrder from '../models/TailoringOrder.js';
import { asyncHandler } from '../utils/async-handler.js';
import { conflict, notFound } from '../utils/app-error.js';
import { buildMeta, escapeRegex, parsePagination } from '../utils/query.js';
import { nextSequence } from '../services/counter.service.js';
import { registerFabricRoll, recordFabricUse } from '../services/fabric.service.js';
import { recordAudit } from '../services/audit.service.js';
import { withTransaction } from '../utils/transaction.js';

const fabricSchema = z.object({
  name: z.string().trim().min(2, 'Fabric name is required'),
  code: z.string().trim().optional(),
  composition: z.string().default(''),
  color: z.string().trim().min(1, 'Colour is required'),
  colorHex: z.string().default('#2d302b'),
  fabricType: z.string().default('Wool'),
  widthCm: z.number().min(30).max(400).default(150),
  unit: z.string().default('metre'),
  hsn: z.string().default(''),
  gstRate: z.number().min(0).max(100).default(5),
  supplierId: z.string().optional().nullable(),
  costPerMetre: z.number().int().min(0).default(0),
  sellingPricePerMetre: z.number().int().min(0).default(0),
  reorderLevel: z.number().min(0).default(10),
  pattern: z.enum(['solid', 'stripe', 'check', 'herringbone', 'texture']).default('solid'),
  notes: z.string().default(''),
  active: z.boolean().default(true),
});

const rollSchema = z.object({
  rollNumber: z.string().trim().min(2, 'Roll number is required'),
  lotNumber: z.string().trim().min(1, 'Lot number is required'),
  quantity: z.number().min(0.1, 'Enter metres received'),
  costPerMetre: z.number().int().min(0).optional(),
  supplierId: z.string().optional().nullable(),
  receivedAt: z.coerce.date().optional(),
  notes: z.string().default(''),
});

const useSchema = z.object({
  type: z.enum(['consumption', 'wastage']),
  quantity: z.number().min(0.001),
  orderId: z.string().optional().nullable(),
  notes: z.string().default(''),
});

export const listFabrics = asyncHandler(async (req, res) => {
  const { page, limit, skip } = parsePagination(req.query);
  const filter = {};
  if (req.query.active !== 'all') filter.active = req.query.active !== 'false';
  if (req.query.fabricType) filter.fabricType = req.query.fabricType;
  if (req.query.q) {
    const regex = new RegExp(escapeRegex(req.query.q), 'i');
    filter.$or = [{ name: regex }, { code: regex }, { color: regex }, { composition: regex }];
  }
  const [items, total, rollStats, summary] = await Promise.all([
    Fabric.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
    Fabric.countDocuments(filter),
    FabricRoll.aggregate([
      { $group: {
        _id: '$fabric',
        availableQty: { $sum: '$availableQty' },
        reservedQty: { $sum: '$reservedQty' },
        issuedQty: { $sum: '$issuedQty' },
        consumedQty: { $sum: '$consumedQty' },
        wastageQty: { $sum: '$wastageQty' },
        returnedQty: { $sum: '$returnedQty' },
        rollCount: { $sum: 1 },
        stockValue: { $sum: { $multiply: ['$availableQty', '$costPerMetre'] } },
      } },
    ]),
    FabricRoll.aggregate([
      {
        $group: {
          _id: null,
          availableQty: { $sum: '$availableQty' },
          reservedQty: { $sum: '$reservedQty' },
          issuedQty: { $sum: '$issuedQty' },
          consumedQty: { $sum: '$consumedQty' },
          wastageQty: { $sum: '$wastageQty' },
          returnedQty: { $sum: '$returnedQty' },
          rollCount: { $sum: 1 },
          stockValue: { $sum: { $multiply: ['$availableQty', '$costPerMetre'] } },
        },
      },
      { $project: { _id: 0 } },
    ]),
  ]);
  const stats = new Map(rollStats.map((row) => [String(row._id), row]));
  const enriched = items.map((fabric) => {
    const item = stats.get(String(fabric._id)) || {};
    return {
      ...fabric,
      availableQty: item.availableQty || 0,
      reservedQty: item.reservedQty || 0,
      issuedQty: item.issuedQty || 0,
      consumedQty: item.consumedQty || 0,
      wastageQty: item.wastageQty || 0,
      returnedQty: item.returnedQty || 0,
      rollCount: item.rollCount || 0,
      stockValue: item.stockValue || 0,
      low: (item.availableQty || 0) <= fabric.reorderLevel,
    };
  });
  res.json({
    success: true,
    data: {
      items: enriched,
      meta: buildMeta({ page, limit, total }),
      summary: summary[0] || {
        availableQty: 0,
        reservedQty: 0,
        issuedQty: 0,
        consumedQty: 0,
        wastageQty: 0,
        returnedQty: 0,
        rollCount: 0,
        stockValue: 0,
      },
    },
  });
});

export const getFabric = asyncHandler(async (req, res) => {
  const fabric = await Fabric.findById(req.params.id);
  if (!fabric) throw notFound('Fabric not found');
  const [rolls, movements] = await Promise.all([
    FabricRoll.find({ fabric: fabric._id }).sort({ receivedAt: -1 }),
    FabricMovement.find({ fabric: fabric._id }).sort({ createdAt: -1 }).limit(30),
  ]);
  res.json({ success: true, data: { fabric, rolls, movements } });
});

export const createFabric = asyncHandler(async (req, res) => {
  const payload = fabricSchema.parse(req.body);
  let code = payload.code?.toUpperCase();
  if (!code) {
    const seq = await nextSequence('fabric', { width: 3 });
    code = `FAB-${seq}`;
  }
  const fabric = await Fabric.create({
    ...payload,
    code,
    supplier: payload.supplierId || null,
  });
  await recordAudit(req, {
    action: 'fabric.created',
    entityType: 'Fabric',
    entityId: fabric._id,
    entityLabel: `${fabric.name} (${fabric.code})`,
    after: fabric,
  });
  res.status(201).json({ success: true, data: { fabric } });
});

export const updateFabric = asyncHandler(async (req, res) => {
  const payload = fabricSchema.partial().parse(req.body);
  const fabric = await Fabric.findById(req.params.id);
  if (!fabric) throw notFound('Fabric not found');
  const before = fabric.toObject();
  Object.entries(payload).forEach(([key, value]) => {
    if (key === 'supplierId') fabric.supplier = value || null;
    else if (value !== undefined) fabric[key] = value;
  });
  await fabric.save();
  await recordAudit(req, {
    action: 'fabric.updated',
    entityType: 'Fabric',
    entityId: fabric._id,
    entityLabel: fabric.name,
    before,
    after: fabric,
  });
  res.json({ success: true, data: { fabric } });
});

export const createFabricRoll = asyncHandler(async (req, res) => {
  const payload = rollSchema.parse(req.body);
  const fabric = await Fabric.findById(req.params.id);
  if (!fabric) throw notFound('Fabric not found');
  let supplierName = fabric.supplierName || '';
  if (payload.supplierId) {
    const Supplier = mongoose.model('Supplier');
    const supplier = await Supplier.findById(payload.supplierId);
    if (!supplier) throw notFound('Supplier not found');
    supplierName = supplier.name;
  }
  const roll = await withTransaction(async (session) =>
    registerFabricRoll({
      payload: {
        fabricId: fabric._id,
        rollNumber: payload.rollNumber,
        lotNumber: payload.lotNumber,
        quantity: payload.quantity,
        costPerMetre: payload.costPerMetre ?? fabric.costPerMetre,
        supplier: payload.supplierId || fabric.supplier,
        supplierName,
        receivedAt: payload.receivedAt,
        notes: payload.notes,
      },
      req,
      session,
    }),
  );
  await recordAudit(req, {
    action: 'fabric.roll_received',
    entityType: 'FabricRoll',
    entityId: roll._id,
    entityLabel: roll.rollNumber,
    after: { rollNumber: roll.rollNumber, fabric: fabric.name, purchasedQty: roll.purchasedQty },
  });
  res.status(201).json({ success: true, data: { roll } });
});

export const listFabricMovements = asyncHandler(async (req, res) => {
  const { page, limit, skip } = parsePagination(req.query);
  const filter = {};
  if (req.query.type) filter.type = req.query.type;
  if (req.query.rollId) filter.roll = req.query.rollId;
  if (req.query.fabricId) filter.fabric = req.query.fabricId;
  if (req.query.q) {
    const regex = new RegExp(escapeRegex(req.query.q), 'i');
    filter.$or = [{ fabricName: regex }, { rollNumber: regex }, { orderNumber: regex }];
  }
  const [items, total] = await Promise.all([
    FabricMovement.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
    FabricMovement.countDocuments(filter),
  ]);
  res.json({ success: true, data: { items, meta: buildMeta({ page, limit, total }) } });
});

export const recordRollUse = asyncHandler(async (req, res) => {
  const payload = useSchema.parse(req.body);
  const roll = await FabricRoll.findById(req.params.id);
  if (!roll) throw notFound('Fabric roll not found');
  let order = null;
  if (payload.orderId) {
    order = await TailoringOrder.findById(payload.orderId);
    if (!order) throw notFound('Tailoring order not found');
    if (String(order.fabric?.roll) !== String(roll._id)) {
      throw conflict('This order is not linked to the selected fabric roll');
    }
  }

  let updatedRoll;
  await withTransaction(async (session) => {
    updatedRoll = await recordFabricUse({
      rollId: roll._id,
      type: payload.type,
      quantity: payload.quantity,
      order,
      req,
      session,
      notes: payload.notes,
    });
    if (order) {
      if (payload.type === 'consumption') {
        order.fabric.consumedMeters = Number(order.fabric.consumedMeters || 0) + payload.quantity;
      } else {
        order.fabric.wastageMeters = Number(order.fabric.wastageMeters || 0) + payload.quantity;
      }
      await order.save({ session });
    }
  });

  await recordAudit(req, {
    action: `fabric.${payload.type}_recorded`,
    entityType: 'FabricRoll',
    entityId: roll._id,
    entityLabel: roll.rollNumber,
    after: { type: payload.type, quantity: payload.quantity, order: order?.orderNumber || null },
  });
  res.status(201).json({ success: true, data: { roll: updatedRoll } });
});
