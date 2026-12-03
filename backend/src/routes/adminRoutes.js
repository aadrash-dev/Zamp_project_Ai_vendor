import { Router } from 'express';
import {
  approveApplication,
  listApprovedVendors,
  rejectApplication,
  requestAdditionalInformation,
  updateFollowUpMessage,
} from '../controllers/adminController.js';
import { requireAuth, requireRole } from '../middleware/authMiddleware.js';

const router = Router();

router.use(requireAuth, requireRole('admin'));

router.get('/vendors', listApprovedVendors);
router.post('/applications/:id/approve', approveApplication);
router.post('/applications/:id/reject', rejectApplication);
router.post('/applications/:id/request-information', requestAdditionalInformation);
router.patch('/applications/:id/follow-up', updateFollowUpMessage);

export default router;
