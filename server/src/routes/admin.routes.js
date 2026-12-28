import { Router } from 'express';
import {
  createUser,
  getSettings,
  globalSearch,
  listAuditLogs,
  listRoles,
  listUsers,
  resetUserPassword,
  updateRole,
  updateSettings,
  updateUser,
} from '../controllers/admin.controller.js';
import { authenticate, requirePermission } from '../middleware/auth.js';

const router = Router();
router.use(authenticate);

router.get('/search', globalSearch);

router.get('/settings', requirePermission('settings.manage'), getSettings);
router.patch('/settings', requirePermission('settings.manage'), updateSettings);

router.get('/users', requirePermission('users.manage'), listUsers);
router.post('/users', requirePermission('users.manage'), createUser);
router.patch('/users/:id', requirePermission('users.manage'), updateUser);
router.patch('/users/:id/password', requirePermission('users.manage'), resetUserPassword);

router.get('/roles', requirePermission('users.manage'), listRoles);
router.patch('/roles/:key', requirePermission('users.manage'), updateRole);

router.get('/audit', requirePermission('audit.view'), listAuditLogs);

export default router;
