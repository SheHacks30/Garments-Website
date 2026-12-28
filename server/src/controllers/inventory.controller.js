import { z } from 'zod';
import Product from '../models/Product.js';
import InventoryMovement from '../models/InventoryMovement.js';
import InventoryAdjustment from '../models/InventoryAdjustment.js';
import { asyncHandler } from '../utils/async-handler.js';
import { conflict, notFound } from '../utils/app-error.js';
import { buildMeta, escapeRegex, parsePagination } from '../utils/query.js';
import { adjustVariantStock } from '../services/stock.service.js';
import { nextNumber } from '../services/counter.service.js';
import { recordAudit } from '../services/audit.service.js';
import { financialYearLabel } from '../utils/dateline.js';

const adjustmentSchema = z.object({
  productId: z.string().min(1),
  variantId: z.string().min(1),
  type: z.enum(['increase', 'decrease', 'damage']),
  quantity: z.number().int().min(1, 'Quantity must be at least one'),
  reason: z.string().trim().min(4, 'Give a clear reason for the adjustment'),
});

const decisionSchema = z.object({
  decision: z.enum(['approved', 'rejected']),
  note: z.string().trim().default(''),
});

export const getInventory = asyncHandler(async (req, res) => {
  const { page, limit, skip } = parsePagination(req.query);
  const match = { active: true };
  if (req.query.q) {
    const regex = new RegExp(escapeRegex(req.query.q), 'i');
    match.$or = [{ name: regex }, { code: regex }, { category: regex }, { 'variants.sku': regex }];
  }
  if (req.query.category) match.category = req.query.category;
  if (req.query.type) match.productType = req.query.type;

  const preMatch = [];
  if (req.query.stockStatus === 'low') {
    preMatch.push({ $match: { lowStock: true, 'variant.stock': { $gt: 0 } } });
  } else if (req.query.stockStatus === 'out') {
    preMatch.push({ $match: { 'variant.stock': { $lte: 0 } } });
  } else if (req.query.stockStatus === 'healthy') {
    preMatch.push({ $match: { lowStock: false, 'variant.stock': { $gt: 0 } } });
  }

  const pipeline = [
    { $match: match },
    { $unwind: '$variants' },
    {
      $addFields: {
        variant: '$variants',
        lowStock: { $lte: ['$variants.stock', '$variants.reorderLevel'] },
        stockValue: { $multiply: ['$variants.stock', '$variants.purchasePrice'] },
        retailValue: { $multiply: ['$variants.stock', '$variants.sellingPrice'] },
      },
    },
    ...preMatch,
    { $sort: { lowStock: -1, name: 1, 'variant.size': 1 } },
    {
      $facet: {
        items: [
          { $skip: skip },
          { $limit: limit },
          {
            $project: {
              variants: 0,
              __v: 0,
            },
          },
        ],
        total: [{ $count: 'count' }],
      },
    },
  ];

  const [result, allStats] = await Promise.all([
    Product.aggregate(pipeline),
    Product.aggregate([
      { $match: { active: true } },
      { $unwind: '$variants' },
      {
        $group: {
          _id: null,
          skus: { $sum: 1 },
          units: { $sum: '$variants.stock' },
          stockValue: { $sum: { $multiply: ['$variants.stock', '$variants.purchasePrice'] } },
          retailValue: { $sum: { $multiply: ['$variants.stock', '$variants.sellingPrice'] } },
          lowStock: {
            $sum: {
              $cond: [
                {
                  $and: [
                    { $lte: ['$variants.stock', '$variants.reorderLevel'] },
                    { $gt: ['$variants.stock', 0] },
                  ],
                },
                1,
                0,
              ],
            },
          },
          outOfStock: { $sum: { $cond: [{ $lte: ['$variants.stock', 0] }, 1, 0] } },
          categories: { $addToSet: '$category' },
        },
      },
      { $project: { _id: 0 } },
    ]),
  ]);

  const total = result[0]?.total?.[0]?.count || 0;
  const summary = allStats[0] || {
    skus: 0,
    units: 0,
    stockValue: 0,
    retailValue: 0,
    lowStock: 0,
    outOfStock: 0,
    categories: [],
  };
  summary.categories = summary.categories?.length || 0;

  res.json({
    success: true,
    data: { items: result[0]?.items || [], meta: buildMeta({ page, limit, total }), summary },
  });
});

export const getMovements = asyncHandler(async (req, res) => {
  const { page, limit, skip } = parsePagination(req.query);
  const filter = {};
  if (req.query.type) filter.type = req.query.type;
  if (req.query.productId) filter.product = req.query.productId;
  if (req.query.variantId) filter.variantId = req.query.variantId;
  if (req.query.q) {
    const regex = new RegExp(escapeRegex(req.query.q), 'i');
    filter.$or = [{ sku: regex }, { productName: regex }, { referenceNumber: regex }];
  }
  const [items, total] = await Promise.all([
    InventoryMovement.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
    InventoryMovement.countDocuments(filter),
  ]);
  res.json({ success: true, data: { items, meta: buildMeta({ page, limit, total }) } });
});

