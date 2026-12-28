import { z } from 'zod';
import mongoose from 'mongoose';
import Invoice from '../models/Invoice.js';
import TailoringOrder from '../models/TailoringOrder.js';
import Payment from '../models/Payment.js';
import Expense from '../models/Expense.js';
import DailyClosing from '../models/DailyClosing.js';
import Supplier from '../models/Supplier.js';
import PurchaseOrder from '../models/PurchaseOrder.js';
import Tailor from '../models/Tailor.js';
import TailorPayout from '../models/TailorPayout.js';
import JobCard from '../models/JobCard.js';
import { asyncHandler } from '../utils/async-handler.js';
import { badRequest, conflict, notFound } from '../utils/app-error.js';
import { buildMeta, escapeRegex, parsePagination } from '../utils/query.js';
import { startOfDay, endOfDay, parseDateRange, financialYearLabel } from '../utils/dateline.js';
import { nextSequence } from '../services/counter.service.js';
import { recordAudit } from '../services/audit.service.js';
import { withTransaction } from '../utils/transaction.js';

const expenseCategories = [
  'rent',
  'salaries',
  'tailor_payout',
  'materials',
  'utilities',
  'marketing',
  'maintenance',
  'travel',
  'software',
  'professional_fees',
  'other',
];

const expenseSchema = z.object({
  category: z.enum(expenseCategories),
  amount: z.number().int().min(1, 'Enter an amount'),
  date: z.coerce.date().default(new Date()),
  paymentMethod: z.enum(['cash', 'upi', 'card', 'bank_transfer']).default('bank_transfer'),
  payee: z.string().trim().min(2, 'Record the payee'),
  reference: z.string().default(''),
  notes: z.string().default(''),
  tailorId: z.string().optional().nullable(),
  supplierId: z.string().optional().nullable(),
});

const supplierPaymentSchema = z.object({
  supplierId: z.string().min(1),
  amount: z.number().int().min(1),
  method: z.enum(['cash', 'upi', 'card', 'bank_transfer']).default('bank_transfer'),
  reference: z.string().default(''),
  notes: z.string().default(''),
  date: z.coerce.date().default(new Date()),
});

const tailorPayoutSchema = z.object({
  tailorId: z.string().min(1),
  amount: z.number().int().min(1, 'Enter the payout amount'),
  method: z.enum(['cash', 'upi', 'card', 'bank_transfer']).default('bank_transfer'),
  date: z.coerce.date().default(new Date()),
  reference: z.string().default(''),
  notes: z.string().default(''),
  periodFrom: z.coerce.date().optional().nullable(),
  periodTo: z.coerce.date().optional().nullable(),
  jobCardIds: z.array(z.string()).default([]),
});

const invoicePaymentSchema = z.object({
  amount: z.number().int().min(1),
  method: z.enum(['cash', 'upi', 'card', 'bank_transfer']),
  reference: z.string().default(''),
  notes: z.string().default(''),
});

const closingSchema = z.object({
  date: z.coerce.date().default(new Date()),
  openingCash: z.number().int().min(0).default(0),
  countedCash: z.number().int().min(0),
  notes: z.string().default(''),
});

