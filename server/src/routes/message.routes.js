import { Router } from 'express';
import {
  listThreads,
  markStaffMessagesRead,
  sendStaffMessage,
} from '../controllers/message.controller.js';
import { authenticate, requireRole } from '../middleware/auth.js';

const router = Router();
router.use(authenticate);
router.use(requireRole('tailor'));

router.get('/threads', listThreads);
router.post('/', sendStaffMessage);
router.post('/read', markStaffMessagesRead);

export default router;
