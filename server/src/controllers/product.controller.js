import { z } from 'zod';
import Product from '../models/Product.js';
import InventoryMovement from '../models/InventoryMovement.js';
import { asyncHandler } from '../utils/async-handler.js';
import { conflict, notFound } from '../utils/app-error.js';
import { buildMeta, escapeRegex, parsePagination } from '../utils/query.js';
import { recordAudit } from '../services/audit.service.js';

const variantSchema = z.object({
  _id: z.string().optional(),
  sku: z.string().trim().min(2, 'SKU is required').transform((v) => v.toUpperCase()),
  barcode: z.string().trim().optional().default(''),
  size: z.string().trim().min(1, 'Size is required'),
  color: z.string().trim().min(1, 'Colour is required'),
  colorHex: z.string().regex(/^#[0-9a-fA-F]{6}$/, 'Use a hex colour').default('#202722'),
  purchasePrice: z.number().int().min(0),
  sellingPrice: z.number().int().min(0),
  mrp: z.number().int().min(0).default(0),
  reorderLevel: z.number().int().min(0).default(3),
  stock: z.number().int().min(0).optional().default(0),
  active: z.boolean().default(true),
});

const productSchema = z.object({
  name: z.string().trim().min(2, 'Product name is required'),
  code: z.string().trim().min(2, 'Product code is required').transform((v) => v.toUpperCase()),
  slug: z.string().trim().optional(),
  productType: z.enum(['ready_made', 'custom_service', 'accessory']).default('ready_made'),
  category: z.string().trim().min(1, 'Choose a category'),
  brand: z.string().trim().default('Automora Atelier'),
  description: z.string().default(''),
  story: z.string().default(''),
  hsn: z.string().trim().default(''),
  gstRate: z.number().min(0).max(100),
  unit: z.string().default('piece'),
  images: z.array(z.string()).default([]),
  visual: z
    .object({
      garmentType: z.enum(['shirt', 'blazer', 'trouser', 'accessory']).default('shirt'),
      primaryColor: z.string().default('#232925'),
      secondaryColor: z.string().default('#e8dece'),
      metallic: z.boolean().default(false),
    })
    .default({}),
  variants: z.array(variantSchema).min(1, 'At least one variant is required'),
  active: z.boolean().default(true),
  featured: z.boolean().default(false),
  tags: z.array(z.string()).default([]),
});

const updateProductSchema = productSchema.partial().extend({
  variants: z.array(variantSchema).min(1).optional(),
});

const slugify = (value) =>
  value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '');

const ensureUniqueLocalSkus = (variants) => {
  const skus = variants.map((variant) => variant.sku.trim().toUpperCase());
  if (new Set(skus).size !== skus.length) throw conflict('Each variant must have a unique SKU');
  const barcodes = variants.map((variant) => variant.barcode?.trim()).filter(Boolean);
  if (new Set(barcodes).size !== barcodes.length) throw conflict('Each variant barcode must be unique');
};

export const listProducts = asyncHandler(async (req, res) => {
  const { page, limit, skip } = parsePagination(req.query);
  const filter = {};
  if (req.query.active !== 'all') filter.active = req.query.active !== 'false';
  if (req.query.type) filter.productType = req.query.type;
  if (req.query.category) filter.category = req.query.category;
  if (req.query.featured === 'true') filter.featured = true;
  if (req.query.lowStock === 'true') {
    filter.$expr = {
      $anyElementTrue: {
        $map: {
          input: '$variants',
          as: 'variant',
          in: { $lte: ['$$variant.stock', '$$variant.reorderLevel'] },
        },
      },
    };
  }
  if (req.query.q) {
    const regex = new RegExp(escapeRegex(req.query.q), 'i');
    filter.$or = [
      { name: regex },
      { code: regex },
      { category: regex },
      { brand: regex },
      { 'variants.sku': regex },
      { 'variants.barcode': regex },
    ];
  }

  const [items, total] = await Promise.all([
    Product.find(filter).sort({ featured: -1, createdAt: -1 }).skip(skip).limit(limit).lean({ virtuals: true }),
    Product.countDocuments(filter),
  ]);

  res.json({
    success: true,
    data: { items, meta: buildMeta({ page, limit, total }) },
  });
});

export const getProduct = asyncHandler(async (req, res) => {
  const product = await Product.findById(req.params.id);
  if (!product) throw notFound('Product not found');
  const movements = await InventoryMovement.find({ product: product._id }).sort({ createdAt: -1 }).limit(12);
  res.json({ success: true, data: { product, movements } });
});

export const getProductMeta = asyncHandler(async (_req, res) => {
  const [categories, brands] = await Promise.all([
    Product.distinct('category', { active: true }),
    Product.distinct('brand', { active: true }),
  ]);
  res.json({ success: true, data: { categories: categories.sort(), brands: brands.sort() } });
});