export const getFinanceOverview = asyncHandler(async (req, res) => {
  const { from, to } = parseDateRange(req.query.from, req.query.to);
  const invoiceMatch = { invoiceDate: { $gte: from, $lte: to }, status: { $ne: 'cancelled' } };
  const orderMatch = { createdAt: { $gte: from, $lte: to }, status: { $ne: 'cancelled' } };
  const paymentMatch = { date: { $gte: from, $lte: to } };
  const expenseMatch = { date: { $gte: from, $lte: to } };

  const [
    invoiceAgg,
    orderAgg,
    paymentAgg,
    methodAgg,
    expenseAgg,
    recentPayments,
    recentExpenses,
    invoicesOutstanding,
    ordersOutstanding,
    supplierAgg,
    supplierPayments,
    latestClosing,
  ] = await Promise.all([
    Invoice.aggregate([
      { $match: invoiceMatch },
      {
        $group: {
          _id: null,
          invoices: { $sum: 1 },
          gross: { $sum: '$total' },
          returns: { $sum: '$returnedAmount' },
          paid: { $sum: '$paid' },
          outstanding: { $sum: '$balance' },
        },
      },
    ]),
    TailoringOrder.aggregate([
      { $match: orderMatch },
      {
        $group: {
          _id: null,
          orders: { $sum: 1 },
          contracted: { $sum: '$total' },
          collected: { $sum: '$paid' },
          outstanding: { $sum: '$balance' },
          delivered: {
            $sum: { $cond: [{ $eq: ['$status', 'delivered'] }, '$total', 0] },
          },
        },
      },
    ]),
    Payment.aggregate([
      { $match: paymentMatch },
      {
        $group: {
          _id: null,
          inflow: {
            $sum: {
              $cond: [{ $gt: ['$amount', 0] }, '$amount', 0],
            },
          },
          refunds: {
            $sum: {
              $cond: [{ $lt: ['$amount', 0] }, '$amount', 0],
            },
          },
          supplierPayments: {
            $sum: { $cond: [{ $eq: ['$type', 'supplier_payment'] }, '$amount', 0] },
          },
        },
      },
    ]),
    Payment.aggregate([
      { $match: paymentMatch },
      { $group: { _id: '$method', amount: { $sum: '$amount' } } },
    ]),
    Expense.aggregate([
      { $match: expenseMatch },
      { $group: { _id: '$category', amount: { $sum: '$amount' } } },
      { $sort: { amount: -1 } },
    ]),
    Payment.find(paymentMatch).sort({ date: -1 }).limit(10).lean(),
    Expense.find(expenseMatch).sort({ date: -1 }).limit(10).lean(),
    Invoice.find({ balance: { $gt: 0 }, status: { $ne: 'cancelled' } })
      .select('invoiceNumber invoiceDate customerSnapshot total paid balance')
      .sort({ invoiceDate: 1 })
      .limit(20)
      .lean(),
    TailoringOrder.find({ balance: { $gt: 0 }, status: { $ne: 'cancelled' } })
      .select('orderNumber createdAt customerSnapshot total paid balance deliveryDate')
      .sort({ deliveryDate: 1 })
      .limit(20)
      .lean(),
    PurchaseOrder.aggregate([
      { $match: { status: { $in: ['ordered', 'partial', 'received'] } } },
      { $unwind: '$items' },
      { $match: { 'items.receivedQty': { $gt: 0 } } },
      { $group: { _id: '$supplierSnapshot.name', purchased: { $sum: { $multiply: ['$items.unitCost', '$items.receivedQty'] } } } },
    ]),
    Payment.aggregate([{ $match: { type: 'supplier_payment' } }, { $group: { _id: '$supplierName', paid: { $sum: '$amount' } } }]),
    DailyClosing.findOne().sort({ date: -1 }).lean(),
  ]);

  const invoices = invoiceAgg[0] || { invoices: 0, gross: 0, returns: 0, paid: 0, outstanding: 0 };
  const orders = orderAgg[0] || { orders: 0, contracted: 0, collected: 0, outstanding: 0, delivered: 0 };
  const payments = paymentAgg[0] || { inflow: 0, refunds: 0, supplierPayments: 0 };
  const expenses = expenseAgg.reduce((sum, row) => sum + row.amount, 0);
  const paidMap = new Map(supplierPayments.map((row) => [row._id, row.paid]));
  const supplierOutstanding = supplierAgg
    .map((row) => ({
      name: row._id,
      purchased: row.purchased,
      paid: paidMap.get(row._id) || 0,
      outstanding: Math.max(0, row.purchased - (paidMap.get(row._id) || 0)),
    }))
    .filter((row) => row.outstanding > 0);

  res.json({
    success: true,
    data: {
      range: { from, to },
      summary: {
        revenue: invoices.gross - invoices.returns + orders.delivered,
        invoiceSales: invoices.gross,
        returns: invoices.returns,
        tailoringContracted: orders.contracted,
        tailoringDelivered: orders.delivered,
        collected: invoices.paid + orders.collected,
        receivables: invoices.outstanding + orders.outstanding,
        expenses,
        netOperating: invoices.gross - invoices.returns + orders.delivered - expenses,
        supplierPayables: supplierOutstanding.reduce((sum, row) => sum + row.outstanding, 0),
        invoiceCount: invoices.invoices,
        orderCount: orders.orders,
      },
      paymentFlow: { ...payments, byMethod: methodAgg },
      expenseBreakdown: expenseAgg,
      recentPayments,
      recentExpenses,
      receivables: [...invoicesOutstanding, ...ordersOutstanding],
      supplierOutstanding,
      latestClosing,
      categories: expenseCategories,
    },
  });
});

