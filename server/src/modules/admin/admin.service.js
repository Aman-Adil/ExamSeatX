import { query, withTransaction } from '../../config/db.js';
import { AppError } from '../../middleware/errorHandler.js';
import { logAudit } from '../../services/auditLogger.js';
import { hashSecret } from '../../utils/crypto.js';

function computeEffectiveStatus(status, deadlineAt) {
  if (status === 'SUBMITTED') return 'SUBMITTED';
  if (new Date(deadlineAt).getTime() < Date.now()) return 'OVERDUE';
  return status;
}

function buildSeatLabel(col, row, pos) {
  return `C${col + 1}-R${row + 1}-S${pos}`;
}

export async function createBlueprintVersion(client, { roomId, numColumns, rowsPerCol, colRowCounts = null, benchCapacity = 2, seats, createdBy, changeNote }) {
  const { rows: verRows } = await client.query(
    'SELECT COALESCE(MAX(version_number), 0)::int AS max_ver FROM room_blueprints WHERE room_id = $1',
    [roomId]
  );
  const nextVersion = verRows[0].max_ver + 1;

  // Normalize per-column row counts (supports asymmetric classrooms!)
  const normalizedColRows = {};
  let maxRows = 1;
  for (let c = 0; c < numColumns; c++) {
    const rawVal = colRowCounts ? (colRowCounts[c] ?? colRowCounts[String(c)]) : undefined;
    const count = Math.min(25, Math.max(1, Number(rawVal ?? rowsPerCol ?? 5)));
    normalizedColRows[String(c)] = count;
    if (count > maxRows) maxRows = count;
  }

  // Build normalized seat array covering each column's exact row count
  const seatStatusMap = new Map();
  if (Array.isArray(seats)) {
    for (const s of seats) {
      seatStatusMap.set(`${s.colIndex}-${s.rowIndex}-${s.seatPos}`, s.status || 'OK');
    }
  }

  const colsArr = [];
  const rowsArr = [];
  const posArr = [];
  const labelArr = [];
  const statusArr = [];
  let usableCount = 0;

  for (let c = 0; c < numColumns; c++) {
    const colRows = normalizedColRows[String(c)];
    for (let r = 0; r < colRows; r++) {
      for (let p = 1; p <= benchCapacity; p++) {
        const st = seatStatusMap.get(`${c}-${r}-${p}`) || 'OK';
        if (st === 'OK') usableCount += 1;
        colsArr.push(c);
        rowsArr.push(r);
        posArr.push(p);
        labelArr.push(buildSeatLabel(c, r, p));
        statusArr.push(st);
      }
    }
  }

  const totalSeats = colsArr.length;

  const { rows: bpRows } = await client.query(
    `INSERT INTO room_blueprints
       (room_id, version_number, num_columns, rows_per_col, col_row_counts, bench_capacity, total_seats, usable_seats, created_by, change_note)
     VALUES ($1, $2, $3, $4, $5::jsonb, $6, $7, $8, $9, $10)
     RETURNING *`,
    [roomId, nextVersion, numColumns, maxRows, JSON.stringify(normalizedColRows), benchCapacity, totalSeats, usableCount, createdBy, changeNote || null]
  );
  const blueprint = bpRows[0];

  await client.query(
    `INSERT INTO blueprint_seats (blueprint_id, col_index, row_index, seat_pos, label, status)
     SELECT $1, u.c, u.r, u.p, u.lbl, u.st
     FROM UNNEST($2::smallint[], $3::smallint[], $4::smallint[], $5::text[], $6::text[])
       AS u(c, r, p, lbl, st)`,
    [blueprint.id, colsArr, rowsArr, posArr, labelArr, statusArr]
  );

  await client.query(
    'UPDATE rooms SET active_blueprint_id = $1, updated_at = now() WHERE id = $2',
    [blueprint.id, roomId]
  );

  // Sync draft session_rooms so upcoming allocations see the newly verified blueprint
  await client.query(
    `UPDATE session_rooms sr
     SET blueprint_id = $1
     FROM exam_sessions es
     WHERE sr.session_id = es.id
       AND sr.room_id = $2
       AND es.status = 'DRAFT'`,
    [blueprint.id, roomId]
  );

  return blueprint;
}

