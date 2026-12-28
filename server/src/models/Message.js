import mongoose from 'mongoose';

const messageSchema = new mongoose.Schema(
  {
    customer: { type: mongoose.Schema.Types.ObjectId, ref: 'Customer', required: true, index: true },
    order: { type: mongoose.Schema.Types.ObjectId, ref: 'TailoringOrder', required: true, index: true },
    tailor: { type: mongoose.Schema.Types.ObjectId, ref: 'Tailor', required: true, index: true },
    tailorName: { type: String, default: '' },
    senderType: { type: String, enum: ['client', 'tailor'], required: true, index: true },
    senderAccount: { type: mongoose.Schema.Types.ObjectId, required: true },
    senderName: { type: String, required: true },
    body: { type: String, required: true, trim: true, maxlength: 2000 },
    readByClient: { type: Boolean, default: false },
    readByTailor: { type: Boolean, default: false },
  },
  { timestamps: true },
);

messageSchema.index({ order: 1, createdAt: 1 });
messageSchema.index({ customer: 1, createdAt: 1 });
messageSchema.index({ tailor: 1, readByTailor: 1 });

export default mongoose.model('Message', messageSchema);
