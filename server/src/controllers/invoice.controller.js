import { z } from 'zod';
import mongoose from 'mongoose';
import Invoice from '../models/Invoice.js';
import Product from '../models/Product.js';
import Customer from '../models/Customer.js';
import Payment from '../models/Payment.js';
import SalesReturn from '../models/SalesReturn.js';
import InventoryMovement from '../models/InventoryMovement.js';
import Settings from '../models/Settings.js';
import { asyncHandler } from '../utils/async-handler.js';
import { conflict, notFound } from '../utils/app-error.js';
import { buildMeta, escapeRegex, parsePagination } from '../utils/query.js';
import { calculateInvoice, validateDiscount } from '../services/pricing.service.js';
import { settleReturn } from '../services/return-ledger.service.js';
import { settleExchange } from '../services/exchange-ledger.service.js';
import { adjustVariantStock, assertStockAvailability } from '../services/stock.service.js';
import { nextNumber } from '../services/counter.service.js';
import { recordAudit } from '../services/audit.service.js';
import { withTransaction } from '../utils/transaction.js';
import { rupeesInWords } from '../utils/number-words.js';
import { logNotification, templates } from '../services/notification.service.js';
import { financialYearLabel } from '../utils/dateline.js';

const paymentInputSchema = z.object({
  mode: z.enum(['cash', 'upi', 'card', 'bank_transfer']),
  amount: z.number().int().min(0),
  reference: z.string().default(''),
});

const createInvoiceSchema = z.object({
  customerId: z.string().nullable().optional(),
  items: z
    .array(
      z.object({
        productId: z.string().min(1),
        variantId: z.string().min(1),
        quantity: z.number().int().min(1).max(50),
      }),
    )
    .min(1, 'Add at least one piece to the bill'),
  discountPercent: z.number().min(0).max(100).default(0),
  payments: z.array(paymentInputSchema).default([]),
  notes: z.string().default(''),
  invoiceDate: z.coerce.date().optional(),
});

const returnSchema = z.object({
  items: z
    .array(
      z.object({
        invoiceItemId: z.string().min(1),
        quantity: z.number().int().min(1),
        condition: z.enum(['resellable', 'damaged', 'dispose']).default('resellable'),
        restock: z.boolean().default(true),
      }),
    )
    .min(1),
  reason: z.string().trim().min(4, 'Record a reason for the return'),
  refundMethod: z.enum(['cash', 'upi', 'card', 'bank_transfer', 'store_credit']).default('cash'),
  refundReference: z.string().default(''),
});

const quoteSchema = z.object({
  customerId: z.string().nullable().optional(),
  items: z
    .array(
      z.object({
        productId: z.string().min(1),
        variantId: z.string().min(1),
        quantity: z.number().int().min(1).max(50),
      }),
    )
    .min(1, 'Add at least one piece to the bill'),
  discountPercent: z.number().min(0).max(100).default(0),
});

const exchangeSchema = z.object({
  returnItems: z
    .array(
      z.object({
        invoiceItemId: z.string().min(1),
        quantity: z.number().int().min(1),
        condition: z.enum(['resellable', 'damaged', 'dispose']).default('resellable'),
        restock: z.boolean().default(true),
      }),
    )
    .min(1, 'Choose at least one piece to return'),
  exchangeItems: z
    .array(
      z.object({
        productId: z.string().min(1),
        variantId: z.string().min(1),
        quantity: z.number().int().min(1).max(50),
      }),
    )
    .min(1, 'Choose at least one replacement piece'),
  discountPercent: z.number().min(0).max(100).default(0),
  reason: z.string().trim().min(4, 'Record a reason for the exchange'),
  refundMethod: z.enum(['cash', 'upi', 'card', 'bank_transfer', 'store_credit']).default('cash'),
  refundReference: z.string().default(''),
});

const invoiceCompanySnapshot = (settings) => ({
  companyName: settings.companyName,
  legalName: settings.legalName,
  gstin: settings.gstin,
  phone: settings.phone,
  email: settings.email,
  address: settings.address,
  invoiceTerms: settings.invoiceTerms,
  invoiceFooter: settings.invoiceFooter,
});

const customerSnapshot = (customer) => {
  if (!customer) {
    return { code: 'WALK-IN', name: 'Walk-in Client', mobile: '', email: '', gstin: '', stateCode: '', address: {} };
  }
  return {
    code: customer.code,
    name: customer.name,
    mobile: customer.mobile,
    email: customer.email,
    gstin: customer.gstin,
    stateCode: customer.address?.stateCode || customer.gstin?.slice(0, 2) || '',
    address: customer.address,
  };
};