// ── Dashboard Overview ──
export async function getDashboardOverview() {
  const [{ rows: counts }, { rows: latestCycle }, { rows: assignments }] = await Promise.all([
    query(`
      SELECT
        (SELECT COUNT(*)::int FROM blocks) AS blocks_count,
        (SELECT COUNT(*)::int FROM rooms WHERE is_active = TRUE) AS rooms_count,
        (SELECT COUNT(*)::int FROM users WHERE role = 'FACULTY' AND is_active = TRUE) AS faculty_count,
        (SELECT COUNT(*)::int FROM audit_checklist_items WHERE is_active = TRUE) AS checklist_count,
        (SELECT COUNT(*)::int FROM exam_cycles) AS cycles_count,
        (SELECT COUNT(*)::int FROM students) AS students_count,
        (SELECT COALESCE(SUM(rb.usable_seats), 0)::int
           FROM rooms r
           LEFT JOIN room_blueprints rb ON rb.id = r.active_blueprint_id
          WHERE r.is_active = TRUE) AS total_usable_seats
    `),
    query('SELECT * FROM exam_cycles ORDER BY created_at DESC LIMIT 1'),
    query('SELECT status, deadline_at FROM room_audit_assignments WHERE cycle_id = (SELECT id FROM exam_cycles ORDER BY created_at DESC LIMIT 1)'),
  ]);

  const trackerSummary = { SUBMITTED: 0, IN_PROGRESS: 0, PENDING: 0, OVERDUE: 0, total: assignments.length };
  for (const a of assignments) {
    trackerSummary[computeEffectiveStatus(a.status, a.deadline_at)] += 1;
  }

  return {
    counts: counts[0],
    activeCycle: latestCycle[0] || null,
    trackerSummary,
  };
}

// ── Cycles & Sessions ──
export async function listCycles() {
  const { rows } = await query(`
    SELECT c.*,
           (SELECT COUNT(*)::int FROM exam_sessions s WHERE s.cycle_id = c.id) AS sessions_count,
           (SELECT COUNT(*)::int FROM room_audit_assignments a WHERE a.cycle_id = c.id) AS assignments_count,
           (SELECT COUNT(*)::int FROM room_audit_assignments a WHERE a.cycle_id = c.id AND a.status = 'SUBMITTED') AS submitted_count
    FROM exam_cycles c
    ORDER BY c.created_at DESC
  `);
  return rows;
}

export async function createCycle(data, actor) {
  const { rows } = await query(
    `INSERT INTO exam_cycles (name, academic_yr, status, created_by)
     VALUES ($1, $2, $3, $4)
     RETURNING *`,
    [data.name, data.academicYr, data.status || 'AUDITING', actor.id]
  );
  await logAudit({
    actorId: actor.id,
    actorRole: actor.role,
    action: 'CYCLE_CREATED',
    entityType: 'exam_cycles',
    entityId: rows[0].id,
    metadata: { name: data.name },
  });
  return rows[0];
}

export async function updateCycle(cycleId, data, actor) {
  const { rows } = await query(
    `UPDATE exam_cycles
     SET name = COALESCE($1, name),
         academic_yr = COALESCE($2, academic_yr),
         status = COALESCE($3, status)
     WHERE id = $4
     RETURNING *`,
    [data.name ?? null, data.academicYr ?? null, data.status ?? null, cycleId]
  );
  if (!rows[0]) throw new AppError(404, 'Exam cycle not found.');
  await logAudit({
    actorId: actor.id,
    actorRole: actor.role,
    action: 'CYCLE_UPDATED',
    entityType: 'exam_cycles',
    entityId: cycleId,
    metadata: data,
  });
  return rows[0];
}

export async function listSessionsByCycle(cycleId) {
  const { rows } = await query(
    `SELECT s.*,
            (SELECT COUNT(*)::int FROM session_rooms sr WHERE sr.session_id = s.id) AS rooms_count,
            (SELECT COUNT(*)::int FROM exam_registrations er WHERE er.session_id = s.id AND er.is_excluded = FALSE) AS eligible_students_count,
            (SELECT COUNT(*)::int FROM exam_registrations er WHERE er.session_id = s.id AND er.is_excluded = TRUE) AS excluded_students_count,
            (SELECT COALESCE(SUM(rb.usable_seats), 0)::int
               FROM session_rooms sr
               JOIN room_blueprints rb ON rb.id = sr.blueprint_id
              WHERE sr.session_id = s.id AND sr.room_status = 'AVAILABLE') AS available_seats_count
     FROM exam_sessions s
     WHERE s.cycle_id = $1
     ORDER BY s.exam_date ASC, s.slot ASC`,
    [cycleId]
  );
  return rows.map(({ access_code_hash, ...rest }) => ({ ...rest, hasAccessCode: Boolean(access_code_hash) }));
}

