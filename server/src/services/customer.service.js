import mongoose from 'mongoose';
import Invoice from '../models/Invoice.js';
import TailoringOrder from '../models/TailoringOrder.js';
import Payment from '../models/Payment.js';

export async function getCustomerStats(customerIds) {
  const ids = customerIds.map((id) => new mongoose.Types.ObjectId(String(id)));
  if (!ids.length) return new Map();

  const [invoiceStats, tailoringStats, paymentStats] = await Promise.all([
    Invoice.aggregate([
      { $match: { customer: { $in: ids }, status: { $ne: 'cancelled' } } },
      {
        $group: {
          _id: '$customer',
          invoices: { $sum: 1 },
          invoicedValue: { $sum: '$total' },
          invoiceOutstanding: { $sum: '$balance' },
          returned: { $sum: '$returnedAmount' },
          lastInvoiceAt: { $max: '$invoiceDate' },
        },
      },
    ]),
    TailoringOrder.aggregate([
      { $match: { customer: { $in: ids }, status: { $ne: 'cancelled' } } },
      {
        $group: {
          _id: '$customer',
          orders: { $sum: 1 },
          orderValue: { $sum: '$total' },
          orderOutstanding: { $sum: '$balance' },
          lastOrderAt: { $max: '$createdAt' },
        },
      },
    ]),
    Payment.aggregate([
      { $match: { customer: { $in: ids } } },
      { $group: { _id: '$customer', collected: { $sum: '$amount' }, lastPaymentAt: { $max: '$date' } } },
    ]),
  ]);

  const map = new Map();
  for (const id of ids) {
    map.set(String(id), {
      invoices: 0,
      orders: 0,
      lifetimeValue: 0,
      outstanding: 0,
      collected: 0,
      purchases: 0,
      lastActivityAt: null,
    });
  }
  invoiceStats.forEach((row) => {
    const stat = map.get(String(row._id));
    stat.invoices = row.invoices;
    stat.lifetimeValue += row.invoicedValue - row.returned;
    stat.outstanding += row.invoiceOutstanding;
    stat.purchases += row.invoices;
    stat.lastActivityAt = row.lastInvoiceAt;
  });
  tailoringStats.forEach((row) => {
    const stat = map.get(String(row._id));
    stat.orders = row.orders;
    stat.lifetimeValue += row.orderValue;
    stat.outstanding += row.orderOutstanding;
    stat.purchases += row.orders;
    if (!stat.lastActivityAt || new Date(row.lastOrderAt) > new Date(stat.lastActivityAt)) {
      stat.lastActivityAt = row.lastOrderAt;
    }
  });
  paymentStats.forEach((row) => {
    const stat = map.get(String(row._id));
    stat.collected = row.collected;
    if (row.lastPaymentAt && (!stat.lastActivityAt || new Date(row.lastPaymentAt) > new Date(stat.lastActivityAt))) {
      stat.lastActivityAt = row.lastPaymentAt;
    }
  });
  return map;
}
