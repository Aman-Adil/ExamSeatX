import { query, withTransaction } from '../../config/db.js';
import { AppError } from '../../middleware/errorHandler.js';
import { logAudit } from '../../services/auditLogger.js';
import { onSessionPublished } from '../../services/invigilator/dutyAllocator.interface.js';
import { getAllocationDetail } from '../allocation/allocation.service.js';

export async function lockSessionSnapshot(sessionId, { allocationRunId, label, lockReason }, actor) {
  return withTransaction(async (client) => {
    const { rows: sessionRows } = await client.query('SELECT * FROM exam_sessions WHERE id = $1', [sessionId]);
    const session = sessionRows[0];
    if (!session) throw new AppError(404, 'Exam session not found.');

    let targetRunId = allocationRunId;
    if (!targetRunId) {
      const latest = await client.query(
        'SELECT id FROM allocation_runs WHERE session_id = $1 ORDER BY created_at DESC LIMIT 1',
        [sessionId]
      );
      targetRunId = latest.rows[0]?.id;
    }
    if (!targetRunId) {
      throw new AppError(400, 'Run the seating allocation engine before locking a snapshot.');
    }

    const detail = await getAllocationDetail(targetRunId);
    if (detail.run.session_id !== sessionId) {
      throw new AppError(400, 'Allocation run does not belong to this session.');
    }

    const { rows: verRows } = await client.query(
      'SELECT COALESCE(MAX(version_number), 0)::int AS max_ver FROM session_snapshots WHERE session_id = $1',
      [sessionId]
    );
    const nextVersion = verRows[0].max_ver + 1;

    const payload = {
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
      runSummary: {
        id: detail.run.id,
        adjacencyMode: detail.run.adjacency_mode,
        seedKey: detail.run.seed_key,
        isDisruptionRun: detail.run.is_disruption_run,
        scorecard: detail.scorecard,
      },
      rooms: detail.rooms,
      frozenAt: new Date().toISOString(),
    };

    const { rows: snapRows } = await client.query(
      `INSERT INTO session_snapshots
         (session_id, version_number, allocation_run_id, snapshot_payload, label, lock_reason, locked_by)
       VALUES ($1, $2, $3, $4::jsonb, $5, $6, $7)
       RETURNING id, session_id, version_number, allocation_run_id, label, lock_reason, locked_by, locked_at`,
      [
        sessionId,
        nextVersion,
        targetRunId,
        JSON.stringify(payload),
        label || `Snapshot v${nextVersion}`,
        lockReason || 'Locked for verification and publishing',
        actor.id,
      ]
    );
    const snapshot = snapRows[0];

    await client.query(
      `UPDATE exam_sessions
       SET status = 'LOCKED', active_snapshot_id = $1, updated_at = now()
       WHERE id = $2`,
      [snapshot.id, sessionId]
    );

    await logAudit(
      {
        actorId: actor.id,
        actorRole: actor.role,
        action: 'SESSION_LOCKED',
        entityType: 'exam_sessions',
        entityId: sessionId,
        reasonNote: lockReason || `Locked snapshot v${nextVersion}`,
        metadata: { snapshotId: snapshot.id, versionNumber: nextVersion, allocationRunId: targetRunId },
      },
      client
    );

    return snapshot;
  });
}

export async function publishSession(sessionId, actor) {
  return withTransaction(async (client) => {
    const { rows: sessionRows } = await client.query('SELECT * FROM exam_sessions WHERE id = $1', [sessionId]);
    const session = sessionRows[0];
    if (!session) throw new AppError(404, 'Exam session not found.');
    if (!session.active_snapshot_id) {
      throw new AppError(400, 'Lock a snapshot before publishing the session.');
    }

    const { rows: snapRows } = await client.query('SELECT * FROM session_snapshots WHERE id = $1', [
      session.active_snapshot_id,
    ]);
    const snapshot = snapRows[0];
    if (!snapshot) throw new AppError(404, 'Active snapshot not found.');

    // Archive any previously published run for this session (respects partial unique index)
    await client.query(
      `UPDATE allocation_runs SET status = 'ARCHIVED' WHERE session_id = $1 AND status = 'PUBLISHED'`,
      [sessionId]
    );
    await client.query(`UPDATE allocation_runs SET status = 'PUBLISHED' WHERE id = $1`, [
      snapshot.allocation_run_id,
    ]);
    await client.query(`UPDATE exam_sessions SET status = 'PUBLISHED', updated_at = now() WHERE id = $1`, [
      sessionId,
    ]);

    await logAudit(
      {
        actorId: actor.id,
        actorRole: actor.role,
        action: 'SESSION_PUBLISHED',
        entityType: 'exam_sessions',
        entityId: sessionId,
        reasonNote: `Published snapshot v${snapshot.version_number}`,
        metadata: { snapshotId: snapshot.id, allocationRunId: snapshot.allocation_run_id },
      },
      client
    );

    // Invoke future Invigilator Duty Allocator hook
    const hookResult = await onSessionPublished({
      sessionId,
      snapshotId: snapshot.id,
      actorId: actor.id,
    });

    return {
      ok: true,
      status: 'PUBLISHED',
      snapshotId: snapshot.id,
      versionNumber: snapshot.version_number,
      invigilatorHook: hookResult,
    };
  });
}

