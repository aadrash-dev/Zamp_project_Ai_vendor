import { Router } from 'express';
import {
  downloadDocument,
  getApplicationById,
  listApplications,
  submitApplication,
  triggerOnboardingReview,
  uploadDocuments,
} from '../controllers/vendorApplicationController.js';
import { requireAuth } from '../middleware/authMiddleware.js';
import { submissionLimiter } from '../middleware/rateLimitMiddleware.js';
import { uploadDocumentMiddleware } from '../middleware/uploadMiddleware.js';

const router = Router();

router.use(requireAuth);

router.post('/applications', submissionLimiter, submitApplication);
router.get('/applications', listApplications);
router.get('/applications/:id', getApplicationById);
router.post(
  '/applications/:id/documents',
  uploadDocumentMiddleware.array('documents', 10),
  uploadDocuments
);
router.get('/applications/:id/documents/:docId/file', downloadDocument);
router.post('/applications/:id/review', triggerOnboardingReview);

export default router;
