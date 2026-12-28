import mongoose from 'mongoose';

const versionSchema = new mongoose.Schema(
  {
    version: { type: Number, required: true, min: 1 },
    unit: { type: String, enum: ['cm', 'inch'], default: 'inch' },
    values: { type: mongoose.Schema.Types.Mixed, required: true },
    fitPreference: { type: String, default: 'Classic' },
    notes: { type: String, default: '' },
    recordedAt: { type: Date, default: Date.now },
    recordedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    recordedByName: { type: String, required: true },
    sourceOrder: { type: mongoose.Schema.Types.ObjectId, ref: 'TailoringOrder', default: null },
  },
  { _id: true },
);

const measurementProfileSchema = new mongoose.Schema(
  {
    customer: { type: mongoose.Schema.Types.ObjectId, ref: 'Customer', required: true, index: true },
    garmentType: { type: String, enum: ['Shirt', 'Blazer', 'Trouser'], required: true },
    currentVersion: { type: Number, default: 0 },
    versions: { type: [versionSchema], default: [] },
  },
  { timestamps: true },
);

measurementProfileSchema.index({ customer: 1, garmentType: 1 }, { unique: true });

export default mongoose.model('MeasurementProfile', measurementProfileSchema);
