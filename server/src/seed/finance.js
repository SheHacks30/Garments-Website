import mongoose from 'mongoose';
import Payment from '../models/Payment.js';
import Expense from '../models/Expense.js';
import TailorPayout from '../models/TailorPayout.js';
import DailyClosing from '../models/DailyClosing.js';
import NotificationLog from '../models/NotificationLog.js';
import AuditLog from '../models/AuditLog.js';
import InventoryAdjustment from '../models/InventoryAdjustment.js';
import Counter from '../models/Counter.js';
import { expenseSeed } from './catalogue.js';
import { endOfDay, financialYearLabel, startOfDay } from '../utils/dateline.js';
import {
  addDays,
  chance,
  daysAgo,
  financialYear,
  pick,
  randInt,
  sequence,
} from './support.js';

async function seedExpenses(ctx) {
  const expenses = [];
  const now = new Date();
  const currentMonth = now.getMonth();
  const currentYear = now.getFullYear();
  for (const monthOffset of [0, -1, -2, -3]) {
    for (const [index, template] of expenseSeed.entries()) {
      if (monthOffset === 0 && template.dayOfMonth > now.getDate()) continue;
      const date = new Date(currentYear, currentMonth + monthOffset, template.dayOfMonth, 11 + (index % 6), 0, 0, 0);
      const factor = 1 + (Math.abs(monthOffset) % 3) * 0.013;
      const amount = Math.round(template.amount * factor);
      const expense = await Expense.create({
        expenseNumber: `ATL/EXP/${financialYear()}/${sequence(ctx.sequences, 'expense', 4)}`,
        category: template.category,
        amount,
        date,
        paymentMethod: template.method,
        payee: template.payee,
        reference: `HOUSE-${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${index + 1}`,
        notes: template.notes,
        createdBy: ctx.byRole.accountant._id,
        createdByName: ctx.byRole.accountant.name,
        createdAt: date,
        updatedAt: date,
      });
      expenses.push(expense);
    }
  }
  return expenses;
}

async function seedSupplierPayments(ctx) {
  const payments = [];
  const receivedOrders = ctx.purchaseOrders.filter((po) => ['received', 'partial'].includes(po.status));
  for (const [index, po] of receivedOrders.entries()) {
    const receivedValue = po.items.reduce((sum, line) => sum + line.unitCost * line.receivedQty, 0);
    if (!receivedValue) continue;
    const amount = index === 0 ? receivedValue : Math.round(receivedValue * 0.55);
    const date = addDays(po.receivedAt || po.orderDate, 5 + index * 2);
    const payment = await Payment.create({
      receiptNumber: `ATL/PAY/${financialYear()}/${sequence(ctx.sequences, 'supplierPayment', 5)}`,
      type: 'supplier_payment',
      amount,
      method: index === 0 ? 'bank_transfer' : 'upi',
      reference: `NEFT-${randInt(100000, 999999)}`,
      date,
      supplier: po.supplier,
      supplierName: po.supplierSnapshot?.name,
      notes: `Payment against ${po.poNumber}`,
      createdBy: ctx.byRole.accountant._id,
      createdByName: ctx.byRole.accountant.name,
      createdAt: date,
    });
    payments.push(payment);
  }
  return payments;
}

async function seedTailorPayouts(ctx, expenses) {
  const payouts = [];
  const tailorByName = new Map(ctx.tailors.map((tailor) => [tailor.name, tailor]));
  const payoutExpenses = expenses.filter((expense) => expense.category === 'tailor_payout');
  for (const expense of payoutExpenses) {
    const tailor = tailorByName.get(expense.payee);
    if (!tailor) continue;
    const payout = await TailorPayout.create({
      payoutNumber: `ATL/TPAY/${financialYear()}/${sequence(ctx.sequences, 'tailorPayout', 4)}`,
      tailor: tailor._id,
      tailorName: tailor.name,
      amount: expense.amount,
      method: expense.paymentMethod,
      date: expense.date,
      reference: expense.reference,
      expense: expense._id,
      notes: expense.notes,
      createdBy: ctx.byRole.accountant._id,
      createdByName: ctx.byRole.accountant.name,
      createdAt: expense.date,
      updatedAt: expense.date,
    });
    payouts.push(payout);
  }
  return payouts;
}