export async function createSession(data, actor) {
  const accessCodeHash = data.accessCode ? await hashSecret(data.accessCode.trim().toUpperCase()) : null;
  const { rows } = await query(
    `INSERT INTO exam_sessions
       (cycle_id, name, exam_date, slot, reporting_time, start_time, end_time, lookup_verification_mode, access_code_hash)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
     RETURNING *`,
    [
      data.cycleId,
      data.name,
      data.examDate,
      data.slot,
      data.reportingTime,
      data.startTime,
      data.endTime,
      data.lookupVerificationMode || 'SESSION_CODE',
      accessCodeHash,
    ]
  );
  const { access_code_hash, ...session } = rows[0];
  await logAudit({
    actorId: actor.id,
    actorRole: actor.role,
    action: 'SESSION_CREATED',
    entityType: 'exam_sessions',
    entityId: session.id,
    metadata: { name: data.name, examDate: data.examDate, slot: data.slot },
  });
  return { ...session, hasAccessCode: Boolean(access_code_hash) };
}

export async function updateSession(sessionId, data, actor) {
  const accessCodeHash =
    data.accessCode !== undefined
      ? data.accessCode
        ? await hashSecret(data.accessCode.trim().toUpperCase())
        : null
      : undefined;

  const { rows } = await query(
    `UPDATE exam_sessions
     SET name = COALESCE($1, name),
         exam_date = COALESCE($2, exam_date),
         slot = COALESCE($3, slot),
         reporting_time = COALESCE($4, reporting_time),
         start_time = COALESCE($5, start_time),
         end_time = COALESCE($6, end_time),
         lookup_verification_mode = COALESCE($7, lookup_verification_mode),
         access_code_hash = CASE WHEN $8::boolean THEN $9 ELSE access_code_hash END,
         updated_at = now()
     WHERE id = $10
     RETURNING *`,
    [
      data.name ?? null,
      data.examDate ?? null,
      data.slot ?? null,
      data.reportingTime ?? null,
      data.startTime ?? null,
      data.endTime ?? null,
      data.lookupVerificationMode ?? null,
      accessCodeHash !== undefined,
      accessCodeHash ?? null,
      sessionId,
    ]
  );
  if (!rows[0]) throw new AppError(404, 'Exam session not found.');
  const { access_code_hash, ...session } = rows[0];
  await logAudit({
    actorId: actor.id,
    actorRole: actor.role,
    action: 'SESSION_UPDATED',
    entityType: 'exam_sessions',
    entityId: sessionId,
    metadata: { ...data, accessCode: data.accessCode ? '[REDACTED]' : undefined },
  });
  return { ...session, hasAccessCode: Boolean(access_code_hash) };
}

export async function getSessionRooms(sessionId) {
  const { rows } = await query(
    `SELECT sr.*, r.room_number, r.floor, r.is_accessible, r.has_cctv,
            b.code AS block_code, b.name AS block_name,
            rb.usable_seats, rb.total_seats, rb.bench_capacity, rb.version_number
     FROM session_rooms sr
     JOIN rooms r ON r.id = sr.room_id
     JOIN blocks b ON b.id = r.block_id
     JOIN room_blueprints rb ON rb.id = sr.blueprint_id
     WHERE sr.session_id = $1
     ORDER BY b.code, r.room_number`,
    [sessionId]
  );
  return rows;
}

