import { query } from '../../config/db.js';
import { env } from '../../config/env.js';
import { AppError } from '../../middleware/errorHandler.js';
import { getAllocationDetail } from '../allocation/allocation.service.js';
import { generateQrDataUrl } from './qrHelper.js';

export async function getExportDataset(sessionId) {
  const { rows: sessionRows } = await query('SELECT * FROM exam_sessions WHERE id = $1', [sessionId]);
  const session = sessionRows[0];
  if (!session) throw new AppError(404, 'Exam session not found.');

  // Prefer immutable locked/published snapshot; fall back to latest run
  if (session.active_snapshot_id) {
    const { rows: snapRows } = await query('SELECT * FROM session_snapshots WHERE id = $1', [
      session.active_snapshot_id,
    ]);
    if (snapRows[0]?.snapshot_payload) {
      return {
        ...snapRows[0].snapshot_payload,
        sourceLabel: `Snapshot v${snapRows[0].version_number} (${session.status})`,
      };
    }
  }

  const { rows: runRows } = await query(
    'SELECT id FROM allocation_runs WHERE session_id = $1 ORDER BY created_at DESC LIMIT 1',
    [sessionId]
  );
  if (!runRows[0]) {
    throw new AppError(400, 'No allocation run exists for this session yet. Run the solver first.');
  }

  const detail = await getAllocationDetail(runRows[0].id);
  return {
    session: {
      id: session.id,
      name: session.name,
      examDate: session.exam_date,
      slot: session.slot,
      reportingTime: session.reporting_time,
      startTime: session.start_time,
      endTime: session.end_time,
      lookupVerificationMode: session.lookup_verification_mode,
    },
    rooms: detail.rooms,
    sourceLabel: `Draft Run (${detail.run.adjacency_mode})`,
  };
}

export async function getSessionQrPreview(sessionId) {
  const { rows } = await query('SELECT id, name, status, lookup_verification_mode FROM exam_sessions WHERE id = $1', [sessionId]);
  if (!rows[0]) throw new AppError(404, 'Exam session not found.');
  const lookupUrl = `${env.PUBLIC_LOOKUP_BASE_URL}/${sessionId}`;
  const qrDataUrl = await generateQrDataUrl(lookupUrl, 240);
  return { session: rows[0], lookupUrl, qrDataUrl };
}
