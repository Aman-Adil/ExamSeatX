import crypto from 'node:crypto';
import XLSX from 'xlsx';
import { query, withTransaction } from '../../config/db.js';
import { AppError } from '../../middleware/errorHandler.js';
import { logAudit } from '../../services/auditLogger.js';
import { findSimilarPairs } from './fuzzyMatcher.js';

const GROUP_PALETTE = ['#E11D48', '#4F46E5', '#0D9488', '#D97706', '#7C3AED', '#2563EB', '#059669'];

function pickHeader(obj, candidates) {
  const keys = Object.keys(obj);
  for (const c of candidates) {
    const found = keys.find((k) => k.toLowerCase().replace(/[^a-z0-9]/g, '') === c);
    if (found !== undefined) return obj[found];
  }
  return undefined;
}

export function normalizeImportRow(raw) {
  const registerNo = String(pickHeader(raw, ['registerno', 'registernumber', 'regno', 'rollno']) ?? '').trim().toUpperCase();
  const fullName = String(pickHeader(raw, ['name', 'fullname', 'studentname']) ?? '').trim();
  const branch = String(pickHeader(raw, ['branch', 'department', 'dept']) ?? '').trim().toUpperCase();
  const semesterRaw = pickHeader(raw, ['semester', 'sem']);
  const semester = semesterRaw !== undefined && semesterRaw !== '' ? Number(semesterRaw) : 4;
  const subjectCode = String(pickHeader(raw, ['subjectcode', 'subcode', 'papercode', 'code']) ?? '').trim().toUpperCase();
  const subjectName = String(pickHeader(raw, ['subjectname', 'subname', 'papername', 'subject']) ?? subjectCode).trim();
  const shortName = String(pickHeader(raw, ['shortname', 'abbrev', 'abbr']) ?? subjectCode).trim().toUpperCase();
  const examStatus = String(pickHeader(raw, ['status', 'examstatus']) ?? 'REGULAR').trim().toUpperCase();
  const specialNeeds = String(pickHeader(raw, ['specialneeds', 'needs', 'accommodations']) ?? 'NONE').trim().toUpperCase();
  const dobRaw = pickHeader(raw, ['dob', 'dateofbirth']);
  const dateOfBirth = dobRaw ? String(dobRaw).trim().slice(0, 10) : null;

  return {
    registerNo,
    fullName,
    branch,
    semester: Number.isFinite(semester) ? semester : 0,
    subjectCode,
    subjectName,
    shortName,
    examStatus,
    specialNeeds,
    dateOfBirth: dateOfBirth && /^\d{4}-\d{2}-\d{2}$/.test(dateOfBirth) ? dateOfBirth : null,
  };
}

export function parseUploadedSpreadsheet(buffer) {
  const workbook = XLSX.read(buffer, { type: 'buffer' });
  const sheet = workbook.Sheets[workbook.SheetNames[0]];
  return XLSX.utils.sheet_to_json(sheet, { defval: '' });
}

