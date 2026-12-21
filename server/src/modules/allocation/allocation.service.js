import { query, withTransaction } from '../../config/db.js';
import { AppError } from '../../middleware/errorHandler.js';
import { logAudit } from '../../services/auditLogger.js';
import { checkFeasibility, solveSeating, reallocateDisruption } from '../../services/seatingEngine/index.js';

const DEFAULT_SUBJECT_COLORS = ['#4F46E5', '#0D9488', '#D97706', '#7C3AED', '#2563EB', '#059669', '#EA580C'];

function subjectFallbackColor(code = '') {
  let hash = 0;
  for (let i = 0; i < code.length; i++) hash = (hash * 31 + code.charCodeAt(i)) % DEFAULT_SUBJECT_COLORS.length;
  return DEFAULT_SUBJECT_COLORS[Math.abs(hash)];
}

async function loadSessionContext(sessionId, executor = { query }) {
  const { rows: sessionRows } = await executor.query(
    `SELECT es.*, c.name AS cycle_name
     FROM exam_sessions es
     JOIN exam_cycles c ON c.id = es.cycle_id
     WHERE es.id = $1`,
    [sessionId]
  );
  const session = sessionRows[0];
  if (!session) throw new AppError(404, 'Exam session not found.');

  const { rows: roomRows } = await executor.query(
    `SELECT sr.room_id AS id, sr.blueprint_id, sr.is_overflow, sr.require_cctv, sr.room_status,
            r.room_number, r.floor, r.is_accessible, r.has_cctv,
            b.code AS block_code, b.name AS block_name,
            rb.num_columns, rb.rows_per_col, rb.col_row_counts, rb.bench_capacity, rb.total_seats, rb.usable_seats
     FROM session_rooms sr
     JOIN rooms r ON r.id = sr.room_id
     JOIN blocks b ON b.id = r.block_id
     JOIN room_blueprints rb ON rb.id = sr.blueprint_id
     WHERE sr.session_id = $1
     ORDER BY b.code, r.room_number`,
    [sessionId]
  );

  const blueprintIds = roomRows.map((r) => r.blueprint_id);
  let seatsByBp = new Map();
  if (blueprintIds.length > 0) {
    const { rows: seatRows } = await executor.query(
      `SELECT id, blueprint_id, col_index AS "colIndex", row_index AS "rowIndex", seat_pos AS "seatPos", label, status
       FROM blueprint_seats
       WHERE blueprint_id = ANY($1::uuid[])
       ORDER BY col_index, row_index, seat_pos`,
      [blueprintIds]
    );
    for (const s of seatRows) {
      if (!seatsByBp.has(s.blueprint_id)) seatsByBp.set(s.blueprint_id, []);
      seatsByBp.get(s.blueprint_id).push(s);
    }
  }

  const rooms = roomRows.map((r) => ({
    id: r.id,
    roomNumber: r.room_number,
    blockCode: r.block_code,
    blockName: r.block_name,
    floor: r.floor,
    isAccessible: r.is_accessible,
    hasCctv: r.has_cctv,
    isOverflow: r.is_overflow,
    requireCctv: r.require_cctv,
    roomStatus: r.room_status,
    blueprintId: r.blueprint_id,
    numColumns: r.num_columns,
    rowsPerCol: r.rows_per_col,
    colRowCounts: r.col_row_counts || null,
    benchCapacity: r.bench_capacity,
    totalSeats: r.total_seats,
    usableSeats: r.usable_seats,
    seats: seatsByBp.get(r.blueprint_id) || [],
  }));

  const { rows: regRows } = await executor.query(
    `SELECT er.id, er.student_id, er.subject_id, er.exam_status, er.special_needs, er.is_excluded,
            s.register_no, s.full_name, s.branch,
            sub.code AS subject_code, sub.short_name AS subject_short_name, sub.name AS subject_name,
            cg.id AS conflict_group_id, cg.group_code, cg.name AS conflict_group_name, cg.color_hex
     FROM exam_registrations er
     JOIN students s ON s.id = er.student_id
     JOIN subjects sub ON sub.id = er.subject_id
     LEFT JOIN conflict_group_subjects cgs ON cgs.cycle_id = $2 AND cgs.subject_id = sub.id
     LEFT JOIN conflict_groups cg ON cg.id = cgs.conflict_group_id
     WHERE er.session_id = $1
     ORDER BY s.register_no ASC`,
    [sessionId, session.cycle_id]
  );

  const registrations = regRows.map((r) => ({
    id: r.id,
    studentId: r.student_id,
    registerNo: r.register_no,
    fullName: r.full_name,
    branch: r.branch,
    subjectId: r.subject_id,
    subjectCode: r.subject_code,
    subjectShortName: r.subject_short_name,
    subjectName: r.subject_name,
    conflictGroupId: r.conflict_group_id,
    conflictGroupCode: r.group_code,
    conflictGroupName: r.conflict_group_name,
    groupKey: r.conflict_group_id || `SUBJ:${r.subject_id}`,
    groupLabel: r.conflict_group_name || `${r.subject_short_name} (${r.subject_code})`,
    colorHex: r.color_hex || subjectFallbackColor(r.subject_code),
    examStatus: r.exam_status,
    specialNeeds: r.special_needs,
    isExcluded: r.is_excluded,
  }));

  return { session, rooms, registrations };
}