export async function setSessionRooms(sessionId, roomsInput, actor) {
  return withTransaction(async (client) => {
    const { rows: sessionCheck } = await client.query('SELECT id, status FROM exam_sessions WHERE id = $1', [sessionId]);
    if (!sessionCheck[0]) throw new AppError(404, 'Exam session not found.');
    if (['LOCKED', 'PUBLISHED'].includes(sessionCheck[0].status)) {
      throw new AppError(409, 'Unlock the session before modifying assigned rooms.');
    }

    await client.query('DELETE FROM session_rooms WHERE session_id = $1', [sessionId]);

    for (const item of roomsInput) {
      const { rows: roomRow } = await client.query(
        'SELECT id, active_blueprint_id FROM rooms WHERE id = $1',
        [item.roomId]
      );
      if (!roomRow[0]?.active_blueprint_id) {
        throw new AppError(400, `Room ${item.roomId} has no active blueprint yet.`);
      }
      await client.query(
        `INSERT INTO session_rooms (session_id, room_id, blueprint_id, is_overflow, require_cctv, room_status)
         VALUES ($1, $2, $3, $4, $5, $6)`,
        [
          sessionId,
          item.roomId,
          roomRow[0].active_blueprint_id,
          Boolean(item.isOverflow),
          Boolean(item.requireCctv),
          item.roomStatus || 'AVAILABLE',
        ]
      );
    }

    await logAudit(
      {
        actorId: actor.id,
        actorRole: actor.role,
        action: 'SESSION_ROOMS_UPDATED',
        entityType: 'exam_sessions',
        entityId: sessionId,
        metadata: { roomCount: roomsInput.length },
      },
      client
    );

    const { rows } = await client.query(
      `SELECT sr.*, r.room_number, rb.usable_seats, b.code AS block_code
       FROM session_rooms sr
       JOIN rooms r ON r.id = sr.room_id
       JOIN blocks b ON b.id = r.block_id
       JOIN room_blueprints rb ON rb.id = sr.blueprint_id
       WHERE sr.session_id = $1
       ORDER BY b.code, r.room_number`,
      [sessionId]
    );
    return rows;
  });
}

// ── Blocks, Departments, Rooms & Faculty ──
export async function listBlocks() {
  const { rows } = await query(`
    SELECT b.*,
           (SELECT COUNT(*)::int FROM rooms r WHERE r.block_id = b.id AND r.is_active = TRUE) AS rooms_count
    FROM blocks b
    ORDER BY b.code
  `);
  return rows;
}

export async function createBlock(data, actor) {
  const { rows } = await query(
    `INSERT INTO blocks (code, name) VALUES ($1, $2) RETURNING *`,
    [data.code.trim().toUpperCase(), data.name.trim()]
  );
  await logAudit({
    actorId: actor.id,
    actorRole: actor.role,
    action: 'BLOCK_CREATED',
    entityType: 'blocks',
    entityId: rows[0].id,
    metadata: rows[0],
  });
  return rows[0];
}

export async function listDepartments() {
  const { rows } = await query(`
    SELECT d.*,
           h.full_name AS hod_name, h.email AS hod_email, h.phone AS hod_phone,
           (SELECT COUNT(*)::int FROM rooms r WHERE r.department_id = d.id AND r.is_active = TRUE) AS rooms_count,
           (SELECT COUNT(*)::int FROM users u WHERE u.department_id = d.id AND u.role IN ('FACULTY', 'HOD') AND u.is_active = TRUE) AS staff_count
    FROM departments d
    LEFT JOIN users h ON h.id = d.hod_user_id
    ORDER BY d.code
  `);
  return rows;
}

export async function assignDepartmentHod(departmentId, { userId, fullName, email, password, phone }, actor) {
  return withTransaction(async (client) => {
    const { rows: deptRows } = await client.query('SELECT * FROM departments WHERE id = $1', [departmentId]);
    if (!deptRows[0]) throw new AppError(404, 'Department not found.');

    let hodId = userId || null;
    if (hodId) {
      const { rows: uRows } = await client.query('SELECT id, full_name FROM users WHERE id = $1', [hodId]);
      if (!uRows[0]) throw new AppError(404, 'Selected user not found.');
      await client.query(
        `UPDATE users SET role = 'HOD', department_id = $1, updated_at = now() WHERE id = $2`,
        [departmentId, hodId]
      );
    } else if (email && fullName) {
      const pwdHash = await hashSecret(password || 'Hod@123');
      const { rows: created } = await client.query(
        `INSERT INTO users (email, password_hash, full_name, role, department_id, phone)
         VALUES ($1, $2, $3, 'HOD', $4, $5)
         ON CONFLICT (email) DO UPDATE SET
           full_name = EXCLUDED.full_name,
           role = 'HOD',
           department_id = EXCLUDED.department_id,
           phone = COALESCE(EXCLUDED.phone, users.phone)
         RETURNING id`,
        [email.trim().toLowerCase(), pwdHash, fullName.trim(), departmentId, phone || null]
      );
      hodId = created[0].id;
    } else {
      throw new AppError(400, 'Select an existing teacher or provide HOD name and email.');
    }

    const { rows: updated } = await client.query(
      `UPDATE departments SET hod_user_id = $1 WHERE id = $2 RETURNING *`,
      [hodId, departmentId]
    );

    await logAudit(
      {
        actorId: actor.id,
        actorRole: actor.role,
        action: 'DEPARTMENT_HOD_ASSIGNED',
        entityType: 'departments',
        entityId: departmentId,
        metadata: { deptCode: deptRows[0].code, hodUserId: hodId },
      },
      client
    );
    return updated[0];
  });
}

