import { Router } from 'express';
import { z } from 'zod';
import { authenticate, requireRole } from '../../middleware/auth.js';
import { validate } from '../../middleware/validate.js';
import * as ctrl from './faculty.controller.js';

const router = Router();
router.use(authenticate, requireRole('FACULTY', 'HOD'));

const seatSchema = z.object({
  colIndex: z.number().int().min(0),
  rowIndex: z.number().int().min(0),
  seatPos: z.number().int().min(1).max(3),
  status: z.enum(['OK', 'BROKEN', 'MISSING']),
});

const colRowCountsSchema = z.record(z.string(), z.coerce.number().int().min(1).max(25)).optional().nullable();

const auditPayloadSchema = z.object({
  confirmedNoChanges: z.boolean().optional(),
  hasCriticalIssue: z.boolean().optional(),
  notes: z.string().max(1000).optional().nullable(),
  responses: z
    .array(
      z.object({
        checklistItemId: z.string().uuid(),
        valueBool: z.boolean().optional().nullable(),
        valueText: z.string().max(500).optional().nullable(),
      })
    )
    .optional(),
  blueprint: z
    .object({
      numColumns: z.coerce.number().int().min(1).max(12),
      rowsPerCol: z.coerce.number().int().min(1).max(25),
      colRowCounts: colRowCountsSchema,
      benchCapacity: z.coerce.number().int().refine((v) => v === 2 || v === 3, 'Must be 2 or 3'),
      seats: z.array(seatSchema),
      changeNote: z.string().max(240).optional(),
    })
    .optional()
    .nullable(),
});

const hodAssignSchema = z.object({
  cycleId: z.string().uuid(),
  roomId: z.string().uuid(),
  facultyId: z.string().uuid(),
  deadlineAt: z.string().optional(),
});

const hodTeacherSchema = z.object({
  fullName: z.string().min(2).max(120),
  email: z.string().email(),
  password: z.string().min(6).max(64).optional(),
  phone: z.string().max(24).optional().nullable(),
});

const hodRoomSchema = z.object({
  roomNumber: z.string().min(1).max(24),
  blockId: z.string().uuid().optional().nullable(),
  floor: z.coerce.number().int().min(0).max(15).optional(),
  hasCctv: z.boolean().optional(),
  numColumns: z.coerce.number().int().min(1).max(12).optional(),
  rowsPerCol: z.coerce.number().int().min(1).max(25).optional(),
  colRowCounts: colRowCountsSchema,
  seats: z.array(seatSchema).optional(),
});

router.get('/assignments', ctrl.listMyAssignments);
router.get('/assignments/:assignmentId', ctrl.getAssignmentDetail);
router.put('/assignments/:assignmentId/draft', validate(auditPayloadSchema), ctrl.saveDraft);
router.post('/assignments/:assignmentId/submit', validate(auditPayloadSchema), ctrl.submitAudit);

// HOD-only department management
router.get('/hod/department', requireRole('HOD'), ctrl.getHodDepartmentOverview);
router.post('/hod/assign', requireRole('HOD'), validate(hodAssignSchema), ctrl.hodAssignTeacher);
router.post('/hod/teachers', requireRole('HOD'), validate(hodTeacherSchema), ctrl.hodCreateTeacher);
router.post('/hod/rooms', requireRole('HOD'), validate(hodRoomSchema), ctrl.hodCreateRoom);
router.get('/hod/rooms/:roomId', requireRole('HOD'), ctrl.hodGetRoomDetail);

export default router;
