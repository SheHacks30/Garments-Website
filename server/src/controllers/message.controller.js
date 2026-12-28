import { z } from 'zod';
import TailoringOrder from '../models/TailoringOrder.js';
import Message from '../models/Message.js';
import { asyncHandler } from '../utils/async-handler.js';
import { notFound } from '../utils/app-error.js';
import { recordAudit } from '../services/audit.service.js';
import {
  assertOrderAssignedToTailor,
  assignedOrderIds,
  getTailorForUser,
} from '../services/tailor-access.service.js';

const threadOrderView = (order) => ({
  _id: order._id,
  orderNumber: order.orderNumber,
  garmentType: order.garmentType,
  styleName: order.style?.name || '',
  status: order.status,
  deliveryDate: order.deliveryDate,
  customer: {
    _id: order.customer,
    name: order.customerSnapshot?.name || 'Client',
    mobile: order.customerSnapshot?.mobile || '',
    code: order.customerSnapshot?.code || '',
  },
});

const threadMessageView = (message) => ({
  _id: message._id,
  senderType: message.senderType,
  senderName: message.senderName,
  body: message.body,
  readByClient: message.readByClient,
  readByTailor: message.readByTailor,
  createdAt: message.createdAt,
});

export const listThreads = asyncHandler(async (req, res) => {
  const tailor = await getTailorForUser(req.user);
  const orderIds = await assignedOrderIds(tailor._id);
  const [orders, messages] = await Promise.all([
    orderIds.length
      ? TailoringOrder.find({ _id: { $in: orderIds } }).sort({ deliveryDate: 1 }).lean()
      : [],
    orderIds.length ? Message.find({ order: { $in: orderIds } }).sort({ createdAt: 1 }).lean() : [],
  ]);

  const messagesByOrder = new Map();
  for (const message of messages) {
    const key = String(message.order);
    if (!messagesByOrder.has(key)) messagesByOrder.set(key, []);
    messagesByOrder.get(key).push(message);
  }

  const threads = orders.map((order) => {
    const orderMessages = messagesByOrder.get(String(order._id)) || [];
    const unread = orderMessages.filter((message) => message.senderType === 'client' && !message.readByTailor).length;
    const last = orderMessages[orderMessages.length - 1];
    return {
      order: threadOrderView(order),
      messages: orderMessages.map(threadMessageView),
      unread,
      lastMessageAt: last?.createdAt || null,
      lastMessagePreview: last?.body || '',
      lastMessageSender: last?.senderType || null,
    };
  });

  threads.sort((a, b) => {
    const aTime = a.lastMessageAt ? new Date(a.lastMessageAt).getTime() : 0;
    const bTime = b.lastMessageAt ? new Date(b.lastMessageAt).getTime() : 0;
    if (aTime !== bTime) return bTime - aTime;
    return new Date(a.order.deliveryDate) - new Date(b.order.deliveryDate);
  });

  res.json({
    success: true,
    data: {
      tailor: { _id: tailor._id, code: tailor.code, name: tailor.name },
      threads,
      unread: threads.reduce((sum, thread) => sum + thread.unread, 0),
    },
  });
});

const sendSchema = z.object({
  orderId: z.string().min(1, 'Choose an order'),
  body: z.string().trim().min(1, 'Write a reply').max(2000, 'Keep the message under 2000 characters'),
});

export const sendStaffMessage = asyncHandler(async (req, res) => {
  const payload = sendSchema.parse(req.body);
  const tailor = await getTailorForUser(req.user);
  const order = await TailoringOrder.findById(payload.orderId);
  if (!order) throw notFound('Order not found');
  await assertOrderAssignedToTailor(tailor._id, order._id);

  const message = await Message.create({
    customer: order.customer,
    order: order._id,
    tailor: tailor._id,
    tailorName: tailor.name,
    senderType: 'tailor',
    senderAccount: req.user._id,
    senderName: req.user.name,
    body: payload.body,
    readByTailor: true,
    readByClient: false,
  });

  await recordAudit(req, {
    action: 'message.sent',
    entityType: 'Message',
    entityId: message._id,
    entityLabel: `${order.orderNumber} → ${order.customerSnapshot?.name || 'client'}`,
    metadata: { orderId: order._id, tailorId: tailor._id },
  });

  res.status(201).json({ success: true, data: { message: threadMessageView(message) } });
});

const readSchema = z.object({ orderId: z.string().min(1, 'Choose an order') });

export const markStaffMessagesRead = asyncHandler(async (req, res) => {
  const payload = readSchema.parse(req.body || {});
  const tailor = await getTailorForUser(req.user);
  await assertOrderAssignedToTailor(tailor._id, payload.orderId);
  const result = await Message.updateMany(
    { order: payload.orderId, senderType: 'client', readByTailor: false },
    { $set: { readByTailor: true } },
  );
  res.json({ success: true, data: { updated: result.modifiedCount || 0 } });
});