export async function unlockSession(sessionId, reasonNote, actor) {
  if (!reasonNote || reasonNote.trim().length < 5) {
    throw new AppError(400, 'A reason note (at least 5 characters) is required to unlock a session.');
  }

  return withTransaction(async (client) => {
    const { rows: sessionRows } = await client.query('SELECT * FROM exam_sessions WHERE id = $1', [sessionId]);
    const session = sessionRows[0];
    if (!session) throw new AppError(404, 'Exam session not found.');
    if (!['LOCKED', 'PUBLISHED'].includes(session.status)) {
      throw new AppError(409, 'Session is already unlocked.');
    }

    const { rows: runCount } = await client.query(
      'SELECT COUNT(*)::int AS cnt FROM allocation_runs WHERE session_id = $1',
      [sessionId]
    );
    const nextStatus = runCount[0].cnt > 0 ? 'ALLOCATED' : 'DRAFT';

    await client.query(
      `UPDATE allocation_runs SET status = 'DRAFT' WHERE session_id = $1 AND status = 'PUBLISHED'`,
      [sessionId]
    );
    await client.query(
      `UPDATE exam_sessions SET status = $1, updated_at = now() WHERE id = $2`,
      [nextStatus, sessionId]
    );

    await logAudit(
      {
        actorId: actor.id,
        actorRole: actor.role,
        action: 'SESSION_UNLOCKED',
        entityType: 'exam_sessions',
        entityId: sessionId,
        reasonNote: reasonNote.trim(),
        metadata: { previousStatus: session.status, nextStatus, activeSnapshotId: session.active_snapshot_id },
      },
      client
    );

    return { ok: true, status: nextStatus, reasonNote: reasonNote.trim() };
  });
}

export async function listSnapshots(sessionId) {
  const { rows } = await query(
    `SELECT ss.id, ss.session_id, ss.version_number, ss.allocation_run_id, ss.label,
            ss.lock_reason, ss.locked_at, u.full_name AS locked_by_name,
            (es.active_snapshot_id = ss.id) AS is_active,
            es.status AS session_status,
            ar.assigned_candidates, ar.hard_violations, ar.soft_score
     FROM session_snapshots ss
     JOIN exam_sessions es ON es.id = ss.session_id
     LEFT JOIN users u ON u.id = ss.locked_by
     LEFT JOIN allocation_runs ar ON ar.id = ss.allocation_run_id
     WHERE ss.session_id = $1
     ORDER BY ss.version_number DESC`,
    [sessionId]
  );
  return rows;
}

export async function getSnapshot(sessionId, snapshotId) {
  const { rows } = await query(
    `SELECT ss.*, u.full_name AS locked_by_name
     FROM session_snapshots ss
     LEFT JOIN users u ON u.id = ss.locked_by
     WHERE ss.session_id = $1 AND ss.id = $2`,
    [sessionId, snapshotId]
  );
  if (!rows[0]) throw new AppError(404, 'Snapshot not found.');
  return rows[0];
}

export async function listAuditLogs({ action = '', entityType = '', search = '', limit = 50, offset = 0 }) {
  const conds = [];
  const params = [];

  if (action) {
    params.push(action);
    conds.push(`al.action = $${params.length}`);
  }
  if (entityType) {
    params.push(entityType);
    conds.push(`al.entity_type = $${params.length}`);
  }
  if (search.trim()) {
    params.push(`%${search.trim().toLowerCase()}%`);
    conds.push(
      `(LOWER(al.action) LIKE $${params.length} OR LOWER(COALESCE(al.reason_note, '')) LIKE $${params.length} OR LOWER(COALESCE(u.full_name, '')) LIKE $${params.length})`
    );
  }

  const where = conds.length > 0 ? `WHERE ${conds.join(' AND ')}` : '';
  const limitNum = Math.min(200, Math.max(1, Number(limit) || 50));
  const offsetNum = Math.max(0, Number(offset) || 0);

  const [{ rows }, { rows: totalRows }] = await Promise.all([
    query(
      `SELECT al.*, u.full_name AS actor_name, u.email AS actor_email
       FROM audit_logs al
       LEFT JOIN users u ON u.id = al.actor_id
       ${where}
       ORDER BY al.created_at DESC
       LIMIT ${limitNum} OFFSET ${offsetNum}`,
      params
    ),
    query(
      `SELECT COUNT(*)::int AS total
       FROM audit_logs al
       LEFT JOIN users u ON u.id = al.actor_id
       ${where}`,
      params
    ),
  ]);

  return { total: totalRows[0].total, limit: limitNum, offset: offsetNum, rows };
}
