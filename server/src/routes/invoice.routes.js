import { Router } from 'express';
import {
  createExchange,
  createInvoice,
  createReturn,
  getInvoice,
  getInvoiceSummary,
  listInvoices,
  quoteInvoice,
} from '../controllers/invoice.controller.js';
import { authenticate, requirePermission } from '../middleware/auth.js';

const router = Router();
router.use(authenticate);

router.get('/', requirePermission('sales.view'), listInvoices);
router.get('/summary', requirePermission('sales.view'), getInvoiceSummary);
router.post('/quote', requirePermission('pos.sell'), quoteInvoice);
router.get('/:id', requirePermission('sales.view'), getInvoice);
router.post('/', requirePermission('pos.sell'), createInvoice);
router.post('/:id/returns', requirePermission('sales.return'), createReturn);
router.post('/:id/exchanges', requirePermission('sales.return'), createExchange);

export default router;
