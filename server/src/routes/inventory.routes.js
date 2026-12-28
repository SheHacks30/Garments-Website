import { Router } from 'express';
import {
  decideAdjustment,
  getInventory,
  getMovements,
  listAdjustments,
  requestAdjustment,
} from '../controllers/inventory.controller.js';
import { authenticate, requirePermission } from '../middleware/auth.js';

const router = Router();
router.use(authenticate);

router.get('/', requirePermission('inventory.view'), getInventory);
router.get('/movements', requirePermission('inventory.view'), getMovements);
router.get('/adjustments', requirePermission('inventory.view'), listAdjustments);
router.post('/adjustments', requirePermission('inventory.manage'), requestAdjustment);
router.post('/adjustments/:id/decide', requirePermission('inventory.approve'), decideAdjustment);

export default router;