async function seedClosings(ctx, allPayments, expenses) {
  const closings = [];
  for (let offset = 1; offset <= 4; offset += 1) {
    const date = addDays(new Date(), -offset);
    const from = startOfDay(date);
    const to = endOfDay(date);
    const dailyPayments = allPayments.filter((payment) => new Date(payment.date) >= from && new Date(payment.date) <= to);
    const dailyExpenses = expenses.filter(
      (expense) =>
        expense.paymentMethod === 'cash' &&
        new Date(expense.date) >= from &&
        new Date(expense.date) <= to,
    );
    const cashIn = dailyPayments
      .filter((payment) => payment.method === 'cash' && payment.amount > 0)
      .reduce((sum, payment) => sum + payment.amount, 0);
    const refunds = Math.abs(
      dailyPayments
        .filter((payment) => payment.method === 'cash' && payment.amount < 0)
        .reduce((sum, payment) => sum + payment.amount, 0),
    );
    const cashExpenses = dailyExpenses.reduce((sum, expense) => sum + expense.amount, 0);
    const openingCash = 3500000 + (4 - offset) * 125000;
    const expectedCash = openingCash + cashIn - refunds - cashExpenses;
    const countedCash = expectedCash + (chance(0.35) ? pick([-50000, 0, 10000, 20000]) : 0);
    const closing = await DailyClosing.create({
      date: startOfDay(date),
      openingCash,
      cashSales: cashIn,
      customerReceipts: cashIn,
      refunds,
      cashExpenses,
      expectedCash,
      countedCash: Math.max(0, countedCash),
      difference: countedCash - expectedCash,
      notes: offset === 1 ? 'Counter cash counted in the presence of the manager.' : 'End-of-day drawer count.',
      closedBy: ctx.byRole.accountant._id,
      closedByName: ctx.byRole.accountant.name,
      createdAt: endOfDay(date),
      updatedAt: endOfDay(date),
    });
    closings.push(closing);
  }
  return closings;
}

