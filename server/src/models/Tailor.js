import mongoose from 'mongoose';

const tailorSchema = new mongoose.Schema(
  {
    code: { type: String, required: true, unique: true, uppercase: true },
    name: { type: String, required: true, trim: true },
    phone: { type: String, default: '' },
    email: { type: String, default: '' },
    skills: {
      type: [String],
      enum: ['Shirt', 'Blazer', 'Trouser'],
      default: ['Shirt', 'Trouser'],
    },
    specialities: { type: [String], default: [] },
    capacity: { type: Number, default: 5, min: 1 },
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    active: { type: Boolean, default: true, index: true },
    notes: { type: String, default: '' },
  },
  { timestamps: true },
);

export default mongoose.model('Tailor', tailorSchema);
