CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- 1. USERS & DEPARTMENTS
CREATE TABLE IF NOT EXISTS departments (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code        VARCHAR(16) NOT NULL UNIQUE,
  name        VARCHAR(120) NOT NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS users (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email         VARCHAR(180) NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  full_name     VARCHAR(120) NOT NULL,
  role          VARCHAR(16) NOT NULL CHECK (role IN ('ADMIN', 'FACULTY')),
  department_id UUID REFERENCES departments(id) ON DELETE SET NULL,
  phone         VARCHAR(24),
  is_active     BOOLEAN NOT NULL DEFAULT TRUE,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 2. BLOCKS, ROOMS & REUSABLE BLUEPRINTS
CREATE TABLE IF NOT EXISTS blocks (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code        VARCHAR(16) NOT NULL UNIQUE,
  name        VARCHAR(100) NOT NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS rooms (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  block_id            UUID NOT NULL REFERENCES blocks(id) ON DELETE RESTRICT,
  department_id       UUID REFERENCES departments(id) ON DELETE SET NULL,
  room_number         VARCHAR(24) NOT NULL,
  floor               SMALLINT NOT NULL DEFAULT 0,
  is_accessible       BOOLEAN NOT NULL DEFAULT FALSE,
  has_cctv            BOOLEAN NOT NULL DEFAULT FALSE,
  is_active           BOOLEAN NOT NULL DEFAULT TRUE,
  active_blueprint_id UUID,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (block_id, room_number)
);

CREATE TABLE IF NOT EXISTS room_blueprints (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  room_id        UUID NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
  version_number INTEGER NOT NULL,
  num_columns    SMALLINT NOT NULL CHECK (num_columns BETWEEN 1 AND 12),
  rows_per_col   SMALLINT NOT NULL CHECK (rows_per_col BETWEEN 1 AND 25),
  col_row_counts JSONB,
  bench_capacity SMALLINT NOT NULL CHECK (bench_capacity IN (2, 3)),
  total_seats    INTEGER NOT NULL,
  usable_seats   INTEGER NOT NULL,
  created_by     UUID REFERENCES users(id) ON DELETE SET NULL,
  change_note    TEXT,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (room_id, version_number)
);

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'fk_rooms_active_blueprint'
  ) THEN
    ALTER TABLE rooms
      ADD CONSTRAINT fk_rooms_active_blueprint
      FOREIGN KEY (active_blueprint_id) REFERENCES room_blueprints(id) ON DELETE SET NULL;
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS blueprint_seats (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  blueprint_id UUID NOT NULL REFERENCES room_blueprints(id) ON DELETE CASCADE,
  col_index    SMALLINT NOT NULL CHECK (col_index >= 0),
  row_index    SMALLINT NOT NULL CHECK (row_index >= 0),
  seat_pos     SMALLINT NOT NULL CHECK (seat_pos BETWEEN 1 AND 3),
  label        VARCHAR(24) NOT NULL,
  status       VARCHAR(16) NOT NULL DEFAULT 'OK' CHECK (status IN ('OK', 'BROKEN', 'MISSING')),
  UNIQUE (blueprint_id, col_index, row_index, seat_pos)
);

-- 3. DYNAMIC AUDIT CHECKLISTS
CREATE TABLE IF NOT EXISTS audit_checklist_items (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  item_key      VARCHAR(48) NOT NULL UNIQUE,
  label         VARCHAR(140) NOT NULL,
  category      VARCHAR(48) NOT NULL DEFAULT 'GENERAL',
  input_type    VARCHAR(16) NOT NULL DEFAULT 'BOOLEAN' CHECK (input_type IN ('BOOLEAN', 'TEXT')),
  is_required   BOOLEAN NOT NULL DEFAULT TRUE,
  display_order SMALLINT NOT NULL DEFAULT 0,
  maps_to_flag  VARCHAR(32) CHECK (maps_to_flag IN ('has_cctv', 'is_accessible') OR maps_to_flag IS NULL),
  is_active     BOOLEAN NOT NULL DEFAULT TRUE,
  created_by    UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 4. EXAM CYCLES, SESSIONS & FACULTY VERIFICATION
CREATE TABLE IF NOT EXISTS exam_cycles (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name        VARCHAR(120) NOT NULL,
  academic_yr VARCHAR(24) NOT NULL,
  status      VARCHAR(24) NOT NULL DEFAULT 'DRAFT'
              CHECK (status IN ('DRAFT', 'AUDITING', 'READY', 'ACTIVE', 'ARCHIVED')),
  created_by  UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS exam_sessions (
  id                       UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  cycle_id                 UUID NOT NULL REFERENCES exam_cycles(id) ON DELETE CASCADE,
  name                     VARCHAR(120) NOT NULL,
  exam_date                DATE NOT NULL,
  slot                     VARCHAR(16) NOT NULL CHECK (slot IN ('MORNING', 'AFTERNOON')),
  reporting_time           TIME NOT NULL,
  start_time               TIME NOT NULL,
  end_time                 TIME NOT NULL,
  lookup_verification_mode VARCHAR(20) NOT NULL DEFAULT 'SESSION_CODE'
                           CHECK (lookup_verification_mode IN ('SESSION_CODE', 'DOB')),
  access_code_hash         TEXT,
  status                   VARCHAR(24) NOT NULL DEFAULT 'DRAFT'
                           CHECK (status IN ('DRAFT', 'ALLOCATED', 'LOCKED', 'PUBLISHED')),
  active_snapshot_id       UUID,
  created_at               TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at               TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (cycle_id, exam_date, slot)
);

CREATE TABLE IF NOT EXISTS room_audit_assignments (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  cycle_id         UUID NOT NULL REFERENCES exam_cycles(id) ON DELETE CASCADE,
  room_id          UUID NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
  faculty_id       UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  deadline_at      TIMESTAMPTZ NOT NULL,
  status           VARCHAR(20) NOT NULL DEFAULT 'PENDING'
                   CHECK (status IN ('PENDING', 'IN_PROGRESS', 'SUBMITTED')),
  last_reminded_at TIMESTAMPTZ,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (cycle_id, room_id)
);

CREATE TABLE IF NOT EXISTS room_audits (
  id                   UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  assignment_id        UUID NOT NULL UNIQUE REFERENCES room_audit_assignments(id) ON DELETE CASCADE,
  blueprint_id         UUID NOT NULL REFERENCES room_blueprints(id) ON DELETE RESTRICT,
  confirmed_no_changes BOOLEAN NOT NULL DEFAULT FALSE,
  has_critical_issue   BOOLEAN NOT NULL DEFAULT FALSE,
  notes                TEXT,
  submitted_by         UUID REFERENCES users(id) ON DELETE SET NULL,
  submitted_at         TIMESTAMPTZ,
  updated_at           TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS room_audit_responses (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  room_audit_id     UUID NOT NULL REFERENCES room_audits(id) ON DELETE CASCADE,
  checklist_item_id UUID NOT NULL REFERENCES audit_checklist_items(id) ON DELETE RESTRICT,
  value_bool        BOOLEAN,
  value_text        TEXT,
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (room_audit_id, checklist_item_id)
);

CREATE TABLE IF NOT EXISTS session_rooms (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id   UUID NOT NULL REFERENCES exam_sessions(id) ON DELETE CASCADE,
  room_id      UUID NOT NULL REFERENCES rooms(id) ON DELETE RESTRICT,
  blueprint_id UUID NOT NULL REFERENCES room_blueprints(id) ON DELETE RESTRICT,
  is_overflow  BOOLEAN NOT NULL DEFAULT FALSE,
  require_cctv BOOLEAN NOT NULL DEFAULT FALSE,
  room_status  VARCHAR(20) NOT NULL DEFAULT 'AVAILABLE'
               CHECK (room_status IN ('AVAILABLE', 'OUT_OF_ORDER')),
  UNIQUE (session_id, room_id)
);
