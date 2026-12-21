import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { pool, withTransaction } from '../../config/db.js';
import { hashSecret } from '../../utils/crypto.js';

const __filename = fileURLToPath(import.meta.url);

const FIRST_NAMES = [
  'Aarav', 'Aditi', 'Akshay', 'Amal', 'Ananya', 'Arjun', 'Aswin', 'Devika',
  'Diya', 'Gokul', 'Harsha', 'Isha', 'Jithin', 'Karthik', 'Keerthana', 'Kiran',
  'Lakshmi', 'Malavika', 'Manu', 'Meera', 'Nandana', 'Nikhil', 'Parvathy', 'Pranav',
  'Rahul', 'Reshma', 'Riya', 'Rohan', 'Sandra', 'Sarath', 'Shreya', 'Sneha',
  'Sooraj', 'Sreelakshmi', 'Stebin', 'Vaishnav', 'Varun', 'Vishnu', 'Albin', 'Beena',
];

const LAST_NAMES = [
  'Nair', 'Menon', 'Thomas', 'Joseph', 'Varghese', 'Mathew', 'Kurian', 'Pillai',
  'Raj', 'Kumar', 'George', 'Jacob', 'Das', 'Prasad', 'Suresh', 'Mohan',
  'Antony', 'Babu', 'Chandran', 'Varma',
];

// KTU B.Tech Departments at VJCET
const DEPARTMENTS = [
  { code: 'IT',  name: 'Information Technology',             hod: { name: 'Ms. Jesline (IT HOD)',    email: 'jesline.it@vjcet.ac.in',  phone: '+91-9447001001' } },
  { code: 'CSE', name: 'Computer Science & Engineering',     hod: { name: 'Dr. Jacob Thomas',        email: 'jacob.cse@vjcet.ac.in',   phone: '+91-9447001002' } },
  { code: 'ECE', name: 'Electronics & Communication',        hod: { name: 'Prof. Maya Nair',         email: 'maya.ece@vjcet.ac.in',    phone: '+91-9447001003' } },
  { code: 'ME',  name: 'Mechanical Engineering',             hod: { name: 'Prof. Rajesh Kumar',      email: 'rajesh.me@vjcet.ac.in',   phone: '+91-9447001004' } },
  { code: 'EEE', name: 'Electrical & Electronics',           hod: { name: 'Prof. Mini George',       email: 'mini.eee@vjcet.ac.in',    phone: '+91-9447001005' } },
  { code: 'CE',  name: 'Civil Engineering',                  hod: { name: 'Prof. Thomas Mathew',     email: 'thomas.ce@vjcet.ac.in',   phone: '+91-9447001006' } },
];

const TEACHERS = [
  { dept: 'IT',  name: 'Ms. Anitha Nair',    email: 'anitha.it@vjcet.ac.in',   phone: '+91-9447002001' },
  { dept: 'IT',  name: 'Ms. Neethu Jose',    email: 'neethu.it@vjcet.ac.in',   phone: '+91-9447002002' },
  { dept: 'CSE', name: 'Mr. Arun Varghese',  email: 'arun.cse@vjcet.ac.in',    phone: '+91-9447002003' },
  { dept: 'CSE', name: 'Ms. Divya Menon',    email: 'divya.cse@vjcet.ac.in',   phone: '+91-9447002004' },
  { dept: 'ECE', name: 'Mr. Rakesh Menon',   email: 'rakesh.ece@vjcet.ac.in',  phone: '+91-9447002005' },
  { dept: 'ME',  name: 'Ms. Deepa Thomas',   email: 'deepa.me@vjcet.ac.in',    phone: '+91-9447002006' },
  { dept: 'EEE', name: 'Mr. Sanjay Kurian',  email: 'sanjay.eee@vjcet.ac.in',  phone: '+91-9447002007' },
  { dept: 'CE',  name: 'Ms. Merin Jacob',    email: 'merin.ce@vjcet.ac.in',    phone: '+91-9447002008' },
];

