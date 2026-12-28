import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import {
  changePassword,
  forgotPassword,
  login,
  logout,
  me,
  refresh,
} from '../controllers/auth.controller.js';
import { authenticate, authenticateAny } from '../middleware/auth.js';

const router = Router();

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 30,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: { success: false, message: 'Too many attempts. Please wait a little before trying again.' },
});

router.post('/login', authLimiter, login);
router.post('/forgot-password', authLimiter, forgotPassword);
router.post('/refresh', refresh);
router.get('/me', authenticateAny, me);
router.post('/logout', authenticateAny, logout);
router.patch('/change-password', authenticate, changePassword);

export default router;