async function buildReturnLines({ invoice, requestedItems, session }) {
  const previousReturns = await SalesReturn.find({ invoice: invoice._id, status: 'completed' }).session(session);
  const alreadyReturned = new Map();
  previousReturns.forEach((ret) => {
    ret.items.forEach((item) => {
      const key = String(item.invoiceItemId);
      alreadyReturned.set(key, (alreadyReturned.get(key) || 0) + item.quantity);
    });
  });

  const lines = [];
  for (const requested of requestedItems) {
    const invoiceLine = invoice.items.id(requested.invoiceItemId);
    if (!invoiceLine) throw notFound('Returned line is not part of this invoice');
    const returned = alreadyReturned.get(String(invoiceLine._id)) || 0;
    if (requested.quantity > invoiceLine.quantity - returned) {
      throw conflict(`Only ${invoiceLine.quantity - returned} piece(s) of ${invoiceLine.name} remain returnable`);
    }
    if (requested.restock && requested.condition !== 'resellable') {
      throw conflict('Only resellable pieces may be restocked');
    }
    const ratio = requested.quantity / invoiceLine.quantity;
    const taxableValue = Math.round(invoiceLine.taxableValue * ratio);
    const taxAmount = Math.round((invoiceLine.cgst + invoiceLine.sgst + invoiceLine.igst) * ratio);
    lines.push({
      invoiceItemId: invoiceLine._id,
      product: invoiceLine.product,
      variantId: invoiceLine.variantId,
      sku: invoiceLine.sku,
      name: invoiceLine.name,
      size: invoiceLine.size,
      color: invoiceLine.color,
      quantity: requested.quantity,
      unitPrice: invoiceLine.unitPrice,
      taxableValue,
      taxAmount,
      total: taxableValue + taxAmount,
      condition: requested.condition,
      restock: requested.restock,
    });
  }

  if (!lines.length) throw conflict('Choose at least one item to return');
  return {
    lines,
    alreadyReturned,
    total: lines.reduce((sum, line) => sum + line.total, 0),
    taxableValue: lines.reduce((sum, line) => sum + line.taxableValue, 0),
    taxTotal: lines.reduce((sum, line) => sum + line.taxAmount, 0),
  };
}

function isFullyReturned(invoice, alreadyReturned, lines) {
  return invoice.items.every((line) => {
    const prior = alreadyReturned.get(String(line._id)) || 0;
    const now = lines
      .filter((entry) => String(entry.invoiceItemId) === String(line._id))
      .reduce((sum, entry) => sum + entry.quantity, 0);
    return prior + now >= line.quantity;
  });
}

