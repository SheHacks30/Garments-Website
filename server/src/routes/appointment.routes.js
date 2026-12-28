import { Router } from 'express';
import {
  createAppointment,
  listAppointments,
  updateAppointment,
} from '../controllers/appointment.controller.js';
import { authenticate, requirePermission } from '../middleware/auth.js';

const router = Router();
router.use(authenticate);

router.get('/', requirePermission('appointments.manage'), listAppointments);
router.post('/', requirePermission('appointments.manage'), createAppointment);
router.patch('/:id', requirePermission('appointments.manage'), updateAppointment);

export default router;
