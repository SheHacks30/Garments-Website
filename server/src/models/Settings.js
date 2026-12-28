import mongoose from 'mongoose';

const addressSchema = new mongoose.Schema(
  {
    line1: { type: String, default: '' },
    line2: { type: String, default: '' },
    city: { type: String, default: '' },
    state: { type: String, default: '' },
    stateCode: { type: String, default: '' },
    pincode: { type: String, default: '' },
    country: { type: String, default: 'India' },
  },
  { _id: false },
);

const settingsSchema = new mongoose.Schema(
  {
    key: { type: String, default: 'house', unique: true, immutable: true },
    companyName: { type: String, default: 'Automora Atelier' },
    legalName: { type: String, default: 'Automora Tech Solutions LLP' },
    tagline: { type: String, default: 'Shirts, blazers & made-to-measure' },
    gstin: { type: String, default: '' },
    pan: { type: String, default: '' },
    phone: { type: String, default: '' },
    email: { type: String, default: '' },
    website: { type: String, default: '' },
    address: { type: addressSchema, default: () => ({}) },
    branch: {
      name: { type: String, default: 'The House — Flagship' },
      code: { type: String, default: 'HOUSE-01' },
    },
    financialYear: {
      start: { type: String, default: '04-01' },
      currentLabel: { type: String, default: '2026-27' },
    },
    invoicePrefix: { type: String, default: 'ATL/INV/2026-27/' },
    creditNotePrefix: { type: String, default: 'ATL/CN/2026-27/' },
    orderPrefix: { type: String, default: 'ATL/JOB/2026/' },
    currency: { type: String, default: 'INR' },
    tax: {
      gstEnabled: { type: Boolean, default: true },
      pricesIncludeTax: { type: Boolean, default: true },
      defaultGstRate: { type: Number, default: 5 },
      rates: { type: [Number], default: [0, 5, 12, 18, 28] },
      placeOfSupply: { type: String, default: 'Maharashtra' },
      roundOffInvoice: { type: Boolean, default: true },
    },
    discountLimits: {
      owner: { type: Number, default: 100 },
      manager: { type: Number, default: 25 },
      sales: { type: Number, default: 5 },
    },
    paymentModes: { type: [String], default: ['cash', 'upi', 'card', 'bank_transfer'] },
    allowNegativeStock: { type: Boolean, default: false },
    lowStockAlerts: { type: Boolean, default: true },
    invoiceTerms: {
      type: String,
      default: 'Goods once sold are exchangeable within 7 days with the original invoice. Bespoke orders are non-returnable after cutting.',
    },
    invoiceFooter: { type: String, default: 'Thank you for choosing the house.' },
    bank: {
      name: { type: String, default: '' },
      accountName: { type: String, default: '' },
      accountNumber: { type: String, default: '' },
      ifsc: { type: String, default: '' },
    },
    notificationProviders: {
      whatsapp: { type: String, default: '' },
      sms: { type: String, default: '' },
      email: { type: String, default: '' },
      enabled: { type: Boolean, default: false },
    },
    seededAt: { type: Date, default: null },
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true },
);

settingsSchema.statics.getHouse = async function getHouse() {
  let house = await this.findOne({ key: 'house' });
  if (!house) house = await this.create({ key: 'house' });
  return house;
};

export default mongoose.model('Settings', settingsSchema);