// ALL rooms use 2-seater exam benches (one student on each end)
const ROOM_DEFS = [
  { block: 'AB', dept: 'IT',  number: 'IT-101', floor: 0, accessible: true,  cctv: true,  cols: 3, rows: 5, cap: 2, broken: ['0-3-1'], missing: [] },
  { block: 'AB', dept: 'IT',  number: 'IT-102', floor: 0, accessible: true,  cctv: true,  cols: 3, rows: 5, cap: 2, broken: [], missing: [] },
  { block: 'AB', dept: 'CSE', number: 'CS-201', floor: 1, accessible: false, cctv: true,  cols: 3, rows: 5, cap: 2, broken: ['2-4-2'], missing: [] },
  { block: 'AB', dept: 'CSE', number: 'CS-202', floor: 1, accessible: false, cctv: true,  cols: 3, rows: 5, cap: 2, broken: [], missing: [] },
  { block: 'MB', dept: 'ECE', number: 'EC-101', floor: 0, accessible: true,  cctv: true,  cols: 3, rows: 5, cap: 2, broken: [], missing: ['1-4-2'] },
  { block: 'MB', dept: 'ME',  number: 'ME-201', floor: 1, accessible: false, cctv: false, cols: 3, rows: 5, cap: 2, broken: ['0-2-1'], missing: [] },
  { block: 'PG', dept: 'EEE', number: 'EE-101', floor: 0, accessible: true,  cctv: true,  cols: 3, rows: 5, cap: 2, broken: [], missing: [] },
  { block: 'PG', dept: 'CE',  number: 'CE-201', floor: 1, accessible: false, cctv: true,  cols: 3, rows: 5, cap: 2, broken: [], missing: [] },
];

const CHECKLIST_ITEMS = [
  { key: 'cctv_working',      label: 'CCTV Working',  category: 'SECURITY', type: 'BOOLEAN', required: true, order: 1, mapsTo: 'has_cctv' },
  { key: 'lighting_adequate', label: 'Good Lighting', category: 'INFRA',    type: 'BOOLEAN', required: true, order: 2, mapsTo: null },
];

// 6 KTU subjects (incl. overlapping DSD / LSD pair)
const SUBJECTS = [
  { code: 'ITT201', shortName: 'DS',     name: 'Data Structures (IT)',        branch: 'IT',  count: 40 },
  { code: 'CST203', shortName: 'DSD',    name: 'Digital System Design',       branch: 'CSE', count: 40 },
  { code: 'ECT201', shortName: 'LSD',    name: 'Logic System Design',         branch: 'ECE', count: 35 },
  { code: 'MET205', shortName: 'THERMO', name: 'Engineering Thermodynamics',  branch: 'ME',  count: 35 },
  { code: 'EET203', shortName: 'CT',     name: 'Circuit Theory',              branch: 'EEE', count: 25 },
  { code: 'CET201', shortName: 'MOS',    name: 'Mechanics of Solids',         branch: 'CE',  count: 25 },
];

