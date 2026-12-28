import { Router } from 'express';
import {
  addMeasurementVersion,
  createCustomer,
  getCustomer,
  getMeasurements,
  listCustomers,
  listMeasurementProfiles,
  updateCustomer,
} from '../controllers/customer.controller.js';
import { authenticate, requireAnyPermission, requirePermission } from '../middleware/auth.js';

const router = Router();
router.use(authenticate);

router.get('/', requireAnyPermission('customers.view', 'pos.sell'), listCustomers);
router.get('/measurements', requirePermission('measurements.view'), listMeasurementProfiles);
router.post('/', requirePermission('customers.manage'), createCustomer);
router.get('/:id', requirePermission('customers.view'), getCustomer);
router.patch('/:id', requirePermission('customers.manage'), updateCustomer);
router.get('/:id/measurements', requirePermission('measurements.view'), getMeasurements);
router.post('/:id/measurements', requirePermission('measurements.manage'), addMeasurementVersion);

export default router;