export async function createDepartment(data, actor) {
  const { rows } = await query(
    `INSERT INTO departments (code, name) VALUES ($1, $2) RETURNING *`,
    [data.code.trim().toUpperCase(), data.name.trim()]
  );
  await logAudit({
    actorId: actor.id,
    actorRole: actor.role,
    action: 'DEPARTMENT_CREATED',
    entityType: 'departments',
    entityId: rows[0].id,
    metadata: rows[0],
  });
  return rows[0];
}

export async function listRooms() {
  const { rows } = await query(`
    SELECT r.*,
           b.code AS block_code, b.name AS block_name,
           d.code AS department_code, d.name AS department_name,
           rb.version_number AS blueprint_version,
           rb.num_columns, rb.rows_per_col, rb.col_row_counts, rb.bench_capacity,
           rb.total_seats, rb.usable_seats
    FROM rooms r
    JOIN blocks b ON b.id = r.block_id
    LEFT JOIN departments d ON d.id = r.department_id
    LEFT JOIN room_blueprints rb ON rb.id = r.active_blueprint_id
    ORDER BY b.code, r.room_number
  `);
  return rows;
}

export async function getRoomWithBlueprint(roomId) {
  const { rows } = await query(
    `SELECT r.*, b.code AS block_code, b.name AS block_name, d.code AS department_code
     FROM rooms r
     JOIN blocks b ON b.id = r.block_id
     LEFT JOIN departments d ON d.id = r.department_id
     WHERE r.id = $1`,
    [roomId]
  );
  if (!rows[0]) throw new AppError(404, 'Room not found.');
  const room = rows[0];

  let blueprint = null;
  let seats = [];
  if (room.active_blueprint_id) {
    const bpRes = await query('SELECT * FROM room_blueprints WHERE id = $1', [room.active_blueprint_id]);
    blueprint = bpRes.rows[0] || null;
    if (blueprint) {
      const seatRes = await query(
        `SELECT id, col_index AS "colIndex", row_index AS "rowIndex", seat_pos AS "seatPos", label, status
         FROM blueprint_seats
         WHERE blueprint_id = $1
         ORDER BY col_index, row_index, seat_pos`,
        [blueprint.id]
      );
      seats = seatRes.rows;
    }
  }
  return { room, blueprint, seats };
}

export async function createRoom(data, actor) {
  return withTransaction(async (client) => {
    const { rows } = await client.query(
      `INSERT INTO rooms (block_id, department_id, room_number, floor, is_accessible, has_cctv)
       VALUES ($1, $2, $3, $4, $5, $6)
       RETURNING *`,
      [data.blockId, data.departmentId || null, data.roomNumber.trim().toUpperCase(), data.floor, Boolean(data.isAccessible), Boolean(data.hasCctv)]
    );
    const room = rows[0];

    const blueprint = await createBlueprintVersion(client, {
      roomId: room.id,
      numColumns: data.numColumns || 3,
      rowsPerCol: data.rowsPerCol || 5,
      colRowCounts: data.colRowCounts || null,
      benchCapacity: data.benchCapacity || 2,
      seats: data.seats || [],
      createdBy: actor.id,
      changeNote: 'Initial room layout created by Office',
    });

    await logAudit(
      {
        actorId: actor.id,
        actorRole: actor.role,
        action: 'ROOM_CREATED',
        entityType: 'rooms',
        entityId: room.id,
        metadata: { roomNumber: room.room_number, blueprintVersion: blueprint.version_number },
      },
      client
    );

    return { ...room, active_blueprint_id: blueprint.id, blueprint };
  });
}

