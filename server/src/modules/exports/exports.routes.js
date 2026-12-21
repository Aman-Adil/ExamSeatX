import { Router } from 'express';
import { authenticate, requireRole } from '../../middleware/auth.js';
import { env } from '../../config/env.js';
import { getExportDataset, getSessionQrPreview } from './exports.service.js';
import { buildHallDoorSheetPdf } from './pdf/hallDoorSheet.js';
import { buildAttendanceSheetPdf } from './pdf/attendanceSheet.js';
import { buildPaperBundleSummaryPdf } from './pdf/paperBundleSummary.js';
import { buildNoticeBoardQrPosterPdf } from './pdf/noticeBoardQrPoster.js';

const router = Router();
router.use(authenticate, requireRole('ADMIN'));

router.get('/sessions/:sessionId/exports/qr-preview', async (req, res, next) => {
  try {
    return res.json(await getSessionQrPreview(req.params.sessionId));
  } catch (err) {
    return next(err);
  }
});

router.get('/sessions/:sessionId/exports/hall-door-sheet.pdf', async (req, res, next) => {
  try {
    const data = await getExportDataset(req.params.sessionId);
    buildHallDoorSheetPdf(data, res);
  } catch (err) {
    return next(err);
  }
});

router.get('/sessions/:sessionId/exports/attendance-sheet.pdf', async (req, res, next) => {
  try {
    const data = await getExportDataset(req.params.sessionId);
    buildAttendanceSheetPdf(data, res);
  } catch (err) {
    return next(err);
  }
});

router.get('/sessions/:sessionId/exports/paper-bundles.pdf', async (req, res, next) => {
  try {
    const data = await getExportDataset(req.params.sessionId);
    buildPaperBundleSummaryPdf(data, res);
  } catch (err) {
    return next(err);
  }
});

router.get('/sessions/:sessionId/exports/qr-poster.pdf', async (req, res, next) => {
  try {
    const data = await getExportDataset(req.params.sessionId);
    const lookupUrl = `${env.PUBLIC_LOOKUP_BASE_URL}/${req.params.sessionId}`;
    await buildNoticeBoardQrPosterPdf(data, lookupUrl, res);
  } catch (err) {
    return next(err);
  }
});

export default router;
