import mongoose from 'mongoose';

const variantSchema = new mongoose.Schema(
  {
    sku: { type: String, required: true, uppercase: true, trim: true },
    barcode: { type: String, trim: true },
    size: { type: String, required: true, trim: true },
    color: { type: String, required: true, trim: true },
    colorHex: { type: String, default: '#202722' },
    purchasePrice: { type: Number, required: true, min: 0, default: 0 },
    sellingPrice: { type: Number, required: true, min: 0, default: 0 },
    mrp: { type: Number, min: 0, default: 0 },
    stock: { type: Number, min: 0, default: 0 },
    reorderLevel: { type: Number, min: 0, default: 3 },
    active: { type: Boolean, default: true },
  },
  { _id: true },
);

const productSchema = new mongoose.Schema(
  {
    code: { type: String, required: true, unique: true, uppercase: true, trim: true, index: true },
    name: { type: String, required: true, trim: true, index: 'text' },
    slug: { type: String, required: true, unique: true, lowercase: true, trim: true },
    productType: {
      type: String,
      enum: ['ready_made', 'custom_service', 'accessory'],
      default: 'ready_made',
      index: true,
    },
    category: { type: String, required: true, trim: true, index: true },
    brand: { type: String, default: 'Automora Atelier', trim: true },
    description: { type: String, default: '' },
    story: { type: String, default: '' },
    hsn: { type: String, default: '', trim: true },
    gstRate: { type: Number, default: 5, min: 0, max: 100 },
    unit: { type: String, default: 'piece' },
    images: { type: [String], default: [] },
    visual: {
      garmentType: { type: String, enum: ['shirt', 'blazer', 'trouser', 'accessory'], default: 'shirt' },
      primaryColor: { type: String, default: '#232925' },
      secondaryColor: { type: String, default: '#e8dece' },
      metallic: { type: Boolean, default: false },
    },
    variants: { type: [variantSchema], default: [] },
    active: { type: Boolean, default: true, index: true },
    featured: { type: Boolean, default: false },
    tags: { type: [String], default: [] },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true },
);

productSchema.index({ 'variants.sku': 1 }, { unique: true, sparse: true });
productSchema.index({ 'variants.barcode': 1 }, { unique: true, sparse: true });
productSchema.index({ category: 1, active: 1 });
productSchema.index({ name: 'text', description: 'text', brand: 'text' });

productSchema.virtual('totalStock').get(function totalStock() {
  if (!Array.isArray(this.variants)) return 0;
  return this.variants.reduce((total, variant) => total + (variant.stock || 0), 0);
});

productSchema.set('toJSON', { virtuals: true });

export default mongoose.model('Product', productSchema);
