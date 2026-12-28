import { Router } from 'express';
import {
  assignTailor,
  getJobCard,
  getProductionBoard,
  updateProductionStage,
} from '../controllers/production.controller.js';
import { authenticate, requirePermission } from '../middleware/auth.js';

const router = Router();
router.use(authenticate);

router.get('/board', requirePermission('production.view'), getProductionBoard);
router.get('/jobs/:id', requirePermission('production.view'), getJobCard);
router.post('/jobs/:id/stage', requirePermission('production.update'), updateProductionStage);
router.post('/jobs/:id/assign', requirePermission('tailors.manage'), assignTailor);

export default router;