export const scanProduct = asyncHandler(async (req, res) => {
  const code = String(req.query.code || '').trim();
  if (!code) throw notFound('Enter a barcode or SKU');
  const product = await Product.findOne({
    active: true,
    $or: [
      { 'variants.barcode': code },
      { 'variants.sku': code.toUpperCase() },
      { code: code.toUpperCase() },
    ],
  });
  if (!product) throw notFound('No product matches that code');
  const variant = product.variants.find(
    (entry) => entry.barcode === code || entry.sku === code.toUpperCase(),
  ) || product.variants[0];
  res.json({ success: true, data: { product, variant } });
});

export const createProduct = asyncHandler(async (req, res) => {
  const payload = productSchema.parse(req.body);
  ensureUniqueLocalSkus(payload.variants);
  if (!payload.slug) payload.slug = slugify(`${payload.name}-${payload.code}`);

  const variants = payload.variants.map((variant) => ({
    ...variant,
    stock: variant.stock || 0,
    mrp: variant.mrp || variant.sellingPrice,
  }));
  const product = await Product.create({
    ...payload,
    variants,
    createdBy: req.user._id,
    updatedBy: req.user._id,
  });

  if (variants.some((variant) => variant.stock > 0)) {
    const createdVariant = product.variants[0];
    await InventoryMovement.create({
      product: product._id,
      variantId: createdVariant._id,
      sku: createdVariant.sku,
      productName: product.name,
      variantLabel: `${createdVariant.size} / ${createdVariant.color}`,
      type: 'opening',
      quantity: variants.reduce((sum, variant) => sum + Number(variant.stock || 0), 0),
      balanceAfter: variants.reduce((sum, variant) => sum + Number(variant.stock || 0), 0),
      referenceType: 'Product',
      referenceId: product._id,
      note: 'Opening stock captured with product creation',
      createdBy: req.user._id,
      createdByName: req.user.name,
    });
  }

  await recordAudit(req, {
    action: 'product.created',
    entityType: 'Product',
    entityId: product._id,
    entityLabel: `${product.name} (${product.code})`,
    after: product,
  });
  res.status(201).json({ success: true, data: { product } });
});

export const updateProduct = asyncHandler(async (req, res) => {
  const payload = updateProductSchema.parse(req.body);
  const product = await Product.findById(req.params.id);
  if (!product) throw notFound('Product not found');
  const before = product.toObject();

  if (payload.variants) {
    ensureUniqueLocalSkus(payload.variants);
    const incomingIds = new Set(payload.variants.filter((v) => v._id).map((v) => String(v._id)));
    // Never allow a product edit to directly overwrite stock. Stock changes belong to the ledger.
    const nextVariants = payload.variants.map((variant) => {
      const existing = variant._id ? product.variants.id(variant._id) : null;
      return {
        ...variant,
        _id: existing?._id,
        stock: existing?.stock ?? (variant.stock || 0),
        mrp: variant.mrp || variant.sellingPrice,
      };
    });
    product.variants.forEach((variant) => {
      if (!incomingIds.has(String(variant._id))) {
        const target = nextVariants.find((v) => v.sku === variant.sku);
        if (target) target.active = false;
        else if (variant.stock > 0) {
          throw conflict(`Cannot remove ${variant.sku} while it still has stock. Deactivate it instead.`);
        }
      }
    });
    payload.variants = nextVariants;
  }

  const fields = [
    'name',
    'code',
    'slug',
    'productType',
    'category',
    'brand',
    'description',
    'story',
    'hsn',
    'gstRate',
    'unit',
    'images',
    'visual',
    'variants',
    'active',
    'featured',
    'tags',
  ];
  fields.forEach((field) => {
    if (payload[field] !== undefined) product[field] = payload[field];
  });
  if (!product.slug) product.slug = slugify(`${product.name}-${product.code}`);
  product.updatedBy = req.user._id;
  await product.save();

  await recordAudit(req, {
    action: 'product.updated',
    entityType: 'Product',
    entityId: product._id,
    entityLabel: `${product.name} (${product.code})`,
    before,
    after: product,
  });
  res.json({ success: true, data: { product } });
});

export const setProductState = asyncHandler(async (req, res) => {
  const { active } = z.object({ active: z.boolean() }).parse(req.body);
  const product = await Product.findById(req.params.id);
  if (!product) throw notFound('Product not found');
  const before = { active: product.active };
  product.active = active;
  product.updatedBy = req.user._id;
  await product.save();
  await recordAudit(req, {
    action: active ? 'product.activated' : 'product.deactivated',
    entityType: 'Product',
    entityId: product._id,
    entityLabel: product.name,
    before,
    after: { active },
  });
  res.json({ success: true, data: { product } });
});
