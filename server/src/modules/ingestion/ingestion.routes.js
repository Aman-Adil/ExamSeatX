import { Router } from 'express';
import multer from 'multer';
import { z } from 'zod';
import { authenticate, requireRole } from '../../middleware/auth.js';
import { validate } from '../../middleware/validate.js';
import * as ctrl from './ingestion.controller.js';

const router = Router();
router.use(authenticate, requireRole('ADMIN'));

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 },
});

const commitSchema = z.object({
  rows: z.array(z.record(z.any())).min(1),
});

const groupCreateSchema = z.object({
  groupCode: z.string().min(2).max(32),
  name: z.string().min(2).max(120),
  colorHex: z.string().regex(/^#[0-9A-Fa-f]{6}$/).optional(),
});

const groupSubjectsSchema = z.object({
  subjectIds: z.array(z.string().uuid()),
});

const resolveSchema = z.object({
  decision: z.enum(['ACCEPT', 'DISMISS']),
  existingGroupId: z.string().uuid().optional().nullable(),
  groupCode: z.string().max(32).optional(),
  name: z.string().max(120).optional(),
  colorHex: z.string().regex(/^#[0-9A-Fa-f]{6}$/).optional(),
});

// Student Ingestion
router.post('/sessions/:sessionId/import/preview', upload.single('file'), ctrl.previewImport);
router.post('/sessions/:sessionId/import/commit', validate(commitSchema), ctrl.commitImport);
router.get('/sessions/:sessionId/registrations', ctrl.listRegistrations);

// Subjects & Conflict Equivalence Groups
router.get('/cycles/:cycleId/subjects', ctrl.listSubjectsForCycle);
router.get('/cycles/:cycleId/conflict-groups', ctrl.listConflictGroups);
router.post('/cycles/:cycleId/conflict-groups', validate(groupCreateSchema), ctrl.createConflictGroup);
router.put('/conflict-groups/:groupId/subjects', validate(groupSubjectsSchema), ctrl.setConflictGroupSubjects);
router.delete('/conflict-groups/:groupId', ctrl.deleteConflictGroup);

// Fuzzy Pair Suggestions
router.post('/cycles/:cycleId/conflict-suggestions/generate', ctrl.generateFuzzySuggestions);
router.get('/cycles/:cycleId/conflict-suggestions', ctrl.listConflictSuggestions);
router.post('/conflict-suggestions/:id/resolve', validate(resolveSchema), ctrl.resolveConflictSuggestion);

export default router;
