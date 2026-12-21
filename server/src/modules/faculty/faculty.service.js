import { query, withTransaction } from '../../config/db.js';
import { AppError } from '../../middleware/errorHandler.js';
import { logAudit } from '../../services/auditLogger.js';
import { createBlueprintVersion } from '../admin/admin.service.js';
import { hashSecret } from '../../utils/crypto.js';

function computeEffectiveStatus(status, deadlineAt) {
  if (status === 'SUBMITTED') return 'SUBMITTED';
  if (new Date(deadlineAt).getTime() < Date.now()) return 'OVERDUE';
  return status;
}

export async function listMyAssignments(facultyId) {
  const { rows } = await query(
    `SELECT a.id, a.cycle_id, a.room_id, a.deadline_at, a.status, a.last_reminded_at,
            c.name AS cycle_name, c.academic_yr,
            r.room_number, r.floor, r.is_accessible, r.has_cctv,
            b.code AS block_code, b.name AS block_name,
            rb.version_number AS blueprint_version, rb.num_columns, rb.rows_per_col,
            rb.bench_capacity, rb.total_seats, rb.usable_seats,
            ra.id AS audit_id, ra.confirmed_no_changes, ra.has_critical_issue, ra.submitted_at
     FROM room_audit_assignments a
     JOIN exam_cycles c ON c.id = a.cycle_id
     JOIN rooms r ON r.id = a.room_id
     JOIN blocks b ON b.id = r.block_id
     LEFT JOIN room_blueprints rb ON rb.id = r.active_blueprint_id
     LEFT JOIN room_audits ra ON ra.assignment_id = a.id
     WHERE a.faculty_id = $1
     ORDER BY
       CASE WHEN a.status = 'SUBMITTED' THEN 1 ELSE 0 END ASC,
       a.deadline_at ASC`,
    [facultyId]
  );

  return rows.map((r) => ({
    ...r,
    effective_status: computeEffectiveStatus(r.status, r.deadline_at),
  }));
}

export async function getAssignmentDetail(assignmentId, facultyId) {
  const { rows } = await query(
    `SELECT a.*, c.name AS cycle_name, c.academic_yr,
            r.room_number, r.floor, r.is_accessible, r.has_cctv, r.active_blueprint_id,
            b.code AS block_code, b.name AS block_name,
            ra.id AS audit_id, ra.blueprint_id AS audit_blueprint_id,
            ra.confirmed_no_changes, ra.has_critical_issue, ra.notes, ra.submitted_at
     FROM room_audit_assignments a
     JOIN exam_cycles c ON c.id = a.cycle_id
     JOIN rooms r ON r.id = a.room_id
     JOIN blocks b ON b.id = r.block_id
     LEFT JOIN room_audits ra ON ra.assignment_id = a.id
     WHERE a.id = $1`,
    [assignmentId]
  );

  const assignment = rows[0];
  if (!assignment) throw new AppError(404, 'Assignment not found.');
  if (assignment.faculty_id !== facultyId) {
    throw new AppError(403, 'You can only view and verify rooms assigned to you.');
  }

  const blueprintId = assignment.audit_blueprint_id || assignment.active_blueprint_id;
  let blueprint = null;
  let seats = [];
  if (blueprintId) {
    blueprint = (await query('SELECT * FROM room_blueprints WHERE id = $1', [blueprintId])).rows[0] || null;
    if (blueprint) {
      seats = (
        await query(
          `SELECT id, col_index AS "colIndex", row_index AS "rowIndex", seat_pos AS "seatPos", label, status
           FROM blueprint_seats
           WHERE blueprint_id = $1
           ORDER BY col_index, row_index, seat_pos`,
          [blueprint.id]
        )
      ).rows;
    }
  }

  const { rows: checklistItems } = await query(
    `SELECT ci.id, ci.item_key, ci.label, ci.category, ci.input_type, ci.is_required,
            ci.display_order, ci.maps_to_flag, ci.is_active,
            rr.value_bool, rr.value_text
     FROM audit_checklist_items ci
     LEFT JOIN room_audit_responses rr
       ON rr.checklist_item_id = ci.id AND rr.room_audit_id = $1
     WHERE ci.is_active = TRUE OR rr.id IS NOT NULL
     ORDER BY ci.display_order ASC, ci.created_at ASC`,
    [assignment.audit_id || null]
  );

  return {
    assignment: {
      ...assignment,
      effective_status: computeEffectiveStatus(assignment.status, assignment.deadline_at),
    },
    blueprint,
    seats,
    checklistItems,
  };
}

