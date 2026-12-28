import { Router } from 'express';
import {
  createProduct,
  getProduct,
  getProductMeta,
  listProducts,
  scanProduct,
  setProductState,
  updateProduct,
} from '../controllers/product.controller.js';
import { authenticate, requirePermission } from '../middleware/auth.js';

const router = Router();
router.use(authenticate);

router.get('/', requirePermission('products.view'), listProducts);
router.get('/meta', requirePermission('products.view'), getProductMeta);
router.get('/scan', requirePermission('products.view'), scanProduct);
router.get('/:id', requirePermission('products.view'), getProduct);
router.post('/', requirePermission('products.manage'), createProduct);
router.patch('/:id', requirePermission('products.manage'), updateProduct);
router.patch('/:id/state', requirePermission('products.manage'), setProductState);

export default router;