export async function updateRoom(roomId, data, actor) {
  return withTransaction(async (client) => {
    const { rows } = await client.query(
      `UPDATE rooms
       SET block_id = COALESCE($1, block_id),
           department_id = CASE WHEN $2::boolean THEN $3 ELSE department_id END,
           room_number = COALESCE($4, room_number),
           floor = COALESCE($5, floor),
           is_accessible = COALESCE($6, is_accessible),
           has_cctv = COALESCE($7, has_cctv),
           is_active = COALESCE($8, is_active),
           updated_at = now()
       WHERE id = $9
       RETURNING *`,
      [
        data.blockId ?? null,
        data.departmentId !== undefined,
        data.departmentId || null,
        data.roomNumber ? data.roomNumber.trim().toUpperCase() : null,
        data.floor ?? null,
        data.isAccessible ?? null,
        data.hasCctv ?? null,
        data.isActive ?? null,
        roomId,
      ]
    );
    if (!rows[0]) throw new AppError(404, 'Room not found.');

    if (data.blueprint) {
      await createBlueprintVersion(client, {
        roomId,
        numColumns: data.blueprint.numColumns,
        rowsPerCol: data.blueprint.rowsPerCol,
        colRowCounts: data.blueprint.colRowCounts || null,
        benchCapacity: data.blueprint.benchCapacity,
        seats: data.blueprint.seats || [],
        createdBy: actor.id,
        changeNote: data.blueprint.changeNote || 'Updated by Office',
      });
    }

    await logAudit(
      {
        actorId: actor.id,
        actorRole: actor.role,
        action: 'ROOM_UPDATED',
        entityType: 'rooms',
        entityId: roomId,
        metadata: { ...data, blueprint: data.blueprint ? { updated: true } : undefined },
      },
      client
    );
    return rows[0];
  });
}

export async function listFaculty() {
  const { rows } = await query(`
    SELECT u.id, u.email, u.full_name, u.role, u.phone, u.is_active, u.department_id,
           d.code AS department_code, d.name AS department_name,
           (SELECT COUNT(*)::int FROM room_audit_assignments a WHERE a.faculty_id = u.id) AS total_assignments
    FROM users u
    LEFT JOIN departments d ON d.id = u.department_id
    WHERE u.role IN ('FACULTY', 'HOD')
    ORDER BY CASE WHEN u.role = 'HOD' THEN 0 ELSE 1 END, d.code, u.full_name
  `);
  return rows;
}

export async function createFaculty(data, actor) {
  const passwordHash = await hashSecret(data.password);
  const role = data.role === 'HOD' ? 'HOD' : 'FACULTY';
  const { rows } = await query(
    `INSERT INTO users (email, password_hash, full_name, role, department_id, phone)
     VALUES ($1, $2, $3, $4, $5, $6)
     RETURNING id, email, full_name, role, department_id, phone, is_active, created_at`,
    [data.email.trim().toLowerCase(), passwordHash, data.fullName.trim(), role, data.departmentId || null, data.phone || null]
  );
  await logAudit({
    actorId: actor.id,
    actorRole: actor.role,
    action: role === 'HOD' ? 'HOD_CREATED' : 'FACULTY_CREATED',
    entityType: 'users',
    entityId: rows[0].id,
    metadata: { email: rows[0].email, role },
  });
  return rows[0];
}

// ── Dynamic Audit Checklists ──
export async function listChecklistItems() {
  const { rows } = await query(`
    SELECT * FROM audit_checklist_items
    ORDER BY display_order ASC, created_at ASC
  `);
  return rows;
}

export async function createChecklistItem(data, actor) {
  const itemKey = data.itemKey
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_]+/g, '_');

  const { rows } = await query(
    `INSERT INTO audit_checklist_items
       (item_key, label, category, input_type, is_required, display_order, maps_to_flag, is_active, created_by)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
     RETURNING *`,
    [
      itemKey,
      data.label.trim(),
      data.category || 'GENERAL',
      data.inputType || 'BOOLEAN',
      data.isRequired ?? true,
      data.displayOrder ?? 10,
      data.mapsToFlag || null,
      data.isActive ?? true,
      actor.id,
    ]
  );
  await logAudit({
    actorId: actor.id,
    actorRole: actor.role,
    action: 'CHECKLIST_ITEM_CREATED',
    entityType: 'audit_checklist_items',
    entityId: rows[0].id,
    metadata: { itemKey, label: data.label },
  });
  return rows[0];
}