async function upsertChecklistResponses(client, auditId, responses = [], roomId = null) {
  const { rows: itemMeta } = await client.query(
    'SELECT id, input_type, maps_to_flag FROM audit_checklist_items'
  );
  const metaMap = new Map(itemMeta.map((i) => [i.id, i]));

  for (const r of responses) {
    const meta = metaMap.get(r.checklistItemId);
    if (!meta) continue;

    await client.query(
      `INSERT INTO room_audit_responses (room_audit_id, checklist_item_id, value_bool, value_text, updated_at)
       VALUES ($1, $2, $3, $4, now())
       ON CONFLICT (room_audit_id, checklist_item_id) DO UPDATE SET
         value_bool = EXCLUDED.value_bool,
         value_text = EXCLUDED.value_text,
         updated_at = now()`,
      [
        auditId,
        r.checklistItemId,
        meta.input_type === 'BOOLEAN' ? (r.valueBool ?? null) : null,
        meta.input_type === 'TEXT' ? (r.valueText ?? null) : null,
      ]
    );

    if (roomId && meta.maps_to_flag && meta.input_type === 'BOOLEAN' && typeof r.valueBool === 'boolean') {
      const flagCol = meta.maps_to_flag === 'has_cctv' ? 'has_cctv' : 'is_accessible';
      await client.query(`UPDATE rooms SET ${flagCol} = $1, updated_at = now() WHERE id = $2`, [
        r.valueBool,
        roomId,
      ]);
    }
  }
}

export async function saveDraft(assignmentId, payload, user) {
  return withTransaction(async (client) => {
    const { rows } = await client.query(
      `SELECT a.*, r.active_blueprint_id
       FROM room_audit_assignments a
       JOIN rooms r ON r.id = a.room_id
       WHERE a.id = $1`,
      [assignmentId]
    );
    const assignment = rows[0];
    if (!assignment) throw new AppError(404, 'Assignment not found.');
    if (assignment.faculty_id !== user.id) {
      throw new AppError(403, 'You can only update rooms assigned to you.');
    }

    let blueprintId = assignment.active_blueprint_id;
    if (payload.blueprint && !payload.confirmedNoChanges) {
      const newBp = await createBlueprintVersion(client, {
        roomId: assignment.room_id,
        numColumns: payload.blueprint.numColumns,
        rowsPerCol: payload.blueprint.rowsPerCol,
        colRowCounts: payload.blueprint.colRowCounts || null,
        benchCapacity: payload.blueprint.benchCapacity,
        seats: payload.blueprint.seats || [],
        createdBy: user.id,
        changeNote: payload.blueprint.changeNote || 'Draft layout saved by faculty',
      });
      blueprintId = newBp.id;
    }

    const { rows: auditRows } = await client.query(
      `INSERT INTO room_audits (assignment_id, blueprint_id, confirmed_no_changes, has_critical_issue, notes, updated_at)
       VALUES ($1, $2, $3, $4, $5, now())
       ON CONFLICT (assignment_id) DO UPDATE SET
         blueprint_id = EXCLUDED.blueprint_id,
         confirmed_no_changes = EXCLUDED.confirmed_no_changes,
         has_critical_issue = EXCLUDED.has_critical_issue,
         notes = EXCLUDED.notes,
         updated_at = now()
       RETURNING *`,
      [
        assignmentId,
        blueprintId,
        Boolean(payload.confirmedNoChanges),
        Boolean(payload.hasCriticalIssue),
        payload.notes || null,
      ]
    );

    await upsertChecklistResponses(client, auditRows[0].id, payload.responses, null);

    if (assignment.status !== 'SUBMITTED') {
      await client.query(`UPDATE room_audit_assignments SET status = 'IN_PROGRESS' WHERE id = $1`, [assignmentId]);
    }

    return { ok: true, blueprintId, auditId: auditRows[0].id };
  });
}

