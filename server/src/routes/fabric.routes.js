import { Router } from 'express';
import {
  createFabric,
  createFabricRoll,
  getFabric,
  listFabricMovements,
  listFabrics,
  recordRollUse,
  updateFabric,
} from '../controllers/fabric.controller.js';
import { authenticate, requirePermission } from '../middleware/auth.js';

const router = Router();
router.use(authenticate);

router.get('/', requirePermission('fabrics.view'), listFabrics);
router.get('/movements', requirePermission('fabrics.view'), listFabricMovements);
router.get('/:id', requirePermission('fabrics.view'), getFabric);
router.post('/', requirePermission('fabrics.manage'), createFabric);
router.patch('/:id', requirePermission('fabrics.manage'), updateFabric);
router.post('/:id/rolls', requirePermission('fabrics.manage'), createFabricRoll);
router.post('/rolls/:id/use', requirePermission('fabrics.manage'), recordRollUse);

export default router;
