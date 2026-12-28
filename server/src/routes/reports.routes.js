import { Router } from 'express';
import { getReports } from '../controllers/reports.controller.js';
import { authenticate, requirePermission } from '../middleware/auth.js';

const router = Router();
router.get('/', authenticate, requirePermission('reports.view'), getReports);

export default router;
