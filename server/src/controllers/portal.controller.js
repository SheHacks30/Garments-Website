import { z } from 'zod';
import TailoringOrder from '../models/TailoringOrder.js';
import JobCard from '../models/JobCard.js';
import Invoice from '../models/Invoice.js';
import Payment from '../models/Payment.js';
import Appointment from '../models/Appointment.js';
import Message from '../models/Message.js';
import { asyncHandler } from '../utils/async-handler.js';
import { conflict, notFound } from '../utils/app-error.js';
import { recordAudit } from '../services/audit.service.js';

const ACTIVE_JOB_STATUSES = ['active', 'completed'];
const isActiveOrder = (order) => !['delivered', 'cancelled'].includes(order.status);

const safePayment = (payment) => ({
  _id: payment._id,
  receiptNumber: payment.receiptNumber,
  type: payment.type,
  amount: payment.amount,
  method: payment.method,
  reference: payment.reference,
  date: payment.date,
  invoiceNumber: payment.invoiceNumber,
  orderNumber: payment.orderNumber,
  notes: payment.notes,
});

const safeInvoice = (invoice) => ({
  _id: invoice._id,
  invoiceNumber: invoice.invoiceNumber,
  invoiceDate: invoice.invoiceDate,
  items: (invoice.items || []).map((item) => ({
    _id: item._id,
    sku: item.sku,
    name: item.name,
    description: item.description,
    size: item.size,
    color: item.color,
    quantity: item.quantity,
    unitPrice: item.unitPrice,
    mrp: item.mrp,
    grossAmount: item.grossAmount,
    discountAmount: item.discountAmount,
    taxableValue: item.taxableValue,
    taxRate: item.taxRate,
    cgst: item.cgst,
    sgst: item.sgst,
    igst: item.igst,
    lineTotal: item.lineTotal,
  })),
  subtotal: invoice.subtotal,
  discountPercent: invoice.discountPercent,
  discountTotal: invoice.discountTotal,
  taxableValue: invoice.taxableValue,
  taxTotal: invoice.taxTotal,
  cgst: invoice.cgst,
  sgst: invoice.sgst,
  igst: invoice.igst,
  roundOff: invoice.roundOff,
  total: invoice.total,
  paid: invoice.paid,
  balance: invoice.balance,
  paymentStatus: invoice.paymentStatus,
  status: invoice.status,
  returnedAmount: invoice.returnedAmount,
  payments: (invoice.payments || []).map((payment) => ({
    _id: payment._id,
    mode: payment.mode,
    amount: payment.amount,
    reference: payment.reference,
    at: payment.at,
  })),
  createdAt: invoice.createdAt,
});

const safeAppointment = (appointment) => ({
  _id: appointment._id,
  appointmentNumber: appointment.appointmentNumber,
  orderNumber: appointment.orderNumber,
  type: appointment.type,
  scheduledAt: appointment.scheduledAt,
  durationMinutes: appointment.durationMinutes,
  status: appointment.status,
  tailorName: appointment.tailorName,
  notes: appointment.notes,
  fittingNotes: appointment.fittingNotes,
});

