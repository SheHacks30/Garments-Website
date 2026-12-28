import { z } from 'zod';
import mongoose from 'mongoose';
import Supplier from '../models/Supplier.js';
import PurchaseOrder from '../models/PurchaseOrder.js';
import GoodsReceipt from '../models/GoodsReceipt.js';
import Product from '../models/Product.js';
import Payment from '../models/Payment.js';
import { asyncHandler } from '../utils/async-handler.js';
import { conflict, notFound } from '../utils/app-error.js';
import { buildMeta, escapeRegex, parsePagination } from '../utils/query.js';
import { nextNumber, nextSequence } from '../services/counter.service.js';
import { adjustVariantStock } from '../services/stock.service.js';
import { recordAudit } from '../services/audit.service.js';
import { withTransaction } from '../utils/transaction.js';

const supplierSchema = z.object({
  name: z.string().trim().min(2, 'Supplier name is required'),
  code: z.string().trim().optional(),
  gstin: z.union([z.string().trim().toUpperCase().length(15), z.literal('')]).default(''),
  contactPerson: z.string().default(''),
  mobile: z.string().default(''),
  email: z.union([z.string().email(), z.literal('')]).default(''),
  address: z.string().default(''),
  city: z.string().default(''),
  state: z.string().default(''),
  stateCode: z.string().max(2).default(''),
  pincode: z.string().default(''),
  fabricSupplier: z.boolean().default(true),
  notes: z.string().default(''),
  active: z.boolean().default(true),
});

const poSchema = z.object({
  supplierId: z.string().min(1),
  expectedDate: z.coerce.date(),
  items: z
    .array(
      z.object({
        productId: z.string().min(1),
        variantId: z.string().min(1),
        quantity: z.number().int().min(1).max(10000),
        unitCost: z.number().int().min(0),
      }),
    )
    .min(1),
  notes: z.string().default(''),
});

const receiveSchema = z.object({
  items: z
    .array(
      z.object({
        lineId: z.string().min(1),
        quantity: z.number().int().min(1),
      }),
    )
    .default([]),
  notes: z.string().default(''),
});

export const listSuppliers = asyncHandler(async (req, res) => {
  const filter = {};
  if (req.query.active !== 'all') filter.active = req.query.active !== 'false';
  if (req.query.q) {
    const regex = new RegExp(escapeRegex(req.query.q), 'i');
    filter.$or = [{ name: regex }, { code: regex }, { city: regex }, { gstin: regex }];
  }
  const [items, payables, payments] = await Promise.all([
    Supplier.find(filter).sort({ name: 1 }).lean(),
    PurchaseOrder.aggregate([
      { $match: { status: { $in: ['ordered', 'partial', 'received'] } } },
      { $unwind: '$items' },
      { $match: { 'items.receivedQty': { $gt: 0 } } },
      {
        $group: {
          _id: '$supplier',
          purchased: { $sum: { $multiply: ['$items.unitCost', '$items.receivedQty'] } },
        },
      },
    ]),
    Payment.aggregate([
      { $match: { type: 'supplier_payment' } },
      { $group: { _id: '$supplier', paid: { $sum: '$amount' } } },
    ]),
  ]);
  const purchasedMap = new Map(payables.map((row) => [String(row._id), row.purchased]));
  const paidMap = new Map(payments.map((row) => [String(row._id), row.paid]));
  const enriched = items.map((item) => {
    const purchased = purchasedMap.get(String(item._id)) || 0;
    const paid = paidMap.get(String(item._id)) || 0;
    return { ...item, purchased, paid, outstanding: Math.max(0, purchased - paid) };
  });
  res.json({ success: true, data: { items: enriched } });
});

