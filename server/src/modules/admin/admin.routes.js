import { Router } from 'express';
import { z } from 'zod';
import { authenticate, requireRole } from '../../middleware/auth.js';
import { validate } from '../../middleware/validate.js';
import * as ctrl from './admin.controller.js';

const router = Router();
router.use(authenticate, requireRole('ADMIN'));

const seatInputSchema = z.object({
  colIndex: z.number().int().min(0),
  rowIndex: z.number().int().min(0),
  seatPos: z.number().int().min(1).max(3),
  status: z.enum(['OK', 'BROKEN', 'MISSING']),
});

const cycleCreateSchema = z.object({
  name: z.string().min(2).max(120),
  academicYr: z.string().min(4).max(24),
  status: z.enum(['DRAFT', 'AUDITING', 'READY', 'ACTIVE', 'ARCHIVED']).optional(),
});

const sessionCreateSchema = z.object({
  cycleId: z.string().uuid(),
  name: z.string().min(2).max(120),
  examDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  slot: z.enum(['MORNING', 'AFTERNOON']),
  reportingTime: z.string().min(4).max(8),
  startTime: z.string().min(4).max(8),
  endTime: z.string().min(4).max(8),
  lookupVerificationMode: z.enum(['SESSION_CODE', 'DOB']).optional(),
  accessCode: z.string().min(3).max(24).optional().nullable(),
});

const sessionRoomsSchema = z.object({
  rooms: z.array(
    z.object({
      roomId: z.string().uuid(),
      isOverflow: z.boolean().optional(),
      requireCctv: z.boolean().optional(),
      roomStatus: z.enum(['AVAILABLE', 'OUT_OF_ORDER']).optional(),
    })
  ),
});

const blockSchema = z.object({
  code: z.string().min(1).max(16),
  name: z.string().min(2).max(100),
});

const departmentSchema = z.object({
  code: z.string().min(1).max(16),
  name: z.string().min(2).max(120),
});

const colRowCountsSchema = z.record(z.string(), z.coerce.number().int().min(1).max(25)).optional().nullable();

const roomCreateSchema = z.object({
  blockId: z.string().uuid(),
  departmentId: z.string().uuid().optional().nullable(),
  roomNumber: z.string().min(1).max(24),
  floor: z.coerce.number().int().min(0).max(20).default(0),
  isAccessible: z.boolean().optional(),
  hasCctv: z.boolean().optional(),
  numColumns: z.coerce.number().int().min(1).max(12).default(3),
  rowsPerCol: z.coerce.number().int().min(1).max(25).default(5),
  colRowCounts: colRowCountsSchema,
  benchCapacity: z.coerce.number().int().refine((v) => v === 2 || v === 3, 'Must be 2 or 3').default(2),
  seats: z.array(seatInputSchema).optional(),
});

const roomUpdateSchema = z.object({
  blockId: z.string().uuid().optional(),
  departmentId: z.string().uuid().optional().nullable(),
  roomNumber: z.string().min(1).max(24).optional(),
  floor: z.coerce.number().int().min(0).max(20).optional(),
  isAccessible: z.boolean().optional(),
  hasCctv: z.boolean().optional(),
  isActive: z.boolean().optional(),
  blueprint: z
    .object({
      numColumns: z.coerce.number().int().min(1).max(12),
      rowsPerCol: z.coerce.number().int().min(1).max(25),
      colRowCounts: colRowCountsSchema,
      benchCapacity: z.coerce.number().int().refine((v) => v === 2 || v === 3, 'Must be 2 or 3'),
      seats: z.array(seatInputSchema),
      changeNote: z.string().max(240).optional(),
    })
    .optional(),
});

const facultyCreateSchema = z.object({
  email: z.string().email(),
  fullName: z.string().min(2).max(120),
  password: z.string().min(6).max(64),
  role: z.enum(['FACULTY', 'HOD']).optional(),
  departmentId: z.string().uuid().optional().nullable(),
  phone: z.string().max(24).optional().nullable(),
});

const assignHodSchema = z.object({
  userId: z.string().uuid().optional().nullable(),
  fullName: z.string().min(2).max(120).optional(),
  email: z.string().email().optional(),
  password: z.string().min(6).max(64).optional(),
  phone: z.string().max(24).optional().nullable(),
});

const checklistCreateSchema = z.object({
  itemKey: z.string().min(2).max(48),
  label: z.string().min(2).max(140),
  category: z.string().min(2).max(48).optional(),
  inputType: z.enum(['BOOLEAN', 'TEXT']).optional(),
  isRequired: z.boolean().optional(),
  displayOrder: z.coerce.number().int().min(0).max(999).optional(),
  mapsToFlag: z.enum(['has_cctv', 'is_accessible']).optional().nullable(),
  isActive: z.boolean().optional(),
});

const bulkAssignSchema = z.object({
  assignments: z
    .array(
      z.object({
        roomId: z.string().uuid(),
        facultyId: z.string().uuid(),
        deadlineAt: z.string().min(10),
      })
    )
    .min(1),
});

// Dashboard
router.get('/dashboard', ctrl.getDashboardOverview);

// Cycles & Sessions
router.get('/cycles', ctrl.listCycles);
router.post('/cycles', validate(cycleCreateSchema), ctrl.createCycle);
router.patch('/cycles/:cycleId', ctrl.updateCycle);
router.get('/cycles/:cycleId/sessions', ctrl.listSessionsByCycle);
router.post('/sessions', validate(sessionCreateSchema), ctrl.createSession);
router.patch('/sessions/:sessionId', ctrl.updateSession);
router.get('/sessions/:sessionId/rooms', ctrl.getSessionRooms);
router.put('/sessions/:sessionId/rooms', validate(sessionRoomsSchema), ctrl.setSessionRooms);

// Blocks, Departments, Rooms & Faculty
router.get('/blocks', ctrl.listBlocks);
router.post('/blocks', validate(blockSchema), ctrl.createBlock);
router.get('/departments', ctrl.listDepartments);
router.post('/departments', validate(departmentSchema), ctrl.createDepartment);
router.put('/departments/:departmentId/hod', validate(assignHodSchema), ctrl.assignDepartmentHod);
router.get('/rooms', ctrl.listRooms);
router.get('/rooms/:roomId', ctrl.getRoom);
router.post('/rooms', validate(roomCreateSchema), ctrl.createRoom);
router.patch('/rooms/:roomId', validate(roomUpdateSchema), ctrl.updateRoom);
router.get('/faculty', ctrl.listFaculty);
router.post('/faculty', validate(facultyCreateSchema), ctrl.createFaculty);

// Dynamic Audit Checklists
router.get('/checklists', ctrl.listChecklistItems);
router.post('/checklists', validate(checklistCreateSchema), ctrl.createChecklistItem);
router.patch('/checklists/:itemId', ctrl.updateChecklistItem);

// Assignments & Live Tracker
router.post('/cycles/:cycleId/assignments', validate(bulkAssignSchema), ctrl.bulkAssignRooms);
router.get('/cycles/:cycleId/tracker', ctrl.getCycleTracker);
router.post('/assignments/:assignmentId/remind', ctrl.recordReminder);
router.get('/assignments/:assignmentId/audit', ctrl.inspectAssignmentAudit);

export default router;