export const getPortalOverview = asyncHandler(async (req, res) => {
  const customer = req.customer;
  const customerId = customer._id;

  const [orders, invoices, payments, appointments, messages] = await Promise.all([
    TailoringOrder.find({ customer: customerId }).sort({ createdAt: -1 }).lean(),
    Invoice.find({ customer: customerId }).sort({ invoiceDate: -1 }).lean(),
    Payment.find({ customer: customerId }).sort({ date: -1 }).lean(),
    Appointment.find({ customer: customerId }).sort({ scheduledAt: -1 }).limit(30).lean(),
    Message.find({ customer: customerId }).sort({ createdAt: 1 }).lean(),
  ]);

  const orderIds = orders.map((order) => order._id);
  const jobCards = orderIds.length
    ? await JobCard.find({ tailoringOrder: { $in: orderIds } }).lean()
    : [];
  const jobByOrder = new Map(jobCards.map((job) => [String(job.tailoringOrder), job]));
  const paymentsByOrder = new Map();
  for (const payment of payments) {
    if (!payment.tailoringOrder) continue;
    const key = String(payment.tailoringOrder);
    if (!paymentsByOrder.has(key)) paymentsByOrder.set(key, []);
    paymentsByOrder.get(key).push(payment);
  }
  const messagesByOrder = new Map();
  for (const message of messages) {
    const key = String(message.order);
    if (!messagesByOrder.has(key)) messagesByOrder.set(key, []);
    messagesByOrder.get(key).push(message);
  }

  const portalOrders = orders.map((order) => {
    const job = jobByOrder.get(String(order._id));
    const assignedTailor = job?.tailor
      ? { _id: job.tailor, name: job.tailorName || order.tailorName || 'Atelier tailor' }
      : null;
    const canMessage = Boolean(assignedTailor && job && ACTIVE_JOB_STATUSES.includes(job.status));
    const orderMessages = messagesByOrder.get(String(order._id)) || [];
    const lastMessage = orderMessages[orderMessages.length - 1];
    return {
      _id: order._id,
      orderNumber: order.orderNumber,
      garmentType: order.garmentType,
      style: {
        name: order.style?.name || '',
        description: order.style?.description || '',
        collar: order.style?.collar || '',
        lapel: order.style?.lapel || '',
        monogram: order.style?.monogram || '',
        notes: order.style?.notes || '',
      },
      quantity: order.quantity,
      status: order.status,
      priority: order.priority,
      bookingDate: order.bookingDate,
      deliveryDate: order.deliveryDate,
      deliveredAt: order.deliveredAt,
      instructions: order.instructions,
      price: order.price,
      discountPercent: order.discountPercent,
      discountAmount: order.discountAmount,
      total: order.total,
      advance: order.advance,
      paid: order.paid,
      balance: order.balance,
      fabric: {
        name: order.fabric?.name || '',
        color: order.fabric?.color || '',
      },
      measurement: {
        garmentType: order.measurementSnapshot?.garmentType || order.garmentType,
        version: order.measurementSnapshot?.version ?? order.measurementVersion,
        unit: order.measurementSnapshot?.unit || 'inch',
        values: order.measurementSnapshot?.values || {},
        fitPreference: order.measurementSnapshot?.fitPreference || '',
        notes: order.measurementSnapshot?.notes || '',
        recordedAt: order.measurementSnapshot?.recordedAt || null,
      },
      tailor: assignedTailor,
      canMessage,
      jobCard: job
        ? {
            jobNumber: job.jobNumber,
            currentStage: job.currentStage,
            status: job.status,
            dueDate: job.dueDate,
            trialDate: job.trialDate,
            stages: (job.stages || []).map((stage) => ({
              _id: stage._id,
              key: stage.key,
              label: stage.label,
              enteredAt: stage.enteredAt,
              notes: stage.notes,
              rework: stage.rework,
            })),
          }
        : null,
      payments: (paymentsByOrder.get(String(order._id)) || []).map(safePayment),
      messageSummary: {
        count: orderMessages.length,
        unread: orderMessages.filter((message) => message.senderType === 'tailor' && !message.readByClient).length,
        lastMessageAt: lastMessage?.createdAt || null,
        lastMessagePreview: lastMessage?.body || '',
        lastMessageSender: lastMessage?.senderType || null,
      },
      createdAt: order.createdAt,
    };
  });

  const portalInvoices = invoices.map(safeInvoice);
  const activeOrders = portalOrders.filter(isActiveOrder);
  const totalValue =
    portalOrders.reduce((sum, order) => sum + Number(order.total || 0), 0) +
    portalInvoices.reduce((sum, invoice) => sum + Number(invoice.total || 0), 0);
  const totalPaid =
    portalOrders.reduce((sum, order) => sum + Number(order.paid || 0), 0) +
    portalInvoices.reduce((sum, invoice) => sum + Number(invoice.paid || 0), 0);
  const outstanding =
    portalOrders.reduce((sum, order) => sum + Number(order.balance || 0), 0) +
    portalInvoices.reduce((sum, invoice) => sum + Number(invoice.balance || 0), 0);
  const unreadMessages = messages.filter((message) => message.senderType === 'tailor' && !message.readByClient).length;

  res.json({
    success: true,
    data: {
      customer: {
        _id: customer._id,
        code: customer.code,
        name: customer.name,
        mobile: customer.mobile,
        email: customer.email,
        address: customer.address,
        preferences: customer.preferences || [],
        memberSince: customer.createdAt,
      },
      summary: {
        orders: portalOrders.length,
        activeOrders: activeOrders.length,
        pastOrders: portalOrders.length - activeOrders.length,
        retailPurchases: portalInvoices.length,
        totalValue,
        totalPaid,
        outstanding,
        unreadMessages,
      },
      orders: portalOrders,
      invoices: portalInvoices,
      payments: payments.map(safePayment),
      appointments: appointments.map(safeAppointment),
    },
  });
});

