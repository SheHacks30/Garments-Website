import { Router } from 'express';
import {
  collectTailoringPayment,
  createTailoringOrder,
  getMeasurementOptions,
  getTailoringOrder,
  issueTailoringFabric,
  listTailoringOrders,
  recordTailoringFabricUse,
  rescheduleOrder,
  returnTailoringFabric,
} from '../controllers/tailoring.controller.js';
import { authenticate, requireAnyPermission, requirePermission } from '../middleware/auth.js';

const router = Router();
router.use(authenticate);

router.get('/', requirePermission('tailoring.view'), listTailoringOrders);
router.get('/measurement-options/:customerId', requirePermission('tailoring.manage'), getMeasurementOptions);
router.get('/:id', requirePermission('tailoring.view'), getTailoringOrder);
router.post('/', requirePermission('tailoring.manage'), createTailoringOrder);
router.patch('/:id/schedule', requirePermission('tailoring.manage'), rescheduleOrder);
router.post(
  '/:id/payments',
  requireAnyPermission('tailoring.manage', 'finance.manage', 'pos.sell'),
  collectTailoringPayment,
);
router.post('/:id/fabric/issue', requirePermission('fabrics.manage'), issueTailoringFabric);
router.post('/:id/fabric/use', requirePermission('fabrics.manage'), recordTailoringFabricUse);
router.post('/:id/fabric/return', requirePermission('fabrics.manage'), returnTailoringFabric);

export default router;
