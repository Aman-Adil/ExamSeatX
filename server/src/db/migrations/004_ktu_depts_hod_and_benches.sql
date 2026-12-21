-- 004: KTU B.Tech departments, HOD role, and HOD ownership on departments

-- Allow 'HOD' role alongside 'ADMIN' (Exam Cell Office) and 'FACULTY' (Teacher)
ALTER TABLE users DROP CONSTRAINT IF EXISTS users_role_check;
ALTER TABLE users ADD CONSTRAINT users_role_check CHECK (role IN ('ADMIN', 'HOD', 'FACULTY'));

-- Track assigned HOD for each department
ALTER TABLE departments
  ADD COLUMN IF NOT EXISTS hod_user_id UUID REFERENCES users(id) ON DELETE SET NULL;

-- Helpful index for HOD room/teacher scoping
CREATE INDEX IF NOT EXISTS idx_departments_hod ON departments(hod_user_id);
CREATE INDEX IF NOT EXISTS idx_rooms_department ON rooms(department_id);
CREATE INDEX IF NOT EXISTS idx_users_dept_role ON users(department_id, role);
