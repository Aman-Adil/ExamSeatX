import * as svc from './allocation.service.js';

const wrap = (fn) => async (req, res, next) => {
  try {
    return res.json(await fn(req));
  } catch (err) {
    return next(err);
  }
};

export const feasibilityCheck = wrap((req) => svc.runFeasibilityCheck(req.params.sessionId, req.body || {}));
export const executeAllocation = wrap((req) => svc.executeAllocation(req.params.sessionId, req.body || {}, req.user));
export const listAllocationRuns = wrap((req) => svc.listAllocationRuns(req.params.sessionId));
export const getAllocationDetail = wrap((req) => svc.getAllocationDetail(req.params.runId));
export const runDisruption = wrap((req) => svc.runDisruptionReallocation(req.params.sessionId, req.body, req.user));