async function persistRun(client, { sessionId, parentRunId = null, isDisruptionRun = false, config, seedKey, result, actor }) {
  const sc = result.scorecard;
  const { rows: runRows } = await client.query(
    `INSERT INTO allocation_runs
       (session_id, parent_run_id, is_disruption_run, adjacency_mode, config, seed_key, status,
        total_candidates, assigned_candidates, usable_seats, utilization_pct,
        hard_violations, soft_score, diagonal_conflicts, front_back_conflicts,
        cctv_coverage_pct, accessibility_pct, scorecard_details, created_by)
     VALUES ($1,$2,$3,$4,$5::jsonb,$6,'DRAFT',$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17::jsonb,$18)
     RETURNING *`,
    [
      sessionId,
      parentRunId,
      isDisruptionRun,
      config.adjacencyMode || 'HORIZONTAL_ONLY',
      JSON.stringify(config),
      seedKey,
      sc.totalCandidates,
      sc.assignedCandidates,
      sc.usableSeats,
      sc.utilizationPct,
      sc.hardViolations,
      sc.softScore,
      sc.diagonalConflicts,
      sc.frontBackConflicts,
      sc.cctvCoveragePct,
      sc.accessibilityPct,
      JSON.stringify(sc),
      actor.id,
    ]
  );
  const run = runRows[0];

  if (result.assignments.length > 0) {
    const roomArr = [];
    const seatArr = [];
    const regArr = [];
    const grpArr = [];
    const keyArr = [];
    const pinArr = [];
    const fromArr = [];

    for (const a of result.assignments) {
      roomArr.push(a.roomId);
      seatArr.push(a.seatId);
      regArr.push(a.registrationId);
      grpArr.push(a.conflictGroupId || null);
      keyArr.push(a.effectiveGroupKey);
      pinArr.push(Boolean(a.isPinned));
      fromArr.push(a.movedFromSeatId || null);
    }

    await client.query(
      `INSERT INTO seat_allocations
         (run_id, session_id, room_id, blueprint_seat_id, registration_id, conflict_group_id, effective_group_key, is_pinned, moved_from_seat_id)
       SELECT $1, $2, u.room_id, u.seat_id, u.reg_id, u.grp_id, u.grp_key, u.is_pin, u.from_id
       FROM UNNEST($3::uuid[], $4::uuid[], $5::uuid[], $6::uuid[], $7::text[], $8::boolean[], $9::uuid[])
         AS u(room_id, seat_id, reg_id, grp_id, grp_key, is_pin, from_id)`,
      [run.id, sessionId, roomArr, seatArr, regArr, grpArr, keyArr, pinArr, fromArr]
    );
  }

  return run;
}

export async function runFeasibilityCheck(sessionId, config = {}) {
  const { session, rooms, registrations } = await loadSessionContext(sessionId);
  const report = checkFeasibility({ rooms, registrations, config });
  return { session: { id: session.id, name: session.name }, ...report };
}

