import { Router } from 'express';
import {
  collectInvoicePayment,
  createDailyClosing,
  createExpense,
  createTailorPayout,
  getFinanceOverview,
  listDailyClosings,
  listExpenses,
  listPayments,
  listTailorPayouts,
  listTailorOptions,
  recordSupplierPayment,
} from '../controllers/finance.controller.js';
import { authenticate, requireAnyPermission, requirePermission } from '../middleware/auth.js';

const router = Router();
router.use(authenticate);

router.get('/', requirePermission('finance.view'), getFinanceOverview);
router.get('/payments', requirePermission('finance.view'), listPayments);
router.get('/expenses', requirePermission('finance.view'), listExpenses);
router.get('/closings', requirePermission('finance.view'), listDailyClosings);
router.get('/tailor-payouts', requirePermission('finance.view'), listTailorPayouts);
router.get('/tailor-options', requirePermission('finance.view'), listTailorOptions);
router.post('/expenses', requirePermission('finance.manage'), createExpense);
router.post('/tailor-payouts', requirePermission('finance.manage'), createTailorPayout);
router.post('/supplier-payments', requirePermission('finance.manage'), recordSupplierPayment);
router.post(
  '/invoice-payments/:invoiceId',
  requireAnyPermission('finance.manage', 'pos.sell'),
  collectInvoicePayment,
);
router.post('/daily-closing', requirePermission('finance.manage'), createDailyClosing);

export default router;