export const listPayments = asyncHandler(async (req, res) => {
  const { page, limit, skip } = parsePagination(req.query);
  const filter = {};
  if (req.query.type) filter.type = req.query.type;
  if (req.query.method) filter.method = req.query.method;
  if (req.query.from || req.query.to) {
    filter.date = {};
    if (req.query.from) filter.date.$gte = startOfDay(req.query.from);
    if (req.query.to) filter.date.$lte = endOfDay(req.query.to);
  }
  if (req.query.q) {
    const regex = new RegExp(escapeRegex(req.query.q), 'i');
    filter.$or = [
      { receiptNumber: regex },
      { customerName: regex },
      { invoiceNumber: regex },
      { orderNumber: regex },
      { supplierName: regex },
      { reference: regex },
    ];
  }
  const [items, total] = await Promise.all([
    Payment.find(filter).sort({ date: -1 }).skip(skip).limit(limit).lean(),
    Payment.countDocuments(filter),
  ]);
  res.json({ success: true, data: { items, meta: buildMeta({ page, limit, total }) } });
});

export const collectInvoicePayment = asyncHandler(async (req, res) => {
  const payload = invoicePaymentSchema.parse(req.body);
  let attempt = null;
  let result;
  try {
    result = await withTransaction(async (session) => {
      const local = { usedSession: Boolean(session), paymentId: null };
      attempt = local;

      const invoice = await Invoice.findById(req.params.invoiceId).session(session);
      if (!invoice) throw notFound('Invoice not found');
      if (invoice.status === 'cancelled') throw conflict('This invoice is cancelled');
      if (invoice.balance <= 0) throw conflict('This invoice is already settled');
      if (payload.amount > invoice.balance) throw conflict('Collection exceeds the invoice balance');

      const receiptSequence = await nextSequence(`receipt:${financialYearLabel()}`, { width: 5, session });
      const [payment] = await Payment.create(
        [
          {
            receiptNumber: `ATL/RCPT/${financialYearLabel()}/${receiptSequence}`,
            type: 'customer_receipt',
            amount: payload.amount,
            method: payload.method,
            reference: payload.reference,
            customer: invoice.customer,
            customerName: invoice.customerSnapshot?.name,
            invoice: invoice._id,
            invoiceNumber: invoice.invoiceNumber,
            notes: payload.notes,
            createdBy: req.user._id,
            createdByName: req.user.name,
          },
        ],
        session ? { session } : undefined,
      );
      local.paymentId = payment._id;

      invoice.paid += payload.amount;
      invoice.balance = Math.max(0, invoice.total - invoice.returnedAmount - invoice.paid);
      invoice.paymentStatus = invoice.balance === 0 ? 'paid' : 'partial';
      invoice.payments.push({ mode: payload.method, amount: payload.amount, reference: payload.reference });
      await invoice.save({ session });

      return { payment, invoice };
    });
  } catch (error) {
    if (attempt && !attempt.usedSession && attempt.paymentId) {
      await Payment.deleteOne({ _id: attempt.paymentId }).catch(() => {});
    }
    throw error;
  }

  const { payment, invoice } = result;
  await recordAudit(req, {
    action: 'invoice.payment_collected',
    entityType: 'Invoice',
    entityId: invoice._id,
    entityLabel: invoice.invoiceNumber,
    after: { amount: payload.amount, method: payload.method, receiptNumber: payment.receiptNumber, balance: invoice.balance },
  });
  res.status(201).json({ success: true, data: { payment, invoice } });
});

export const listExpenses = asyncHandler(async (req, res) => {
  const { page, limit, skip } = parsePagination(req.query);
  const filter = {};
  if (req.query.category && req.query.category !== 'all') filter.category = req.query.category;
  if (req.query.from || req.query.to) {
    filter.date = {};
    if (req.query.from) filter.date.$gte = startOfDay(req.query.from);
    if (req.query.to) filter.date.$lte = endOfDay(req.query.to);
  }
  if (req.query.q) {
    const regex = new RegExp(escapeRegex(req.query.q), 'i');
    filter.$or = [{ payee: regex }, { reference: regex }, { expenseNumber: regex }, { notes: regex }];
  }
  const [items, total, agg] = await Promise.all([
    Expense.find(filter).sort({ date: -1 }).skip(skip).limit(limit).lean(),
    Expense.countDocuments(filter),
    Expense.aggregate([{ $match: filter }, { $group: { _id: null, total: { $sum: '$amount' } } }]),
  ]);
  res.json({ success: true, data: { items, meta: buildMeta({ page, limit, total }), total: agg[0]?.total || 0 } });
});

