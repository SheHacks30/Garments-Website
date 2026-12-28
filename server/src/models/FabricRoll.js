import mongoose from 'mongoose';

const fabricRollSchema = new mongoose.Schema(
  {
    rollNumber: { type: String, required: true, unique: true, uppercase: true, index: true },
    fabric: { type: mongoose.Schema.Types.ObjectId, ref: 'Fabric', required: true, index: true },
    fabricSnapshot: {
      code: String,
      name: String,
      color: String,
      composition: String,
      unit: { type: String, default: 'metre' },
    },
    lotNumber: { type: String, required: true },
    supplier: { type: mongoose.Schema.Types.ObjectId, ref: 'Supplier', default: null },
    supplierName: { type: String, default: '' },
    purchasedQty: { type: Number, required: true, min: 0 },
    availableQty: { type: Number, required: true, min: 0 },
    reservedQty: { type: Number, default: 0, min: 0 },
    issuedQty: { type: Number, default: 0, min: 0 },
    consumedQty: { type: Number, default: 0, min: 0 },
    wastageQty: { type: Number, default: 0, min: 0 },
    returnedQty: { type: Number, default: 0, min: 0 },
    costPerMetre: { type: Number, default: 0, min: 0 },
    receivedAt: { type: Date, default: Date.now },
    status: { type: String, enum: ['open', 'exhausted', 'closed'], default: 'open', index: true },
    notes: { type: String, default: '' },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true },
);

fabricRollSchema.index({ fabric: 1, status: 1 });

export default mongoose.model('FabricRoll', fabricRollSchema);
