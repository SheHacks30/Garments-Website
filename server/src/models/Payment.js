import mongoose from 'mongoose';

const paymentSchema = new mongoose.Schema(
  {
    receiptNumber: { type: String, required: true, unique: true, index: true },
    type: {
      type: String,
      required: true,
      enum: [
        'customer_receipt',
        'tailoring_advance',
        'tailoring_balance',
        'refund',
        'supplier_payment',
        'tailor_payment',
      ],
      index: true,
    },
    amount: { type: Number, required: true }, // negative values represent a refund
    method: {
      type: String,
      enum: ['cash', 'upi', 'card', 'bank_transfer', 'store_credit'],
      required: true,
    },
    reference: { type: String, default: '' },
    date: { type: Date, default: Date.now, index: true },
    customer: { type: mongoose.Schema.Types.ObjectId, ref: 'Customer', default: null, index: true },
    customerName: { type: String, default: '' },
    invoice: { type: mongoose.Schema.Types.ObjectId, ref: 'Invoice', default: null },
    invoiceNumber: { type: String, default: '' },
    tailoringOrder: { type: mongoose.Schema.Types.ObjectId, ref: 'TailoringOrder', default: null },
    orderNumber: { type: String, default: '' },
    supplier: { type: mongoose.Schema.Types.ObjectId, ref: 'Supplier', default: null },
    supplierName: { type: String, default: '' },
    tailor: { type: mongoose.Schema.Types.ObjectId, ref: 'Tailor', default: null },
    tailorName: { type: String, default: '' },
    salesReturn: { type: mongoose.Schema.Types.ObjectId, ref: 'SalesReturn', default: null },
    notes: { type: String, default: '' },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    createdByName: { type: String, required: true },
  },
  { timestamps: true },
);

paymentSchema.index({ date: -1, type: 1 });
paymentSchema.index({ customer: 1, date: -1 });

export default mongoose.model('Payment', paymentSchema);
