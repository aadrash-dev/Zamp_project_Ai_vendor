import { Router } from 'express';
import { listBusinessRules, upsertBusinessRule } from '../controllers/ruleController.js';
import { requireAuth, requireRole } from '../middleware/authMiddleware.js';

const router = Router();

router.get('/', requireAuth, listBusinessRules);
router.post('/', requireAuth, requireRole('admin'), upsertBusinessRule);
router.put('/:countryCode', requireAuth, requireRole('admin'), upsertBusinessRule);

export default router;
