import * as adminService from './admin.service.js';

const wrap = (fn) => async (req, res, next) => {
  try {
    const data = await fn(req);
    return res.json(data);
  } catch (err) {
    return next(err);
  }
};

export const getDashboardOverview = wrap(() => adminService.getDashboardOverview());

export const listCycles = wrap(() => adminService.listCycles());
export const createCycle = (req, res, next) =>
  adminService.createCycle(req.body, req.user).then((d) => res.status(201).json(d)).catch(next);
export const updateCycle = wrap((req) => adminService.updateCycle(req.params.cycleId, req.body, req.user));

export const listSessionsByCycle = wrap((req) => adminService.listSessionsByCycle(req.params.cycleId));
export const createSession = (req, res, next) =>
  adminService.createSession(req.body, req.user).then((d) => res.status(201).json(d)).catch(next);
export const updateSession = wrap((req) => adminService.updateSession(req.params.sessionId, req.body, req.user));
export const getSessionRooms = wrap((req) => adminService.getSessionRooms(req.params.sessionId));
export const setSessionRooms = wrap((req) => adminService.setSessionRooms(req.params.sessionId, req.body.rooms, req.user));

export const listBlocks = wrap(() => adminService.listBlocks());
export const createBlock = (req, res, next) =>
  adminService.createBlock(req.body, req.user).then((d) => res.status(201).json(d)).catch(next);

export const listDepartments = wrap(() => adminService.listDepartments());
export const createDepartment = (req, res, next) =>
  adminService.createDepartment(req.body, req.user).then((d) => res.status(201).json(d)).catch(next);
export const assignDepartmentHod = wrap((req) =>
  adminService.assignDepartmentHod(req.params.departmentId, req.body, req.user)
);

export const listRooms = wrap(() => adminService.listRooms());
export const getRoom = wrap((req) => adminService.getRoomWithBlueprint(req.params.roomId));
export const createRoom = (req, res, next) =>
  adminService.createRoom(req.body, req.user).then((d) => res.status(201).json(d)).catch(next);
export const updateRoom = wrap((req) => adminService.updateRoom(req.params.roomId, req.body, req.user));

export const listFaculty = wrap(() => adminService.listFaculty());
export const createFaculty = (req, res, next) =>
  adminService.createFaculty(req.body, req.user).then((d) => res.status(201).json(d)).catch(next);

export const listChecklistItems = wrap(() => adminService.listChecklistItems());
export const createChecklistItem = (req, res, next) =>
  adminService.createChecklistItem(req.body, req.user).then((d) => res.status(201).json(d)).catch(next);
export const updateChecklistItem = wrap((req) => adminService.updateChecklistItem(req.params.itemId, req.body, req.user));

export const bulkAssignRooms = wrap((req) => adminService.bulkAssignRooms(req.params.cycleId, req.body.assignments, req.user));
export const getCycleTracker = wrap((req) => adminService.getCycleTracker(req.params.cycleId));
export const recordReminder = wrap((req) => adminService.recordReminder(req.params.assignmentId, req.user));
export const inspectAssignmentAudit = wrap((req) => adminService.inspectAssignmentAudit(req.params.assignmentId));
