import mongoose from 'mongoose';

const inventoryMovementSchema = new mongoose.Schema(
  {
    product: { type: mongoose.Schema.Types.ObjectId, ref: 'Product', required: true, index: true },
    variantId: { type: mongoose.Schema.Types.ObjectId, required: true, index: true },
    sku: { type: String, required: true },
    productName: { type: String, required: true },
    variantLabel: { type: String, required: true },
    type: {
      type: String,
      required: true,
      enum: [
        'opening',
        'purchase_receipt',
        'sale',
        'sale_return',
        'adjustment_increase',
        'adjustment_decrease',
        'damage',
        'transfer_out',
        'transfer_in',
      ],
      index: true,
    },
    quantity: { type: Number, required: true }, // signed
    balanceAfter: { type: Number, required: true },
    unitCost: { type: Number, default: 0 },
    referenceType: { type: String, default: null },
    referenceId: { type: mongoose.Schema.Types.ObjectId, default: null },
    referenceNumber: { type: String, default: null },
    note: { type: String, default: '' },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    createdByName: { type: String, default: 'System' },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);

inventoryMovementSchema.index({ createdAt: -1 });
inventoryMovementSchema.index({ product: 1, variantId: 1, createdAt: -1 });

export default mongoose.model('InventoryMovement', inventoryMovementSchema);