export const listPortalMessages = asyncHandler(async (req, res) => {
  const customerId = req.customer._id;
  const messages = await Message.find({ customer: customerId }).sort({ createdAt: 1 }).lean();
  const orderIds = [...new Set(messages.map((message) => String(message.order)))];
  const [orders, jobCards] = orderIds.length
    ? await Promise.all([
        TailoringOrder.find({ _id: { $in: orderIds }, customer: customerId }).lean(),
        JobCard.find({ tailoringOrder: { $in: orderIds } }).lean(),
      ])
    : [[], []];
  const orderMap = new Map(orders.map((order) => [String(order._id), order]));
  const jobMap = new Map(jobCards.map((job) => [String(job.tailoringOrder), job]));

  const items = messages.map((message) => {
    const order = orderMap.get(String(message.order));
    const job = jobMap.get(String(message.order));
    const currentTailor = job?.tailor
      ? { _id: job.tailor, name: job.tailorName || message.tailorName || 'Atelier tailor' }
      : { _id: message.tailor, name: message.tailorName || 'Atelier tailor' };
    return {
      _id: message._id,
      order: order
        ? {
            _id: order._id,
            orderNumber: order.orderNumber,
            garmentType: order.garmentType,
            styleName: order.style?.name || '',
            status: order.status,
            deliveryDate: order.deliveryDate,
            tailor: currentTailor,
            canMessage: Boolean(job?.tailor && ACTIVE_JOB_STATUSES.includes(job.status)),
          }
        : null,
      tailor: message.tailor,
      tailorName: message.tailorName,
      senderType: message.senderType,
      senderName: message.senderName,
      body: message.body,
      readByClient: message.readByClient,
      readByTailor: message.readByTailor,
      createdAt: message.createdAt,
    };
  });

  res.json({
    success: true,
    data: {
      items,
      unread: items.filter((item) => item.senderType === 'tailor' && !item.readByClient).length,
    },
  });
});

const sendMessageSchema = z.object({
  orderId: z.string().min(1, 'Choose an order'),
  body: z.string().trim().min(1, 'Write a message').max(2000, 'Keep the message under 2000 characters'),
});

export const sendPortalMessage = asyncHandler(async (req, res) => {
  const payload = sendMessageSchema.parse(req.body);
  const order = await TailoringOrder.findOne({ _id: payload.orderId, customer: req.customer._id });
  if (!order) throw notFound('Order not found');

  const job = await JobCard.findOne({
    tailoringOrder: order._id,
    tailor: { $ne: null },
    status: { $in: ACTIVE_JOB_STATUSES },
  });
  if (!job) {
    throw conflict('A tailor has not been assigned to this order yet. The atelier will be in touch shortly.');
  }

  const message = await Message.create({
    customer: req.customer._id,
    order: order._id,
    tailor: job.tailor,
    tailorName: job.tailorName || order.tailorName || 'Atelier tailor',
    senderType: 'client',
    senderAccount: req.clientAccount._id,
    senderName: req.customer.name,
    body: payload.body,
    readByClient: true,
    readByTailor: false,
  });

  await recordAudit(req, {
    action: 'portal.message_sent',
    entityType: 'Message',
    entityId: message._id,
    entityLabel: `${order.orderNumber} → ${job.tailorName || 'tailor'}`,
    metadata: { orderId: order._id, customerId: req.customer._id, tailorId: job.tailor },
  });

  res.status(201).json({ success: true, data: { message } });
});

const readSchema = z.object({ orderId: z.string().optional() }).default({});

export const markPortalMessagesRead = asyncHandler(async (req, res) => {
  const payload = readSchema.parse(req.body || {});
  const filter = { customer: req.customer._id, senderType: 'tailor', readByClient: false };
  if (payload.orderId) filter.order = payload.orderId;
  const result = await Message.updateMany(filter, { $set: { readByClient: true } });
  res.json({ success: true, data: { updated: result.modifiedCount || 0 } });
});
