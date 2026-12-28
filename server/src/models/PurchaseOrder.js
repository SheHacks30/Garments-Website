import mongoose from 'mongoose';

const poLineSchema = new mongoose.Schema(
  {
    product: { type: mongoose.Schema.Types.ObjectId, ref: 'Product', required: true },
    variantId: { type: mongoose.Schema.Types.ObjectId, required: true },
    sku: { type: String, required: true },
    name: { type: String, required: true },
    size: String,
    color: String,
    quantity: { type: Number, required: true, min: 1 },
    receivedQty: { type: Number, default: 0, min: 0 },
    unitCost: { type: Number, required: true, min: 0 },
    lineTotal: { type: Number, required: true },
  },
  { _id: true },
);

const purchaseOrderSchema = new mongoose.Schema(
  {
    poNumber: { type: String, required: true, unique: true, index: true },
    supplier: { type: mongoose.Schema.Types.ObjectId, ref: 'Supplier', required: true, index: true },
    supplierSnapshot: { type: mongoose.Schema.Types.Mixed, required: true },
    orderDate: { type: Date, default: Date.now },
    expectedDate: { type: Date, required: true },
    items: { type: [poLineSchema], required: true, validate: (v) => v.length > 0 },
    subtotal: { type: Number, required: true },
    taxTotal: { type: Number, default: 0 },
    total: { type: Number, required: true },
    status: {
      type: String,
      enum: ['ordered', 'partial', 'received', 'cancelled'],
      default: 'ordered',
      index: true,
    },
    notes: { type: String, default: '' },
    receivedAt: { type: Date, default: null },
    receivedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    receivedByName: { type: String, default: '' },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    createdByName: { type: String, required: true },
  },
  { timestamps: true },
);

purchaseOrderSchema.index({ orderDate: -1, status: 1 });

export default mongoose.model('PurchaseOrder', purchaseOrderSchema);