export async function submitAudit(assignmentId, payload, user) {
  return withTransaction(async (client) => {
    const { rows } = await client.query(
      `SELECT a.*, r.room_number, r.active_blueprint_id
       FROM room_audit_assignments a
       JOIN rooms r ON r.id = a.room_id
       WHERE a.id = $1`,
      [assignmentId]
    );
    const assignment = rows[0];
    if (!assignment) throw new AppError(404, 'Assignment not found.');
    if (assignment.faculty_id !== user.id) {
      throw new AppError(403, 'You can only submit rooms assigned to you.');
    }

    // Validate required checklist items
    const { rows: reqItems } = await client.query(
      'SELECT id, label, input_type FROM audit_checklist_items WHERE is_active = TRUE AND is_required = TRUE'
    );
    const respMap = new Map((payload.responses || []).map((r) => [r.checklistItemId, r]));
    const missing = [];
    for (const item of reqItems) {
      const ans = respMap.get(item.id);
      if (!ans) {
        missing.push(item.label);
      } else if (item.input_type === 'BOOLEAN' && typeof ans.valueBool !== 'boolean') {
        missing.push(item.label);
      } else if (item.input_type === 'TEXT' && (!ans.valueText || !ans.valueText.trim())) {
        missing.push(item.label);
      }
    }
    if (missing.length > 0) {
      throw new AppError(400, `Please complete required checklist items: ${missing.join(', ')}`);
    }

    let blueprintId = assignment.active_blueprint_id;
    if (!payload.confirmedNoChanges && payload.blueprint) {
      const newBp = await createBlueprintVersion(client, {
        roomId: assignment.room_id,
        numColumns: payload.blueprint.numColumns,
        rowsPerCol: payload.blueprint.rowsPerCol,
        colRowCounts: payload.blueprint.colRowCounts || null,
        benchCapacity: payload.blueprint.benchCapacity,
        seats: payload.blueprint.seats || [],
        createdBy: user.id,
        changeNote: payload.blueprint.changeNote || 'Verified & updated by faculty auditor',
      });
      blueprintId = newBp.id;
    }

    const { rows: auditRows } = await client.query(
      `INSERT INTO room_audits
         (assignment_id, blueprint_id, confirmed_no_changes, has_critical_issue, notes, submitted_by, submitted_at, updated_at)
       VALUES ($1, $2, $3, $4, $5, $6, now(), now())
       ON CONFLICT (assignment_id) DO UPDATE SET
         blueprint_id = EXCLUDED.blueprint_id,
         confirmed_no_changes = EXCLUDED.confirmed_no_changes,
         has_critical_issue = EXCLUDED.has_critical_issue,
         notes = EXCLUDED.notes,
         submitted_by = EXCLUDED.submitted_by,
         submitted_at = now(),
         updated_at = now()
       RETURNING *`,
      [
        assignmentId,
        blueprintId,
        Boolean(payload.confirmedNoChanges),
        Boolean(payload.hasCriticalIssue),
        payload.notes || null,
        user.id,
      ]
    );

    await upsertChecklistResponses(client, auditRows[0].id, payload.responses, assignment.room_id);

    await client.query(`UPDATE room_audit_assignments SET status = 'SUBMITTED' WHERE id = $1`, [assignmentId]);

    await logAudit(
      {
        actorId: user.id,
        actorRole: user.role,
        action: payload.confirmedNoChanges ? 'ROOM_AUDIT_CONFIRMED_NO_CHANGES' : 'ROOM_AUDIT_SUBMITTED',
        entityType: 'room_audit_assignments',
        entityId: assignmentId,
        metadata: {
          roomNumber: assignment.room_number,
          blueprintId,
          hasCriticalIssue: Boolean(payload.hasCriticalIssue),
        },
      },
      client
    );

    return { ok: true, status: 'SUBMITTED', audit: auditRows[0], blueprintId };
  });
}

