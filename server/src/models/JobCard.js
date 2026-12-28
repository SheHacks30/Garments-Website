import mongoose from 'mongoose';

const stageEntrySchema = new mongoose.Schema(
  {
    key: { type: String, required: true },
    label: { type: String, required: true },
    enteredAt: { type: Date, default: Date.now },
    enteredBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    enteredByName: { type: String, default: 'System' },
    notes: { type: String, default: '' },
    rework: { type: Boolean, default: false },
  },
  { _id: true },
);

const jobCardSchema = new mongoose.Schema(
  {
    jobNumber: { type: String, required: true, unique: true, index: true },
    tailoringOrder: { type: mongoose.Schema.Types.ObjectId, ref: 'TailoringOrder', required: true, unique: true },
    orderNumber: { type: String, required: true },
    customerName: { type: String, required: true },
    garmentType: { type: String, required: true, index: true },
    tailor: { type: mongoose.Schema.Types.ObjectId, ref: 'Tailor', default: null, index: true },
    tailorName: { type: String, default: 'Unassigned' },
    currentStage: { type: String, default: 'booked', index: true },
    status: { type: String, enum: ['active', 'completed', 'cancelled'], default: 'active', index: true },
    priority: { type: String, enum: ['standard', 'priority', 'urgent'], default: 'standard' },
    dueDate: { type: Date, required: true, index: true },
    trialDate: { type: Date, default: null },
    fittingNotes: { type: String, default: '' },
    qualityNotes: { type: String, default: '' },
    stages: { type: [stageEntrySchema], default: [] },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  },
  { timestamps: true },
);

jobCardSchema.index({ tailor: 1, status: 1, dueDate: 1 });
jobCardSchema.index({ currentStage: 1, status: 1 });

export default mongoose.model('JobCard', jobCardSchema);
