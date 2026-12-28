import mongoose from 'mongoose';

const appointmentSchema = new mongoose.Schema(
  {
    appointmentNumber: { type: String, required: true, unique: true },
    customer: { type: mongoose.Schema.Types.ObjectId, ref: 'Customer', required: true, index: true },
    customerName: { type: String, required: true },
    tailoringOrder: { type: mongoose.Schema.Types.ObjectId, ref: 'TailoringOrder', default: null },
    orderNumber: { type: String, default: '' },
    type: { type: String, enum: ['trial', 'fitting', 'alteration', 'delivery'], default: 'trial' },
    scheduledAt: { type: Date, required: true, index: true },
    durationMinutes: { type: Number, default: 45 },
    tailor: { type: mongoose.Schema.Types.ObjectId, ref: 'Tailor', default: null },
    tailorName: { type: String, default: '' },
    status: { type: String, enum: ['scheduled', 'completed', 'cancelled', 'no_show'], default: 'scheduled', index: true },
    notes: { type: String, default: '' },
    fittingNotes: { type: String, default: '' },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    createdByName: { type: String, default: '' },
  },
  { timestamps: true },
);

appointmentSchema.index({ scheduledAt: 1, status: 1 });

export default mongoose.model('Appointment', appointmentSchema);
