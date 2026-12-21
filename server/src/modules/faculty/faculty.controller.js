import * as facultyService from './faculty.service.js';

export async function listMyAssignments(req, res, next) {
  try {
    return res.json(await facultyService.listMyAssignments(req.user.id));
  } catch (err) {
    return next(err);
  }
}

export async function getAssignmentDetail(req, res, next) {
  try {
    return res.json(await facultyService.getAssignmentDetail(req.params.assignmentId, req.user.id));
  } catch (err) {
    return next(err);
  }
}

export async function saveDraft(req, res, next) {
  try {
    return res.json(await facultyService.saveDraft(req.params.assignmentId, req.body, req.user));
  } catch (err) {
    return next(err);
  }
}

export async function submitAudit(req, res, next) {
  try {
    return res.json(await facultyService.submitAudit(req.params.assignmentId, req.body, req.user));
  } catch (err) {
    return next(err);
  }
}

export async function getHodDepartmentOverview(req, res, next) {
  try {
    return res.json(await facultyService.getHodDepartmentOverview(req.user));
  } catch (err) {
    return next(err);
  }
}

export async function hodAssignTeacher(req, res, next) {
  try {
    return res.json(await facultyService.hodAssignTeacher(req.body, req.user));
  } catch (err) {
    return next(err);
  }
}

export async function hodCreateTeacher(req, res, next) {
  try {
    return res.status(201).json(await facultyService.hodCreateTeacher(req.body, req.user));
  } catch (err) {
    return next(err);
  }
}

export async function hodCreateRoom(req, res, next) {
  try {
    return res.status(201).json(await facultyService.hodCreateRoom(req.body, req.user));
  } catch (err) {
    return next(err);
  }
}

export async function hodGetRoomDetail(req, res, next) {
  try {
    return res.json(await facultyService.hodGetRoomDetail(req.params.roomId, req.user));
  } catch (err) {
    return next(err);
  }
}
