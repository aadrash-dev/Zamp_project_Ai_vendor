import { Router } from 'express';
import {
  getExecutionById,
  listExecutionsForApplication,
  streamExecutionEvents,
} from '../controllers/workflowController.js';
import { requireAuth } from '../middleware/authMiddleware.js';

const router = Router();

router.use(requireAuth);

router.get('/application/:applicationId', listExecutionsForApplication);
router.get('/:executionId', getExecutionById);
router.get('/:executionId/events', streamExecutionEvents);

export default router;
