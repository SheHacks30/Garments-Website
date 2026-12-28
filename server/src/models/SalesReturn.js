import mongoose from 'mongoose';

const returnLineSchema = new mongoose.Schema(
  {
    invoiceItemId: { type: mongoose.Schema.Types.ObjectId, required: true },
    product: { type: mongoose.Schema.Types.ObjectId, ref: 'Product', required: true },
    variantId: { type: mongoose.Schema.Types.ObjectId, required: true },
    sku: { type: String, required: true },
    name: { type: String, required: true },
    size: String,
    color: String,
    quantity: { type: Number, required: true, min: 1 },
    unitPrice: { type: Number, required: true },
    taxableValue: { type: Number, required: true },
    taxAmount: { type: Number, required: true },
    total: { type: Number, required: true },
    condition: { type: String, enum: ['resellable', 'damaged', 'dispose'], default: 'resellable' },
    restock: { type: Boolean, default: true },
  },
  { _id: true },
);

const salesReturnSchema = new mongoose.Schema(
  {
    creditNoteNumber: { type: String, required: true, unique: true, index: true },
    invoice: { type: mongoose.Schema.Types.ObjectId, ref: 'Invoice', required: true, index: true },
    invoiceNumber: { type: String, required: true },
    customer: { type: mongoose.Schema.Types.ObjectId, ref: 'Customer', default: null },
    customerSnapshot: { type: mongoose.Schema.Types.Mixed },
    items: { type: [returnLineSchema], required: true },
    reason: { type: String, required: true },
    taxableValue: { type: Number, required: true },
    taxTotal: { type: Number, required: true },
    total: { type: Number, required: true },
    refundMethod: { type: String, enum: ['cash', 'upi', 'card', 'bank_transfer', 'store_credit'], default: 'cash' },
    refundReference: { type: String, default: '' },
    refundAmount: { type: Number, default: 0, min: 0 },
    exchangeInvoice: { type: mongoose.Schema.Types.ObjectId, ref: 'Invoice', default: null },
    exchangeCredit: { type: Number, default: 0, min: 0 },
    exchangeDifference: { type: Number, default: 0 },
    status: { type: String, enum: ['completed', 'void'], default: 'completed' },
    approvedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    approvedByName: { type: String, required: true },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    createdByName: { type: String, required: true },
  },
  { timestamps: true },
);

salesReturnSchema.index({ createdAt: -1 });

export default mongoose.model('SalesReturn', salesReturnSchema);