export const createSupplier = asyncHandler(async (req, res) => {
  const payload = supplierSchema.parse(req.body);
  let code = payload.code?.toUpperCase();
  if (!code) code = `SUP-${await nextSequence('supplier', { width: 3 })}`;
  const supplier = await Supplier.create({ ...payload, code });
  await recordAudit(req, {
    action: 'supplier.created',
    entityType: 'Supplier',
    entityId: supplier._id,
    entityLabel: supplier.name,
    after: supplier,
  });
  res.status(201).json({ success: true, data: { supplier } });
});

export const updateSupplier = asyncHandler(async (req, res) => {
  const payload = supplierSchema.partial().parse(req.body);
  const supplier = await Supplier.findById(req.params.id);
  if (!supplier) throw notFound('Supplier not found');
  const before = supplier.toObject();
  Object.entries(payload).forEach(([key, value]) => {
    if (value !== undefined) supplier[key] = value;
  });
  await supplier.save();
  await recordAudit(req, {
    action: 'supplier.updated',
    entityType: 'Supplier',
    entityId: supplier._id,
    entityLabel: supplier.name,
    before,
    after: supplier,
  });
  res.json({ success: true, data: { supplier } });
});

export const listPurchaseOrders = asyncHandler(async (req, res) => {
  const { page, limit, skip } = parsePagination(req.query);
  const filter = {};
  if (req.query.status && req.query.status !== 'all') filter.status = req.query.status;
  if (req.query.supplier) filter.supplier = req.query.supplier;
  if (req.query.q) {
    const regex = new RegExp(escapeRegex(req.query.q), 'i');
    filter.$or = [{ poNumber: regex }, { 'supplierSnapshot.name': regex }];
  }
  const [items, total, summary] = await Promise.all([
    PurchaseOrder.find(filter).sort({ orderDate: -1 }).skip(skip).limit(limit).lean(),
    PurchaseOrder.countDocuments(filter),
    PurchaseOrder.aggregate([
      { $match: { status: { $ne: 'cancelled' } } },
      { $group: { _id: '$status', count: { $sum: 1 }, value: { $sum: '$total' } } },
    ]),
  ]);
  res.json({ success: true, data: { items, meta: buildMeta({ page, limit, total }), summary } });
});

export const getPurchaseOrder = asyncHandler(async (req, res) => {
  const po = await PurchaseOrder.findById(req.params.id);
  if (!po) throw notFound('Purchase order not found');
  const receipts = await GoodsReceipt.find({ purchaseOrder: po._id }).sort({ receivedAt: -1 });
  res.json({ success: true, data: { purchaseOrder: po, receipts } });
});

export const createPurchaseOrder = asyncHandler(async (req, res) => {
  const payload = poSchema.parse(req.body);
  const supplier = await Supplier.findById(payload.supplierId);
  if (!supplier) throw notFound('Supplier not found');
  if (!supplier.active) throw conflict('This supplier is inactive');

  const products = await Product.find({ _id: { $in: payload.items.map((item) => item.productId) } });
  const productMap = new Map(products.map((product) => [String(product._id), product]));
  const items = payload.items.map((item) => {
    const product = productMap.get(String(item.productId));
    if (!product) throw notFound('A purchase line product no longer exists');
    const variant = product.variants.id(item.variantId);
    if (!variant) throw notFound('A purchase line variant no longer exists');
    return {
      product: product._id,
      variantId: variant._id,
      sku: variant.sku,
      name: product.name,
      size: variant.size,
      color: variant.color,
      quantity: item.quantity,
      receivedQty: 0,
      unitCost: item.unitCost,
      lineTotal: item.quantity * item.unitCost,
    };
  });
  const subtotal = items.reduce((sum, item) => sum + item.lineTotal, 0);
  const year = new Date().getFullYear();
  const poNumber = await nextNumber(`purchase_order_${year}`, `ATL/PO/${year}/`, { width: 4 });
  const po = await PurchaseOrder.create({
    poNumber,
    supplier: supplier._id,
    supplierSnapshot: {
      code: supplier.code,
      name: supplier.name,
      gstin: supplier.gstin,
      mobile: supplier.mobile,
      email: supplier.email,
      address: supplier.address,
      state: supplier.state,
    },
    expectedDate: payload.expectedDate,
    items,
    subtotal,
    taxTotal: 0,
    total: subtotal,
    status: 'ordered',
    notes: payload.notes,
    createdBy: req.user._id,
    createdByName: req.user.name,
  });

  await recordAudit(req, {
    action: 'purchase_order.created',
    entityType: 'PurchaseOrder',
    entityId: po._id,
    entityLabel: poNumber,
    after: { supplier: supplier.name, total: po.total, items: items.length },
  });
  res.status(201).json({ success: true, data: { purchaseOrder: po } });
});

