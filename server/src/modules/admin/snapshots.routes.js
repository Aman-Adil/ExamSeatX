import { Router } from 'express';
import { z } from 'zod';
import { authenticate, requireRole } from '../../middleware/auth.js';
import { validate } from '../../middleware/validate.js';
import * as svc from './snapshots.service.js';

const router = Router();
router.use(authenticate, requireRole('ADMIN'));

const lockSchema = z.object({
  allocationRunId: z.string().uuid().optional(),
  label: z.string().max(120).optional(),
  lockReason: z.string().max(300).optional(),
});

const unlockSchema = z.object({
  reasonNote: z.string().min(5, 'Reason note must be at least 5 characters.').max(400),
});

router.post('/sessions/:sessionId/lock', validate(lockSchema), async (req, res, next) => {
  try {
    return res.status(201).json(await svc.lockSessionSnapshot(req.params.sessionId, req.body, req.user));
  } catch (err) {
    return next(err);
  }
});

router.post('/sessions/:sessionId/publish', async (req, res, next) => {
  try {
    return res.json(await svc.publishSession(req.params.sessionId, req.user));
  } catch (err) {
    return next(err);
  }
});

router.post('/sessions/:sessionId/unlock', validate(unlockSchema), async (req, res, next) => {
  try {
    return res.json(await svc.unlockSession(req.params.sessionId, req.body.reasonNote, req.user));
  } catch (err) {
    return next(err);
  }
});

router.get('/sessions/:sessionId/snapshots', async (req, res, next) => {
  try {
    return res.json(await svc.listSnapshots(req.params.sessionId));
  } catch (err) {
    return next(err);
  }
});

router.get('/sessions/:sessionId/snapshots/:snapshotId', async (req, res, next) => {
  try {
    return res.json(await svc.getSnapshot(req.params.sessionId, req.params.snapshotId));
  } catch (err) {
    return next(err);
  }
});

router.get('/audit-logs', async (req, res, next) => {
  try {
    return res.json(await svc.listAuditLogs(req.query));
  } catch (err) {
    return next(err);
  }
});

export default router;
