import mongoose from 'mongoose';

const customerSchema = new mongoose.Schema(
  {
    code: { type: String, required: true, unique: true, uppercase: true, index: true },
    name: { type: String, required: true, trim: true, index: true },
    mobile: { type: String, required: true, unique: true, trim: true },
    email: { type: String, lowercase: true, trim: true, default: '' },
    address: {
      line1: { type: String, default: '' },
      line2: { type: String, default: '' },
      city: { type: String, default: '' },
      state: { type: String, default: '' },
      stateCode: { type: String, default: '' },
      pincode: { type: String, default: '' },
      country: { type: String, default: 'India' },
    },
    gstin: { type: String, uppercase: true, trim: true, default: '' },
    notes: { type: String, default: '' },
    preferences: { type: [String], default: [] },
    consent: {
      marketing: { type: Boolean, default: false },
      channels: { type: [String], enum: ['whatsapp', 'sms', 'email'], default: [] },
      updatedAt: { type: Date, default: null },
      capturedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    },
    birthday: { type: Date, default: null },
    active: { type: Boolean, default: true },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true },
);

customerSchema.index({ name: 'text', mobile: 'text', email: 'text', code: 'text' });

export default mongoose.model('Customer', customerSchema);
