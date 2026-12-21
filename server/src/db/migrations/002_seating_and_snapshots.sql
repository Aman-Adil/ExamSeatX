-- 5. SUBJECTS, CONFLICT EQUIVALENCE GROUPS & STUDENTS
CREATE TABLE IF NOT EXISTS subjects (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code       VARCHAR(32) NOT NULL UNIQUE,
  short_name VARCHAR(32) NOT NULL,
  name       VARCHAR(160) NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS conflict_groups (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  cycle_id   UUID NOT NULL REFERENCES exam_cycles(id) ON DELETE CASCADE,
  group_code VARCHAR(32) NOT NULL,
  name       VARCHAR(120) NOT NULL,
  color_hex  CHAR(7) NOT NULL DEFAULT '#4F46E5',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (cycle_id, group_code)
);

CREATE TABLE IF NOT EXISTS conflict_group_subjects (
  cycle_id          UUID NOT NULL REFERENCES exam_cycles(id) ON DELETE CASCADE,
  subject_id        UUID NOT NULL REFERENCES subjects(id) ON DELETE CASCADE,
  conflict_group_id UUID NOT NULL REFERENCES conflict_groups(id) ON DELETE CASCADE,
  PRIMARY KEY (cycle_id, subject_id)
);

CREATE TABLE IF NOT EXISTS conflict_group_suggestions (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  cycle_id         UUID NOT NULL REFERENCES exam_cycles(id) ON DELETE CASCADE,
  subject_a_id     UUID NOT NULL REFERENCES subjects(id) ON DELETE CASCADE,
  subject_b_id     UUID NOT NULL REFERENCES subjects(id) ON DELETE CASCADE,
  similarity_score NUMERIC(5,4) NOT NULL,
  reason           VARCHAR(120) NOT NULL,
  status           VARCHAR(16) NOT NULL DEFAULT 'PENDING'
                   CHECK (status IN ('PENDING', 'ACCEPTED', 'DISMISSED')),
  reviewed_by      UUID REFERENCES users(id) ON DELETE SET NULL,
  reviewed_at      TIMESTAMPTZ,
  CHECK (subject_a_id < subject_b_id),
  UNIQUE (cycle_id, subject_a_id, subject_b_id)
);

CREATE TABLE IF NOT EXISTS students (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  register_no   VARCHAR(32) NOT NULL UNIQUE,
  full_name     VARCHAR(140) NOT NULL,
  branch        VARCHAR(24) NOT NULL,
  semester      SMALLINT NOT NULL,
  date_of_birth DATE,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS exam_registrations (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id       UUID NOT NULL REFERENCES exam_sessions(id) ON DELETE CASCADE,
  student_id       UUID NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  subject_id       UUID NOT NULL REFERENCES subjects(id) ON DELETE RESTRICT,
  exam_status      VARCHAR(16) NOT NULL CHECK (exam_status IN ('REGULAR', 'ARREAR', 'DETAINED')),
  special_needs    VARCHAR(16) NOT NULL DEFAULT 'NONE' CHECK (special_needs IN ('NONE', 'SCRIBE', 'MOBILITY')),
  is_excluded      BOOLEAN NOT NULL DEFAULT FALSE,
  exclusion_reason VARCHAR(80),
  import_batch_id  UUID,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (session_id, student_id)
);

-- 6. ALLOCATION RUNS, SEAT ASSIGNMENTS & DISRUPTIONS
CREATE TABLE IF NOT EXISTS allocation_runs (
  id                   UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id           UUID NOT NULL REFERENCES exam_sessions(id) ON DELETE CASCADE,
  parent_run_id        UUID REFERENCES allocation_runs(id) ON DELETE SET NULL,
  is_disruption_run    BOOLEAN NOT NULL DEFAULT FALSE,
  algorithm_version    VARCHAR(24) NOT NULL DEFAULT 'v1.0',
  adjacency_mode       VARCHAR(20) NOT NULL DEFAULT 'HORIZONTAL_ONLY'
                       CHECK (adjacency_mode IN ('HORIZONTAL_ONLY', 'CROSS', 'EIGHT_NEIGHBOR')),
  config               JSONB NOT NULL DEFAULT '{}'::jsonb,
  seed_key             VARCHAR(64) NOT NULL,
  status               VARCHAR(20) NOT NULL DEFAULT 'DRAFT'
                       CHECK (status IN ('DRAFT', 'PUBLISHED', 'ARCHIVED')),
  total_candidates     INTEGER NOT NULL DEFAULT 0,
  assigned_candidates  INTEGER NOT NULL DEFAULT 0,
  usable_seats         INTEGER NOT NULL DEFAULT 0,
  utilization_pct      NUMERIC(5,2) NOT NULL DEFAULT 0,
  hard_violations      INTEGER NOT NULL DEFAULT 0,
  soft_score           NUMERIC(8,2) NOT NULL DEFAULT 0,
  diagonal_conflicts   INTEGER NOT NULL DEFAULT 0,
  front_back_conflicts INTEGER NOT NULL DEFAULT 0,
  cctv_coverage_pct    NUMERIC(5,2) NOT NULL DEFAULT 0,
  accessibility_pct    NUMERIC(5,2) NOT NULL DEFAULT 0,
  scorecard_details    JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_by           UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at           TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS seat_allocations (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  run_id              UUID NOT NULL REFERENCES allocation_runs(id) ON DELETE CASCADE,
  session_id          UUID NOT NULL REFERENCES exam_sessions(id) ON DELETE CASCADE,
  room_id             UUID NOT NULL REFERENCES rooms(id) ON DELETE RESTRICT,
  blueprint_seat_id   UUID NOT NULL REFERENCES blueprint_seats(id) ON DELETE RESTRICT,
  registration_id     UUID NOT NULL REFERENCES exam_registrations(id) ON DELETE CASCADE,
  conflict_group_id   UUID REFERENCES conflict_groups(id) ON DELETE SET NULL,
  effective_group_key VARCHAR(48) NOT NULL,
  is_pinned           BOOLEAN NOT NULL DEFAULT FALSE,
  moved_from_seat_id  UUID REFERENCES blueprint_seats(id) ON DELETE SET NULL,
  UNIQUE (run_id, blueprint_seat_id),
  UNIQUE (run_id, registration_id)
);

CREATE TABLE IF NOT EXISTS disruption_events (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id        UUID NOT NULL REFERENCES exam_sessions(id) ON DELETE CASCADE,
  source_run_id     UUID NOT NULL REFERENCES allocation_runs(id) ON DELETE RESTRICT,
  result_run_id     UUID REFERENCES allocation_runs(id) ON DELETE SET NULL,
  disruption_type   VARCHAR(24) NOT NULL CHECK (disruption_type IN ('SEATS_BROKEN', 'ROOM_OUT_OF_ORDER')),
  target_room_id    UUID NOT NULL REFERENCES rooms(id) ON DELETE RESTRICT,
  affected_seat_ids UUID[] NOT NULL DEFAULT '{}',
  reason            TEXT NOT NULL,
  reassigned_count  INTEGER NOT NULL DEFAULT 0,
  created_by        UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 7. VERSIONED SNAPSHOTS & APPEND-ONLY AUDIT LOG
CREATE TABLE IF NOT EXISTS session_snapshots (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id        UUID NOT NULL REFERENCES exam_sessions(id) ON DELETE CASCADE,
  version_number    INTEGER NOT NULL,
  allocation_run_id UUID NOT NULL REFERENCES allocation_runs(id) ON DELETE RESTRICT,
  snapshot_payload  JSONB NOT NULL,
  label             VARCHAR(120),
  lock_reason       TEXT,
  locked_by         UUID REFERENCES users(id) ON DELETE SET NULL,
  locked_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (session_id, version_number)
);

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'fk_sessions_active_snapshot'
  ) THEN
    ALTER TABLE exam_sessions
      ADD CONSTRAINT fk_sessions_active_snapshot
      FOREIGN KEY (active_snapshot_id) REFERENCES session_snapshots(id) ON DELETE SET NULL;
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS audit_logs (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_id    UUID REFERENCES users(id) ON DELETE SET NULL,
  actor_role  VARCHAR(16),
  action      VARCHAR(64) NOT NULL,
  entity_type VARCHAR(48) NOT NULL,
  entity_id   UUID,
  reason_note TEXT,
  metadata    JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
