import mongoose from 'mongoose';

const invoiceLineSchema = new mongoose.Schema(
  {
    product: { type: mongoose.Schema.Types.ObjectId, ref: 'Product', required: true },
    variantId: { type: mongoose.Schema.Types.ObjectId, required: true },
    sku: { type: String, required: true },
    name: { type: String, required: true },
    description: { type: String, default: '' },
    size: { type: String, required: true },
    color: { type: String, required: true },
    hsn: { type: String, default: '' },
    quantity: { type: Number, required: true, min: 1 },
    unitPrice: { type: Number, required: true, min: 0 },
    mrp: { type: Number, default: 0 },
    grossAmount: { type: Number, required: true },
    discountAmount: { type: Number, default: 0 },
    taxableValue: { type: Number, required: true },
    taxRate: { type: Number, required: true },
    cgst: { type: Number, default: 0 },
    sgst: { type: Number, default: 0 },
    igst: { type: Number, default: 0 },
    lineTotal: { type: Number, required: true },
  },
  { _id: true },
);

const paymentLineSchema = new mongoose.Schema(
  {
    mode: { type: String, enum: ['cash', 'upi', 'card', 'bank_transfer', 'store_credit'], required: true },
    amount: { type: Number, required: true, min: 0 },
    reference: { type: String, default: '' },
    at: { type: Date, default: Date.now },
  },
  { _id: true },
);

const invoiceSchema = new mongoose.Schema(
  {
    invoiceNumber: { type: String, required: true, unique: true, index: true },
    invoiceDate: { type: Date, default: Date.now, index: true },
    customer: { type: mongoose.Schema.Types.ObjectId, ref: 'Customer', default: null, index: true },
    customerSnapshot: {
      code: String,
      name: String,
      mobile: String,
      email: String,
      gstin: String,
      stateCode: String,
      address: mongoose.Schema.Types.Mixed,
    },
    companySnapshot: { type: mongoose.Schema.Types.Mixed, required: true },
    placeOfSupply: { type: String, default: '' },
    taxMode: { type: String, enum: ['intra', 'inter'], default: 'intra' },
    items: { type: [invoiceLineSchema], required: true, validate: (v) => v.length > 0 },
    subtotal: { type: Number, required: true },
    discountPercent: { type: Number, default: 0 },
    discountTotal: { type: Number, default: 0 },
    taxableValue: { type: Number, required: true },
    taxTotal: { type: Number, required: true },
    cgst: { type: Number, default: 0 },
    sgst: { type: Number, default: 0 },
    igst: { type: Number, default: 0 },
    roundOff: { type: Number, default: 0 },
    total: { type: Number, required: true },
    paid: { type: Number, default: 0 },
    balance: { type: Number, default: 0 },
    paymentStatus: { type: String, enum: ['unpaid', 'partial', 'paid'], default: 'unpaid', index: true },
    payments: { type: [paymentLineSchema], default: [] },
    status: {
      type: String,
      enum: ['posted', 'partially_returned', 'returned', 'cancelled'],
      default: 'posted',
      index: true,
    },
    returnReferences: [{ type: mongoose.Schema.Types.ObjectId, ref: 'SalesReturn' }],
    returnedAmount: { type: Number, default: 0 },
    exchangeOf: { type: mongoose.Schema.Types.ObjectId, ref: 'Invoice', default: null, index: true },
    exchangeCredit: { type: Number, default: 0 },
    notes: { type: String, default: '' },
    amountInWords: { type: String, default: '' },
    idempotencyKey: { type: String, default: undefined },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    createdByName: { type: String, required: true },
  },
  { timestamps: true, optimisticConcurrency: true },
);

invoiceSchema.index({ idempotencyKey: 1 }, { unique: true, sparse: true });
invoiceSchema.index({ invoiceDate: -1, status: 1 });
invoiceSchema.index({ customer: 1, invoiceDate: -1 });
invoiceSchema.index({ 'items.sku': 1 });

export default mongoose.model('Invoice', invoiceSchema);
