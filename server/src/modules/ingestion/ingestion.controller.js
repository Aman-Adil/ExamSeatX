import * as svc from './ingestion.service.js';
import { AppError } from '../../middleware/errorHandler.js';

const wrap = (fn) => async (req, res, next) => {
  try {
    return res.json(await fn(req));
  } catch (err) {
    return next(err);
  }
};

export const previewImport = wrap((req) => {
  let rows = [];
  if (req.file?.buffer) {
    rows = svc.parseUploadedSpreadsheet(req.file.buffer);
  } else if (Array.isArray(req.body?.rows)) {
    rows = req.body.rows;
  } else {
    throw new AppError(400, 'Upload a CSV/XLSX file or provide a rows array.');
  }
  return svc.previewImport(req.params.sessionId, rows);
});

export const commitImport = wrap((req) => svc.commitImport(req.params.sessionId, req.body.rows, req.user));

export const listRegistrations = wrap((req) =>
  svc.listRegistrations(req.params.sessionId, {
    search: req.query.search || '',
    status: req.query.status || '',
    subjectCode: req.query.subjectCode || '',
  })
);

export const listSubjectsForCycle = wrap((req) => svc.listSubjectsForCycle(req.params.cycleId));
export const listConflictGroups = wrap((req) => svc.listConflictGroups(req.params.cycleId));
export const createConflictGroup = (req, res, next) =>
  svc.createConflictGroup(req.params.cycleId, req.body, req.user).then((d) => res.status(201).json(d)).catch(next);
export const setConflictGroupSubjects = wrap((req) =>
  svc.setConflictGroupSubjects(req.params.groupId, req.body.subjectIds, req.user)
);
export const deleteConflictGroup = wrap((req) => svc.deleteConflictGroup(req.params.groupId, req.user));

export const generateFuzzySuggestions = wrap((req) =>
  svc.generateFuzzySuggestions(req.params.cycleId, req.body?.threshold ?? 0.38)
);
export const listConflictSuggestions = wrap((req) => svc.listConflictSuggestions(req.params.cycleId));
export const resolveConflictSuggestion = wrap((req) =>
  svc.resolveConflictSuggestion(req.params.id, req.body.decision, req.body, req.user)
);