async function seedNotifications(ctx) {
  const clientByCode = ctx.customerByCode;
  const deliveredOrder = ctx.tailoringOrders.find((order) => order.status === 'delivered');
  const readyOrder = ctx.tailoringOrders.find((order) => order.status === 'ready');
  const trialOrder = ctx.tailoringOrders.find((order) => order.status === 'trial');
  const newestInvoice = ctx.invoices[0];
  const entries = [
    {
      type: 'order_confirmation',
      customer: clientByCode.get('ATL-C0012'),
      channel: 'whatsapp',
      message: 'Dear Tara, your first Automora shirt commission ATL/ORD/2026-27/0008 is confirmed. We will welcome you for a fitting shortly. — Automora Atelier',
      orderReference: 'ATL/ORD/2026-27/0008',
      createdAt: daysAgo(4, 12, 20),
    },
    {
      type: 'payment_receipt',
      customer: clientByCode.get('ATL-C0004'),
      channel: 'whatsapp',
      message: 'Dear Mira, we have received the balance against your ivory dinner jacket. Thank you for allowing us to make it for you.',
      orderReference: deliveredOrder?.orderNumber || 'ATL/ORD/2026-27/0001',
      createdAt: daysAgo(10, 15, 30),
    },
    {
      type: 'ready_for_delivery',
      customer: clientByCode.get('ATL-C0003'),
      channel: 'email',
      message: `Dear Kabir, ${readyOrder?.orderNumber || 'your commission'} is pressed and ready for collection at the atelier.`,
      orderReference: readyOrder?.orderNumber || '',
      createdAt: daysAgo(1, 17, 10),
    },
    {
      type: 'trial_reminder',
      customer: clientByCode.get('ATL-C0002'),
      channel: 'whatsapp',
      message: 'A gentle reminder: your shirt trial is held in two days at 4:30pm. Please allow forty-five minutes.',
      orderReference: trialOrder?.orderNumber || '',
      createdAt: daysAgo(0, 9, 30),
    },
    {
      type: 'ready_for_delivery',
      customer: clientByCode.get('ATL-C0008'),
      channel: 'whatsapp',
      message: 'Dear Devika, your ivory jacket is entering final inspection. We will confirm collection tomorrow morning.',
      orderReference: 'ATL/ORD/2026-27/0007',
      createdAt: daysAgo(0, 10, 15),
    },
    {
      type: 'payment_reminder',
      customer: clientByCode.get('ATL-C0011'),
      channel: 'whatsapp',
      message: 'Dear Vivaan, a balance remains on your wedding jacket as we complete the final fitting. Our team can assist with payment at collection.',
      orderReference: 'ATL/ORD/2026-27/0004',
      createdAt: daysAgo(2, 12, 20),
    },
    {
      type: 'payment_receipt',
      customer: clientByCode.get('ATL-C0014'),
      channel: 'email',
      message: `Thank you, Ananya. Your payment against ${newestInvoice?.invoiceNumber || 'your purchase'} has been received.`,
      orderReference: newestInvoice?.invoiceNumber || '',
      createdAt: daysAgo(0, 14, 5),
    },
    {
      type: 'custom',
      customer: clientByCode.get('ATL-C0009'),
      channel: 'whatsapp',
      message: 'Naina, the silk pocket squares from the festive edit have arrived. We have set aside two in champagne for you.',
      orderReference: '',
      createdAt: daysAgo(3, 16, 0),
    },
  ];

  const docs = [];
  for (const entry of entries) {
    const customer = entry.customer;
    if (!customer) continue;
    const doc = await NotificationLog.create({
      type: entry.type,
      channel: entry.channel,
      customer: customer._id,
      customerName: customer.name,
      recipient: entry.channel === 'email' ? customer.email : customer.mobile || customer.email,
      template: entry.type,
      message: entry.message,
      orderReference: entry.orderReference,
      status: 'simulated',
      provider: 'simulation',
      providerResponse: 'Simulation only — connect WhatsApp, SMS or email credentials for live delivery.',
      sentAt: entry.createdAt,
      consentBasis: 'transactional',
      createdBy:
        entry.channel === 'email'
          ? ctx.byRole.sales._id
          : ctx.byRole.sales._id,
      createdByName: ctx.byRole.sales.name,
      createdAt: entry.createdAt,
      updatedAt: entry.createdAt,
    });
    docs.push(doc);
  }
  return docs;
}