export async function previewImport(sessionId, rawRows) {
  const { rows: sessionRows } = await query('SELECT id, name FROM exam_sessions WHERE id = $1', [sessionId]);
  if (!sessionRows[0]) throw new AppError(404, 'Exam session not found.');

  const { rows: existingRegs } = await query(
    `SELECT UPPER(s.register_no) AS reg_no
     FROM exam_registrations er
     JOIN students s ON s.id = er.student_id
     WHERE er.session_id = $1`,
    [sessionId]
  );
  const existingSet = new Set(existingRegs.map((r) => r.reg_no));
  const seenInFile = new Set();

  const summary = { total: rawRows.length, valid: 0, errors: 0, duplicates: 0, detainedExcluded: 0, existingUpdates: 0 };
  const previewRows = rawRows.map((raw, idx) => {
    const row = normalizeImportRow(raw);
    const issues = [];
    const warnings = [];

    if (!row.registerNo) issues.push('Missing Register Number');
    if (!row.fullName) issues.push('Missing Name');
    if (!row.branch) issues.push('Missing Branch');
    if (!row.subjectCode) issues.push('Missing Subject Code');
    if (!['REGULAR', 'ARREAR', 'DETAINED'].includes(row.examStatus)) {
      issues.push(`Invalid Status "${row.examStatus}" (use REGULAR/ARREAR/DETAINED)`);
    }
    if (!['NONE', 'SCRIBE', 'MOBILITY'].includes(row.specialNeeds)) {
      issues.push(`Invalid Special Needs "${row.specialNeeds}" (use NONE/SCRIBE/MOBILITY)`);
    }

    const isDuplicateInFile = row.registerNo && seenInFile.has(row.registerNo);
    if (isDuplicateInFile) {
      issues.push('Duplicate Register Number in file');
      summary.duplicates += 1;
    } else if (row.registerNo) {
      seenInFile.add(row.registerNo);
    }

    if (row.registerNo && existingSet.has(row.registerNo)) {
      warnings.push('Already registered in this session (will update)');
      summary.existingUpdates += 1;
    }

    const willExclude = row.examStatus === 'DETAINED';
    if (willExclude && issues.length === 0) {
      warnings.push('DETAINED — will be automatically excluded from seating');
      summary.detainedExcluded += 1;
    }

    const valid = issues.length === 0;
    if (valid) summary.valid += 1;
    else summary.errors += 1;

    return { rowIndex: idx + 1, ...row, valid, willExclude, issues, warnings };
  });

  return { session: sessionRows[0], summary, rows: previewRows };
}

export async function commitImport(sessionId, validatedRows, actor) {
  const batchId = crypto.randomUUID();
  return withTransaction(async (client) => {
    const { rows: sessionRows } = await client.query('SELECT id, cycle_id, status FROM exam_sessions WHERE id = $1', [sessionId]);
    if (!sessionRows[0]) throw new AppError(404, 'Exam session not found.');
    if (['LOCKED', 'PUBLISHED'].includes(sessionRows[0].status)) {
      throw new AppError(409, 'Unlock the session before importing new registrations.');
    }

    let imported = 0;
    let excluded = 0;
    const seen = new Set();

    for (const r of validatedRows) {
      if (!r.registerNo || !r.subjectCode || seen.has(r.registerNo)) continue;
      if (!['REGULAR', 'ARREAR', 'DETAINED'].includes(r.examStatus)) continue;
      seen.add(r.registerNo);

      const { rows: subjRows } = await client.query(
        `INSERT INTO subjects (code, short_name, name)
         VALUES ($1, $2, $3)
         ON CONFLICT (code) DO UPDATE SET name = COALESCE(NULLIF(EXCLUDED.name, ''), subjects.name)
         RETURNING id`,
        [r.subjectCode.toUpperCase(), (r.shortName || r.subjectCode).toUpperCase().slice(0, 32), r.subjectName || r.subjectCode]
      );

      const { rows: stRows } = await client.query(
        `INSERT INTO students (register_no, full_name, branch, semester, date_of_birth)
         VALUES ($1, $2, $3, $4, $5)
         ON CONFLICT (register_no) DO UPDATE SET
           full_name = EXCLUDED.full_name,
           branch = EXCLUDED.branch,
           semester = EXCLUDED.semester,
           date_of_birth = COALESCE(EXCLUDED.date_of_birth, students.date_of_birth),
           updated_at = now()
         RETURNING id`,
        [r.registerNo.toUpperCase(), r.fullName, r.branch.toUpperCase(), r.semester || 4, r.dateOfBirth || null]
      );

      const isExcluded = r.examStatus === 'DETAINED';
      if (isExcluded) excluded += 1;

      await client.query(
        `INSERT INTO exam_registrations
           (session_id, student_id, subject_id, exam_status, special_needs, is_excluded, exclusion_reason, import_batch_id)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
         ON CONFLICT (session_id, student_id) DO UPDATE SET
           subject_id = EXCLUDED.subject_id,
           exam_status = EXCLUDED.exam_status,
           special_needs = EXCLUDED.special_needs,
           is_excluded = EXCLUDED.is_excluded,
           exclusion_reason = EXCLUDED.exclusion_reason,
           import_batch_id = EXCLUDED.import_batch_id`,
        [
          sessionId,
          stRows[0].id,
          subjRows[0].id,
          r.examStatus,
          ['NONE', 'SCRIBE', 'MOBILITY'].includes(r.specialNeeds) ? r.specialNeeds : 'NONE',
          isExcluded,
          isExcluded ? 'DETAINED' : null,
          batchId,
        ]
      );
      imported += 1;
    }

    await logAudit(
      {
        actorId: actor.id,
        actorRole: actor.role,
        action: 'STUDENTS_IMPORTED',
        entityType: 'exam_sessions',
        entityId: sessionId,
        metadata: { batchId, imported, excluded },
      },
      client
    );

    return { batchId, imported, excluded };
  });
}

