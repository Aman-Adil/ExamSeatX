import { Router } from 'express';
import { z } from 'zod';
import { authenticate, requireRole } from '../../middleware/auth.js';
import { validate } from '../../middleware/validate.js';
import * as ctrl from './allocation.controller.js';

const router = Router();
router.use(authenticate, requireRole('ADMIN'));

const configSchema = z.object({
  seatingStyle: z.enum(['KTU_COLUMN_ORDER', 'CONSTRAINT_OPTIMIZED']).optional(),
  adjacencyMode: z.enum(['HORIZONTAL_ONLY', 'CROSS', 'EIGHT_NEIGHBOR']).optional(),
  treatAisleAsAdjacent: z.boolean().optional(),
  bufferSpacing: z.boolean().optional(),
  prioritizeCctv: z.boolean().optional(),
  includeOverflow: z.boolean().optional(),
  seedKey: z.string().max(64).optional(),
  maxOptimizationIterations: z.coerce.number().int().min(0).max(2000).optional(),
});

const disruptionSchema = z.object({
  sourceRunId: z.string().uuid(),
  disruptionType: z.enum(['SEATS_BROKEN', 'ROOM_OUT_OF_ORDER']),
  targetRoomId: z.string().uuid(),
  affectedSeatIds: z.array(z.string().uuid()).optional(),
  reason: z.string().min(3).max(400),
});

router.post('/sessions/:sessionId/allocation/feasibility', validate(configSchema), ctrl.feasibilityCheck);
router.post('/sessions/:sessionId/allocation/run', validate(configSchema), ctrl.executeAllocation);
router.get('/sessions/:sessionId/allocations', ctrl.listAllocationRuns);
router.get('/allocations/:runId', ctrl.getAllocationDetail);
router.post('/sessions/:sessionId/allocation/disruption', validate(disruptionSchema), ctrl.runDisruption);

export default router;