// ── HOD Portal: Allocate Teachers to Classrooms Within Own Department ──
export async function getHodDepartmentOverview(user) {
  if (user.role !== 'HOD') {
    throw new AppError(403, 'Only Department HODs can manage teacher room allocations.');
  }
  if (!user.department_id) {
    throw new AppError(400, 'Your account is not linked to any department yet.');
  }

  const [{ rows: deptRows }, { rows: cycleRows }] = await Promise.all([
    query('SELECT id, code, name FROM departments WHERE id = $1', [user.department_id]),
    query('SELECT id, name, academic_yr FROM exam_cycles ORDER BY created_at DESC LIMIT 1'),
  ]);
  const dept = deptRows[0];
  const cycle = cycleRows[0] || null;

  const { rows: teachers } = await query(
    `SELECT id, full_name, email, role, phone
     FROM users
     WHERE department_id = $1 AND role IN ('FACULTY', 'HOD') AND is_active = TRUE
     ORDER BY CASE WHEN role = 'HOD' THEN 1 ELSE 0 END, full_name ASC`,
    [user.department_id]
  );

  const { rows: blocks } = await query('SELECT id, code, name FROM blocks ORDER BY code');

  const { rows: rooms } = await query(
    `SELECT r.id, r.room_number, r.floor, r.is_accessible, r.has_cctv,
            b.id AS block_id, b.name AS block_name,
            rb.version_number AS blueprint_version, rb.num_columns, rb.rows_per_col, rb.col_row_counts,
            rb.usable_seats, rb.total_seats, rb.bench_capacity,
            a.id AS assignment_id, a.faculty_id AS assigned_faculty_id,
            u.full_name AS assigned_faculty_name,
            a.deadline_at, a.status AS assignment_status,
            ra.id AS audit_id, ra.has_critical_issue, ra.notes AS audit_notes, ra.submitted_at,
            EXISTS (
              SELECT 1 FROM room_audit_responses rr
              JOIN audit_checklist_items ci ON ci.id = rr.checklist_item_id
              WHERE rr.room_audit_id = ra.id AND ci.is_active = TRUE AND ci.is_required = TRUE AND ci.input_type = 'BOOLEAN' AND rr.value_bool = FALSE
            ) AS failed_required_check
     FROM rooms r
     JOIN blocks b ON b.id = r.block_id
     LEFT JOIN room_blueprints rb ON rb.id = r.active_blueprint_id
     LEFT JOIN room_audit_assignments a ON a.room_id = r.id AND a.cycle_id = $2
     LEFT JOIN users u ON u.id = a.faculty_id
     LEFT JOIN room_audits ra ON ra.assignment_id = a.id
     WHERE r.department_id = $1 AND r.is_active = TRUE
     ORDER BY r.room_number ASC`,
    [user.department_id, cycle?.id || null]
  );

  const computeSuitability = (r) => {
    if (r.assignment_status !== 'SUBMITTED') return 'PENDING';
    if (r.has_critical_issue || r.failed_required_check || Number(r.usable_seats || 0) < 10) return 'NOT_SUITABLE';
    return 'SUITABLE';
  };

  return {
    department: dept,
    cycle,
    blocks,
    teachers,
    rooms: rooms.map((r) => ({
      ...r,
      effective_status: r.assignment_status
        ? computeEffectiveStatus(r.assignment_status, r.deadline_at)
        : 'UNASSIGNED',
      suitability: computeSuitability(r),
    })),
  };
}