export const createExpense = asyncHandler(async (req, res) => {
  const payload = expenseSchema.parse(req.body);
  const seq = await nextSequence(`expense_${financialYearLabel()}`, { width: 4 });
  const expense = await Expense.create({
    expenseNumber: `ATL/EXP/${financialYearLabel()}/${seq}`,
    category: payload.category,
    amount: payload.amount,
    date: payload.date,
    paymentMethod: payload.paymentMethod,
    payee: payload.payee,
    reference: payload.reference,
    notes: payload.notes,
    tailor: payload.tailorId || null,
    supplier: payload.supplierId || null,
    createdBy: req.user._id,
    createdByName: req.user.name,
  });
  await recordAudit(req, {
    action: 'expense.created',
    entityType: 'Expense',
    entityId: expense._id,
    entityLabel: expense.expenseNumber,
    after: expense,
  });
  res.status(201).json({ success: true, data: { expense } });
});

export const listTailorOptions = asyncHandler(async (_req, res) => {
  const items = await Tailor.find({ active: true }).select('code name').sort({ name: 1 }).lean();
  res.json({ success: true, data: { items } });
});

export const listTailorPayouts = asyncHandler(async (req, res) => {
  const { page, limit, skip } = parsePagination(req.query);
  const filter = {};
  if (req.query.tailor) filter.tailor = req.query.tailor;
  if (req.query.from || req.query.to) {
    filter.date = {};
    if (req.query.from) filter.date.$gte = startOfDay(req.query.from);
    if (req.query.to) filter.date.$lte = endOfDay(req.query.to);
  }
  if (req.query.q) {
    const regex = new RegExp(escapeRegex(req.query.q), 'i');
    filter.$or = [
      { payoutNumber: regex },
      { tailorName: regex },
      { reference: regex },
      { notes: regex },
    ];
  }

  const aggregateFilter = { ...filter };
  if (filter.tailor) {
    if (!mongoose.isValidObjectId(filter.tailor)) throw badRequest('That tailor identifier is not valid');
    aggregateFilter.tailor = new mongoose.Types.ObjectId(filter.tailor);
  }

  const [items, total, summaryAgg, byTailor] = await Promise.all([
    TailorPayout.find(filter).sort({ date: -1 }).skip(skip).limit(limit).lean(),
    TailorPayout.countDocuments(filter),
    TailorPayout.aggregate([
      { $match: aggregateFilter },
      { $group: { _id: null, total: { $sum: '$amount' }, payouts: { $sum: 1 } } },
    ]),
    TailorPayout.aggregate([
      { $match: aggregateFilter },
      {
        $group: {
          _id: '$tailor',
          tailorName: { $first: '$tailorName' },
          total: { $sum: '$amount' },
          payouts: { $sum: 1 },
          lastPaidAt: { $max: '$date' },
        },
      },
      { $sort: { total: -1 } },
    ]),
  ]);

  res.json({
    success: true,
    data: {
      items,
      meta: buildMeta({ page, limit, total }),
      summary: {
        total: summaryAgg[0]?.total || 0,
        payouts: summaryAgg[0]?.payouts || 0,
        tailors: byTailor,
      },
    },
  });
});

export const createTailorPayout = asyncHandler(async (req, res) => {
  const payload = tailorPayoutSchema.parse(req.body);
  const tailor = await Tailor.findById(payload.tailorId);
  if (!tailor || !tailor.active) throw notFound('Tailor not found');
  if (payload.periodFrom && payload.periodTo && payload.periodFrom > payload.periodTo) {
    throw conflict('The payout period ends before it begins');
  }

  let jobCards = [];
  if (payload.jobCardIds.length) {
    jobCards = await JobCard.find({ _id: { $in: payload.jobCardIds }, tailor: tailor._id });
    if (jobCards.length !== payload.jobCardIds.length) {
      throw conflict('Every referenced job card must belong to this tailor');
    }
  }
  const tailoringOrders = [...new Set(jobCards.map((job) => String(job.tailoringOrder)))];

  const fiscal = financialYearLabel();
  let expense = null;
  let payout = null;
  let usedSession = false;
  try {
    await withTransaction(async (session) => {
      usedSession = Boolean(session);
      const payoutSequence = await nextSequence(`tailor_payout_${fiscal}`, { width: 4, session });
      const payoutNumber = `ATL/TPAY/${fiscal}/${payoutSequence}`;
      const expenseSequence = await nextSequence(`expense_${fiscal}`, { width: 4, session });

      [expense] = await Expense.create(
        [
          {
            expenseNumber: `ATL/EXP/${fiscal}/${expenseSequence}`,
            category: 'tailor_payout',
            amount: payload.amount,
            date: payload.date,
            paymentMethod: payload.method,
            payee: tailor.name,
            reference: payload.reference || payoutNumber,
            notes: [`Tailor payout ${payoutNumber}`, payload.notes].filter(Boolean).join(' · '),
            tailor: tailor._id,
            createdBy: req.user._id,
            createdByName: req.user.name,
          },
        ],
        session ? { session } : undefined,
      );

      [payout] = await TailorPayout.create(
        [
          {
            payoutNumber,
            tailor: tailor._id,
            tailorName: tailor.name,
            amount: payload.amount,
            method: payload.method,
            date: payload.date,
            reference: payload.reference,
            periodFrom: payload.periodFrom || null,
            periodTo: payload.periodTo || null,
            jobCards: jobCards.map((job) => job._id),
            tailoringOrders,
            expense: expense._id,
            notes: payload.notes,
            createdBy: req.user._id,
            createdByName: req.user.name,
          },
        ],
        session ? { session } : undefined,
      );
    });
  } catch (error) {
    // Development-only standalone fallback: never leave a payout expense orphaned.
    if (!usedSession) {
      if (payout?._id) await TailorPayout.deleteOne({ _id: payout._id }).catch(() => {});
      if (expense?._id) await Expense.deleteOne({ _id: expense._id }).catch(() => {});
    }
    throw error;
  }

  await recordAudit(req, {
    action: 'tailor_payout.recorded',
    entityType: 'TailorPayout',
    entityId: payout._id,
    entityLabel: payout.payoutNumber,
    after: {
      tailor: tailor.name,
      amount: payout.amount,
      method: payout.method,
      jobCards: jobCards.length,
      orders: tailoringOrders.length,
      expense: expense.expenseNumber,
    },
  });

  res.status(201).json({ success: true, data: { payout, expense } });
});

