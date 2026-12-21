CREATE INDEX IF NOT EXISTS idx_assignments_cycle_status
  ON room_audit_assignments(cycle_id, status, deadline_at);

CREATE INDEX IF NOT EXISTS idx_assignments_faculty
  ON room_audit_assignments(faculty_id, status);

CREATE INDEX IF NOT EXISTS idx_blueprint_seats_bp_grid
  ON blueprint_seats(blueprint_id, col_index, row_index, seat_pos);

CREATE INDEX IF NOT EXISTS idx_registrations_session_active
  ON exam_registrations(session_id, is_excluded, subject_id);

CREATE INDEX IF NOT EXISTS idx_students_register_upper
  ON students(UPPER(register_no));

CREATE INDEX IF NOT EXISTS idx_seat_alloc_run_room
  ON seat_allocations(run_id, room_id);

CREATE INDEX IF NOT EXISTS idx_seat_alloc_session_reg
  ON seat_allocations(session_id, registration_id);

CREATE UNIQUE INDEX IF NOT EXISTS uq_one_published_run_per_session
  ON allocation_runs(session_id) WHERE status = 'PUBLISHED';

CREATE INDEX IF NOT EXISTS idx_audit_logs_entity
  ON audit_logs(entity_type, entity_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_audit_logs_created
  ON audit_logs(created_at DESC);