export async function hodCreateTeacher(data, user) {
  if (user.role !== 'HOD') throw new AppError(403, 'Only Department HODs can add teachers.');
  const passwordHash = await hashSecret(data.password || 'Faculty@123');
  const { rows } = await query(
    `INSERT INTO users (email, password_hash, full_name, role, department_id, phone)
     VALUES ($1, $2, $3, 'FACULTY', $4, $5)
     RETURNING id, full_name, email, role, department_id, phone`,
    [data.email.trim().toLowerCase(), passwordHash, data.fullName.trim(), user.department_id, data.phone || null]
  );
  await logAudit({
    actorId: user.id,
    actorRole: user.role,
    action: 'HOD_ADDED_TEACHER',
    entityType: 'users',
    entityId: rows[0].id,
    metadata: { fullName: rows[0].full_name, email: rows[0].email },
  });
  return rows[0];
}

export async function hodCreateRoom(data, user) {
  if (user.role !== 'HOD') throw new AppError(403, 'Only Department HODs can add classrooms.');
  return withTransaction(async (client) => {
    let blockId = data.blockId;
    if (!blockId) {
      const b = await client.query('SELECT id FROM blocks ORDER BY code LIMIT 1');
      blockId = b.rows[0]?.id;
    }
    if (!blockId) throw new AppError(400, 'No academic block found.');

    const { rows } = await client.query(
      `INSERT INTO rooms (block_id, department_id, room_number, floor, is_accessible, has_cctv)
       VALUES ($1, $2, $3, $4, FALSE, $5)
       RETURNING *`,
      [blockId, user.department_id, data.roomNumber.trim().toUpperCase(), Number(data.floor || 0), Boolean(data.hasCctv)]
    );
    const room = rows[0];

    const blueprint = await createBlueprintVersion(client, {
      roomId: room.id,
      numColumns: data.numColumns || 3,
      rowsPerCol: data.rowsPerCol || 5,
      colRowCounts: data.colRowCounts || null,
      benchCapacity: 2,
      seats: data.seats || [],
      createdBy: user.id,
      changeNote: 'Added by Department HOD',
    });

    // Attach to latest cycle's draft session if present so it's immediately usable
    await client.query(
      `INSERT INTO session_rooms (session_id, room_id, blueprint_id, is_overflow, require_cctv)
       SELECT es.id, $1, $2, FALSE, $3
       FROM exam_sessions es
       WHERE es.status IN ('DRAFT', 'ALLOCATED')
       ON CONFLICT (session_id, room_id) DO NOTHING`,
      [room.id, blueprint.id, Boolean(data.hasCctv)]
    );

    await logAudit(
      {
        actorId: user.id,
        actorRole: user.role,
        action: 'HOD_ADDED_ROOM',
        entityType: 'rooms',
        entityId: room.id,
        metadata: { roomNumber: room.room_number },
      },
      client
    );

    return { room, blueprint };
  });
}

