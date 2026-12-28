import { Router } from 'express';
import {
  getPortalOverview,
  listPortalMessages,
  markPortalMessagesRead,
  sendPortalMessage,
} from '../controllers/portal.controller.js';
import { authenticateClient } from '../middleware/auth.js';

const router = Router();
router.use(authenticateClient);

router.get('/overview', getPortalOverview);
router.get('/messages', listPortalMessages);
router.post('/messages', sendPortalMessage);
router.post('/messages/read', markPortalMessagesRead);

export default router;