export const createInvoice = asyncHandler(async (req, res) => {
  const payload = createInvoiceSchema.parse(req.body);
  const idempotencyKey = req.get('Idempotency-Key')?.trim().slice(0, 120) || undefined;

  if (idempotencyKey) {
    const existing = await Invoice.findOne({ idempotencyKey });
    if (existing) {
      res.status(200).json({ success: true, data: { invoice: existing, idempotent: true } });
      return;
    }
  }

  const settings = await Settings.getHouse();
  const discountCeiling = validateDiscount(req.role, settings, payload.discountPercent);
  const [customer, products] = await Promise.all([
    payload.customerId ? Customer.findById(payload.customerId) : Promise.resolve(null),
    Product.find({ _id: { $in: payload.items.map((item) => item.productId) }, active: true }),
  ]);
  if (payload.customerId && !customer) throw notFound('Client not found');

  const productMap = new Map(products.map((product) => [String(product._id), product]));
  const itemSnapshots = [];
  for (const requested of payload.items) {
    const product = productMap.get(String(requested.productId));
    if (!product) throw notFound('A product in the basket is no longer available');
    const variant = product.variants.id(requested.variantId);
    assertStockAvailability(product, variant, requested.quantity);
    itemSnapshots.push({ product, variant, quantity: requested.quantity });
  }

  const calculation = calculateInvoice({
    items: itemSnapshots.map(({ product, variant, quantity }) => ({
      unitPrice: variant.sellingPrice,
      quantity,
      taxRate: product.gstRate,
    })),
    discountPercent: payload.discountPercent,
    settings,
    customer,
  });

  const paymentTotal = payload.payments.reduce((sum, payment) => sum + payment.amount, 0);
  if (paymentTotal > calculation.total) {
    throw conflict('Tendered payments exceed the invoice total', { total: calculation.total, tendered: paymentTotal });
  }
  if (paymentTotal < calculation.total && !customer) {
    throw conflict('A walk-in sale must be settled in full');
  }
  for (const payment of payload.payments) {
    if (!settings.paymentModes?.includes(payment.mode)) throw conflict(`Payment mode ${payment.mode} is not enabled`);
  }

  const invoiceNumber = await nextNumber(`invoice:${settings.invoicePrefix}`, settings.invoicePrefix, { width: 5 });
  const invoiceId = new mongoose.Types.ObjectId();
  const paid = paymentTotal;
  const balance = calculation.total - paid;
  const paymentStatus = balance <= 0 ? 'paid' : paid > 0 ? 'partial' : 'unpaid';

  let invoice;
  const createdMovements = [];
  try {
    invoice = await withTransaction(async (session) => {
      for (let index = 0; index < itemSnapshots.length; index += 1) {
        const { product, variant, quantity } = itemSnapshots[index];
        if (!session) {
          const result = await adjustVariantStock({
            productId: product._id,
            variantId: variant._id,
            delta: -quantity,
            type: 'sale',
            req,
            referenceType: 'Invoice',
            referenceId: invoiceId,
            referenceNumber: invoiceNumber,
            note: 'Ready-made retail sale',
            session,
          });
          createdMovements.push({ productId: product._id, variantId: variant._id, quantity });
        } else {
          await adjustVariantStock({
            productId: product._id,
            variantId: variant._id,
            delta: -quantity,
            type: 'sale',
            req,
            referenceType: 'Invoice',
            referenceId: invoiceId,
            referenceNumber: invoiceNumber,
            note: 'Ready-made retail sale',
            session,
          });
        }
      }

      const lines = itemSnapshots.map(({ product, variant, quantity }, index) => {
        const priced = calculation.lines[index];
        return {
          product: product._id,
          variantId: variant._id,
          sku: variant.sku,
          name: product.name,
          description: `${variant.size} / ${variant.color}`,
          size: variant.size,
          color: variant.color,
          hsn: product.hsn,
          quantity,
          unitPrice: variant.sellingPrice,
          mrp: variant.mrp,
          grossAmount: priced.grossAmount,
          discountAmount: priced.discountAmount,
          taxableValue: priced.taxableValue,
          taxRate: priced.taxRate,
          cgst: priced.cgst,
          sgst: priced.sgst,
          igst: priced.igst,
          lineTotal: priced.lineTotal,
        };
      });

      const [created] = await Invoice.create(
        [
          {
            _id: invoiceId,
            invoiceNumber,
            invoiceDate: payload.invoiceDate || new Date(),
            customer: customer?._id || null,
            customerSnapshot: customerSnapshot(customer),
            companySnapshot: invoiceCompanySnapshot(settings),
            placeOfSupply: calculation.placeOfSupply,
            taxMode: calculation.taxMode,
            items: lines,
            subtotal: calculation.subtotal,
            discountPercent: payload.discountPercent,
            discountTotal: calculation.discountTotal,
            taxableValue: calculation.taxableValue,
            taxTotal: calculation.taxTotal,
            cgst: calculation.cgst,
            sgst: calculation.sgst,
            igst: calculation.igst,
            roundOff: calculation.roundOff,
            total: calculation.total,
            paid,
            balance,
            paymentStatus,
            payments: payload.payments.map((payment) => ({ ...payment, at: new Date() })),
            notes: payload.notes,
            amountInWords: rupeesInWords(calculation.total),
            idempotencyKey,
            createdBy: req.user._id,
            createdByName: req.user.name,
          },
        ],
        session ? { session } : undefined,
      );

      for (const payment of payload.payments.filter((entry) => entry.amount > 0)) {
        const receiptNumber = await nextNumber(`receipt:${financialYearLabel()}`, `ATL/RCPT/${financialYearLabel()}/`, {
          width: 5,
          session,
        });
        await Payment.create(
          [
            {
              receiptNumber,
              type: 'customer_receipt',
              amount: payment.amount,
              method: payment.mode,
              reference: payment.reference,
              customer: customer?._id || null,
              customerName: customer?.name || 'Walk-in Client',
              invoice: created._id,
              invoiceNumber,
              notes: `Payment for ${invoiceNumber}`,
              createdBy: req.user._id,
              createdByName: req.user.name,
            },
          ],
          session ? { session } : undefined,
        );
      }

      return created;
    });
  } catch (error) {
    if (!mongoose.connection.readyState || !error) throw error;
    // Standalone MongoDB fallback only: unwind any stock movements already applied
    // before the failed posting so the ledger cannot drift from stock.
    for (const movement of createdMovements.reverse()) {
      await Product.updateOne(
        { _id: movement.productId, 'variants._id': movement.variantId },
        { $inc: { 'variants.$.stock': movement.quantity } },
      );
    }
    throw error;
  }

  await recordAudit(req, {
    action: 'invoice.posted',
    entityType: 'Invoice',
    entityId: invoice._id,
    entityLabel: invoice.invoiceNumber,
    after: {
      total: invoice.total,
      discountPercent: invoice.discountPercent,
      taxTotal: invoice.taxTotal,
      payments: payload.payments,
      items: invoice.items.map((item) => ({ sku: item.sku, quantity: item.quantity })),
    },
    metadata: { discountCeiling, idempotencyKey: idempotencyKey || null },
  });

  if (customer && paymentTotal > 0) {
    try {
      await logNotification({
        type: 'payment_receipt',
        customer,
        channel: customer.consent?.channels?.[0],
        message: templates.advanceReceipt(customer.name, paymentTotal, invoiceNumber),
        orderReference: invoiceNumber,
        req,
      });
    } catch (error) {
      console.error('[notification] payment receipt log failed:', error.message);
    }
  }

  res.status(201).json({ success: true, data: { invoice, idempotent: false } });
});

