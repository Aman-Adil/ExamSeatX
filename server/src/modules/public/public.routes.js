import { Router } from 'express';
import { z } from 'zod';
import { validate } from '../../middleware/validate.js';
import { publicLookupLimiter } from '../../middleware/rateLimit.js';
import * as svc from './public.service.js';

const router = Router();
router.use(publicLookupLimiter);

const lookupSchema = z.object({
  registerNo: z.string().min(3).max(32),
  verifier: z.string().min(2).max(32),
});

router.get('/sessions/active', async (_req, res, next) => {
  try {
    return res.json(await svc.listPublishedSessions());
  } catch (err) {
    return next(err);
  }
});

router.get('/sessions/:sessionId/info', async (req, res, next) => {
  try {
    return res.json(await svc.getPublicSessionInfo(req.params.sessionId));
  } catch (err) {
    return next(err);
  }
});

router.post('/sessions/:sessionId/lookup', validate(lookupSchema), async (req, res, next) => {
  try {
    return res.json(await svc.lookupStudentSeat(req.params.sessionId, req.body));
  } catch (err) {
    return next(err);
  }
});

export default router;