export const requestAdjustment = asyncHandler(async (req, res) => {
  const payload = adjustmentSchema.parse(req.body);
  const product = await Product.findById(payload.productId);
  if (!product) throw notFound('Product not found');
  const variant = product.variants.id(payload.variantId);
  if (!variant) throw notFound('Variant not found');

  const canApprove = req.permissions.includes('inventory.approve');
  const adjustmentNumber = await nextNumber(
    `inventory_adjustment_${financialYearLabel()}`,
    'ADJ/2026/',
    { width: 4 },
  );
  const decrease = payload.quantity * -1;
  const stockAfterDelta = payload.type === 'increase' ? payload.quantity : decrease;
  if (variant.stock + stockAfterDelta < 0) {
    throw conflict(`This adjustment would take ${variant.sku} negative. Current stock: ${variant.stock}.`, {
      available: variant.stock,
    });
  }

  const adjustment = await InventoryAdjustment.create({
    adjustmentNumber,
    product: product._id,
    variantId: variant._id,
    sku: variant.sku,
    productName: product.name,
    variantLabel: `${variant.size} / ${variant.color}`,
    type: payload.type,
    quantity: payload.quantity,
    reason: payload.reason,
    status: canApprove ? 'approved' : 'pending',
    stockBefore: variant.stock,
    stockAfter: canApprove ? variant.stock + stockAfterDelta : null,
    requestedBy: req.user._id,
    requestedByName: req.user.name,
    ...(canApprove
      ? { decidedBy: req.user._id, decidedByName: req.user.name, decidedAt: new Date() }
      : {}),
  });

  if (canApprove) {
    const movementType =
      payload.type === 'increase'
        ? 'adjustment_increase'
        : payload.type === 'damage'
          ? 'damage'
          : 'adjustment_decrease';
    const result = await adjustVariantStock({
      productId: product._id,
      variantId: variant._id,
      delta: stockAfterDelta,
      type: movementType,
      req,
      referenceType: 'InventoryAdjustment',
      referenceId: adjustment._id,
      referenceNumber: adjustmentNumber,
      note: payload.reason,
    });
    adjustment.stockAfter = result.variant.stock;
    await adjustment.save();
  }

  await recordAudit(req, {
    action: canApprove ? 'inventory.adjustment_posted' : 'inventory.adjustment_requested',
    entityType: 'InventoryAdjustment',
    entityId: adjustment._id,
    entityLabel: adjustmentNumber,
    metadata: { type: payload.type, quantity: payload.quantity, sku: variant.sku, reason: payload.reason },
  });

  res.status(201).json({
    success: true,
    message: canApprove
      ? 'Stock adjustment posted to the ledger.'
      : 'Adjustment submitted for owner or manager approval.',
    data: { adjustment },
  });
});

export const listAdjustments = asyncHandler(async (req, res) => {
  const { page, limit, skip } = parsePagination(req.query);
  const filter = {};
  if (req.query.status && req.query.status !== 'all') filter.status = req.query.status;
  const [items, total] = await Promise.all([
    InventoryAdjustment.find(filter)
      .populate('product', 'name code')
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit),
    InventoryAdjustment.countDocuments(filter),
  ]);
  res.json({ success: true, data: { items, meta: buildMeta({ page, limit, total }) } });
});

export const decideAdjustment = asyncHandler(async (req, res) => {
  const payload = decisionSchema.parse(req.body);
  const adjustment = await InventoryAdjustment.findById(req.params.id);
  if (!adjustment) throw notFound('Adjustment not found');
  if (adjustment.status !== 'pending') throw conflict('This adjustment has already been decided');
  if (adjustment.requestedBy.equals(req.user._id)) {
    throw conflict('A stock adjustment cannot be approved by the person who requested it');
  }

  if (payload.decision === 'rejected') {
    adjustment.status = 'rejected';
    adjustment.decisionNote = payload.note;
    adjustment.decidedBy = req.user._id;
    adjustment.decidedByName = req.user.name;
    adjustment.decidedAt = new Date();
    await adjustment.save();
    await recordAudit(req, {
      action: 'inventory.adjustment_rejected',
      entityType: 'InventoryAdjustment',
      entityId: adjustment._id,
      entityLabel: adjustment.adjustmentNumber,
      metadata: { note: payload.note },
    });
    res.json({ success: true, message: 'Adjustment rejected.', data: { adjustment } });
    return;
  }

  const delta = adjustment.type === 'increase' ? adjustment.quantity : -adjustment.quantity;
  const movementType =
    adjustment.type === 'increase'
      ? 'adjustment_increase'
      : adjustment.type === 'damage'
        ? 'damage'
        : 'adjustment_decrease';
  const result = await adjustVariantStock({
    productId: adjustment.product,
    variantId: adjustment.variantId,
    delta,
    type: movementType,
    req,
    referenceType: 'InventoryAdjustment',
    referenceId: adjustment._id,
    referenceNumber: adjustment.adjustmentNumber,
    note: adjustment.reason,
  });

  adjustment.status = 'approved';
  adjustment.stockAfter = result.variant.stock;
  adjustment.decisionNote = payload.note;
  adjustment.decidedBy = req.user._id;
  adjustment.decidedByName = req.user.name;
  adjustment.decidedAt = new Date();
  await adjustment.save();

  await recordAudit(req, {
    action: 'inventory.adjustment_approved',
    entityType: 'InventoryAdjustment',
    entityId: adjustment._id,
    entityLabel: adjustment.adjustmentNumber,
    metadata: { type: adjustment.type, quantity: adjustment.quantity, note: payload.note },
  });
  res.json({ success: true, message: 'Adjustment approved and stock ledger updated.', data: { adjustment } });
});