export async function listRegistrations(sessionId, { search = '', status = '', subjectCode = '' }) {
  const conditions = ['er.session_id = $1'];
  const params = [sessionId];

  if (search.trim()) {
    params.push(`%${search.trim().toLowerCase()}%`);
    conditions.push(`(LOWER(s.register_no) LIKE $${params.length} OR LOWER(s.full_name) LIKE $${params.length})`);
  }
  if (status) {
    params.push(status);
    conditions.push(`er.exam_status = $${params.length}`);
  }
  if (subjectCode) {
    params.push(subjectCode);
    conditions.push(`sub.code = $${params.length}`);
  }

  const [{ rows }, { rows: summaryRows }] = await Promise.all([
    query(
      `SELECT er.id, er.exam_status, er.special_needs, er.is_excluded, er.exclusion_reason,
              s.register_no, s.full_name, s.branch, s.semester, s.date_of_birth,
              sub.id AS subject_id, sub.code AS subject_code, sub.short_name, sub.name AS subject_name,
              cg.group_code, cg.name AS group_name, cg.color_hex
       FROM exam_registrations er
       JOIN students s ON s.id = er.student_id
       JOIN subjects sub ON sub.id = er.subject_id
       JOIN exam_sessions es ON es.id = er.session_id
       LEFT JOIN conflict_group_subjects cgs ON cgs.cycle_id = es.cycle_id AND cgs.subject_id = sub.id
       LEFT JOIN conflict_groups cg ON cg.id = cgs.conflict_group_id
       WHERE ${conditions.join(' AND ')}
       ORDER BY s.register_no ASC`,
      params
    ),
    query(
      `SELECT
         COUNT(*)::int AS total,
         COUNT(*) FILTER (WHERE is_excluded = FALSE)::int AS eligible,
         COUNT(*) FILTER (WHERE exam_status = 'DETAINED')::int AS detained,
         COUNT(*) FILTER (WHERE exam_status = 'ARREAR')::int AS arrear,
         COUNT(*) FILTER (WHERE special_needs = 'MOBILITY')::int AS mobility,
         COUNT(*) FILTER (WHERE special_needs = 'SCRIBE')::int AS scribe
       FROM exam_registrations WHERE session_id = $1`,
      [sessionId]
    ),
  ]);

  return { summary: summaryRows[0], rows };
}

// ── Subjects & Conflict Equivalence Groups ──
export async function listSubjectsForCycle(cycleId) {
  const { rows } = await query(
    `SELECT sub.*,
            cg.id AS conflict_group_id, cg.group_code, cg.name AS conflict_group_name, cg.color_hex,
            (SELECT COUNT(*)::int
               FROM exam_registrations er
               JOIN exam_sessions es ON es.id = er.session_id
              WHERE es.cycle_id = $1 AND er.subject_id = sub.id AND er.is_excluded = FALSE) AS student_count
     FROM subjects sub
     LEFT JOIN conflict_group_subjects cgs ON cgs.cycle_id = $1 AND cgs.subject_id = sub.id
     LEFT JOIN conflict_groups cg ON cg.id = cgs.conflict_group_id
     ORDER BY sub.code ASC`,
    [cycleId]
  );
  return rows;
}