export const quoteInvoice = asyncHandler(async (req, res) => {
  const payload = quoteSchema.parse(req.body);
  const settings = await Settings.getHouse();
  const discountCeiling = validateDiscount(req.role, settings, payload.discountPercent);
  const [customer, products] = await Promise.all([
    payload.customerId ? Customer.findById(payload.customerId) : Promise.resolve(null),
    Product.find({ _id: { $in: payload.items.map((item) => item.productId) }, active: true }),
  ]);
  if (payload.customerId && !customer) throw notFound('Client not found');
  const productMap = new Map(products.map((product) => [String(product._id), product]));
  const basket = [];
  for (const requested of payload.items) {
    const product = productMap.get(String(requested.productId));
    if (!product) throw notFound('A product in the basket is no longer available');
    const variant = product.variants.id(requested.variantId);
    if (!variant) throw notFound('That size is no longer available');
    assertStockAvailability(product, variant, requested.quantity);
    basket.push({ product, variant, quantity: requested.quantity });
  }
  const calculation = calculateInvoice({
    items: basket.map(({ product, variant, quantity }) => ({
      unitPrice: variant.sellingPrice,
      quantity,
      taxRate: product.gstRate,
    })),
    discountPercent: payload.discountPercent,
    settings,
    customer,
  });
  res.json({
    success: true,
    data: {
      ...calculation,
      discountCeiling,
      pricesIncludeTax: settings.tax?.pricesIncludeTax !== false,
      paymentModes: settings.paymentModes,
      currency: settings.currency,
      customer: customerSnapshot(customer),
      lines: calculation.lines.map((priced, index) => ({
        ...priced,
        productId: basket[index].product._id,
        variantId: basket[index].variant._id,
        sku: basket[index].variant.sku,
        name: basket[index].product.name,
        size: basket[index].variant.size,
        color: basket[index].variant.color,
        hsn: basket[index].product.hsn,
        availableStock: basket[index].variant.stock,
      })),
    },
  });
});

export const listInvoices = asyncHandler(async (req, res) => {
  const { page, limit, skip } = parsePagination(req.query);
  const filter = {};
  if (req.query.status && req.query.status !== 'all') filter.status = req.query.status;
  if (req.query.paymentStatus && req.query.paymentStatus !== 'all') filter.paymentStatus = req.query.paymentStatus;
  if (req.query.customer) filter.customer = req.query.customer;
  if (req.query.from || req.query.to) {
    filter.invoiceDate = {};
    if (req.query.from) filter.invoiceDate.$gte = new Date(req.query.from);
    if (req.query.to) filter.invoiceDate.$lte = new Date(`${req.query.to}T23:59:59.999Z`);
  }
  if (req.query.q) {
    const regex = new RegExp(escapeRegex(req.query.q), 'i');
    filter.$or = [{ invoiceNumber: regex }, { 'customerSnapshot.name': regex }, { 'customerSnapshot.mobile': regex }];
  }

  const [items, total, aggregate] = await Promise.all([
    Invoice.find(filter).sort({ invoiceDate: -1 }).skip(skip).limit(limit).lean(),
    Invoice.countDocuments(filter),
    Invoice.aggregate([
      { $match: filter },
      {
        $group: {
          _id: null,
          sales: { $sum: '$total' },
          collected: { $sum: '$paid' },
          outstanding: { $sum: '$balance' },
          returns: { $sum: '$returnedAmount' },
        },
      },
    ]),
  ]);
  const summary = aggregate[0] || { sales: 0, collected: 0, outstanding: 0, returns: 0 };
  summary.sales = Math.max(0, summary.sales - summary.returns);

  res.json({ success: true, data: { items, meta: buildMeta({ page, limit, total }), summary } });
});

