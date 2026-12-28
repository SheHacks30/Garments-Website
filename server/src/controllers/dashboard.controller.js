import Invoice from '../models/Invoice.js';
import TailoringOrder from '../models/TailoringOrder.js';
import JobCard from '../models/JobCard.js';
import Product from '../models/Product.js';
import Customer from '../models/Customer.js';
import Payment from '../models/Payment.js';
import Expense from '../models/Expense.js';
import Appointment from '../models/Appointment.js';
import InventoryMovement from '../models/InventoryMovement.js';
import InventoryAdjustment from '../models/InventoryAdjustment.js';
import { asyncHandler } from '../utils/async-handler.js';
import { addDays, endOfDay, startOfMonth } from '../utils/dateline.js';
import { PRODUCTION_STAGES } from '../utils/stage.js';

const growth = (current, previous) => {
  if (!previous) return current > 0 ? 100 : 0;
  return Math.round(((current - previous) / previous) * 1000) / 10;
};

const dateKey = (value) => new Date(value).toISOString().slice(0, 10);

export const getDashboard = asyncHandler(async (req, res) => {
  const now = new Date();
  const monthStart = startOfMonth(now);
  const previousMonthStart = startOfMonth(new Date(now.getFullYear(), now.getMonth() - 1, 1));
  const previousMonthEnd = new Date(monthStart.getTime() - 1);
  const chartStart = addDays(now, -13);
  const isFinance = req.permissions.includes('finance.view');
  const mode = isFinance ? 'management' : req.permissions.includes('pos.sell') ? 'sales' : 'inventory';
  const personalInvoiceFilter = mode === 'sales' ? { createdBy: req.user._id } : {};
  const personalOrderFilter = mode === 'sales' ? { createdBy: req.user._id } : {};

  // Inventory custodians receive a stock-only surface. No sales, client or financial aggregates leave the server.
  if (mode === 'inventory') {
    const [stockAgg, lowStockItems, stockByCategory, pendingAdjustments, recentMovements] = await Promise.all([
      Product.aggregate([
        { $match: { active: true } },
        { $unwind: '$variants' },
        {
          $group: {
            _id: null,
            units: { $sum: '$variants.stock' },
            skus: { $sum: 1 },
            stockValue: { $sum: { $multiply: ['$variants.stock', '$variants.purchasePrice'] } },
            lowStock: {
              $sum: {
                $cond: [
                  { $and: [{ $lte: ['$variants.stock', '$variants.reorderLevel'] }, { $gt: ['$variants.stock', 0] }] },
                  1,
                  0,
                ],
              },
            },
            outOfStock: { $sum: { $cond: [{ $lte: ['$variants.stock', 0] }, 1, 0] } },
          },
        },
      ]),
      Product.aggregate([
        { $match: { active: true } },
        { $unwind: '$variants' },
        { $match: { $expr: { $lte: ['$variants.stock', '$variants.reorderLevel'] } } },
        { $sort: { 'variants.stock': 1 } },
        { $limit: 7 },
        { $project: { _id: 1, name: 1, code: 1, category: 1, variant: '$variants', visual: 1 } },
      ]),
      Product.aggregate([
        { $match: { active: true } },
        { $unwind: '$variants' },
        {
          $group: {
            _id: '$category',
            units: { $sum: '$variants.stock' },
            value: { $sum: { $multiply: ['$variants.stock', '$variants.purchasePrice'] } },
          },
        },
        { $sort: { value: -1 } },
      ]),
      InventoryAdjustment.countDocuments({ status: 'pending' }),
      InventoryMovement.find().sort({ createdAt: -1 }).limit(8).lean(),
    ]);
    const stock = stockAgg[0] || { units: 0, skus: 0, stockValue: 0, lowStock: 0, outOfStock: 0 };
    return res.json({
      success: true,
      data: {
        mode,
        range: { from: monthStart, to: now },
        kpis: {
          stockUnits: stock.units,
          skus: stock.skus,
          stockValue: stock.stockValue,
          lowStock: stock.lowStock,
          outOfStock: stock.outOfStock,
          pendingAdjustments,
        },
        categoryMix: stockByCategory.map((row) => ({ name: row._id, units: row.units, value: row.value })),
        lowStockItems,
        recentMovements,
      },
    });
  }

  const invoiceMatch = { invoiceDate: { $gte: monthStart }, status: { $ne: 'cancelled' }, ...personalInvoiceFilter };
  const previousInvoiceMatch = {
    invoiceDate: { $gte: previousMonthStart, $lte: previousMonthEnd },
    status: { $ne: 'cancelled' },
    ...personalInvoiceFilter,
  };
  const orderMatch = { createdAt: { $gte: monthStart }, status: { $ne: 'cancelled' }, ...personalOrderFilter };
  const previousOrderMatch = {
    createdAt: { $gte: previousMonthStart, $lte: previousMonthEnd },
    status: { $ne: 'cancelled' },
    ...personalOrderFilter,
  };

  const commonQueries = [
    Invoice.aggregate([
      { $match: invoiceMatch },
      {
        $group: {
          _id: null,
          count: { $sum: 1 },
          gross: { $sum: '$total' },
          returns: { $sum: '$returnedAmount' },
          paid: { $sum: '$paid' },
          outstanding: { $sum: '$balance' },
          pieces: { $sum: { $sum: '$items.quantity' } },
        },
      },
    ]),
    Invoice.aggregate([
      { $match: previousInvoiceMatch },
      {
        $group: {
          _id: null,
          gross: { $sum: '$total' },
          returns: { $sum: '$returnedAmount' },
        },
      },
    ]),
    TailoringOrder.aggregate([
      { $match: orderMatch },
      {
        $group: {
          _id: null,
          count: { $sum: 1 },
          contracted: { $sum: '$total' },
          collected: { $sum: '$paid' },
          outstanding: { $sum: '$balance' },
          delivered: { $sum: { $cond: [{ $eq: ['$status', 'delivered'] }, '$total', 0] } },
          active: {
            $sum: { $cond: [{ $not: { $in: ['$status', ['delivered', 'cancelled']] } }, 1, 0] },
          },
        },
      },
    ]),
    TailoringOrder.countDocuments({ status: { $nin: ['delivered', 'cancelled'] }, ...personalOrderFilter }),
    Product.aggregate([
      { $match: { active: true } },
      { $unwind: '$variants' },
      {
        $group: {
          _id: null,
          units: { $sum: '$variants.stock' },
          skus: { $sum: 1 },
          stockValue: { $sum: { $multiply: ['$variants.stock', '$variants.purchasePrice'] } },
          lowStock: {
            $sum: {
              $cond: [
                { $and: [{ $lte: ['$variants.stock', '$variants.reorderLevel'] }, { $gt: ['$variants.stock', 0] }] },
                1,
                0,
              ],
            },
          },
          outOfStock: { $sum: { $cond: [{ $lte: ['$variants.stock', 0] }, 1, 0] } },
        },
      },
    ]),
    Customer.countDocuments({ active: true }),
    Invoice.aggregate([
      {
        $match: {
          invoiceDate: { $gte: chartStart },
          status: { $ne: 'cancelled' },
          ...personalInvoiceFilter,
        },
      },
      {
        $group: {
          _id: { $dateToString: { format: '%Y-%m-%d', date: '$invoiceDate' } },
          retail: { $sum: { $subtract: ['$total', '$returnedAmount'] } },
          pieces: { $sum: { $sum: '$items.quantity' } },
        },
      },
      { $sort: { _id: 1 } },
    ]),
    TailoringOrder.aggregate([
      { $match: { createdAt: { $gte: chartStart }, status: { $ne: 'cancelled' }, ...personalOrderFilter } },
      {
        $group: {
          _id: { $dateToString: { format: '%Y-%m-%d', date: '$createdAt' } },
          bespoke: { $sum: '$total' },
        },
      },
      { $sort: { _id: 1 } },
    ]),
  ];

  const [invoiceAgg, previousInvoiceAgg, orderAgg, activeOrderCount, stockAgg, clientCount, retailSeries, bespokeSeries] =
    await Promise.all(commonQueries);

  const sales = invoiceAgg[0] || { count: 0, gross: 0, returns: 0, paid: 0, outstanding: 0, pieces: 0 };
  const previousSales = previousInvoiceAgg[0] || { gross: 0, returns: 0 };
  const orders = orderAgg[0] || {
    count: 0,
    contracted: 0,
    collected: 0,
    outstanding: 0,
    delivered: 0,
    active: 0,
  };
  const stock = stockAgg[0] || { units: 0, skus: 0, stockValue: 0, lowStock: 0, outOfStock: 0 };

  const retailSeriesMap = new Map(retailSeries.map((row) => [row._id, row]));
  const bespokeSeriesMap = new Map(bespokeSeries.map((row) => [row._id, row]));
  const salesSeries = Array.from({ length: 14 }).map((_, index) => {
    const day = addDays(chartStart, index);
    const key = dateKey(day);
    return {
      date: key,
      label: day.toLocaleDateString('en-IN', { day: '2-digit', month: 'short' }),
      retail: retailSeriesMap.get(key)?.retail || 0,
      bespoke: bespokeSeriesMap.get(key)?.bespoke || 0,
      pieces: retailSeriesMap.get(key)?.pieces || 0,
    };
  });

  const categoryAgg = await Invoice.aggregate([
    { $match: { invoiceDate: { $gte: monthStart }, status: { $ne: 'cancelled' }, ...personalInvoiceFilter } },
    { $unwind: '$items' },
    {
      $lookup: { from: 'products', localField: 'items.product', foreignField: '_id', as: 'product' },
    },
    { $unwind: { path: '$product', preserveNullAndEmptyArrays: true } },
    {
      $group: {
        _id: { $ifNull: ['$product.category', 'Ready-made'] },
        value: { $sum: '$items.lineTotal' },
        pieces: { $sum: '$items.quantity' },
      },
    },
    { $sort: { value: -1 } },
    { $limit: 6 },
  ]);

  const lowStockItems = await Product.aggregate([
    { $match: { active: true } },
    { $unwind: '$variants' },
    {
      $match: {
        $expr: { $lte: ['$variants.stock', '$variants.reorderLevel'] },
      },
    },
    { $sort: { 'variants.stock': 1 } },
    { $limit: 7 },
    {
      $project: {
        _id: 1,
        name: 1,
        code: 1,
        category: 1,
        variant: '$variants',
        visual: 1,
      },
    },
  ]);

  const topProducts = await Invoice.aggregate([
    { $match: { invoiceDate: { $gte: chartStart }, status: { $ne: 'cancelled' }, ...personalInvoiceFilter } },
    { $unwind: '$items' },
    {
      $group: {
        _id: '$items.sku',
        name: { $first: '$items.name' },
        size: { $first: '$items.size' },
        color: { $first: '$items.color' },
        pieces: { $sum: '$items.quantity' },
        value: { $sum: '$items.lineTotal' },
      },
    },
    { $sort: { pieces: -1, value: -1 } },
    { $limit: 5 },
  ]);

  const nowEnd = endOfDay(addDays(now, 7));
  const upcomingDeliveries = req.permissions.includes('tailoring.view')
    ? await TailoringOrder.find({
        deliveryDate: { $gte: new Date(new Date().setHours(0, 0, 0, 0)), $lte: nowEnd },
        status: { $nin: ['delivered', 'cancelled'] },
        ...personalOrderFilter,
      })
        .select('orderNumber customerSnapshot garmentType deliveryDate priority status balance tailorName')
        .sort({ deliveryDate: 1 })
        .limit(5)
        .lean()
    : [];

  const appointments = req.permissions.includes('appointments.manage')
    ? await Appointment.find({
        scheduledAt: { $gte: now, $lte: nowEnd },
        status: 'scheduled',
      })
        .sort({ scheduledAt: 1 })
        .limit(4)
        .lean()
    : [];

  let production = [];
  let recentInvoices = [];
  let recentOrders = [];
  let recentPayments = [];
  let expenses = 0;
  let expenseBreakdown = [];
  let pendingAdjustments = 0;
  let recentMovements = [];

  if (req.permissions.includes('production.view')) {
    const stages = await JobCard.aggregate([
      { $match: { status: { $in: ['active', 'completed'] } } },
      { $group: { _id: '$currentStage', count: { $sum: 1 } } },
    ]);
    const stageMap = new Map(stages.map((row) => [row._id, row.count]));
    production = PRODUCTION_STAGES.map((stage) => ({
      key: stage.key,
      label: stage.label,
      count: stageMap.get(stage.key) || 0,
    }));
  }
  if (req.permissions.includes('sales.view')) {
    recentInvoices = await Invoice.find({ status: { $ne: 'cancelled' }, ...personalInvoiceFilter })
      .select('invoiceNumber invoiceDate customerSnapshot total paid balance paymentStatus items')
      .sort({ invoiceDate: -1 })
      .limit(5)
      .lean();
  }
  if (req.permissions.includes('tailoring.view')) {
    recentOrders = await TailoringOrder.find({ ...personalOrderFilter })
      .select('orderNumber createdAt customerSnapshot garmentType total balance status deliveryDate tailorName')
      .sort({ createdAt: -1 })
      .limit(4)
      .lean();
  }
  if (isFinance) {
    const [expenseAgg, paymentRows, adjustmentCount] = await Promise.all([
      Expense.aggregate([
        { $match: { date: { $gte: monthStart } } },
        { $group: { _id: '$category', amount: { $sum: '$amount' } } },
        { $sort: { amount: -1 } },
      ]),
      Payment.find({ date: { $gte: monthStart } }).sort({ date: -1 }).limit(6).lean(),
      InventoryAdjustment.countDocuments({ status: 'pending' }),
    ]);
    expenseBreakdown = expenseAgg;
    expenses = expenseAgg.reduce((sum, row) => sum + row.amount, 0);
    recentPayments = paymentRows;
    pendingAdjustments = adjustmentCount;
  }

  const monthRevenue = isFinance ? sales.gross - sales.returns + orders.delivered : sales.gross - sales.returns;
  const previousRevenue = isFinance
    ? previousSales.gross - previousSales.returns
    : previousSales.gross - previousSales.returns;

  const payload = {
    mode,
    range: { from: monthStart, to: now },
    kpis: {
      revenue: monthRevenue,
      revenueGrowth: growth(monthRevenue, previousRevenue),
      retailSales: sales.gross - sales.returns,
      retailPieces: sales.pieces,
      retailInvoices: sales.count,
      bespokeContracted: orders.contracted,
      bespokeDelivered: orders.delivered,
      activeOrders: activeOrderCount,
      lowStock: stock.lowStock,
      outOfStock: stock.outOfStock,
      stockUnits: stock.units,
      skus: stock.skus,
      stockValue: stock.stockValue,
      clients: clientCount,
      receivables: isFinance ? sales.outstanding + orders.outstanding : null,
      expenses: isFinance ? expenses : null,
      collected: isFinance ? sales.paid + orders.collected : null,
      pendingAdjustments,
    },
    salesSeries,
    categoryMix: categoryAgg.map((row) => ({ name: row._id, value: row.value, pieces: row.pieces })),
    production,
    lowStockItems,
    topProducts,
    upcomingDeliveries,
    appointments,
    recentInvoices,
    recentOrders,
    recentPayments: isFinance ? recentPayments : [],
    expenseBreakdown,
    recentMovements,
  };

  res.json({ success: true, data: payload });
});
