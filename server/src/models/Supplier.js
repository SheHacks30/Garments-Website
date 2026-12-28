import mongoose from 'mongoose';

const supplierSchema = new mongoose.Schema(
  {
    code: { type: String, required: true, unique: true, uppercase: true },
    name: { type: String, required: true, trim: true },
    gstin: { type: String, uppercase: true, trim: true, default: '' },
    contactPerson: { type: String, default: '' },
    mobile: { type: String, default: '' },
    email: { type: String, lowercase: true, default: '' },
    address: { type: String, default: '' },
    city: { type: String, default: '' },
    state: { type: String, default: '' },
    stateCode: { type: String, default: '' },
    pincode: { type: String, default: '' },
    fabricSupplier: { type: Boolean, default: true },
    notes: { type: String, default: '' },
    active: { type: Boolean, default: true, index: true },
  },
  { timestamps: true },
);

supplierSchema.index({ name: 'text', code: 'text' });

export default mongoose.model('Supplier', supplierSchema);
