import mongoose from 'mongoose';

const fabricMovementSchema = new mongoose.Schema(
  {
    fabric: { type: mongoose.Schema.Types.ObjectId, ref: 'Fabric', required: true, index: true },
    roll: { type: mongoose.Schema.Types.ObjectId, ref: 'FabricRoll', required: true, index: true },
    rollNumber: { type: String, required: true },
    fabricName: { type: String, required: true },
    type: {
      type: String,
      required: true,
      enum: ['purchase', 'reservation', 'release', 'issue', 'consumption', 'wastage', 'return', 'adjustment'],
      index: true,
    },
    quantity: { type: Number, required: true, min: 0 },
    balanceAvailable: { type: Number },
    balanceReserved: { type: Number },
    tailoringOrder: { type: mongoose.Schema.Types.ObjectId, ref: 'TailoringOrder', default: null, index: true },
    orderNumber: { type: String, default: '' },
    jobCard: { type: mongoose.Schema.Types.ObjectId, ref: 'JobCard', default: null },
    notes: { type: String, default: '' },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    createdByName: { type: String, default: 'System' },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);

fabricMovementSchema.index({ createdAt: -1 });

export default mongoose.model('FabricMovement', fabricMovementSchema);