export async function executeAllocation(sessionId, config = {}, actor) {
  return withTransaction(async (client) => {
    const { session, rooms, registrations } = await loadSessionContext(sessionId, client);
    if (['LOCKED', 'PUBLISHED'].includes(session.status)) {
      throw new AppError(409, 'Unlock the session before running a new allocation.');
    }
    if (rooms.length === 0) throw new AppError(400, 'Assign at least one room to this session first.');
    if (registrations.filter((r) => !r.isExcluded).length === 0) {
      throw new AppError(400, 'No eligible students registered for this session.');
    }

    const mergedConfig = { seatingStyle: 'KTU_COLUMN_ORDER', adjacencyMode: 'HORIZONTAL_ONLY', ...config };
    const seedKey = (mergedConfig.seedKey || `${session.exam_date}-${session.slot}`).toString().slice(0, 64);
    const result = solveSeating({ rooms, registrations, config: mergedConfig, seedKey });
    const run = await persistRun(client, { sessionId, config: mergedConfig, seedKey, result, actor });

    await client.query(
      `UPDATE exam_sessions SET status = 'ALLOCATED', updated_at = now()
       WHERE id = $1 AND status = 'DRAFT'`,
      [sessionId]
    );

    await logAudit(
      {
        actorId: actor.id,
        actorRole: actor.role,
        action: 'ALLOCATION_RUN_EXECUTED',
        entityType: 'allocation_runs',
        entityId: run.id,
        metadata: {
          sessionId,
          adjacencyMode: config.adjacencyMode || 'HORIZONTAL_ONLY',
          assigned: result.scorecard.assignedCandidates,
          hardViolations: result.scorecard.hardViolations,
          softScore: result.scorecard.softScore,
        },
      },
      client
    );

    return {
      run,
      unassignedCount: result.unassigned.length,
      unassigned: result.unassigned.map((u) => ({ id: u.id, registerNo: u.registerNo, subjectCode: u.subjectCode })),
      scorecard: result.scorecard,
    };
  });
}

export async function listAllocationRuns(sessionId) {
  const { rows } = await query(
    `SELECT id, session_id, parent_run_id, is_disruption_run, adjacency_mode, config, seed_key, status,
            total_candidates, assigned_candidates, usable_seats, utilization_pct,
            hard_violations, soft_score, diagonal_conflicts, front_back_conflicts,
            cctv_coverage_pct, accessibility_pct, created_at
     FROM allocation_runs
     WHERE session_id = $1
     ORDER BY created_at DESC`,
    [sessionId]
  );
  return rows;
}

export async function getAllocationDetail(runId) {
  const { rows: runRows } = await query('SELECT * FROM allocation_runs WHERE id = $1', [runId]);
  const run = runRows[0];
  if (!run) throw new AppError(404, 'Allocation run not found.');

  const { session, rooms } = await loadSessionContext(run.session_id);

  const { rows: allocRows } = await query(
    `SELECT sa.id, sa.room_id, sa.blueprint_seat_id AS seat_id, sa.registration_id,
            sa.conflict_group_id, sa.effective_group_key, sa.is_pinned, sa.moved_from_seat_id,
            bs.col_index, bs.row_index, bs.seat_pos, bs.label AS seat_label,
            s.register_no, s.full_name, s.branch,
            sub.code AS subject_code, sub.short_name AS subject_short_name, sub.name AS subject_name,
            er.special_needs, er.exam_status,
            cg.group_code, cg.name AS group_name, cg.color_hex
     FROM seat_allocations sa
     JOIN blueprint_seats bs ON bs.id = sa.blueprint_seat_id
     JOIN exam_registrations er ON er.id = sa.registration_id
     JOIN students s ON s.id = er.student_id
     JOIN subjects sub ON sub.id = er.subject_id
     LEFT JOIN conflict_groups cg ON cg.id = sa.conflict_group_id
     WHERE sa.run_id = $1
     ORDER BY sa.room_id, bs.col_index, bs.row_index, bs.seat_pos`,
    [runId]
  );

  const allocBySeat = new Map();
  for (const a of allocRows) {
    allocBySeat.set(a.seat_id, {
      ...a,
      displayColor: a.color_hex || subjectFallbackColor(a.subject_code),
      displayTag: a.group_code || a.subject_short_name,
    });
  }

  const roomViews = rooms.map((room) => {
    const seats = room.seats.map((s) => ({
      ...s,
      occupant: allocBySeat.get(s.id) || null,
    }));
    const assignedCount = seats.filter((s) => s.occupant).length;
    const bundleCounts = {};
    for (const s of seats) {
      if (!s.occupant) continue;
      const key = s.occupant.subject_code;
      if (!bundleCounts[key]) {
        bundleCounts[key] = {
          subjectCode: key,
          shortName: s.occupant.subject_short_name,
          groupCode: s.occupant.group_code,
          colorHex: s.occupant.displayColor,
          count: 0,
        };
      }
      bundleCounts[key].count += 1;
    }
    return {
      ...room,
      assignedCount,
      utilizationPct: room.usableSeats > 0 ? Number(((assignedCount / room.usableSeats) * 100).toFixed(1)) : 0,
      seats,
      bundles: Object.values(bundleCounts),
    };
  });

  const { rows: disruptions } = await query(
    `SELECT * FROM disruption_events WHERE result_run_id = $1 OR source_run_id = $1 ORDER BY created_at DESC`,
    [runId]
  );

  return { run, session, scorecard: run.scorecard_details, rooms: roomViews, disruptions };
}

