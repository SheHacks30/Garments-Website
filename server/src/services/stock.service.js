import Product from '../models/Product.js';
import InventoryMovement from '../models/InventoryMovement.js';
import { conflict, notFound } from '../utils/app-error.js';

export async function adjustVariantStock({
  productId,
  variantId,
  delta,
  type,
  req,
  referenceType = null,
  referenceId = null,
  referenceNumber = null,
  note = '',
  session = null,
  unitCostOverride = null,
}) {
  const product = await Product.findById(productId).session(session);
  if (!product) throw notFound('Product not found');
  const variant = product.variants.id(variantId);
  if (!variant) throw notFound('Selected product variant not found');

  if (delta < 0) {
    const quantity = Math.abs(delta);
    const query = {
      _id: productId,
      'variants._id': variantId,
      'variants.stock': { $gte: quantity },
    };
    const updated = await Product.findOneAndUpdate(
      query,
      { $inc: { 'variants.$.stock': -quantity } },
      { new: true, session },
    );
    if (!updated) {
      throw conflict(`Only ${variant.stock} piece(s) of ${variant.sku} are in stock`, {
        sku: variant.sku,
        available: variant.stock,
        requested: quantity,
      });
    }
  } else if (delta > 0) {
    await Product.updateOne(
      { _id: productId, 'variants._id': variantId },
      { $inc: { 'variants.$.stock': delta } },
      { session },
    );
  } else {
    throw conflict('Stock movement quantity cannot be zero');
  }

  const refreshed = await Product.findById(productId).session(session);
  const refreshedVariant = refreshed.variants.id(variantId);

  const movement = await InventoryMovement.create(
    [
      {
        product: productId,
        variantId,
        sku: refreshedVariant.sku,
        productName: refreshed.name,
        variantLabel: `${refreshedVariant.size} / ${refreshedVariant.color}`,
        type,
        quantity: delta,
        balanceAfter: refreshedVariant.stock,
        unitCost: unitCostOverride ?? refreshedVariant.purchasePrice,
        referenceType,
        referenceId,
        referenceNumber,
        note,
        createdBy: req.user._id,
        createdByName: req.user.name,
      },
    ],
    session ? { session } : undefined,
  );

  return { movement: movement[0] || movement, variant: refreshedVariant, product: refreshed };
}

export function assertStockAvailability(product, variant, quantity) {
  if (!variant || !variant.active) throw notFound('This variant is not available');
  if (variant.stock < quantity) {
    throw conflict(`Only ${variant.stock} piece(s) of ${variant.sku} are in stock`, {
      sku: variant.sku,
      available: variant.stock,
      requested: quantity,
    });
  }
}