export async function updateChecklistItem(itemId, data, actor) {
  const { rows } = await query(
    `UPDATE audit_checklist_items
     SET label = COALESCE($1, label),
         category = COALESCE($2, category),
         input_type = COALESCE($3, input_type),
         is_required = COALESCE($4, is_required),
         display_order = COALESCE($5, display_order),
         maps_to_flag = CASE WHEN $6::boolean THEN $7 ELSE maps_to_flag END,
         is_active = COALESCE($8, is_active)
     WHERE id = $9
     RETURNING *`,
    [
      data.label ?? null,
      data.category ?? null,
      data.inputType ?? null,
      data.isRequired ?? null,
      data.displayOrder ?? null,
      data.mapsToFlag !== undefined,
      data.mapsToFlag || null,
      data.isActive ?? null,
      itemId,
    ]
  );
  if (!rows[0]) throw new AppError(404, 'Checklist item not found.');
  await logAudit({
    actorId: actor.id,
    actorRole: actor.role,
    action: 'CHECKLIST_ITEM_UPDATED',
    entityType: 'audit_checklist_items',
    entityId: itemId,
    metadata: data,
  });
  return rows[0];
}

// ── Room Audit Assignments & Live Tracker ──
export async function bulkAssignRooms(cycleId, assignmentsInput, actor) {
  return withTransaction(async (client) => {
    const saved = [];
    for (const item of assignmentsInput) {
      const { rows } = await client.query(
        `INSERT INTO room_audit_assignments (cycle_id, room_id, faculty_id, deadline_at, status)
         VALUES ($1, $2, $3, $4, 'PENDING')
         ON CONFLICT (cycle_id, room_id) DO UPDATE SET
           faculty_id = EXCLUDED.faculty_id,
           deadline_at = EXCLUDED.deadline_at,
           status = CASE WHEN room_audit_assignments.status = 'SUBMITTED' THEN 'SUBMITTED' ELSE 'PENDING' END
         RETURNING *`,
        [cycleId, item.roomId, item.facultyId, item.deadlineAt]
      );
      saved.push(rows[0]);
    }
    await logAudit(
      {
        actorId: actor.id,
        actorRole: actor.role,
        action: 'AUDIT_ASSIGNMENTS_SAVED',
        entityType: 'exam_cycles',
        entityId: cycleId,
        metadata: { count: saved.length },
      },
      client
    );
    return saved;
  });
}

export async function getCycleTracker(cycleId) {
  const { rows: cycleRows } = await query('SELECT * FROM exam_cycles WHERE id = $1', [cycleId]);
  if (!cycleRows[0]) throw new AppError(404, 'Exam cycle not found.');

  const { rows } = await query(
    `SELECT a.id, a.cycle_id, a.room_id, a.faculty_id, a.deadline_at, a.status, a.last_reminded_at,
            r.room_number, r.floor, r.is_accessible, r.has_cctv,
            b.code AS block_code, b.name AS block_name,
            COALESCE(d.code, 'UNASSIGNED') AS department_code,
            COALESCE(d.name, 'Unassigned Dept') AS department_name,
            u.full_name AS faculty_name, u.email AS faculty_email, u.phone AS faculty_phone,
            rb.usable_seats, rb.total_seats, rb.bench_capacity, rb.version_number,
            ra.id AS audit_id, ra.confirmed_no_changes, ra.has_critical_issue, ra.submitted_at, ra.notes
     FROM room_audit_assignments a
     JOIN rooms r ON r.id = a.room_id
     JOIN blocks b ON b.id = r.block_id
     LEFT JOIN departments d ON d.id = r.department_id
     JOIN users u ON u.id = a.faculty_id
     LEFT JOIN room_blueprints rb ON rb.id = r.active_blueprint_id
     LEFT JOIN room_audits ra ON ra.assignment_id = a.id
     WHERE a.cycle_id = $1
     ORDER BY b.code, r.room_number`,
    [cycleId]
  );

  const summary = { total: rows.length, SUBMITTED: 0, IN_PROGRESS: 0, PENDING: 0, OVERDUE: 0, criticalIssues: 0 };
  const items = rows.map((row) => {
    const effectiveStatus = computeEffectiveStatus(row.status, row.deadline_at);
    summary[effectiveStatus] += 1;
    if (row.has_critical_issue) summary.criticalIssues += 1;
    return { ...row, effective_status: effectiveStatus };
  });

  const byBlock = {};
  const byDepartment = {};
  for (const item of items) {
    if (!byBlock[item.block_code]) {
      byBlock[item.block_code] = { key: item.block_code, name: item.block_name, total: 0, SUBMITTED: 0, IN_PROGRESS: 0, PENDING: 0, OVERDUE: 0, rooms: [] };
    }
    byBlock[item.block_code].total += 1;
    byBlock[item.block_code][item.effective_status] += 1;
    byBlock[item.block_code].rooms.push(item);

    if (!byDepartment[item.department_code]) {
      byDepartment[item.department_code] = { key: item.department_code, name: item.department_name, total: 0, SUBMITTED: 0, IN_PROGRESS: 0, PENDING: 0, OVERDUE: 0, rooms: [] };
    }
    byDepartment[item.department_code].total += 1;
    byDepartment[item.department_code][item.effective_status] += 1;
    byDepartment[item.department_code].rooms.push(item);
  }

  return {
    cycle: cycleRows[0],
    summary,
    items,
    byBlock: Object.values(byBlock),
    byDepartment: Object.values(byDepartment),
  };
}

