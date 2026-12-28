import { Router } from 'express';
import {
  createPurchaseOrder,
  createSupplier,
  getPurchaseOrder,
  listPurchaseOrders,
  listSuppliers,
  receivePurchaseOrder,
  updateSupplier,
} from '../controllers/procurement.controller.js';
import { authenticate, requirePermission } from '../middleware/auth.js';

const router = Router();
router.use(authenticate);

router.get('/suppliers', requirePermission('suppliers.view'), listSuppliers);
router.post('/suppliers', requirePermission('suppliers.manage'), createSupplier);
router.patch('/suppliers/:id', requirePermission('suppliers.manage'), updateSupplier);

router.get('/purchases', requirePermission('purchases.view'), listPurchaseOrders);
router.get('/purchases/:id', requirePermission('purchases.view'), getPurchaseOrder);
router.post('/purchases', requirePermission('purchases.manage'), createPurchaseOrder);
router.post('/purchases/:id/receive', requirePermission('purchases.manage'), receivePurchaseOrder);

export default router;