export const recordSupplierPayment = asyncHandler(async (req, res) => {
  const payload = supplierPaymentSchema.parse(req.body);
  const supplier = await Supplier.findById(payload.supplierId);
  if (!supplier) throw notFound('Supplier not found');
  const seq = await nextSequence(`receipt:${financialYearLabel()}`, { width: 5 });
  const payment = await Payment.create({
    receiptNumber: `ATL/PAY/${financialYearLabel()}/${seq}`,
    type: 'supplier_payment',
    amount: payload.amount,
    method: payload.method,
    reference: payload.reference,
    date: payload.date,
    supplier: supplier._id,
    supplierName: supplier.name,
    notes: payload.notes,
    createdBy: req.user._id,
    createdByName: req.user.name,
  });
  await recordAudit(req, {
    action: 'supplier.payment_recorded',
    entityType: 'Supplier',
    entityId: supplier._id,
    entityLabel: supplier.name,
    after: { amount: payload.amount, method: payload.method, payment: payment.receiptNumber },
  });
  res.status(201).json({ success: true, data: { payment } });
});

export const createDailyClosing = asyncHandler(async (req, res) => {
  const payload = closingSchema.parse(req.body);
  const date = startOfDay(payload.date);
  const existing = await DailyClosing.findOne({ date });
  if (existing) throw conflict('A cash closing already exists for this date');

  const opening = startOfDay(date);
  const closing = endOfDay(date);
  const [payments, expenses] = await Promise.all([
    Payment.find({ date: { $gte: opening, $lte: closing } }).lean(),
    Expense.find({ date: { $gte: opening, $lte: closing }, paymentMethod: 'cash' }).lean(),
  ]);
  const cashIn = payments
    .filter((payment) => payment.method === 'cash' && payment.amount > 0)
    .reduce((sum, payment) => sum + payment.amount, 0);
  const refunds = Math.abs(
    payments
      .filter((payment) => payment.method === 'cash' && payment.amount < 0)
      .reduce((sum, payment) => sum + payment.amount, 0),
  );
  const cashExpenses = expenses.reduce((sum, expense) => sum + expense.amount, 0);
  const expectedCash = payload.openingCash + cashIn - refunds - cashExpenses;

  const closingRecord = await DailyClosing.create({
    date,
    openingCash: payload.openingCash,
    cashSales: cashIn,
    customerReceipts: cashIn,
    refunds,
    cashExpenses,
    expectedCash,
    countedCash: payload.countedCash,
    difference: payload.countedCash - expectedCash,
    notes: payload.notes,
    closedBy: req.user._id,
    closedByName: req.user.name,
  });
  await recordAudit(req, {
    action: 'finance.daily_closed',
    entityType: 'DailyClosing',
    entityId: closingRecord._id,
    entityLabel: date.toISOString().slice(0, 10),
    after: closingRecord,
  });
  res.status(201).json({ success: true, data: { closing: closingRecord } });
});

export const listDailyClosings = asyncHandler(async (_req, res) => {
  const items = await DailyClosing.find().sort({ date: -1 }).limit(31).lean();
  res.json({ success: true, data: { items } });
});
