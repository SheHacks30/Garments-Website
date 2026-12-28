import NotificationLog from '../models/NotificationLog.js';
import Settings from '../models/Settings.js';

const channelFor = (customer, requested) => {
  if (requested) return requested;
  if (customer?.consent?.channels?.includes('whatsapp') || customer?.mobile) return 'whatsapp';
  if (customer?.email) return 'email';
  return 'in_app';
};

const recipientFor = (customer, channel) => {
  if (channel === 'email') return customer?.email || '';
  if (channel === 'in_app') return customer?.mobile || 'studio';
  return customer?.mobile || '';
};

export async function logNotification({
  type,
  customer,
  channel,
  message,
  orderReference = '',
  template = '',
  req,
  recipient,
  consentBasis = 'transactional',
}) {
  const settings = await Settings.getHouse();
  const selectedChannel = channel || channelFor(customer, null);
  const enabled = Boolean(settings.notificationProviders?.enabled);
  const finalRecipient = recipient || recipientFor(customer, selectedChannel);

  const log = await NotificationLog.create({
    type,
    channel: selectedChannel,
    customer: customer?._id || customer || null,
    customerName: customer?.name || '',
    recipient: finalRecipient,
    template,
    message,
    orderReference,
    status: enabled ? 'pending' : 'simulated',
    provider: enabled ? 'configured-provider' : 'simulation',
    providerResponse: enabled
      ? 'Queued for configured provider. Delivery webhook not connected in this build.'
      : 'Simulation only — configure WhatsApp/SMS/email credentials for live delivery.',
    sentAt: enabled ? null : new Date(),
    consentBasis,
    createdBy: req.user._id,
    createdByName: req.user.name,
  });

  return log;
}

export const templates = {
  orderConfirmed: (order) =>
    `Dear ${order.customerSnapshot?.name || 'client'}, your bespoke ${order.garmentType.toLowerCase()} order ${order.orderNumber} is confirmed. Collection is scheduled for ${new Date(order.deliveryDate).toLocaleDateString('en-IN')}. — ${'Automora Atelier'}`,
  advanceReceipt: (name, amount, reference) =>
    `Dear ${name}, we have received ${new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 }).format(amount / 100)} against ${reference}. — Automora Atelier`,
  readyForDelivery: (order) =>
    `Dear ${order.customerSnapshot?.name || 'client'}, order ${order.orderNumber} is ready for its final fitting and collection at the atelier. — Automora Atelier`,
  paymentReminder: (name, balance, reference) =>
    `Dear ${name}, a balance of ${new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 }).format(balance / 100)} remains on ${reference}. Our team is available to assist. — Automora Atelier`,
};
