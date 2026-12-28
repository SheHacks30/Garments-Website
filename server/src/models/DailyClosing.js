import mongoose from 'mongoose';

const dailyClosingSchema = new mongoose.Schema(
  {
    date: { type: Date, required: true, unique: true, index: true },
    openingCash: { type: Number, default: 0, min: 0 },
    cashSales: { type: Number, default: 0, min: 0 },
    customerReceipts: { type: Number, default: 0, min: 0 },
    refunds: { type: Number, default: 0, min: 0 },
    cashExpenses: { type: Number, default: 0, min: 0 },
    expectedCash: { type: Number, default: 0 },
    countedCash: { type: Number, required: true, min: 0 },
    difference: { type: Number, default: 0 },
    notes: { type: String, default: '' },
    closedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    closedByName: { type: String, default: '' },
  },
  { timestamps: true },
);

export default mongoose.model('DailyClosing', dailyClosingSchema);