export async function recordReminder(assignmentId, actor) {
  const { rows } = await query(
    `UPDATE room_audit_assignments
     SET last_reminded_at = now()
     WHERE id = $1
     RETURNING *`,
    [assignmentId]
  );
  if (!rows[0]) throw new AppError(404, 'Assignment not found.');

  const detail = await query(
    `SELECT a.deadline_at, r.room_number, b.name AS block_name, u.full_name AS faculty_name, c.name AS cycle_name
     FROM room_audit_assignments a
     JOIN rooms r ON r.id = a.room_id
     JOIN blocks b ON b.id = r.block_id
     JOIN users u ON u.id = a.faculty_id
     JOIN exam_cycles c ON c.id = a.cycle_id
     WHERE a.id = $1`,
    [assignmentId]
  );
  const d = detail.rows[0];
  const due = new Date(d.deadline_at).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' });
  const message = `Hi ${d.faculty_name}, gentle reminder from the VJCET Exam Cell to complete the room verification audit for ${d.room_number} (${d.block_name}) under "${d.cycle_name}". Deadline: ${due}. Please log in to ExamSeatX to submit or click "Confirm No Changes".`;

  await logAudit({
    actorId: actor.id,
    actorRole: actor.role,
    action: 'AUDIT_REMINDER_COPIED',
    entityType: 'room_audit_assignments',
    entityId: assignmentId,
    metadata: { room: d.room_number, faculty: d.faculty_name },
  });

  return { assignment: rows[0], reminderText: message };
}

export async function inspectAssignmentAudit(assignmentId) {
  const { rows } = await query(
    `SELECT a.*, r.room_number, r.floor, r.is_accessible, r.has_cctv,
            b.code AS block_code, b.name AS block_name,
            u.full_name AS faculty_name, u.email AS faculty_email,
            ra.id AS audit_id, ra.blueprint_id, ra.confirmed_no_changes,
            ra.has_critical_issue, ra.notes, ra.submitted_at
     FROM room_audit_assignments a
     JOIN rooms r ON r.id = a.room_id
     JOIN blocks b ON b.id = r.block_id
     JOIN users u ON u.id = a.faculty_id
     LEFT JOIN room_audits ra ON ra.assignment_id = a.id
     WHERE a.id = $1`,
    [assignmentId]
  );
  if (!rows[0]) throw new AppError(404, 'Assignment not found.');
  const assignment = rows[0];
  const effectiveStatus = computeEffectiveStatus(assignment.status, assignment.deadline_at);

  const blueprintId = assignment.blueprint_id || (await query('SELECT active_blueprint_id FROM rooms WHERE id = $1', [assignment.room_id])).rows[0]?.active_blueprint_id;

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

  let responses = [];
  if (assignment.audit_id) {
    responses = (
      await query(
        `SELECT ci.id AS checklist_item_id, ci.item_key, ci.label, ci.category, ci.input_type,
                rr.value_bool, rr.value_text
         FROM audit_checklist_items ci
         LEFT JOIN room_audit_responses rr
           ON rr.checklist_item_id = ci.id AND rr.room_audit_id = $1
         WHERE ci.is_active = TRUE OR rr.id IS NOT NULL
         ORDER BY ci.display_order ASC`,
        [assignment.audit_id]
      )
    ).rows;
  }

  return { assignment: { ...assignment, effective_status: effectiveStatus }, blueprint, seats, responses };
}