export const receivePurchaseOrder = asyncHandler(async (req, res) => {
  const payload = receiveSchema.parse(req.body);
  const po = await PurchaseOrder.findById(req.params.id);
  if (!po) throw notFound('Purchase order not found');
  if (['received', 'cancelled'].includes(po.status)) throw conflict('This purchase order cannot receive more stock');

  const requestedLines = payload.items.length
    ? payload.items
    : po.items
        .filter((line) => line.receivedQty < line.quantity)
        .map((line) => ({ lineId: String(line._id), quantity: line.quantity - line.receivedQty }));
  if (!requestedLines.length) throw conflict('There is no outstanding quantity to receive');

  const receiptId = new mongoose.Types.ObjectId();
  const year = new Date().getFullYear();
  const grnNumber = await nextNumber(`goods_receipt_${year}`, `ATL/GRN/${year}/`, { width: 4 });
  const receiptItems = [];
  for (const requested of requestedLines) {
    const line = po.items.id(requested.lineId);
    if (!line) throw notFound('Purchase order line not found');
    const remaining = line.quantity - line.receivedQty;
    if (requested.quantity > remaining) {
      throw conflict(`Only ${remaining} piece(s) remain to receive for ${line.sku}`);
    }
    receiptItems.push({ line, quantity: requested.quantity });
  }

  let receipt;
  await withTransaction(async (session) => {
    for (const { line, quantity } of receiptItems) {
      await adjustVariantStock({
        productId: line.product,
        variantId: line.variantId,
        delta: quantity,
        type: 'purchase_receipt',
        req,
        referenceType: 'GoodsReceipt',
        referenceId: receiptId,
        referenceNumber: grnNumber,
        note: `Received against ${po.poNumber}`,
        session,
        unitCostOverride: line.unitCost,
      });
      line.receivedQty += quantity;
    }
    const fullyReceived = po.items.every((line) => line.receivedQty >= line.quantity);
    po.status = fullyReceived ? 'received' : 'partial';
    if (fullyReceived) {
      po.receivedAt = new Date();
      po.receivedBy = req.user._id;
      po.receivedByName = req.user.name;
    }
    await po.save({ session });

    const [created] = await GoodsReceipt.create(
      [
        {
          _id: receiptId,
          grnNumber,
          purchaseOrder: po._id,
          poNumber: po.poNumber,
          supplier: po.supplier,
          supplierName: po.supplierSnapshot?.name,
          items: receiptItems.map(({ line, quantity }) => ({
            purchaseOrderLineId: line._id,
            product: line.product,
            variantId: line.variantId,
            sku: line.sku,
            name: line.name,
            quantity,
            unitCost: line.unitCost,
          })),
          receivedBy: req.user._id,
          receivedByName: req.user.name,
          notes: payload.notes,
        },
      ],
      session ? { session } : undefined,
    );
    receipt = created;
  });

  await recordAudit(req, {
    action: 'purchase_order.received',
    entityType: 'PurchaseOrder',
    entityId: po._id,
    entityLabel: po.poNumber,
    after: { grnNumber, status: po.status, items: receiptItems.map(({ line, quantity }) => ({ sku: line.sku, quantity })) },
  });
  res.status(201).json({ success: true, data: { purchaseOrder: po, receipt } });
});
