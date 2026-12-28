import { Router } from 'express';
import { getDashboard } from '../controllers/dashboard.controller.js';
import { authenticate, requirePermission } from '../middleware/auth.js';

const router = Router();
router.get('/', authenticate, requirePermission('dashboard.view'), getDashboard);

export default router;