export async function listConflictGroups(cycleId) {
  const { rows: groups } = await query(
    `SELECT * FROM conflict_groups WHERE cycle_id = $1 ORDER BY group_code ASC`,
    [cycleId]
  );
  const { rows: mappings } = await query(
    `SELECT cgs.conflict_group_id, sub.id, sub.code, sub.short_name, sub.name
     FROM conflict_group_subjects cgs
     JOIN subjects sub ON sub.id = cgs.subject_id
     WHERE cgs.cycle_id = $1
     ORDER BY sub.code`,
    [cycleId]
  );
  const byGroup = new Map();
  for (const m of mappings) {
    if (!byGroup.has(m.conflict_group_id)) byGroup.set(m.conflict_group_id, []);
    byGroup.get(m.conflict_group_id).push(m);
  }
  return groups.map((g) => ({ ...g, subjects: byGroup.get(g.id) || [] }));
}

export async function createConflictGroup(cycleId, data, actor) {
  const { rows } = await query(
    `INSERT INTO conflict_groups (cycle_id, group_code, name, color_hex)
     VALUES ($1, $2, $3, $4)
     RETURNING *`,
    [cycleId, data.groupCode.trim().toUpperCase(), data.name.trim(), data.colorHex || GROUP_PALETTE[0]]
  );
  await logAudit({
    actorId: actor.id,
    actorRole: actor.role,
    action: 'CONFLICT_GROUP_CREATED',
    entityType: 'conflict_groups',
    entityId: rows[0].id,
    metadata: rows[0],
  });
  return { ...rows[0], subjects: [] };
}

export async function setConflictGroupSubjects(groupId, subjectIds, actor) {
  return withTransaction(async (client) => {
    const { rows: grpRows } = await client.query('SELECT * FROM conflict_groups WHERE id = $1', [groupId]);
    if (!grpRows[0]) throw new AppError(404, 'Conflict group not found.');
    const group = grpRows[0];

    await client.query('DELETE FROM conflict_group_subjects WHERE conflict_group_id = $1', [groupId]);
    for (const sid of subjectIds) {
      await client.query(
        `INSERT INTO conflict_group_subjects (cycle_id, subject_id, conflict_group_id)
         VALUES ($1, $2, $3)
         ON CONFLICT (cycle_id, subject_id) DO UPDATE SET conflict_group_id = EXCLUDED.conflict_group_id`,
        [group.cycle_id, sid, groupId]
      );
    }

    await logAudit(
      {
        actorId: actor.id,
        actorRole: actor.role,
        action: 'CONFLICT_GROUP_SUBJECTS_UPDATED',
        entityType: 'conflict_groups',
        entityId: groupId,
        metadata: { subjectCount: subjectIds.length },
      },
      client
    );
    return { ok: true, groupId, subjectCount: subjectIds.length };
  });
}

export async function deleteConflictGroup(groupId, actor) {
  const { rows } = await query('DELETE FROM conflict_groups WHERE id = $1 RETURNING id, group_code', [groupId]);
  if (!rows[0]) throw new AppError(404, 'Conflict group not found.');
  await logAudit({
    actorId: actor.id,
    actorRole: actor.role,
    action: 'CONFLICT_GROUP_DELETED',
    entityType: 'conflict_groups',
    entityId: groupId,
    metadata: rows[0],
  });
  return { ok: true };
}

export async function generateFuzzySuggestions(cycleId, threshold = 0.38) {
  const { rows: subjects } = await query('SELECT id, code, short_name, name FROM subjects ORDER BY code');
  const pairs = findSimilarPairs(subjects, threshold);

  let inserted = 0;
  for (const p of pairs) {
    const res = await query(
      `INSERT INTO conflict_group_suggestions (cycle_id, subject_a_id, subject_b_id, similarity_score, reason, status)
       VALUES ($1, $2, $3, $4, $5, 'PENDING')
       ON CONFLICT (cycle_id, subject_a_id, subject_b_id) DO NOTHING`,
      [cycleId, p.subjectAId, p.subjectBId, p.score, p.reason]
    );
    inserted += res.rowCount;
  }

  return { scannedSubjects: subjects.length, foundPairs: pairs.length, newlyAdded: inserted };
}