export async function runDisruptionReallocation(sessionId, payload, actor) {
  return withTransaction(async (client) => {
    const { session, rooms, registrations } = await loadSessionContext(sessionId, client);

    const { rows: srcRunRows } = await client.query(
      'SELECT * FROM allocation_runs WHERE id = $1 AND session_id = $2',
      [payload.sourceRunId, sessionId]
    );
    const sourceRun = srcRunRows[0];
    if (!sourceRun) throw new AppError(404, 'Source allocation run not found.');

    const { rows: curAllocs } = await client.query(
      `SELECT room_id AS "roomId", blueprint_seat_id AS "seatId", registration_id AS "registrationId",
              conflict_group_id AS "conflictGroupId", effective_group_key AS "effectiveGroupKey"
       FROM seat_allocations
       WHERE run_id = $1`,
      [sourceRun.id]
    );

    const result = reallocateDisruption({
      currentAssignments: curAllocs,
      rooms,
      registrations,
      disruption: {
        type: payload.disruptionType,
        targetRoomId: payload.targetRoomId,
        affectedSeatIds: payload.affectedSeatIds || [],
      },
      config: { ...(sourceRun.config || {}), includeOverflow: true },
    });

    const newRun = await persistRun(client, {
      sessionId,
      parentRunId: sourceRun.id,
      isDisruptionRun: true,
      config: { ...(sourceRun.config || {}), includeOverflow: true, disruptionType: payload.disruptionType },
      seedKey: `${sourceRun.seed_key}-disrupt`,
      result,
      actor,
    });

    const { rows: eventRows } = await client.query(
      `INSERT INTO disruption_events
         (session_id, source_run_id, result_run_id, disruption_type, target_room_id, affected_seat_ids, reason, reassigned_count, created_by)
       VALUES ($1, $2, $3, $4, $5, $6::uuid[], $7, $8, $9)
       RETURNING *`,
      [
        sessionId,
        sourceRun.id,
        newRun.id,
        payload.disruptionType,
        payload.targetRoomId,
        payload.affectedSeatIds || [],
        payload.reason,
        result.moves.length,
        actor.id,
      ]
    );

    await logAudit(
      {
        actorId: actor.id,
        actorRole: actor.role,
        action: 'DISRUPTION_REALLOCATED',
        entityType: 'allocation_runs',
        entityId: newRun.id,
        reasonNote: payload.reason,
        metadata: {
          sourceRunId: sourceRun.id,
          type: payload.disruptionType,
          pinnedCount: result.pinnedCount,
          movedCount: result.moves.length,
          unassignedCount: result.unassigned.length,
        },
      },
      client
    );

    return {
      run: newRun,
      event: eventRows[0],
      pinnedCount: result.pinnedCount,
      displacedCount: result.displacedCount,
      moves: result.moves,
      unassigned: result.unassigned.map((u) => ({ id: u.id, registerNo: u.registerNo })),
      scorecard: result.scorecard,
    };
  });
}
