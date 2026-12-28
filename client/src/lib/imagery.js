export const PRODUCT_IMAGES = {
  'SH-OXF-001': '/images/products/oxford.jpg',
  'SH-POP-002': '/images/products/midnight-shirt.jpg',
  'SH-SLK-003': '/images/products/champagne-shirt.jpg',
  'BZ-GRA-101': '/images/products/graphite-blazer.jpg',
  'BZ-CML-102': '/images/products/camel-blazer.jpg',
  'BZ-IVR-103': '/images/products/ivory-jacket.jpg',
  'TR-WOL-201': '/images/products/pleated-trouser.jpg',
  'TR-LIN-202': '/images/products/stone-trouser.jpg',
  'AC-SLK-301': '/images/products/pocket-square.jpg',
};

const PRODUCT_FOCUS = {
  'SH-OXF-001': 'center 28%',
  'SH-POP-002': 'center 30%',
  'SH-SLK-003': 'center 38%',
  'BZ-GRA-101': 'center 24%',
  'BZ-CML-102': 'center 22%',
  'BZ-IVR-103': 'center 22%',
  'TR-WOL-201': 'center 86%',
  'TR-LIN-202': 'center 70%',
  'AC-SLK-301': 'center 42%',
};

export const CATEGORY_IMAGES = {
  Shirts: '/images/editorial/editorial-shirt.jpg',
  Blazers: '/images/editorial/atelier-mannequin.jpg',
  Trousers: '/images/editorial/atelier-fitting.jpg',
  Accessories: '/images/products/pocket-square.jpg',
};

export const CATEGORY_DETAILS = {
  Shirts: '/images/products/detail-shirt.jpg',
  Blazers: '/images/products/detail-blazer.jpg',
  Trousers: '/images/products/detail-trousers.jpg',
  Accessories: null,
};

export const FABRIC_IMAGES = {
  'FAB-001': '/images/fabrics/midnight-wool.jpg',
  'FAB-002': '/images/fabrics/camel-cashmere.jpg',
  'FAB-003': '/images/fabrics/ivory-silk.jpg',
  'FAB-004': '/images/fabrics/blue-poplin.jpg',
  'FAB-005': '/images/fabrics/egyptian-cotton.jpg',
  'FAB-006': '/images/fabrics/irish-linen.jpg',
};

export const EDITORIAL = {
  authScene: '/images/editorial/auth-photo-clean.jpg',
  fitting: '/images/editorial/atelier-fitting.jpg',
  sewing: '/images/editorial/atelier-sewing.jpg',
  fabricRolls: '/images/editorial/fabric-rolls.jpg',
  mannequin: '/images/editorial/atelier-mannequin.jpg',
  measuring: '/images/editorial/tailor-measuring.jpg',
  shirt: '/images/editorial/editorial-shirt.jpg',
  team: '/images/editorial/atelier-team.jpg',
};

export function productImage(product) {
  if (!product) return null;
  if (Array.isArray(product.images) && product.images.length) return product.images[0];
  return PRODUCT_IMAGES[product.code] || CATEGORY_IMAGES[product.category] || null;
}

export function productImagePosition(product) {
  if (!product) return 'center';
  return PRODUCT_FOCUS[product.code] || 'center 32%';
}

export function fabricImage(fabric) {
  if (!fabric) return null;
  return FABRIC_IMAGES[fabric.code] || EDITORIAL.fabricRolls;
}
