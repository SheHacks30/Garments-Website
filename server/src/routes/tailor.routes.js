import { Router } from 'express';
import { createTailor, listTailors, updateTailor } from '../controllers/tailor.controller.js';
import { authenticate, requireAnyPermission } from '../middleware/auth.js';

const router = Router();
router.use(authenticate);

router.get('/', requireAnyPermission('tailors.manage', 'production.view', 'tailoring.manage'), listTailors);
router.post('/', requireAnyPermission('tailors.manage'), createTailor);
router.patch('/:id', requireAnyPermission('tailors.manage'), updateTailor);

export default router;