export const getInvoice = asyncHandler(async (req, res) => {
  const invoice = await Invoice.findById(req.params.id);
  if (!invoice) throw notFound('Invoice not found');
  const returns = await SalesReturn.find({ invoice: invoice._id }).sort({ createdAt: -1 });
  res.json({ success: true, data: { invoice, returns } });
});

export const createReturn = asyncHandler(async (req, res) => {
  const payload = returnSchema.parse(req.body);
  const settings = await Settings.getHouse();
  const creditNoteNumber = await nextNumber(
    `credit_note:${financialYearLabel()}`,
    settings.creditNotePrefix || `ATL/CN/${financialYearLabel()}/`,
    { width: 5 },
  );

  let attempt = null;
  let result;
  try {
    result = await withTransaction(async (session) => {
      const local = {
        usedSession: Boolean(session),
        stockLines: [],
        stockMovementIds: [],
        salesReturnId: null,
        refundPaymentId: null,
        invoiceOriginal: null,
      };
      attempt = local;

      const invoice = await Invoice.findById(req.params.id).session(session);
      if (!invoice) throw notFound('Invoice not found');
      if (invoice.status === 'cancelled') throw conflict('This invoice has been cancelled');
      if (!['posted', 'partially_returned'].includes(invoice.status)) throw conflict('This invoice cannot be returned');

      const { lines, alreadyReturned, total, taxableValue, taxTotal } = await buildReturnLines({
        invoice,
        requestedItems: payload.items,
        session,
      });
      const settlement = settleReturn(invoice, total, payload.refundMethod);

      local.invoiceOriginal = {
        returnReferences: [...invoice.returnReferences],
        returnedAmount: invoice.returnedAmount,
        paid: invoice.paid,
        balance: invoice.balance,
        paymentStatus: invoice.paymentStatus,
        status: invoice.status,
      };

      for (const line of lines) {
        if (!line.restock) continue;
        const adjusted = await adjustVariantStock({
          productId: line.product,
          variantId: line.variantId,
          delta: line.quantity,
          type: 'sale_return',
          req,
          referenceType: 'SalesReturn',
          referenceNumber: creditNoteNumber,
          note: `Returned · ${payload.reason}`,
          session,
        });
        local.stockLines.push({ productId: line.product, variantId: line.variantId, quantity: line.quantity });
        if (adjusted?.movement?._id) local.stockMovementIds.push(adjusted.movement._id);
      }

      const [createdReturn] = await SalesReturn.create(
        [
          {
            creditNoteNumber,
            invoice: invoice._id,
            invoiceNumber: invoice.invoiceNumber,
            customer: invoice.customer,
            customerSnapshot: invoice.customerSnapshot,
            items: lines,
            reason: payload.reason,
            taxableValue,
            taxTotal,
            total,
            refundMethod: payload.refundMethod,
            refundReference: payload.refundReference,
            refundAmount: settlement.refundAmount,
            approvedBy: req.user._id,
            approvedByName: req.user.name,
            createdBy: req.user._id,
            createdByName: req.user.name,
          },
        ],
        session ? { session } : undefined,
      );
      local.salesReturnId = createdReturn._id;

      invoice.returnReferences.push(createdReturn._id);
      invoice.returnedAmount = settlement.returnedAmount;
      invoice.paid = settlement.paid;
      invoice.balance = settlement.balance;
      invoice.paymentStatus = settlement.paymentStatus;
      const allReturned = isFullyReturned(invoice, alreadyReturned, lines);
      invoice.status = allReturned ? 'returned' : 'partially_returned';
      await invoice.save({ session });

      if (settlement.refundAmount > 0) {
        const receiptNumber = await nextNumber(`refund:${financialYearLabel()}`, `ATL/REF/${financialYearLabel()}/`, {
          width: 5,
          session,
        });
        const [createdPayment] = await Payment.create(
          [
            {
              receiptNumber,
              type: 'refund',
              amount: -settlement.refundAmount,
              method: payload.refundMethod,
              reference: payload.refundReference,
              customer: invoice.customer,
              customerName: invoice.customerSnapshot?.name,
              invoice: invoice._id,
              invoiceNumber: invoice.invoiceNumber,
              salesReturn: createdReturn._id,
              notes: payload.reason,
              createdBy: req.user._id,
              createdByName: req.user.name,
            },
          ],
          session ? { session } : undefined,
        );
        local.refundPaymentId = createdPayment._id;
      }

      return { salesReturn: createdReturn, invoice, refundAmount: settlement.refundAmount };
    });
  } catch (error) {
    // Development-only standalone fallback: undo partial writes so the ledger
    // cannot drift when MongoDB is not running as a replica set.
    if (attempt && !attempt.usedSession) {
      if (attempt.refundPaymentId) await Payment.deleteOne({ _id: attempt.refundPaymentId }).catch(() => {});
      if (attempt.salesReturnId) await SalesReturn.deleteOne({ _id: attempt.salesReturnId }).catch(() => {});
      if (attempt.invoiceOriginal) {
        await Invoice.updateOne({ _id: req.params.id }, { $set: attempt.invoiceOriginal }).catch(() => {});
      }
      if (attempt.stockMovementIds.length) {
        await InventoryMovement.deleteMany({ _id: { $in: attempt.stockMovementIds } }).catch(() => {});
      }
      for (const line of attempt.stockLines.reverse()) {
        await Product.updateOne(
          { _id: line.productId, 'variants._id': line.variantId },
          { $inc: { 'variants.$.stock': -line.quantity } },
        ).catch(() => {});
      }
    }
    throw error;
  }

  const { salesReturn, invoice, refundAmount } = result;

  await recordAudit(req, {
    action: 'sales_return.posted',
    entityType: 'SalesReturn',
    entityId: salesReturn._id,
    entityLabel: creditNoteNumber,
    after: {
      invoice: invoice.invoiceNumber,
      total: salesReturn.total,
      items: salesReturn.items,
      refundMethod: payload.refundMethod,
      refundAmount,
      invoicePaid: invoice.paid,
      invoiceBalance: invoice.balance,
      invoicePaymentStatus: invoice.paymentStatus,
      invoiceStatus: invoice.status,
    },
  });

  res.status(201).json({ success: true, data: { salesReturn, invoice, refundAmount } });
});