export async function hodGetRoomDetail(roomId, user) {
  if (user.role !== 'HOD') throw new AppError(403, 'Only Department HODs can inspect room details.');

  const { rows: roomRows } = await query(
    `SELECT r.*, b.name AS block_name, b.code AS block_code
     FROM rooms r
     JOIN blocks b ON b.id = r.block_id
     WHERE r.id = $1`,
    [roomId]
  );
  const room = roomRows[0];
  if (!room) throw new AppError(404, 'Room not found.');
  if (room.department_id !== user.department_id) {
    throw new AppError(403, 'You can only view classrooms inside your own department.');
  }

  const cycleRes = await query('SELECT id FROM exam_cycles ORDER BY created_at DESC LIMIT 1');
  const cycleId = cycleRes.rows[0]?.id || null;

  const { rows: asgnRows } = await query(
    `SELECT a.*, u.full_name AS faculty_name,
            ra.id AS audit_id, ra.blueprint_id AS audit_blueprint_id,
            ra.confirmed_no_changes, ra.has_critical_issue, ra.notes, ra.submitted_at
     FROM room_audit_assignments a
     JOIN users u ON u.id = a.faculty_id
     LEFT JOIN room_audits ra ON ra.assignment_id = a.id
     WHERE a.room_id = $1 AND a.cycle_id = $2`,
    [roomId, cycleId]
  );
  const assignment = asgnRows[0] || null;
  const blueprintId = assignment?.audit_blueprint_id || room.active_blueprint_id;

  let blueprint = null;
  let seats = [];
  if (blueprintId) {
    blueprint = (await query('SELECT * FROM room_blueprints WHERE id = $1', [blueprintId])).rows[0] || null;
    if (blueprint) {
      seats = (
        await query(
          `SELECT id, col_index AS "colIndex", row_index AS "rowIndex", seat_pos AS "seatPos", label, status
           FROM blueprint_seats WHERE blueprint_id = $1 ORDER BY col_index, row_index, seat_pos`,
          [blueprint.id]
        )
      ).rows;
    }
  }

  const { rows: checklist } = await query(
    `SELECT ci.id, ci.label, ci.category, ci.input_type, ci.is_required,
            rr.value_bool, rr.value_text
     FROM audit_checklist_items ci
     LEFT JOIN room_audit_responses rr
       ON rr.checklist_item_id = ci.id AND rr.room_audit_id = $1
     WHERE ci.is_active = TRUE
     ORDER BY ci.display_order ASC`,
    [assignment?.audit_id || null]
  );

  const failedReq = checklist.some((c) => c.is_required && c.input_type === 'BOOLEAN' && c.value_bool === false);
  const suitability =
    assignment?.status !== 'SUBMITTED'
      ? 'PENDING'
      : assignment?.has_critical_issue || failedReq || Number(blueprint?.usable_seats || 0) < 10
        ? 'NOT_SUITABLE'
        : 'SUITABLE';

  return { room, assignment, blueprint, seats, checklist, suitability };
}

export async function hodAssignTeacher({ cycleId, roomId, facultyId, deadlineAt }, user) {
  if (user.role !== 'HOD') {
    throw new AppError(403, 'Only Department HODs can assign teachers to rooms.');
  }

  return withTransaction(async (client) => {
    const [{ rows: roomRows }, { rows: teacherRows }] = await Promise.all([
      client.query('SELECT id, room_number, department_id FROM rooms WHERE id = $1', [roomId]),
      client.query(
        `SELECT id, full_name, department_id, role FROM users WHERE id = $1 AND is_active = TRUE`,
        [facultyId]
      ),
    ]);

    if (!roomRows[0]) throw new AppError(404, 'Room not found.');
    if (!teacherRows[0]) throw new AppError(404, 'Teacher not found.');

    if (roomRows[0].department_id !== user.department_id) {
      throw new AppError(403, 'You can only assign classrooms inside your own department.');
    }
    if (teacherRows[0].department_id !== user.department_id || !['FACULTY', 'HOD'].includes(teacherRows[0].role)) {
      throw new AppError(403, 'You can only assign teachers from your own department.');
    }

    const due = deadlineAt || new Date(Date.now() + 48 * 3600 * 1000).toISOString();

    const { rows } = await client.query(
      `INSERT INTO room_audit_assignments (cycle_id, room_id, faculty_id, deadline_at, status)
       VALUES ($1, $2, $3, $4, 'PENDING')
       ON CONFLICT (cycle_id, room_id) DO UPDATE SET
         faculty_id = EXCLUDED.faculty_id,
         deadline_at = COALESCE(room_audit_assignments.deadline_at, EXCLUDED.deadline_at),
         status = CASE WHEN room_audit_assignments.status = 'SUBMITTED' THEN 'SUBMITTED' ELSE 'PENDING' END
       RETURNING *`,
      [cycleId, roomId, facultyId, due]
    );

    await logAudit(
      {
        actorId: user.id,
        actorRole: user.role,
        action: 'HOD_ASSIGNED_TEACHER',
        entityType: 'room_audit_assignments',
        entityId: rows[0].id,
        metadata: {
          roomNumber: roomRows[0].room_number,
          teacherName: teacherRows[0].full_name,
        },
      },
      client
    );

    return rows[0];
  });
}
