import Invoice from '../models/Invoice.js';
import TailoringOrder from '../models/TailoringOrder.js';
import JobCard from '../models/JobCard.js';
import Product from '../models/Product.js';
import Fabric from '../models/Fabric.js';
import FabricRoll from '../models/FabricRoll.js';
import Expense from '../models/Expense.js';
import Payment from '../models/Payment.js';
import { asyncHandler } from '../utils/async-handler.js';
import { parseDateRange } from '../utils/dateline.js';
import { PRODUCTION_STAGES } from '../utils/stage.js';

const dateKey = (value) => new Date(value).toISOString().slice(0, 10);

export const getReports = asyncHandler(async (req, res) => {
  const { from, to } = parseDateRange(req.query.from, req.query.to);
  const isFinance = req.permissions.includes('finance.view');
  const canSeeProduction = req.permissions.includes('production.view');

  const invoiceMatch = { invoiceDate: { $gte: from, $lte: to }, status: { $ne: 'cancelled' } };
  const orderMatch = { createdAt: { $gte: from, $lte: to }, status: { $ne: 'cancelled' } };

  const common = isFinance
    ? await Promise.all([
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
              taxable: { $sum: '$taxableValue' },
              tax: { $sum: '$taxTotal' },
              pieces: { $sum: { $sum: '$items.quantity' } },
            },
          },
        ]),
        Invoice.aggregate([
          { $match: { invoiceDate: { $gte: from, $lte: to }, status: { $ne: 'cancelled' } } },
          {
            $group: {
              _id: { $dateToString: { format: '%Y-%m-%d', date: '$invoiceDate' } },
              retail: { $sum: { $subtract: ['$total', '$returnedAmount'] } },
              invoices: { $sum: 1 },
              pieces: { $sum: { $sum: '$items.quantity' } },
            },
          },
          { $sort: { _id: 1 } },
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
              delivered: { $sum: { $cond: [{ $eq: ['$status', 'delivered'] }, '$total', 0] } },
              active: {
                $sum: { $cond: [{ $not: { $in: ['$status', ['delivered', 'cancelled']] } }, 1, 0] },
              },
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
              quantity: { $sum: '$quantity' },
            },
          },
        ]),
        TailoringOrder.aggregate([
          { $match: { createdAt: { $gte: from, $lte: to }, status: { $ne: 'cancelled' } } },
          {
            $group: {
              _id: { $dateToString: { format: '%Y-%m-%d', date: '$createdAt' } },
              bespoke: { $sum: '$total' },
            },
          },
          { $sort: { _id: 1 } },
        ]),
        Invoice.aggregate([
          { $match: invoiceMatch },
          { $unwind: '$items' },
          { $lookup: { from: 'products', localField: 'items.product', foreignField: '_id', as: 'product' } },
          { $unwind: { path: '$product', preserveNullAndEmptyArrays: true } },
          {
            $group: {
              _id: { $ifNull: ['$product.category', 'Ready-made'] },
              value: { $sum: '$items.lineTotal' },
              pieces: { $sum: '$items.quantity' },
            },
          },
          { $sort: { value: -1 } },
        ]),
        Invoice.aggregate([
          { $match: invoiceMatch },
          { $unwind: '$items' },
          {
            $group: {
              _id: { size: '$items.size', color: '$items.color', sku: '$items.sku', name: '$items.name' },
              pieces: { $sum: '$items.quantity' },
              value: { $sum: '$items.lineTotal' },
            },
          },
          { $sort: { pieces: -1 } },
          { $limit: 20 },
        ]),
        Payment.aggregate([
          { $match: { date: { $gte: from, $lte: to }, amount: { $gt: 0 } } },
          { $group: { _id: '$method', amount: { $sum: '$amount' }, count: { $sum: 1 } } },
          { $sort: { amount: -1 } },
        ]),
        Expense.aggregate([
          { $match: { date: { $gte: from, $lte: to } } },
          { $group: { _id: '$category', amount: { $sum: '$amount' } } },
          { $sort: { amount: -1 } },
        ]),
        Invoice.find({ balance: { $gt: 0 }, status: { $ne: 'cancelled' } })
          .select('invoiceNumber invoiceDate customerSnapshot total paid balance')
          .sort({ invoiceDate: 1 })
          .limit(30)
          .lean(),
        TailoringOrder.find({ balance: { $gt: 0 }, status: { $ne: 'cancelled' } })
          .select('orderNumber createdAt customerSnapshot total paid balance deliveryDate status')
          .sort({ deliveryDate: 1 })
          .limit(30)
          .lean(),
      ])
    : [[], [], [], [], [], [], [], [], []];

  const [
    invoiceAgg,
    retailSeries,
    orderAgg,
    bespokeSeries,
    categoryPerformance,
    variantPerformance,
    paymentMix,
    expenseAgg,
    invoicesOutstanding,
    ordersOutstanding,
  ] = common;

  const stockAgg = await Product.aggregate([
    { $match: { active: true } },
    { $unwind: '$variants' },
    {
      $group: {
        _id: '$category',
        units: { $sum: '$variants.stock' },
        value: { $sum: { $multiply: ['$variants.stock', '$variants.purchasePrice'] } },
        retailValue: { $sum: { $multiply: ['$variants.stock', '$variants.sellingPrice'] } },
        skus: { $sum: 1 },
      },
    },
    { $sort: { value: -1 } },
  ]);

  const lowStock = await Product.aggregate([
    { $match: { active: true } },
    { $unwind: '$variants' },
    { $match: { $expr: { $lte: ['$variants.stock', '$variants.reorderLevel'] } } },
    {
      $project: {
        _id: 0,
        productId: '$_id',
        name: 1,
        code: 1,
        category: 1,
        sku: '$variants.sku',
        size: '$variants.size',
        color: '$variants.color',
        stock: '$variants.stock',
        reorderLevel: '$variants.reorderLevel',
        sellingPrice: '$variants.sellingPrice',
      },
    },
    { $sort: { stock: 1 } },
    { $limit: 50 },
  ]);

  const fabricAgg = await FabricRoll.aggregate([
    { $group: {
      _id: '$fabric',
      availableQty: { $sum: '$availableQty' },
      reservedQty: { $sum: '$reservedQty' },
      issuedQty: { $sum: '$issuedQty' },
      consumedQty: { $sum: '$consumedQty' },
      wastageQty: { $sum: '$wastageQty' },
      returnedQty: { $sum: '$returnedQty' },
      value: { $sum: { $multiply: ['$availableQty', '$costPerMetre'] } },
      rolls: { $sum: 1 },
    } },
  ]);
  const fabricIds = fabricAgg.map((row) => row._id);
  const fabricDocs = await Fabric.find({ _id: { $in: fabricIds } }).select('name code color fabricType').lean();
  const fabricMap = new Map(fabricDocs.map((row) => [String(row._id), row]));
  const fabricBalances = fabricAgg.map((row) => ({
    ...fabricMap.get(String(row._id)),
    ...row,
    wastagePercent: row.issuedQty ? Math.round((row.wastageQty / row.issuedQty) * 1000) / 10 : 0,
  }));

  let production = [];
  let tailorProductivity = [];
  if (canSeeProduction) {
    const stageAgg = await JobCard.aggregate([
      { $match: { status: 'active' } },
      { $group: { _id: '$currentStage', count: { $sum: 1 } } },
    ]);
    const stageMap = new Map(stageAgg.map((row) => [row._id, row.count]));
    production = PRODUCTION_STAGES.map((stage) => ({
      key: stage.key,
      label: stage.label,
      count: stageMap.get(stage.key) || 0,
    }));

    const jobs = await JobCard.find({ tailor: { $ne: null } }).lean();
    const tailorMap = new Map();
    jobs.forEach((job) => {
      const key = String(job.tailor);
      const current = tailorMap.get(key) || {
        tailor: job.tailorName,
        active: 0,
        completed: 0,
        dueSoon: 0,
        overdue: 0,
        total: 0,
      };
      current.total += 1;
      if (job.status === 'active') current.active += 1;
      if (job.status === 'completed') current.completed += 1;
      if (job.status === 'active' && new Date(job.dueDate) < new Date()) current.overdue += 1;
      const days = Math.ceil((new Date(job.dueDate) - new Date()) / (1000 * 60 * 60 * 24));
      if (job.status === 'active' && days >= 0 && days <= 3) current.dueSoon += 1;
      tailorMap.set(key, current);
    });
    tailorProductivity = Array.from(tailorMap.values()).sort((a, b) => b.completed - a.completed);
  }

  const invoices = invoiceAgg[0] || { invoices: 0, gross: 0, returns: 0, paid: 0, outstanding: 0, taxable: 0, tax: 0, pieces: 0 };
  const orders = orderAgg[0] || {
    orders: 0,
    contracted: 0,
    collected: 0,
    outstanding: 0,
    delivered: 0,
    active: 0,
    overdue: 0,
    quantity: 0,
  };
  const retailMap = new Map(retailSeries.map((row) => [row._id, row]));
  const bespokeMap = new Map(bespokeSeries.map((row) => [row._id, row]));
  const days = [];
  const cursor = new Date(from);
  while (cursor <= to && days.length < 180) {
    const key = dateKey(cursor);
    days.push({
      date: key,
      label: cursor.toLocaleDateString('en-IN', { day: '2-digit', month: 'short' }),
      retail: retailMap.get(key)?.retail || 0,
      bespoke: bespokeMap.get(key)?.bespoke || 0,
      invoices: retailMap.get(key)?.invoices || 0,
      pieces: retailMap.get(key)?.pieces || 0,
    });
    cursor.setDate(cursor.getDate() + 1);
  }

  const expenses = expenseAgg.reduce((sum, row) => sum + row.amount, 0);
  const netInvoiceSales = invoices.gross - invoices.returns;
  const result = {
    mode: isFinance ? 'management' : 'inventory',
    range: { from, to },
    salesSummary: isFinance
      ? {
          invoiceSales: invoices.gross,
          returns: invoices.returns,
          netSales: netInvoiceSales,
          pieces: invoices.pieces,
          invoices: invoices.invoices,
          averageTicket: invoices.invoices ? Math.round(netInvoiceSales / invoices.invoices) : 0,
          taxable: invoices.taxable,
          tax: invoices.tax,
          collected: invoices.paid,
          outstanding: invoices.outstanding,
          tailoringContracted: orders.contracted,
          tailoringDelivered: orders.delivered,
          tailoringActive: orders.active,
          tailoringOutstanding: orders.outstanding,
          overdueOrders: orders.overdue,
          totalRevenue: netInvoiceSales + orders.delivered,
          totalExpenses: expenses,
        }
      : null,
    salesSeries: isFinance ? days : [],
    categoryPerformance: isFinance ? categoryPerformance.map((row) => ({ name: row._id, value: row.value, pieces: row.pieces })) : [],
    variantPerformance: isFinance
      ? variantPerformance.map((row) => ({
          name: row._id.name,
          sku: row._id.sku,
          size: row._id.size,
          color: row._id.color,
          pieces: row.pieces,
          value: row.value,
        }))
      : [],
    readyMadeVsCustom: isFinance
      ? [
          { name: 'Ready-made', value: netInvoiceSales },
          { name: 'Bespoke delivered', value: orders.delivered },
        ]
      : [],
    paymentMix,
    expenseBreakdown: expenseAgg,
    stock: {
      byCategory: stockAgg,
      totals: {
        units: stockAgg.reduce((sum, row) => sum + row.units, 0),
        value: stockAgg.reduce((sum, row) => sum + row.value, 0),
        retailValue: stockAgg.reduce((sum, row) => sum + row.retailValue, 0),
        skus: stockAgg.reduce((sum, row) => sum + row.skus, 0),
      },
      lowStock,
    },
    fabrics: {
      balances: fabricBalances,
      totalAvailable: fabricBalances.reduce((sum, row) => sum + row.availableQty, 0),
      totalReserved: fabricBalances.reduce((sum, row) => sum + row.reservedQty, 0),
      totalWastage: fabricBalances.reduce((sum, row) => sum + row.wastageQty, 0),
      totalConsumed: fabricBalances.reduce((sum, row) => sum + row.consumedQty, 0),
      totalReturned: fabricBalances.reduce((sum, row) => sum + (row.returnedQty || 0), 0),
      totalIssuedOutstanding: fabricBalances.reduce(
        (sum, row) =>
          sum +
          Math.max(0, row.issuedQty - row.consumedQty - row.wastageQty - (row.returnedQty || 0)),
        0,
      ),
      value: fabricBalances.reduce((sum, row) => sum + row.value, 0),
    },
    production,
    tailorProductivity,
    receivables: {
      invoices: isFinance ? invoicesOutstanding : [],
      tailoring: isFinance ? ordersOutstanding : [],
      total: isFinance
        ? invoicesOutstanding.reduce((sum, row) => sum + row.balance, 0) +
          ordersOutstanding.reduce((sum, row) => sum + row.balance, 0)
        : 0,
    },
  };

  res.json({ success: true, data: result });
});
