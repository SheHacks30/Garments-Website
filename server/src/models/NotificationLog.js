import mongoose from 'mongoose';

const notificationLogSchema = new mongoose.Schema(
  {
    type: {
      type: String,
      enum: [
        'order_confirmation',
        'payment_receipt',
        'production_update',
        'trial_reminder',
        'ready_for_delivery',
        'payment_reminder',
        'custom',
      ],
      required: true,
      index: true,
    },
    channel: { type: String, enum: ['whatsapp', 'sms', 'email', 'in_app'], required: true, index: true },
    customer: { type: mongoose.Schema.Types.ObjectId, ref: 'Customer', default: null },
    customerName: { type: String, default: '' },
    recipient: { type: String, required: true },
    template: { type: String, default: '' },
    message: { type: String, required: true },
    orderReference: { type: String, default: '' },
    status: { type: String, enum: ['simulated', 'sent', 'failed', 'pending'], default: 'simulated', index: true },
    provider: { type: String, default: 'simulation' },
    providerResponse: { type: String, default: '' },
    error: { type: String, default: '' },
    sentAt: { type: Date, default: null },
    consentBasis: { type: String, default: 'transactional' },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    createdByName: { type: String, default: 'System' },
  },
  { timestamps: true },
);

notificationLogSchema.index({ createdAt: -1 });

export default mongoose.model('NotificationLog', notificationLogSchema);