async function seedAudit(ctx) {
  const owner = ctx.byRole.owner;
  const manager = ctx.byRole.manager;
  const inventory = ctx.byRole.inventory;
  const events = [];
  const recentInvoices = [...ctx.invoices].sort((a, b) => new Date(b.invoiceDate) - new Date(a.invoiceDate)).slice(0, 6);
  recentInvoices.forEach((invoice, index) => {
    events.push({
      actor: invoice.createdBy,
      actorName: invoice.createdByName,
      actorRole: index % 3 === 0 ? 'manager' : 'sales',
      action: 'invoice.posted',
      entityType: 'Invoice',
      entityId: invoice._id,
      entityLabel: invoice.invoiceNumber,
      after: {
        total: invoice.total,
        taxTotal: invoice.taxTotal,
        discountPercent: invoice.discountPercent,
        items: invoice.items.map((line) => ({ sku: line.sku, quantity: line.quantity })),
      },
      createdAt: new Date(invoice.invoiceDate),
    });
  });
  ctx.invoices.slice(0, 5).forEach((invoice, index) => {
    events.push({
      actor: ctx.byRole.sales._id,
      actorName: ctx.byRole.sales.name,
      actorRole: 'sales',
      action: 'auth.login',
      entityType: 'User',
      entityId: ctx.byRole.sales._id,
      entityLabel: ctx.byRole.sales.email,
      metadata: { role: 'sales', device: index % 2 === 0 ? 'Atelier iPad' : 'Counter desktop' },
      createdAt: daysAgo(index + 1, 10, 2),
    });
  });
  ctx.tailoringOrders.slice(0, 7).forEach((order, index) => {
    events.push({
      actor: order.createdBy,
      actorName: order.createdByName,
      actorRole: order.createdByName === manager.name ? 'manager' : 'sales',
      action: 'tailoring_order.created',
      entityType: 'TailoringOrder',
      entityId: order._id,
      entityLabel: order.orderNumber,
      after: {
        customer: order.customerSnapshot?.name,
        garmentType: order.garmentType,
        total: order.total,
        deliveryDate: order.deliveryDate,
        measurementVersion: order.measurementVersion,
      },
      createdAt: new Date(order.bookingDate),
    });
    events.push({
      actor: index % 2 === 0 ? ctx.tailorUser._id : manager._id,
      actorName: index % 2 === 0 ? ctx.tailorUser.name : manager.name,
      actorRole: index % 2 === 0 ? 'tailor' : 'manager',
      action: 'production.stage_updated',
      entityType: 'JobCard',
      entityId: order.jobCard,
      entityLabel: order.orderNumber,
      after: { to: order.status, orderNumber: order.orderNumber },
      createdAt: daysAgo(Math.max(1, index + 1), 17, 15),
    });
  });
  const adjustment = ctx.pendingAdjustment;
  if (adjustment) {
    events.push({
      actor: inventory._id,
      actorName: inventory.name,
      actorRole: 'inventory',
      action: 'inventory.adjustment_requested',
      entityType: 'InventoryAdjustment',
      entityId: adjustment._id,
      entityLabel: adjustment.adjustmentNumber,
      metadata: {
        sku: adjustment.sku,
        type: adjustment.type,
        quantity: adjustment.quantity,
        reason: adjustment.reason,
      },
      createdAt: new Date(adjustment.createdAt),
    });
  }
  events.push({
    actor: owner._id,
    actorName: owner.name,
    actorRole: 'owner',
    action: 'settings.updated',
    entityType: 'Settings',
    entityId: ctx.settings._id,
    entityLabel: 'House configuration',
    after: { taxMode: ctx.settings.tax?.pricesIncludeTax ? 'inclusive' : 'exclusive', paymentModes: ctx.settings.paymentModes },
    createdAt: daysAgo(11, 9, 45),
  });
  events.push({
    actor: manager._id,
    actorName: manager.name,
    actorRole: 'manager',
    action: 'sales_return.posted',
    entityType: 'SalesReturn',
    entityId: ctx.salesReturns[0]?._id || null,
    entityLabel: ctx.salesReturns[0]?.creditNoteNumber || 'Credit note',
    after: ctx.salesReturns[0]
      ? { invoice: ctx.salesReturns[0].invoiceNumber, total: ctx.salesReturns[0].total, reason: ctx.salesReturns[0].reason }
      : null,
    createdAt: daysAgo(12, 14, 20),
  });
  events.push({
    actor: ctx.byRole.accountant._id,
    actorName: ctx.byRole.accountant.name,
    actorRole: 'accountant',
    action: 'expense.created',
    entityType: 'Expense',
    entityId: ctx.expenses[0]?._id || null,
    entityLabel: ctx.expenses[0]?.expenseNumber || 'House expense',
    after: ctx.expenses[0] ? { category: ctx.expenses[0].category, amount: ctx.expenses[0].amount } : null,
    createdAt: daysAgo(6, 12, 0),
  });
  events.push({
    actor: owner._id,
    actorName: owner.name,
    actorRole: 'owner',
    action: 'role.permissions_updated',
    entityType: 'Role',
    entityId: ctx.roles.find((role) => role.key === 'manager')?._id || null,
    entityLabel: 'Manager',
    after: { permissions: 'reviewed for festive season' },
    createdAt: daysAgo(18, 18, 30),
  });
  const docs = events.map((event) => ({
    ...event,
    ipAddress: '127.0.0.1',
    userAgent: 'Automora Atelier — local demonstration',
    updatedAt: undefined,
  }));
  await AuditLog.insertMany(docs);
  return docs.length;
}

