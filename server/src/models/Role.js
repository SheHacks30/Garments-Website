import mongoose from 'mongoose';

const roleSchema = new mongoose.Schema(
  {
    key: { type: String, required: true, unique: true, index: true },
    name: { type: String, required: true },
    description: { type: String, default: '' },
    permissions: { type: [String], default: [] },
    maxDiscountPercent: { type: Number, default: 0, min: 0, max: 100 },
    protected: { type: Boolean, default: false },
    accent: { type: String, default: '#d6bc8f' },
  },
  { timestamps: true },
);

export default mongoose.model('Role', roleSchema);
