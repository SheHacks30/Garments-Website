import mongoose from 'mongoose';

const fabricSchema = new mongoose.Schema(
  {
    code: { type: String, required: true, unique: true, uppercase: true, index: true },
    name: { type: String, required: true, trim: true },
    composition: { type: String, default: '' },
    color: { type: String, required: true },
    colorHex: { type: String, default: '#2d302b' },
    fabricType: { type: String, default: 'Wool', index: true },
    widthCm: { type: Number, default: 150 },
    unit: { type: String, default: 'metre' },
    hsn: { type: String, default: '' },
    gstRate: { type: Number, default: 5 },
    supplier: { type: mongoose.Schema.Types.ObjectId, ref: 'Supplier', default: null },
    supplierName: { type: String, default: '' },
    costPerMetre: { type: Number, default: 0, min: 0 },
    sellingPricePerMetre: { type: Number, default: 0, min: 0 },
    reorderLevel: { type: Number, default: 10 },
    pattern: { type: String, enum: ['solid', 'stripe', 'check', 'herringbone', 'texture'], default: 'solid' },
    notes: { type: String, default: '' },
    active: { type: Boolean, default: true, index: true },
  },
  { timestamps: true },
);

fabricSchema.index({ name: 'text', composition: 'text', color: 'text', code: 'text' });

export default mongoose.model('Fabric', fabricSchema);