function dailyKey(date) {
  return startOfDay(date).toISOString().slice(0, 10);
}

export async function seedFinance(ctx) {
  const expenses = await seedExpenses(ctx);
  const tailorPayouts = await seedTailorPayouts(ctx, expenses);
  const supplierPayments = await seedSupplierPayments(ctx);
  const allPayments = [...ctx.retailPayments, ...ctx.atelierPayments, ...supplierPayments];
  const closings = await seedClosings(ctx, allPayments, expenses);

  const product = ctx.products.find((entry) => entry.code === 'SH-OXF-001');
  const variant = product.variants[0];
  const pendingAdjustment = await InventoryAdjustment.create({
    adjustmentNumber: `ADJ/${new Date().getFullYear()}/${sequence(ctx.sequences, 'adjustment', 4)}`,
    product: product._id,
    variantId: variant._id,
    sku: variant.sku,
    productName: product.name,
    variantLabel: `${variant.size} / ${variant.color}`,
    type: 'damage',
    quantity: 1,
    reason: 'Water mark discovered during the morning press — withdraw from the rail.',
    status: 'pending',
    stockBefore: variant.stock,
    stockAfter: null,
    requestedBy: ctx.byRole.inventory._id,
    requestedByName: ctx.byRole.inventory.name,
    createdAt: daysAgo(0, 9, 15),
  });

  const notifications = await seedNotifications(ctx);
  ctx.expenses = expenses;
  ctx.tailorPayouts = tailorPayouts;
  ctx.supplierPayments = supplierPayments;
  ctx.allPayments = allPayments;
  ctx.dailyClosings = closings;
  ctx.pendingAdjustment = pendingAdjustment;
  ctx.notifications = notifications;
  ctx.auditCount = await seedAudit(ctx);

  const counters = [
    ['invoice:' + ctx.settings.invoicePrefix, ctx.sequences.invoice || 0],
    [`receipt:${financialYear()}`, ctx.sequences.receipt || 0],
    [`refund:${financialYear()}`, ctx.sequences.refund || 0],
    [`credit_note:${financialYear()}`, ctx.sequences.creditNote || 0],
    [`tailoring_order_${financialYear()}`, ctx.sequences.tailoringOrder || 0],
    ['purchase_order_' + new Date().getFullYear(), ctx.sequences.purchaseOrder || 0],
    ['goods_receipt_' + new Date().getFullYear(), ctx.sequences.goodsReceipt || 0],
    [`expense_${financialYear()}`, ctx.sequences.expense || 0],
    [`tailor_payout_${financialYear()}`, ctx.sequences.tailorPayout || 0],
    [`inventory_adjustment_${financialYear()}`, ctx.sequences.adjustment || 0],
    ['appointment', ctx.sequences.appointment || 0],
    ['customer', ctx.customers.length],
    ['supplier', ctx.suppliers.length],
    ['fabric', ctx.fabrics.length],
  ];
  await Counter.insertMany(counters.map(([key, value]) => ({ key, value })));

  ctx.financeStats = {
    expenses: expenses.length,
    tailorPayouts: tailorPayouts.length,
    supplierPayments: supplierPayments.length,
    closings: closings.length,
    notifications: notifications.length,
    auditEvents: ctx.auditCount,
  };
}

export { dailyKey };
