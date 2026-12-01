// Initial schema (SQLite dialect). MySQL 8 equivalent: database/schema.mysql.sql
export default `-- Abbas Public School — initial schema (SQLite dialect).
-- A MySQL 8 equivalent lives in database/schema.mysql.sql.
PRAGMA foreign_keys = ON;

CREATE TABLE academic_sessions (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  name          TEXT    NOT NULL UNIQUE,              -- e.g. 2026-2027
  start_date    TEXT    NOT NULL,
  end_date      TEXT    NOT NULL,
  is_current    INTEGER NOT NULL DEFAULT 0 CHECK (is_current IN (0,1)),
  created_at    TEXT    NOT NULL DEFAULT (datetime('now')),
  CHECK (end_date > start_date)
);
CREATE UNIQUE INDEX ux_sessions_one_current ON academic_sessions(is_current) WHERE is_current = 1;

CREATE TABLE users (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  role           TEXT    NOT NULL CHECK (role IN ('admin','teacher','student','parent')),
  username       TEXT    NOT NULL UNIQUE COLLATE NOCASE,
  email          TEXT    UNIQUE COLLATE NOCASE,
  password_hash  TEXT    NOT NULL,
  full_name      TEXT    NOT NULL,
  phone          TEXT,
  is_active      INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0,1)),
  last_login_at  TEXT,
  created_at     TEXT    NOT NULL DEFAULT (datetime('now')),
  updated_at     TEXT    NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX ix_users_role ON users(role, is_active);

CREATE TABLE auth_sessions (
  id           TEXT    PRIMARY KEY,                   -- sha256 of the cookie token
  user_id      INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  csrf_token   TEXT    NOT NULL,
  ip           TEXT,
  user_agent   TEXT,
  expires_at   TEXT    NOT NULL,
  created_at   TEXT    NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX ix_auth_sessions_user ON auth_sessions(user_id);
CREATE INDEX ix_auth_sessions_exp ON auth_sessions(expires_at);

CREATE TABLE classes (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  grade        INTEGER NOT NULL UNIQUE CHECK (grade BETWEEN 1 AND 10),
  name         TEXT    NOT NULL UNIQUE,               -- "Class 1"
  section      TEXT    NOT NULL DEFAULT 'A',
  description  TEXT    NOT NULL DEFAULT '',
  room         TEXT,
  capacity     INTEGER NOT NULL DEFAULT 40 CHECK (capacity > 0),
  is_active    INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0,1))
);

CREATE TABLE subjects (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  code         TEXT    NOT NULL UNIQUE COLLATE NOCASE,
  name         TEXT    NOT NULL UNIQUE COLLATE NOCASE,
  description  TEXT    NOT NULL DEFAULT '',
  is_active    INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0,1))
);

CREATE TABLE class_subjects (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  class_id     INTEGER NOT NULL REFERENCES classes(id) ON DELETE CASCADE,
  subject_id   INTEGER NOT NULL REFERENCES subjects(id) ON DELETE RESTRICT,
  max_marks    INTEGER NOT NULL DEFAULT 100 CHECK (max_marks > 0),
  UNIQUE (class_id, subject_id)
);

CREATE TABLE teacher_profiles (
  id                     INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id                INTEGER NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
  employee_no            TEXT    NOT NULL UNIQUE,
  qualification          TEXT    NOT NULL DEFAULT '',
  specialization         TEXT    NOT NULL DEFAULT '',
  joining_date           TEXT,
  can_manage_all_classes INTEGER NOT NULL DEFAULT 0 CHECK (can_manage_all_classes IN (0,1))
);

CREATE TABLE student_profiles (
  id                INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id           INTEGER NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
  admission_no      TEXT    NOT NULL UNIQUE,
  class_id          INTEGER NOT NULL REFERENCES classes(id) ON DELETE RESTRICT,
  session_id        INTEGER NOT NULL REFERENCES academic_sessions(id) ON DELETE RESTRICT,
  roll_no           INTEGER NOT NULL CHECK (roll_no > 0),
  date_of_birth     TEXT    NOT NULL,
  gender            TEXT    NOT NULL CHECK (gender IN ('male','female','other')),
  guardian_name     TEXT    NOT NULL,
  guardian_phone    TEXT    NOT NULL,
  address           TEXT    NOT NULL DEFAULT '',
  admission_id      INTEGER REFERENCES admissions(id) ON DELETE SET NULL,
  enrolled_on       TEXT    NOT NULL DEFAULT (date('now')),
  UNIQUE (class_id, session_id, roll_no)
);
CREATE INDEX ix_students_class ON student_profiles(class_id, session_id);

CREATE TABLE parent_profiles (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id      INTEGER NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
  occupation   TEXT    NOT NULL DEFAULT '',
  address      TEXT    NOT NULL DEFAULT ''
);

CREATE TABLE parent_student_links (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  parent_id     INTEGER NOT NULL REFERENCES parent_profiles(id) ON DELETE CASCADE,
  student_id    INTEGER NOT NULL REFERENCES student_profiles(id) ON DELETE CASCADE,
  relationship  TEXT    NOT NULL DEFAULT 'guardian' CHECK (relationship IN ('father','mother','guardian')),
  UNIQUE (parent_id, student_id)
);
CREATE INDEX ix_psl_student ON parent_student_links(student_id);

CREATE TABLE teacher_assignments (
  id                INTEGER PRIMARY KEY AUTOINCREMENT,
  teacher_id        INTEGER NOT NULL REFERENCES teacher_profiles(id) ON DELETE CASCADE,
  class_id          INTEGER NOT NULL REFERENCES classes(id) ON DELETE CASCADE,
  subject_id        INTEGER NOT NULL REFERENCES subjects(id) ON DELETE CASCADE,
  session_id        INTEGER NOT NULL REFERENCES academic_sessions(id) ON DELETE CASCADE,
  is_class_teacher  INTEGER NOT NULL DEFAULT 0 CHECK (is_class_teacher IN (0,1)),
  UNIQUE (class_id, subject_id, session_id)
);
CREATE INDEX ix_ta_teacher ON teacher_assignments(teacher_id, session_id);

CREATE TABLE admissions (
  id                INTEGER PRIMARY KEY AUTOINCREMENT,
  reference_no      TEXT    NOT NULL UNIQUE,
  student_name      TEXT    NOT NULL,
  guardian_name     TEXT    NOT NULL,
  date_of_birth     TEXT    NOT NULL,
  gender            TEXT    NOT NULL CHECK (gender IN ('male','female','other')),
  class_grade       INTEGER NOT NULL CHECK (class_grade BETWEEN 1 AND 10),
  previous_school   TEXT    NOT NULL DEFAULT '',
  guardian_phone    TEXT    NOT NULL,
  email             TEXT,
  address           TEXT    NOT NULL,
  document_path     TEXT,                              -- private file name inside uploads/
  document_name     TEXT,
  status            TEXT    NOT NULL DEFAULT 'pending'
                    CHECK (status IN ('pending','under_review','approved','rejected','enrolled')),
  admin_remarks     TEXT    NOT NULL DEFAULT '',
  decided_by        INTEGER REFERENCES users(id) ON DELETE SET NULL,
  decided_at        TEXT,
  session_id        INTEGER REFERENCES academic_sessions(id) ON DELETE SET NULL,
  created_at        TEXT    NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX ix_admissions_status ON admissions(status, created_at);

CREATE TABLE attendance_records (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  student_id   INTEGER NOT NULL REFERENCES student_profiles(id) ON DELETE CASCADE,
  class_id     INTEGER NOT NULL REFERENCES classes(id) ON DELETE CASCADE,
  session_id   INTEGER NOT NULL REFERENCES academic_sessions(id) ON DELETE CASCADE,
  date         TEXT    NOT NULL,
  status       TEXT    NOT NULL CHECK (status IN ('present','absent','late','leave')),
  remarks      TEXT    NOT NULL DEFAULT '',
  marked_by    INTEGER REFERENCES users(id) ON DELETE SET NULL,
  marked_at    TEXT    NOT NULL DEFAULT (datetime('now')),
  UNIQUE (student_id, date)
);
CREATE INDEX ix_att_class_date ON attendance_records(class_id, date);
CREATE INDEX ix_att_student_session ON attendance_records(student_id, session_id);

CREATE TABLE attendance_summaries (
  student_id    INTEGER NOT NULL REFERENCES student_profiles(id) ON DELETE CASCADE,
  session_id    INTEGER NOT NULL REFERENCES academic_sessions(id) ON DELETE CASCADE,
  total_days    INTEGER NOT NULL DEFAULT 0,
  present_days  INTEGER NOT NULL DEFAULT 0,
  absent_days   INTEGER NOT NULL DEFAULT 0,
  late_days     INTEGER NOT NULL DEFAULT 0,
  leave_days    INTEGER NOT NULL DEFAULT 0,
  percentage    REAL    NOT NULL DEFAULT 0,
  below_threshold INTEGER NOT NULL DEFAULT 0,
  updated_at    TEXT    NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (student_id, session_id)
);

CREATE TABLE examinations (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  session_id    INTEGER NOT NULL REFERENCES academic_sessions(id) ON DELETE CASCADE,
  class_id      INTEGER NOT NULL REFERENCES classes(id) ON DELETE CASCADE,
  name          TEXT    NOT NULL,
  term          TEXT    NOT NULL DEFAULT 'term',
  start_date    TEXT    NOT NULL,
  end_date      TEXT    NOT NULL,
  status        TEXT    NOT NULL DEFAULT 'scheduled' CHECK (status IN ('scheduled','marking','published')),
  published_at  TEXT,
  created_by    INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at    TEXT    NOT NULL DEFAULT (datetime('now')),
  UNIQUE (session_id, class_id, name),
  CHECK (end_date >= start_date)
);

CREATE TABLE examination_results (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  examination_id  INTEGER NOT NULL REFERENCES examinations(id) ON DELETE CASCADE,
  student_id      INTEGER NOT NULL REFERENCES student_profiles(id) ON DELETE CASCADE,
  subject_id      INTEGER NOT NULL REFERENCES subjects(id) ON DELETE RESTRICT,
  marks_obtained  REAL    NOT NULL CHECK (marks_obtained >= 0),
  max_marks       REAL    NOT NULL CHECK (max_marks > 0),
  remarks         TEXT    NOT NULL DEFAULT '',
  entered_by      INTEGER REFERENCES users(id) ON DELETE SET NULL,
  updated_at      TEXT    NOT NULL DEFAULT (datetime('now')),
  UNIQUE (examination_id, student_id, subject_id),
  CHECK (marks_obtained <= max_marks)
);
CREATE INDEX ix_results_student ON examination_results(student_id);

CREATE TABLE assignments (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  session_id   INTEGER NOT NULL REFERENCES academic_sessions(id) ON DELETE CASCADE,
  class_id     INTEGER NOT NULL REFERENCES classes(id) ON DELETE CASCADE,
  subject_id   INTEGER NOT NULL REFERENCES subjects(id) ON DELETE RESTRICT,
  teacher_id   INTEGER REFERENCES teacher_profiles(id) ON DELETE SET NULL,
  title        TEXT    NOT NULL,
  description  TEXT    NOT NULL DEFAULT '',
  kind         TEXT    NOT NULL DEFAULT 'homework' CHECK (kind IN ('homework','assignment','project')),
  due_date     TEXT    NOT NULL,
  max_marks    INTEGER NOT NULL DEFAULT 10 CHECK (max_marks > 0),
  created_at   TEXT    NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX ix_assignments_class_due ON assignments(class_id, due_date);

CREATE TABLE assignment_submissions (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  assignment_id  INTEGER NOT NULL REFERENCES assignments(id) ON DELETE CASCADE,
  student_id     INTEGER NOT NULL REFERENCES student_profiles(id) ON DELETE CASCADE,
  content        TEXT    NOT NULL,
  submitted_at   TEXT    NOT NULL DEFAULT (datetime('now')),
  is_late        INTEGER NOT NULL DEFAULT 0,
  marks          REAL,
  feedback       TEXT    NOT NULL DEFAULT '',
  graded_by      INTEGER REFERENCES users(id) ON DELETE SET NULL,
  graded_at      TEXT,
  UNIQUE (assignment_id, student_id)
);

CREATE TABLE study_materials (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  class_id     INTEGER NOT NULL REFERENCES classes(id) ON DELETE CASCADE,
  subject_id   INTEGER NOT NULL REFERENCES subjects(id) ON DELETE RESTRICT,
  uploaded_by  INTEGER REFERENCES users(id) ON DELETE SET NULL,
  title        TEXT    NOT NULL,
  description  TEXT    NOT NULL DEFAULT '',
  file_path    TEXT    NOT NULL,
  file_name    TEXT    NOT NULL,
  mime_type    TEXT    NOT NULL,
  created_at   TEXT    NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX ix_materials_class ON study_materials(class_id);

CREATE TABLE timetables (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  session_id   INTEGER NOT NULL REFERENCES academic_sessions(id) ON DELETE CASCADE,
  class_id     INTEGER NOT NULL REFERENCES classes(id) ON DELETE CASCADE,
  subject_id   INTEGER NOT NULL REFERENCES subjects(id) ON DELETE RESTRICT,
  teacher_id   INTEGER REFERENCES teacher_profiles(id) ON DELETE SET NULL,
  day_of_week  INTEGER NOT NULL CHECK (day_of_week BETWEEN 1 AND 6),   -- 1 = Monday
  start_time   TEXT    NOT NULL,                                       -- HH:MM
  end_time     TEXT    NOT NULL,
  room         TEXT    NOT NULL DEFAULT '',
  CHECK (end_time > start_time)
);
CREATE INDEX ix_tt_class_day ON timetables(class_id, day_of_week);
CREATE INDEX ix_tt_teacher_day ON timetables(teacher_id, day_of_week);

CREATE TABLE fee_records (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  student_id   INTEGER NOT NULL REFERENCES student_profiles(id) ON DELETE CASCADE,
  session_id   INTEGER NOT NULL REFERENCES academic_sessions(id) ON DELETE CASCADE,
  title        TEXT    NOT NULL,
  period       TEXT    NOT NULL,                        -- e.g. 2026-12
  amount       REAL    NOT NULL CHECK (amount > 0),
  discount     REAL    NOT NULL DEFAULT 0 CHECK (discount >= 0),
  amount_paid  REAL    NOT NULL DEFAULT 0 CHECK (amount_paid >= 0),
  due_date     TEXT    NOT NULL,
  status       TEXT    NOT NULL DEFAULT 'unpaid' CHECK (status IN ('unpaid','partial','paid','overdue')),
  created_at   TEXT    NOT NULL DEFAULT (datetime('now')),
  UNIQUE (student_id, title, period),
  CHECK (amount_paid <= amount - discount + 0.001)
);
CREATE INDEX ix_fees_status_due ON fee_records(status, due_date);

CREATE TABLE fee_payments (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  fee_record_id  INTEGER NOT NULL REFERENCES fee_records(id) ON DELETE RESTRICT,
  amount         REAL    NOT NULL CHECK (amount > 0),
  paid_on        TEXT    NOT NULL,
  method         TEXT    NOT NULL CHECK (method IN ('cash','bank_transfer','cheque','online')),
  receipt_no     TEXT    NOT NULL UNIQUE,
  notes          TEXT    NOT NULL DEFAULT '',
  recorded_by    INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at     TEXT    NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX ix_payments_fee ON fee_payments(fee_record_id);

CREATE TABLE announcements (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  title         TEXT    NOT NULL,
  body          TEXT    NOT NULL,
  category      TEXT    NOT NULL DEFAULT 'general'
                CHECK (category IN ('general','exam','admission','meeting','holiday','fee','event')),
  audience      TEXT    NOT NULL DEFAULT 'all' CHECK (audience IN ('all','students','teachers','parents','staff')),
  is_public     INTEGER NOT NULL DEFAULT 1 CHECK (is_public IN (0,1)),
  is_pinned     INTEGER NOT NULL DEFAULT 0 CHECK (is_pinned IN (0,1)),
  is_important  INTEGER NOT NULL DEFAULT 0 CHECK (is_important IN (0,1)),
  event_date    TEXT,
  published_at  TEXT    NOT NULL DEFAULT (datetime('now')),
  created_by    INTEGER REFERENCES users(id) ON DELETE SET NULL,
  updated_at    TEXT    NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX ix_announcements_pub ON announcements(is_public, published_at);

CREATE TABLE notifications (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  type        TEXT    NOT NULL CHECK (type IN ('announcement','attendance','result','fee','homework','admission','system')),
  title       TEXT    NOT NULL,
  body        TEXT    NOT NULL DEFAULT '',
  link        TEXT,
  dedupe_key  TEXT,
  read_at     TEXT,
  created_at  TEXT    NOT NULL DEFAULT (datetime('now')),
  UNIQUE (user_id, dedupe_key)
);
CREATE INDEX ix_notifications_user ON notifications(user_id, read_at, created_at);

CREATE TABLE teacher_feedback (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  student_id   INTEGER NOT NULL REFERENCES student_profiles(id) ON DELETE CASCADE,
  teacher_id   INTEGER NOT NULL REFERENCES teacher_profiles(id) ON DELETE CASCADE,
  subject_id   INTEGER REFERENCES subjects(id) ON DELETE SET NULL,
  comment      TEXT    NOT NULL,
  created_at   TEXT    NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX ix_feedback_student ON teacher_feedback(student_id);

CREATE TABLE gallery_items (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  title       TEXT    NOT NULL,
  category    TEXT    NOT NULL CHECK (category IN ('building','classrooms','teachers','activities','sports','functions')),
  image_url   TEXT    NOT NULL,
  sort_order  INTEGER NOT NULL DEFAULT 0,
  created_at  TEXT    NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE contact_messages (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  name        TEXT    NOT NULL,
  email       TEXT,
  phone       TEXT,
  subject     TEXT    NOT NULL,
  message     TEXT    NOT NULL,
  is_read     INTEGER NOT NULL DEFAULT 0,
  created_at  TEXT    NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE settings (
  key         TEXT PRIMARY KEY,
  value       TEXT NOT NULL,
  updated_at  TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE job_runs (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  job          TEXT    NOT NULL,
  started_at   TEXT    NOT NULL DEFAULT (datetime('now')),
  finished_at  TEXT,
  status       TEXT    NOT NULL DEFAULT 'running' CHECK (status IN ('running','ok','error')),
  summary      TEXT    NOT NULL DEFAULT ''
);
CREATE INDEX ix_job_runs_job ON job_runs(job, started_at);

CREATE TABLE activity_logs (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id     INTEGER REFERENCES users(id) ON DELETE SET NULL,
  action      TEXT    NOT NULL,
  entity      TEXT    NOT NULL,
  entity_id   INTEGER,
  details     TEXT    NOT NULL DEFAULT '',
  ip          TEXT,
  created_at  TEXT    NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX ix_activity_created ON activity_logs(created_at);
CREATE INDEX ix_activity_entity ON activity_logs(entity, entity_id);
`;
