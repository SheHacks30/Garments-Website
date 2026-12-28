import { Router } from 'express';
import { listNotifications, sendNotification } from '../controllers/notification.controller.js';
import { authenticate, requirePermission } from '../middleware/auth.js';

const router = Router();
router.use(authenticate);

router.get('/', requirePermission('notifications.manage'), listNotifications);
router.post('/', requirePermission('notifications.manage'), sendNotification);

export default router;
