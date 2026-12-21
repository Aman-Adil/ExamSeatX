import { query } from '../../config/db.js';
import { AppError } from '../../middleware/errorHandler.js';
import { verifySecret } from '../../utils/crypto.js';

function formatDateIso(val) {
  if (!val) return '';
  if (val instanceof Date) {
    const y = val.getFullYear();
    const m = String(val.getMonth() + 1).padStart(2, '0');
    const d = String(val.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }
  return String(val).slice(0, 10);
}

export async function listPublishedSessions() {
  const { rows } = await query(
    `SELECT id, name, exam_date, slot, reporting_time, start_time, end_time, lookup_verification_mode
     FROM exam_sessions
     WHERE status = 'PUBLISHED'
     ORDER BY exam_date ASC, slot ASC`
  );
  return rows.map((r) => ({ ...r, exam_date: formatDateIso(r.exam_date) }));
}

export async function getPublicSessionInfo(sessionId) {
  const { rows } = await query(
    `SELECT id, name, exam_date, slot, reporting_time, start_time, end_time, lookup_verification_mode, status
     FROM exam_sessions
     WHERE id = $1 AND status = 'PUBLISHED'`,
    [sessionId]
  );
  if (!rows[0]) {
    throw new AppError(404, 'Seating plan for this session is not published yet.');
  }
  return { ...rows[0], exam_date: formatDateIso(rows[0].exam_date) };
}

export async function lookupStudentSeat(sessionId, { registerNo, verifier }) {
  const regUpper = registerNo.trim().toUpperCase();
  const verClean = String(verifier || '').trim();

  const { rows: sessionRows } = await query(
    `SELECT id, name, exam_date, slot, reporting_time, start_time, end_time,
            lookup_verification_mode, access_code_hash, active_snapshot_id, status
     FROM exam_sessions
     WHERE id = $1 AND status = 'PUBLISHED'`,
    [sessionId]
  );
  const session = sessionRows[0];
  if (!session || !session.active_snapshot_id) {
    throw new AppError(404, 'Seating plan for this session is not published yet.');
  }

  // Verify session access code upfront when mode = SESSION_CODE
  if (session.lookup_verification_mode === 'SESSION_CODE') {
    const ok = await verifySecret(verClean.toUpperCase(), session.access_code_hash);
    if (!ok) {
      throw new AppError(401, 'Invalid register number or verification code.');
    }
  }

  // Lookup strictly inside the immutable active published snapshot
  const { rows: snapRows } = await query('SELECT snapshot_payload FROM session_snapshots WHERE id = $1', [
    session.active_snapshot_id,
  ]);
  const payload = snapRows[0]?.snapshot_payload;
  if (!payload) throw new AppError(404, 'Published snapshot not available.');

  let foundRoom = null;
  let foundSeat = null;

  for (const room of payload.rooms || []) {
    for (const seat of room.seats || []) {
      if (seat.occupant && String(seat.occupant.register_no).toUpperCase() === regUpper) {
        foundRoom = room;
        foundSeat = seat;
        break;
      }
    }
    if (foundSeat) break;
  }

  if (!foundSeat || !foundRoom) {
    throw new AppError(404, 'Invalid register number or verification code.');
  }

  // When mode = DOB, check student's DOB directly against database (without exposing DOB)
  if (session.lookup_verification_mode === 'DOB') {
    const { rows: stRows } = await query(
      'SELECT date_of_birth FROM students WHERE UPPER(register_no) = $1',
      [regUpper]
    );
    const dbDob = stRows[0]?.date_of_birth ? formatDateIso(stRows[0].date_of_birth) : null;
    if (!dbDob || dbDob !== verClean.slice(0, 10)) {
      throw new AppError(401, 'Invalid register number or date of birth.');
    }
  }

  // Build strictly ANONYMIZED mini bench map (no other students' names/register numbers!)
  const miniSeats = foundRoom.seats.map((s) => ({
    colIndex: s.colIndex,
    rowIndex: s.rowIndex,
    seatPos: s.seatPos,
    status: s.status,
    isOccupied: Boolean(s.occupant),
    isTarget: s.id === foundSeat.id,
  }));

  return {
    passCard: {
      registerNo: foundSeat.occupant.register_no,
      studentName: foundSeat.occupant.full_name,
      subjectCode: foundSeat.occupant.subject_code,
      subjectName: foundSeat.occupant.subject_name,
      specialNeeds: foundSeat.occupant.special_needs,
      examDate: formatDateIso(session.exam_date),
      slot: session.slot,
      sessionName: session.name,
      reportingTime: String(session.reporting_time).slice(0, 5),
      startTime: String(session.start_time).slice(0, 5),
      endTime: String(session.end_time).slice(0, 5),
      blockName: foundRoom.blockName,
      blockCode: foundRoom.blockCode,
      floor: foundRoom.floor,
      roomNumber: foundRoom.roomNumber,
      seatLabel: foundSeat.label,
      seatRow: foundSeat.rowIndex + 1,
      seatColumn: foundSeat.colIndex + 1,
      seatPosition: foundSeat.seatPos,
    },
    miniMap: {
      roomNumber: foundRoom.roomNumber,
      numColumns: foundRoom.numColumns,
      rowsPerCol: foundRoom.rowsPerCol,
      colRowCounts: foundRoom.colRowCounts || null,
      benchCapacity: foundRoom.benchCapacity,
      seats: miniSeats,
    },
  };
}
