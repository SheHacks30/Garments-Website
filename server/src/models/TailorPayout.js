import mongoose from 'mongoose';

const tailorPayoutSchema = new mongoose.Schema(
  {
    payoutNumber: { type: String, required: true, unique: true, index: true },
    tailor: { type: mongoose.Schema.Types.ObjectId, ref: 'Tailor', required: true, index: true },
    tailorName: { type: String, required: true },
    amount: { type: Number, required: true, min: 1 },
    method: {
      type: String,
      enum: ['cash', 'upi', 'card', 'bank_transfer'],
      default: 'bank_transfer',
    },
    date: { type: Date, default: Date.now, index: true },
    reference: { type: String, default: '' },
    periodFrom: { type: Date, default: null },
    periodTo: { type: Date, default: null },
    jobCards: [{ type: mongoose.Schema.Types.ObjectId, ref: 'JobCard' }],
    tailoringOrders: [{ type: mongoose.Schema.Types.ObjectId, ref: 'TailoringOrder' }],
    expense: { type: mongoose.Schema.Types.ObjectId, ref: 'Expense', default: null },
    notes: { type: String, default: '' },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    createdByName: { type: String, required: true },
  },
  { timestamps: true },
);

tailorPayoutSchema.index({ tailor: 1, date: -1 });

export default mongoose.model('TailorPayout', tailorPayoutSchema);
