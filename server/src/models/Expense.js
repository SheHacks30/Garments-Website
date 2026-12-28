import mongoose from 'mongoose';

const expenseSchema = new mongoose.Schema(
  {
    expenseNumber: { type: String, required: true, unique: true, index: true },
    category: {
      type: String,
      enum: [
        'rent',
        'salaries',
        'tailor_payout',
        'materials',
        'utilities',
        'marketing',
        'maintenance',
        'travel',
        'software',
        'professional_fees',
        'other',
      ],
      required: true,
      index: true,
    },
    amount: { type: Number, required: true, min: 1 },
    date: { type: Date, default: Date.now, index: true },
    paymentMethod: {
      type: String,
      enum: ['cash', 'upi', 'card', 'bank_transfer'],
      default: 'bank_transfer',
    },
    payee: { type: String, required: true },
    reference: { type: String, default: '' },
    notes: { type: String, default: '' },
    tailor: { type: mongoose.Schema.Types.ObjectId, ref: 'Tailor', default: null },
    supplier: { type: mongoose.Schema.Types.ObjectId, ref: 'Supplier', default: null },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    createdByName: { type: String, required: true },
  },
  { timestamps: true },
);

expenseSchema.index({ date: -1, category: 1 });

export default mongoose.model('Expense', expenseSchema);