export async function runSeed() {
  console.log('[seed] Seeding VJCET KTU departments, HODs, 2-seater rooms & students...');

  const officeHash = await hashSecret('Admin@123');
  const hodHash = await hashSecret('Hod@123');
  const facultyHash = await hashSecret('Faculty@123');
  const sessionCodeHash = await hashSecret('VJC2026');

  await withTransaction(async (client) => {
    // 1. Departments
    const deptIds = {};
    for (const d of DEPARTMENTS) {
      const { rows } = await client.query(
        `INSERT INTO departments (code, name)
         VALUES ($1, $2)
         ON CONFLICT (code) DO UPDATE SET name = EXCLUDED.name
         RETURNING id`,
        [d.code, d.name]
      );
      deptIds[d.code] = rows[0].id;
    }

    // 2. Blocks
    const blockIds = {};
    for (const [code, name] of [
      ['AB', 'Academic Block'],
      ['MB', 'Main Block'],
      ['PG', 'PG Block'],
    ]) {
      const { rows } = await client.query(
        `INSERT INTO blocks (code, name)
         VALUES ($1, $2)
         ON CONFLICT (code) DO UPDATE SET name = EXCLUDED.name
         RETURNING id`,
        [code, name]
      );
      blockIds[code] = rows[0].id;
    }

    // 3. Exam Cell Office Admin
    const adminRes = await client.query(
      `INSERT INTO users (email, password_hash, full_name, role, phone)
       VALUES ('admin@vjcet.ac.in', $1, 'Exam Cell Office', 'ADMIN', '+91-9447000100')
       ON CONFLICT (email) DO UPDATE SET full_name = EXCLUDED.full_name, password_hash = EXCLUDED.password_hash
       RETURNING id`,
      [officeHash]
    );
    const adminId = adminRes.rows[0].id;

    // 4. HODs & link each department's hod_user_id
    const hodIds = {};
    for (const d of DEPARTMENTS) {
      const { rows } = await client.query(
        `INSERT INTO users (email, password_hash, full_name, role, department_id, phone)
         VALUES ($1, $2, $3, 'HOD', $4, $5)
         ON CONFLICT (email) DO UPDATE SET
           full_name = EXCLUDED.full_name,
           role = 'HOD',
           department_id = EXCLUDED.department_id,
           password_hash = EXCLUDED.password_hash
         RETURNING id`,
        [d.hod.email, hodHash, d.hod.name, deptIds[d.code], d.hod.phone]
      );
      hodIds[d.code] = rows[0].id;
      await client.query('UPDATE departments SET hod_user_id = $1 WHERE id = $2', [rows[0].id, deptIds[d.code]]);
    }

    // 5. Department Teachers (FACULTY)
    const teachersByDept = {};
    for (const t of TEACHERS) {
      const { rows } = await client.query(
        `INSERT INTO users (email, password_hash, full_name, role, department_id, phone)
         VALUES ($1, $2, $3, 'FACULTY', $4, $5)
         ON CONFLICT (email) DO UPDATE SET
           full_name = EXCLUDED.full_name,
           role = 'FACULTY',
           department_id = EXCLUDED.department_id,
           password_hash = EXCLUDED.password_hash
         RETURNING id`,
        [t.email, facultyHash, t.name, deptIds[t.dept], t.phone]
      );
      if (!teachersByDept[t.dept]) teachersByDept[t.dept] = [];
      teachersByDept[t.dept].push(rows[0].id);
    }

    // 6. Simple Dynamic Checklist Items
    const checklistIds = {};
    for (const item of CHECKLIST_ITEMS) {
      const { rows } = await client.query(
        `INSERT INTO audit_checklist_items
           (item_key, label, category, input_type, is_required, display_order, maps_to_flag, created_by)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
         ON CONFLICT (item_key) DO UPDATE SET
           label = EXCLUDED.label,
           display_order = EXCLUDED.display_order
         RETURNING id`,
        [item.key, item.label, item.category, item.type, item.required, item.order, item.mapsTo, adminId]
      );
      checklistIds[item.key] = rows[0].id;
    }

    // 7. 2-Seater Rooms & Blueprints
    const roomMap = {};
    for (const def of ROOM_DEFS) {
      const { rows: roomRows } = await client.query(
        `INSERT INTO rooms (block_id, department_id, room_number, floor, is_accessible, has_cctv)
         VALUES ($1, $2, $3, $4, $5, $6)
         ON CONFLICT (block_id, room_number) DO UPDATE SET
           department_id = EXCLUDED.department_id,
           floor = EXCLUDED.floor,
           is_accessible = EXCLUDED.is_accessible,
           has_cctv = EXCLUDED.has_cctv
         RETURNING id, active_blueprint_id`,
        [blockIds[def.block], deptIds[def.dept], def.number, def.floor, def.accessible, def.cctv]
      );
      const roomId = roomRows[0].id;
      let blueprintId = roomRows[0].active_blueprint_id;

      if (!blueprintId) {
        const brokenSet = new Set(def.broken);
        const missingSet = new Set(def.missing);
        const totalSeats = def.cols * def.rows * def.cap;
        const usableSeats = totalSeats - brokenSet.size - missingSet.size;

        const { rows: bpRows } = await client.query(
          `INSERT INTO room_blueprints
             (room_id, version_number, num_columns, rows_per_col, bench_capacity, total_seats, usable_seats, created_by, change_note)
           VALUES ($1, 1, $2, $3, $4, $5, $6, $7, '2-seater exam bench layout')
           RETURNING id`,
          [roomId, def.cols, def.rows, def.cap, totalSeats, usableSeats, adminId]
        );
        blueprintId = bpRows[0].id;

        const cArr = [], rArr = [], pArr = [], lArr = [], sArr = [];
        for (let c = 0; c < def.cols; c++) {
          for (let r = 0; r < def.rows; r++) {
            for (let p = 1; p <= def.cap; p++) {
              const key = `${c}-${r}-${p}`;
              cArr.push(c);
              rArr.push(r);
              pArr.push(p);
              lArr.push(`C${c + 1}-R${r + 1}-S${p}`);
              sArr.push(brokenSet.has(key) ? 'BROKEN' : missingSet.has(key) ? 'MISSING' : 'OK');
            }
          }
        }
        await client.query(
          `INSERT INTO blueprint_seats (blueprint_id, col_index, row_index, seat_pos, label, status)
           SELECT $1, u.c, u.r, u.p, u.lbl, u.st
           FROM UNNEST($2::smallint[], $3::smallint[], $4::smallint[], $5::text[], $6::text[])
             AS u(c, r, p, lbl, st)`,
          [blueprintId, cArr, rArr, pArr, lArr, sArr]
        );
        await client.query('UPDATE rooms SET active_blueprint_id = $1 WHERE id = $2', [blueprintId, roomId]);
      }

      const bpMeta = (await client.query('SELECT usable_seats FROM room_blueprints WHERE id = $1', [blueprintId])).rows[0];
      roomMap[def.number] = { id: roomId, blueprintId, dept: def.dept, usableSeats: bpMeta.usable_seats, cctv: def.cctv, accessible: def.accessible };
    }

    // 8. Exam Cycle & Session
    const existingCycle = await client.query(`SELECT id FROM exam_cycles WHERE name = $1`, ['KTU S4/S6 Exam Dec 2026']);
    const cycleId = existingCycle.rows[0]?.id || (
      await client.query(
        `INSERT INTO exam_cycles (name, academic_yr, status, created_by)
         VALUES ('KTU S4/S6 Exam Dec 2026', '2026-27', 'AUDITING', $1) RETURNING id`,
        [adminId]
      )
    ).rows[0].id;

    const sessionId = (
      await client.query(
        `INSERT INTO exam_sessions
           (cycle_id, name, exam_date, slot, reporting_time, start_time, end_time, lookup_verification_mode, access_code_hash, status)
         VALUES ($1, 'Day 1 — Morning Session', '2026-12-28', 'MORNING', '09:00', '09:30', '12:30', 'SESSION_CODE', $2, 'DRAFT')
         ON CONFLICT (cycle_id, exam_date, slot) DO UPDATE SET access_code_hash = EXCLUDED.access_code_hash
         RETURNING id`,
        [cycleId, sessionCodeHash]
      )
    ).rows[0].id;

    for (const def of ROOM_DEFS) {
      const r = roomMap[def.number];
      await client.query(
        `INSERT INTO session_rooms (session_id, room_id, blueprint_id, is_overflow, require_cctv)
         VALUES ($1, $2, $3, $4, $5)
         ON CONFLICT (session_id, room_id) DO NOTHING`,
        [sessionId, r.id, r.blueprintId, def.number === 'CE-201', def.cctv]
      );
    }

    // 9. Room Audit Assignments (allocated by Dept HODs to their dept teachers)
    const now = Date.now();
    const hour = 3600 * 1000;
    const assignments = [
      { room: 'IT-101', faculty: teachersByDept.IT[0], status: 'SUBMITTED', offset: 48 },
      { room: 'IT-102', faculty: teachersByDept.IT[1], status: 'PENDING',   offset: 24 },
      { room: 'CS-201', faculty: teachersByDept.CSE[0], status: 'SUBMITTED', offset: 48 },
      { room: 'CS-202', faculty: teachersByDept.CSE[1], status: 'PENDING',   offset: -4 },
      { room: 'EC-101', faculty: teachersByDept.ECE[0], status: 'SUBMITTED', offset: 48 },
      { room: 'ME-201', faculty: teachersByDept.ME[0],  status: 'PENDING',   offset: 36 },
      { room: 'EE-101', faculty: teachersByDept.EEE[0], status: 'SUBMITTED', offset: 48 },
      { room: 'CE-201', faculty: teachersByDept.CE[0],  status: 'PENDING',   offset: 48 },
    ];

    for (const a of assignments) {
      const r = roomMap[a.room];
      const { rows: asgnRows } = await client.query(
        `INSERT INTO room_audit_assignments (cycle_id, room_id, faculty_id, deadline_at, status)
         VALUES ($1, $2, $3, $4, $5)
         ON CONFLICT (cycle_id, room_id) DO UPDATE SET faculty_id = EXCLUDED.faculty_id
         RETURNING id`,
        [cycleId, r.id, a.faculty, new Date(now + a.offset * hour).toISOString(), a.status]
      );
      if (a.status === 'SUBMITTED') {
        await client.query(
          `INSERT INTO room_audits (assignment_id, blueprint_id, confirmed_no_changes, has_critical_issue, notes, submitted_by, submitted_at)
           VALUES ($1, $2, true, false, 'All benches verified.', $3, now())
           ON CONFLICT (assignment_id) DO NOTHING`,
          [asgnRows[0].id, r.blueprintId, a.faculty]
        );
      }
    }

    // 10. Subjects & Conflict Equivalence Group (DSD + LSD)
    const subjectIds = {};
    for (const s of SUBJECTS) {
      const { rows } = await client.query(
        `INSERT INTO subjects (code, short_name, name)
         VALUES ($1, $2, $3)
         ON CONFLICT (code) DO UPDATE SET short_name = EXCLUDED.short_name, name = EXCLUDED.name
         RETURNING id`,
        [s.code, s.shortName, s.name]
      );
      subjectIds[s.code] = rows[0].id;
    }

    const grpRes = await client.query(
      `INSERT INTO conflict_groups (cycle_id, group_code, name, color_hex)
       VALUES ($1, 'GRP-LOGIC', 'DSD / LSD', '#E11D48')
       ON CONFLICT (cycle_id, group_code) DO UPDATE SET name = EXCLUDED.name
       RETURNING id`,
      [cycleId]
    );
    for (const code of ['CST203', 'ECT201']) {
      await client.query(
        `INSERT INTO conflict_group_subjects (cycle_id, subject_id, conflict_group_id)
         VALUES ($1, $2, $3)
         ON CONFLICT (cycle_id, subject_id) DO UPDATE SET conflict_group_id = EXCLUDED.conflict_group_id`,
        [cycleId, subjectIds[code], grpRes.rows[0].id]
      );
    }

    // 11. Seed 200 Dummy Students across all 6 KTU branches
    let total = 0;
    let detained = 0;
    let arrear = 0;
    let mobility = 0;
    for (const subj of SUBJECTS) {
      for (let i = 1; i <= subj.count; i++) {
        total += 1;
        const regNo = `VJC23${subj.branch}${String(i).padStart(3, '0')}`;
        const fullName = `${FIRST_NAMES[(total * 7) % FIRST_NAMES.length]} ${LAST_NAMES[(total * 5) % LAST_NAMES.length]}`;
        const dob = `${2004 + (total % 2)}-${String(((total * 3) % 12) + 1).padStart(2, '0')}-${String(((total * 5) % 27) + 1).padStart(2, '0')}`;

        let examStatus = 'REGULAR';
        if (total % 35 === 0 && detained < 5) { examStatus = 'DETAINED'; detained += 1; }
        else if (total % 16 === 0 && arrear < 10) { examStatus = 'ARREAR'; arrear += 1; }

        let specialNeeds = 'NONE';
        if (examStatus !== 'DETAINED' && (total === 5 || total === 52 || total === 110 || total === 160)) {
          specialNeeds = 'MOBILITY';
          mobility += 1;
        }

        const { rows: stRows } = await client.query(
          `INSERT INTO students (register_no, full_name, branch, semester, date_of_birth)
           VALUES ($1, $2, $3, $4, $5)
           ON CONFLICT (register_no) DO UPDATE SET full_name = EXCLUDED.full_name
           RETURNING id`,
          [regNo, fullName, subj.branch, examStatus === 'ARREAR' ? 4 : 6, dob]
        );
        await client.query(
          `INSERT INTO exam_registrations
             (session_id, student_id, subject_id, exam_status, special_needs, is_excluded, exclusion_reason)
           VALUES ($1, $2, $3, $4, $5, $6, $7)
           ON CONFLICT (session_id, student_id) DO NOTHING`,
          [sessionId, stRows[0].id, subjectIds[subj.code], examStatus, specialNeeds, examStatus === 'DETAINED', examStatus === 'DETAINED' ? 'DETAINED' : null]
        );
      }
    }

    console.log('[seed] Done:');
    console.log('  KTU Depts: IT (Ms. Jesline), CSE, ECE, ME, EEE, CE');
    console.log('  Rooms: 8 (all 2-seater exam benches)');
    console.log(`  Students: ${total} (${total - detained} eligible, ${detained} DETAINED, ${arrear} ARREAR, ${mobility} MOBILITY)`);
    console.log('  Office Login: admin@vjcet.ac.in / Admin@123');
    console.log('  IT HOD Login: jesline.it@vjcet.ac.in / Hod@123');
    console.log('  IT Teacher:   anitha.it@vjcet.ac.in / Faculty@123');
  });
}

if (process.argv[1] && path.resolve(process.argv[1]) === __filename) {
  runSeed()
    .then(() => pool.end())
    .catch((err) => {
      console.error('[seed] Failed:', err);
      process.exit(1);
    });
}