export const createExchange = asyncHandler(async (req, res) => {
  const payload = exchangeSchema.parse(req.body);
  const settings = await Settings.getHouse();
  const discountCeiling = validateDiscount(req.role, settings, payload.discountPercent);

  const products = await Product.find({
    _id: { $in: payload.exchangeItems.map((item) => item.productId) },
    active: true,
  });
  const productMap = new Map(products.map((product) => [String(product._id), product]));
  const exchangeSnapshots = [];
  for (const requested of payload.exchangeItems) {
    const product = productMap.get(String(requested.productId));
    if (!product) throw notFound('A replacement piece is no longer available');
    const variant = product.variants.id(requested.variantId);
    assertStockAvailability(product, variant, requested.quantity);
    exchangeSnapshots.push({ product, variant, quantity: requested.quantity });
  }

  const existingInvoice = await Invoice.findById(req.params.id);
  if (!existingInvoice) throw notFound('Invoice not found');
  if (existingInvoice.status === 'cancelled') throw conflict('This invoice has been cancelled');
  if (!['posted', 'partially_returned'].includes(existingInvoice.status)) {
    throw conflict('This invoice cannot be exchanged');
  }
  const customer = existingInvoice.customer ? await Customer.findById(existingInvoice.customer) : null;
  const calculation = calculateInvoice({
    items: exchangeSnapshots.map(({ product, variant, quantity }) => ({
      unitPrice: variant.sellingPrice,
      quantity,
      taxRate: product.gstRate,
    })),
    discountPercent: payload.discountPercent,
    settings,
    customer: customer || existingInvoice.customerSnapshot,
  });

  const creditNoteNumber = await nextNumber(
    `credit_note:${financialYearLabel()}`,
    settings.creditNotePrefix || `ATL/CN/${financialYearLabel()}/`,
    { width: 5 },
  );

  let attempt = null;
  let result;
  try {
    result = await withTransaction(async (session) => {
      const local = {
        usedSession: Boolean(session),
        stockLines: [],
        stockMovementIds: [],
        salesReturnId: null,
        refundPaymentId: null,
        exchangeInvoiceId: null,
        invoiceOriginal: null,
      };
      attempt = local;

      const invoice = await Invoice.findById(req.params.id).session(session);
      if (!invoice) throw notFound('Invoice not found');
      if (invoice.status === 'cancelled') throw conflict('This invoice has been cancelled');
      if (!['posted', 'partially_returned'].includes(invoice.status)) {
        throw conflict('This invoice cannot be exchanged');
      }

      const { lines, alreadyReturned, total, taxableValue, taxTotal } = await buildReturnLines({
        invoice,
        requestedItems: payload.returnItems,
        session,
      });
      const cashRefund = payload.refundMethod !== 'store_credit';
      const settlement = settleExchange({
        invoiceTotal: invoice.total,
        invoicePaid: invoice.paid,
        returnedBefore: invoice.returnedAmount,
        returnValue: total,
        exchangeTotal: calculation.total,
        cashRefund,
      });

      local.invoiceOriginal = {
        returnReferences: [...invoice.returnReferences],
        returnedAmount: invoice.returnedAmount,
        paid: invoice.paid,
        balance: invoice.balance,
        paymentStatus: invoice.paymentStatus,
        status: invoice.status,
      };

      for (const line of lines) {
        if (!line.restock) continue;
        const adjusted = await adjustVariantStock({
          productId: line.product,
          variantId: line.variantId,
          delta: line.quantity,
          type: 'sale_return',
          req,
          referenceType: 'SalesReturn',
          referenceNumber: creditNoteNumber,
          note: `Exchange return · ${payload.reason}`,
          session,
        });
        local.stockLines.push({
          productId: line.product,
          variantId: line.variantId,
          delta: line.quantity,
        });
        if (adjusted?.movement?._id) local.stockMovementIds.push(adjusted.movement._id);
      }

      const exchangeInvoiceId = new mongoose.Types.ObjectId();
      local.exchangeInvoiceId = exchangeInvoiceId;
      const exchangeInvoiceNumber = await nextNumber(
        `invoice:${settings.invoicePrefix}`,
        settings.invoicePrefix,
        { width: 5, session },
      );

      for (const { product, variant, quantity } of exchangeSnapshots) {
        const adjusted = await adjustVariantStock({
          productId: product._id,
          variantId: variant._id,
          delta: -quantity,
          type: 'sale',
          req,
          referenceType: 'Invoice',
          referenceId: exchangeInvoiceId,
          referenceNumber: exchangeInvoiceNumber,
          note: `Exchange replacement · ${invoice.invoiceNumber}`,
          session,
        });
        local.stockLines.push({
          productId: product._id,
          variantId: variant._id,
          delta: -quantity,
        });
        if (adjusted?.movement?._id) local.stockMovementIds.push(adjusted.movement._id);
      }

      const [createdReturn] = await SalesReturn.create(
        [
          {
            creditNoteNumber,
            invoice: invoice._id,
            invoiceNumber: invoice.invoiceNumber,
            customer: invoice.customer,
            customerSnapshot: invoice.customerSnapshot,
            items: lines,
            reason: payload.reason,
            taxableValue,
            taxTotal,
            total,
            refundMethod: payload.refundMethod,
            refundReference: payload.refundReference,
            refundAmount: settlement.refundAmount,
            exchangeCredit: settlement.creditApplied,
            exchangeDifference: settlement.difference,
            approvedBy: req.user._id,
            approvedByName: req.user.name,
            createdBy: req.user._id,
            createdByName: req.user.name,
          },
        ],
        session ? { session } : undefined,
      );
      local.salesReturnId = createdReturn._id;

      invoice.returnReferences.push(createdReturn._id);
      invoice.returnedAmount = settlement.returnedAmount;
      invoice.paid = settlement.originalPaid;
      invoice.balance = settlement.originalBalance;
      invoice.paymentStatus = settlement.originalPaymentStatus;
      invoice.status = isFullyReturned(invoice, alreadyReturned, lines) ? 'returned' : 'partially_returned';
      await invoice.save({ session });

      const invoiceLines = exchangeSnapshots.map(({ product, variant, quantity }, index) => {
        const priced = calculation.lines[index];
        return {
          product: product._id,
          variantId: variant._id,
          sku: variant.sku,
          name: product.name,
          description: `${variant.size} / ${variant.color}`,
          size: variant.size,
          color: variant.color,
          hsn: product.hsn,
          quantity,
          unitPrice: variant.sellingPrice,
          mrp: variant.mrp,
          grossAmount: priced.grossAmount,
          discountAmount: priced.discountAmount,
          taxableValue: priced.taxableValue,
          taxRate: priced.taxRate,
          cgst: priced.cgst,
          sgst: priced.sgst,
          igst: priced.igst,
          lineTotal: priced.lineTotal,
        };
      });

      const [exchangeInvoice] = await Invoice.create(
        [
          {
            _id: exchangeInvoiceId,
            invoiceNumber: exchangeInvoiceNumber,
            invoiceDate: new Date(),
            customer: invoice.customer,
            customerSnapshot: customer ? customerSnapshot(customer) : invoice.customerSnapshot,
            companySnapshot: invoiceCompanySnapshot(settings),
            placeOfSupply: calculation.placeOfSupply,
            taxMode: calculation.taxMode,
            items: invoiceLines,
            subtotal: calculation.subtotal,
            discountPercent: payload.discountPercent,
            discountTotal: calculation.discountTotal,
            taxableValue: calculation.taxableValue,
            taxTotal: calculation.taxTotal,
            cgst: calculation.cgst,
            sgst: calculation.sgst,
            igst: calculation.igst,
            roundOff: calculation.roundOff,
            total: calculation.total,
            paid: settlement.exchangePaid,
            balance: settlement.exchangeBalance,
            paymentStatus: settlement.exchangePaymentStatus,
            payments:
              settlement.exchangePaid > 0
                ? [
                    {
                      mode: 'store_credit',
                      amount: settlement.exchangePaid,
                      reference: invoice.invoiceNumber,
                      at: new Date(),
                    },
                  ]
                : [],
            notes: `Exchange against ${invoice.invoiceNumber} · ${payload.reason}`,
            amountInWords: rupeesInWords(calculation.total),
            exchangeOf: invoice._id,
            exchangeCredit: settlement.exchangePaid,
            createdBy: req.user._id,
            createdByName: req.user.name,
          },
        ],
        session ? { session } : undefined,
      );

      createdReturn.exchangeInvoice = exchangeInvoice._id;
      await createdReturn.save({ session });

      if (settlement.refundAmount > 0) {
        const receiptNumber = await nextNumber(
          `refund:${financialYearLabel()}`,
          `ATL/REF/${financialYearLabel()}/`,
          { width: 5, session },
        );
        const [createdPayment] = await Payment.create(
          [
            {
              receiptNumber,
              type: 'refund',
              amount: -settlement.refundAmount,
              method: payload.refundMethod,
              reference: payload.refundReference,
              customer: invoice.customer,
              customerName: invoice.customerSnapshot?.name,
              invoice: invoice._id,
              invoiceNumber: invoice.invoiceNumber,
              salesReturn: createdReturn._id,
              notes: `Exchange excess · ${payload.reason}`,
              createdBy: req.user._id,
              createdByName: req.user.name,
            },
          ],
          session ? { session } : undefined,
        );
        local.refundPaymentId = createdPayment._id;
      }

      return { salesReturn: createdReturn, invoice, exchangeInvoice, settlement };
    });
  } catch (error) {
    // Development-only standalone fallback: unwind partial exchange writes.
    if (attempt && !attempt.usedSession) {
      if (attempt.refundPaymentId) await Payment.deleteOne({ _id: attempt.refundPaymentId }).catch(() => {});
      if (attempt.exchangeInvoiceId) await Invoice.deleteOne({ _id: attempt.exchangeInvoiceId }).catch(() => {});
      if (attempt.salesReturnId) await SalesReturn.deleteOne({ _id: attempt.salesReturnId }).catch(() => {});
      if (attempt.invoiceOriginal) {
        await Invoice.updateOne({ _id: req.params.id }, { $set: attempt.invoiceOriginal }).catch(() => {});
      }
      if (attempt.stockMovementIds.length) {
        await InventoryMovement.deleteMany({ _id: { $in: attempt.stockMovementIds } }).catch(() => {});
      }
      for (const line of [...attempt.stockLines].reverse()) {
        await Product.updateOne(
          { _id: line.productId, 'variants._id': line.variantId },
          { $inc: { 'variants.$.stock': -line.delta } },
        ).catch(() => {});
      }
    }
    throw error;
  }

  const { salesReturn, invoice, exchangeInvoice, settlement } = result;

  await recordAudit(req, {
    action: 'invoice.exchanged',
    entityType: 'SalesReturn',
    entityId: salesReturn._id,
    entityLabel: creditNoteNumber,
    after: {
      originalInvoice: invoice.invoiceNumber,
      exchangeInvoice: exchangeInvoice.invoiceNumber,
      returnTotal: salesReturn.total,
      exchangeTotal: exchangeInvoice.total,
      creditApplied: settlement.creditApplied,
      refundAmount: settlement.refundAmount,
      difference: settlement.difference,
      originalPaid: invoice.paid,
      originalBalance: invoice.balance,
      exchangePaid: exchangeInvoice.paid,
      exchangeBalance: exchangeInvoice.balance,
    },
    metadata: { discountCeiling },
  });

  res.status(201).json({
    success: true,
    data: { salesReturn, invoice, exchangeInvoice, settlement },
  });
});

export const getInvoiceSummary = asyncHandler(async (req, res) => {
  const period = req.query.period || 'today';
  const now = new Date();
  const from = new Date(now);
  if (period === 'today') from.setHours(0, 0, 0, 0);
  else if (period === 'month') from.setDate(1), from.setHours(0, 0, 0, 0);
  else if (period === 'year') {
    from.setMonth(0, 1);
    from.setHours(0, 0, 0, 0);
  }
  const rows = await Invoice.aggregate([
    { $match: { invoiceDate: { $gte: from }, status: { $ne: 'cancelled' } } },
    { $group: { _id: null, count: { $sum: 1 }, total: { $sum: '$total' }, outstanding: { $sum: '$balance' } } },
  ]);
  res.json({ success: true, data: rows[0] || { count: 0, total: 0, outstanding: 0 } });
});