export async function listConflictSuggestions(cycleId) {
  const { rows } = await query(
    `SELECT cgs.*,
            sa.code AS subject_a_code, sa.short_name AS subject_a_short, sa.name AS subject_a_name,
            sb.code AS subject_b_code, sb.short_name AS subject_b_short, sb.name AS subject_b_name
     FROM conflict_group_suggestions cgs
     JOIN subjects sa ON sa.id = cgs.subject_a_id
     JOIN subjects sb ON sb.id = cgs.subject_b_id
     WHERE cgs.cycle_id = $1
     ORDER BY
       CASE WHEN cgs.status = 'PENDING' THEN 0 ELSE 1 END ASC,
       cgs.similarity_score DESC`,
    [cycleId]
  );
  return rows;
}

export async function resolveConflictSuggestion(suggestionId, decision, groupOptions, actor) {
  return withTransaction(async (client) => {
    const { rows } = await client.query(
      `SELECT cgs.*, sa.short_name AS a_short, sb.short_name AS b_short
       FROM conflict_group_suggestions cgs
       JOIN subjects sa ON sa.id = cgs.subject_a_id
       JOIN subjects sb ON sb.id = cgs.subject_b_id
       WHERE cgs.id = $1`,
      [suggestionId]
    );
    const s = rows[0];
    if (!s) throw new AppError(404, 'Suggestion not found.');

    const nextStatus = decision === 'ACCEPT' ? 'ACCEPTED' : 'DISMISSED';
    await client.query(
      `UPDATE conflict_group_suggestions SET status = $1, reviewed_by = $2, reviewed_at = now() WHERE id = $3`,
      [nextStatus, actor.id, suggestionId]
    );

    let groupId = groupOptions?.existingGroupId || null;
    if (decision === 'ACCEPT') {
      if (!groupId) {
        const { rows: existingMap } = await client.query(
          `SELECT conflict_group_id FROM conflict_group_subjects
           WHERE cycle_id = $1 AND subject_id IN ($2, $3) LIMIT 1`,
          [s.cycle_id, s.subject_a_id, s.subject_b_id]
        );
        groupId = existingMap[0]?.conflict_group_id || null;
      }

      if (!groupId) {
        const code = (groupOptions?.groupCode || `GRP-${s.a_short}-${s.b_short}`).toUpperCase().slice(0, 32);
        const name = groupOptions?.name || `${s.a_short} / ${s.b_short} Equivalent Group`;
        const color = groupOptions?.colorHex || GROUP_PALETTE[Math.floor(Math.random() * 0) || 1];
        const { rows: created } = await client.query(
          `INSERT INTO conflict_groups (cycle_id, group_code, name, color_hex)
           VALUES ($1, $2, $3, $4)
           ON CONFLICT (cycle_id, group_code) DO UPDATE SET name = EXCLUDED.name
           RETURNING id`,
          [s.cycle_id, code, name, color]
        );
        groupId = created[0].id;
      }

      for (const sid of [s.subject_a_id, s.subject_b_id]) {
        await client.query(
          `INSERT INTO conflict_group_subjects (cycle_id, subject_id, conflict_group_id)
           VALUES ($1, $2, $3)
           ON CONFLICT (cycle_id, subject_id) DO UPDATE SET conflict_group_id = EXCLUDED.conflict_group_id`,
          [s.cycle_id, sid, groupId]
        );
      }
    }

    await logAudit(
      {
        actorId: actor.id,
        actorRole: actor.role,
        action: `CONFLICT_SUGGESTION_${nextStatus}`,
        entityType: 'conflict_group_suggestions',
        entityId: suggestionId,
        metadata: { groupId },
      },
      client
    );

    return { ok: true, status: nextStatus, groupId };
  });
}
