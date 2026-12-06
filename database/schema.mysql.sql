-- Abbas Public School — MySQL 8.0 schema (equivalent of server/migrations/001_init.ts).
-- Use this when deploying on MySQL. See README → "Switching to MySQL".
-- Charset utf8mb4 supports Urdu and all Unicode names.

CREATE DATABASE IF NOT EXISTS abbas_school CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE abbas_school;
SET NAMES utf8mb4;

CREATE TABLE academic_sessions (
  id          INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  name        VARCHAR(20)  NOT NULL UNIQUE,
  start_date  DATE         NOT NULL,
  end_date    DATE         NOT NULL,
  is_current  TINYINT(1)   NOT NULL DEFAULT 0,
  current_flag TINYINT GENERATED ALWAYS AS (IF(is_current = 1, 1, NULL)) STORED,
  created_at  DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY ux_sessions_one_current (current_flag),
  CHECK (end_date > start_date)
) ENGINE=InnoDB;

CREATE TABLE users (
  id             INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  role           ENUM('admin','teacher','student','parent') NOT NULL,
  username       VARCHAR(40)  NOT NULL UNIQUE,
  email          VARCHAR(190) NULL UNIQUE,
  password_hash  VARCHAR(255) NOT NULL,
  full_name      VARCHAR(100) NOT NULL,
  phone          VARCHAR(20)  NULL,
  is_active      TINYINT(1)   NOT NULL DEFAULT 1,
  last_login_at  DATETIME     NULL,
  created_at     DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at     DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  KEY ix_users_role (role, is_active)
) ENGINE=InnoDB;

CREATE TABLE auth_sessions (
  id          CHAR(64)     PRIMARY KEY,
  user_id     INT UNSIGNED NOT NULL,
  csrf_token  VARCHAR(64)  NOT NULL,
  ip          VARCHAR(64)  NULL,
  user_agent  VARCHAR(200) NULL,
  expires_at  DATETIME     NOT NULL,
  created_at  DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY ix_auth_sessions_user (user_id),
  KEY ix_auth_sessions_exp (expires_at),
  CONSTRAINT fk_as_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE classes (
  id           INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  grade        TINYINT UNSIGNED NOT NULL UNIQUE,
  name         VARCHAR(20)  NOT NULL UNIQUE,
  section      VARCHAR(5)   NOT NULL DEFAULT 'A',
  description  VARCHAR(300) NOT NULL DEFAULT '',
  room         VARCHAR(40)  NULL,
  capacity     SMALLINT UNSIGNED NOT NULL DEFAULT 40,
  is_active    TINYINT(1)   NOT NULL DEFAULT 1,
  CHECK (grade BETWEEN 1 AND 10),
  CHECK (capacity > 0)
) ENGINE=InnoDB;

CREATE TABLE subjects (
  id           INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  code         VARCHAR(12)  NOT NULL UNIQUE,
  name         VARCHAR(60)  NOT NULL UNIQUE,
  description  VARCHAR(300) NOT NULL DEFAULT '',
  is_active    TINYINT(1)   NOT NULL DEFAULT 1
) ENGINE=InnoDB;

CREATE TABLE class_subjects (
  id          INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  class_id    INT UNSIGNED NOT NULL,
  subject_id  INT UNSIGNED NOT NULL,
  max_marks   SMALLINT UNSIGNED NOT NULL DEFAULT 100,
  UNIQUE KEY ux_class_subject (class_id, subject_id),
  CONSTRAINT fk_cs_class FOREIGN KEY (class_id) REFERENCES classes(id) ON DELETE CASCADE,
  CONSTRAINT fk_cs_subject FOREIGN KEY (subject_id) REFERENCES subjects(id) ON DELETE RESTRICT,
  CHECK (max_marks > 0)
) ENGINE=InnoDB;

CREATE TABLE teacher_profiles (
  id                     INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id                INT UNSIGNED NOT NULL UNIQUE,
  employee_no            VARCHAR(20)  NOT NULL UNIQUE,
  qualification          VARCHAR(100) NOT NULL DEFAULT '',
  specialization         VARCHAR(100) NOT NULL DEFAULT '',
  joining_date           DATE NULL,
  can_manage_all_classes TINYINT(1)   NOT NULL DEFAULT 0,
  CONSTRAINT fk_tp_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE admissions (
  id               INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  reference_no     VARCHAR(20)  NOT NULL UNIQUE,
  student_name     VARCHAR(80)  NOT NULL,
  guardian_name    VARCHAR(80)  NOT NULL,
  date_of_birth    DATE         NOT NULL,
  gender           ENUM('male','female','other') NOT NULL,
  class_grade      TINYINT UNSIGNED NOT NULL,
  previous_school  VARCHAR(120) NOT NULL DEFAULT '',
  guardian_phone   VARCHAR(20)  NOT NULL,
  email            VARCHAR(190) NULL,
  address          VARCHAR(250) NOT NULL,
  document_path    VARCHAR(120) NULL,
  document_name    VARCHAR(100) NULL,
  status           ENUM('pending','under_review','approved','rejected','enrolled') NOT NULL DEFAULT 'pending',
  admin_remarks    VARCHAR(500) NOT NULL DEFAULT '',
  decided_by       INT UNSIGNED NULL,
  decided_at       DATETIME NULL,
  session_id       INT UNSIGNED NULL,
  created_at       DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY ix_admissions_status (status, created_at),
  CONSTRAINT fk_adm_decider FOREIGN KEY (decided_by) REFERENCES users(id) ON DELETE SET NULL,
  CONSTRAINT fk_adm_session FOREIGN KEY (session_id) REFERENCES academic_sessions(id) ON DELETE SET NULL,
  CHECK (class_grade BETWEEN 1 AND 10)
) ENGINE=InnoDB;

CREATE TABLE student_profiles (
  id              INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id         INT UNSIGNED NOT NULL UNIQUE,
  admission_no    VARCHAR(20)  NOT NULL UNIQUE,
  class_id        INT UNSIGNED NOT NULL,
  session_id      INT UNSIGNED NOT NULL,
  roll_no         SMALLINT UNSIGNED NOT NULL,
  date_of_birth   DATE NOT NULL,
  gender          ENUM('male','female','other') NOT NULL,
  guardian_name   VARCHAR(80) NOT NULL,
  guardian_phone  VARCHAR(20) NOT NULL,
  address         VARCHAR(250) NOT NULL DEFAULT '',
  admission_id    INT UNSIGNED NULL,
  enrolled_on     DATE NOT NULL DEFAULT (CURRENT_DATE),
  UNIQUE KEY ux_roll (class_id, session_id, roll_no),
  KEY ix_students_class (class_id, session_id),
  CONSTRAINT fk_sp_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT fk_sp_class FOREIGN KEY (class_id) REFERENCES classes(id) ON DELETE RESTRICT,
  CONSTRAINT fk_sp_session FOREIGN KEY (session_id) REFERENCES academic_sessions(id) ON DELETE RESTRICT,
  CONSTRAINT fk_sp_admission FOREIGN KEY (admission_id) REFERENCES admissions(id) ON DELETE SET NULL,
  CHECK (roll_no > 0)
) ENGINE=InnoDB;

CREATE TABLE parent_profiles (
  id          INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id     INT UNSIGNED NOT NULL UNIQUE,
  occupation  VARCHAR(100) NOT NULL DEFAULT '',
  address     VARCHAR(250) NOT NULL DEFAULT '',
  CONSTRAINT fk_pp_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE parent_student_links (
  id            INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  parent_id     INT UNSIGNED NOT NULL,
  student_id    INT UNSIGNED NOT NULL,
  relationship  ENUM('father','mother','guardian') NOT NULL DEFAULT 'guardian',
  UNIQUE KEY ux_parent_student (parent_id, student_id),
  KEY ix_psl_student (student_id),
  CONSTRAINT fk_psl_parent FOREIGN KEY (parent_id) REFERENCES parent_profiles(id) ON DELETE CASCADE,
  CONSTRAINT fk_psl_student FOREIGN KEY (student_id) REFERENCES student_profiles(id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE teacher_assignments (
  id                INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  teacher_id        INT UNSIGNED NOT NULL,
  class_id          INT UNSIGNED NOT NULL,
  subject_id        INT UNSIGNED NOT NULL,
  session_id        INT UNSIGNED NOT NULL,
  is_class_teacher  TINYINT(1) NOT NULL DEFAULT 0,
  UNIQUE KEY ux_ta (class_id, subject_id, session_id),
  KEY ix_ta_teacher (teacher_id, session_id),
  CONSTRAINT fk_ta_teacher FOREIGN KEY (teacher_id) REFERENCES teacher_profiles(id) ON DELETE CASCADE,
  CONSTRAINT fk_ta_class FOREIGN KEY (class_id) REFERENCES classes(id) ON DELETE CASCADE,
  CONSTRAINT fk_ta_subject FOREIGN KEY (subject_id) REFERENCES subjects(id) ON DELETE CASCADE,
  CONSTRAINT fk_ta_session FOREIGN KEY (session_id) REFERENCES academic_sessions(id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE attendance_records (
  id          INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  student_id  INT UNSIGNED NOT NULL,
  class_id    INT UNSIGNED NOT NULL,
  session_id  INT UNSIGNED NOT NULL,
  date        DATE NOT NULL,
  status      ENUM('present','absent','late','leave') NOT NULL,
  remarks     VARCHAR(200) NOT NULL DEFAULT '',
  marked_by   INT UNSIGNED NULL,
  marked_at   DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY ux_att_student_date (student_id, date),
  KEY ix_att_class_date (class_id, date),
  KEY ix_att_student_session (student_id, session_id),
  CONSTRAINT fk_ar_student FOREIGN KEY (student_id) REFERENCES student_profiles(id) ON DELETE CASCADE,
  CONSTRAINT fk_ar_class FOREIGN KEY (class_id) REFERENCES classes(id) ON DELETE CASCADE,
  CONSTRAINT fk_ar_session FOREIGN KEY (session_id) REFERENCES academic_sessions(id) ON DELETE CASCADE,
  CONSTRAINT fk_ar_marker FOREIGN KEY (marked_by) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB;

CREATE TABLE attendance_summaries (
  student_id       INT UNSIGNED NOT NULL,
  session_id       INT UNSIGNED NOT NULL,
  total_days       SMALLINT UNSIGNED NOT NULL DEFAULT 0,
  present_days     SMALLINT UNSIGNED NOT NULL DEFAULT 0,
  absent_days      SMALLINT UNSIGNED NOT NULL DEFAULT 0,
  late_days        SMALLINT UNSIGNED NOT NULL DEFAULT 0,
  leave_days       SMALLINT UNSIGNED NOT NULL DEFAULT 0,
  percentage       DECIMAL(5,2) NOT NULL DEFAULT 0,
  below_threshold  TINYINT(1) NOT NULL DEFAULT 0,
  updated_at       DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (student_id, session_id),
  CONSTRAINT fk_asum_student FOREIGN KEY (student_id) REFERENCES student_profiles(id) ON DELETE CASCADE,
  CONSTRAINT fk_asum_session FOREIGN KEY (session_id) REFERENCES academic_sessions(id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE examinations (
  id            INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  session_id    INT UNSIGNED NOT NULL,
  class_id      INT UNSIGNED NOT NULL,
  name          VARCHAR(80) NOT NULL,
  term          VARCHAR(20) NOT NULL DEFAULT 'term',
  start_date    DATE NOT NULL,
  end_date      DATE NOT NULL,
  status        ENUM('scheduled','marking','published') NOT NULL DEFAULT 'scheduled',
  published_at  DATETIME NULL,
  created_by    INT UNSIGNED NULL,
  created_at    DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY ux_exam (session_id, class_id, name),
  CONSTRAINT fk_ex_session FOREIGN KEY (session_id) REFERENCES academic_sessions(id) ON DELETE CASCADE,
  CONSTRAINT fk_ex_class FOREIGN KEY (class_id) REFERENCES classes(id) ON DELETE CASCADE,
  CONSTRAINT fk_ex_creator FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL,
  CHECK (end_date >= start_date)
) ENGINE=InnoDB;

CREATE TABLE examination_results (
  id              INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  examination_id  INT UNSIGNED NOT NULL,
  student_id      INT UNSIGNED NOT NULL,
  subject_id      INT UNSIGNED NOT NULL,
  marks_obtained  DECIMAL(6,2) NOT NULL,
  max_marks       DECIMAL(6,2) NOT NULL,
  remarks         VARCHAR(200) NOT NULL DEFAULT '',
  entered_by      INT UNSIGNED NULL,
  updated_at      DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY ux_result (examination_id, student_id, subject_id),
  KEY ix_results_student (student_id),
  CONSTRAINT fk_er_exam FOREIGN KEY (examination_id) REFERENCES examinations(id) ON DELETE CASCADE,
  CONSTRAINT fk_er_student FOREIGN KEY (student_id) REFERENCES student_profiles(id) ON DELETE CASCADE,
  CONSTRAINT fk_er_subject FOREIGN KEY (subject_id) REFERENCES subjects(id) ON DELETE RESTRICT,
  CONSTRAINT fk_er_user FOREIGN KEY (entered_by) REFERENCES users(id) ON DELETE SET NULL,
  CHECK (marks_obtained >= 0 AND max_marks > 0 AND marks_obtained <= max_marks)
) ENGINE=InnoDB;

CREATE TABLE assignments (
  id           INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  session_id   INT UNSIGNED NOT NULL,
  class_id     INT UNSIGNED NOT NULL,
  subject_id   INT UNSIGNED NOT NULL,
  teacher_id   INT UNSIGNED NULL,
  title        VARCHAR(150) NOT NULL,
  description  TEXT NOT NULL,
  kind         ENUM('homework','assignment','project') NOT NULL DEFAULT 'homework',
  due_date     DATE NOT NULL,
  max_marks    TINYINT UNSIGNED NOT NULL DEFAULT 10,
  created_at   DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY ix_assignments_class_due (class_id, due_date),
  CONSTRAINT fk_as_session FOREIGN KEY (session_id) REFERENCES academic_sessions(id) ON DELETE CASCADE,
  CONSTRAINT fk_as_class FOREIGN KEY (class_id) REFERENCES classes(id) ON DELETE CASCADE,
  CONSTRAINT fk_as_subject FOREIGN KEY (subject_id) REFERENCES subjects(id) ON DELETE RESTRICT,
  CONSTRAINT fk_as_teacher FOREIGN KEY (teacher_id) REFERENCES teacher_profiles(id) ON DELETE SET NULL
) ENGINE=InnoDB;

CREATE TABLE assignment_submissions (
  id             INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  assignment_id  INT UNSIGNED NOT NULL,
  student_id     INT UNSIGNED NOT NULL,
  content        TEXT NOT NULL,
  submitted_at   DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  is_late        TINYINT(1) NOT NULL DEFAULT 0,
  marks          DECIMAL(5,2) NULL,
  feedback       VARCHAR(500) NOT NULL DEFAULT '',
  graded_by      INT UNSIGNED NULL,
  graded_at      DATETIME NULL,
  UNIQUE KEY ux_submission (assignment_id, student_id),
  CONSTRAINT fk_sub_assignment FOREIGN KEY (assignment_id) REFERENCES assignments(id) ON DELETE CASCADE,
  CONSTRAINT fk_sub_student FOREIGN KEY (student_id) REFERENCES student_profiles(id) ON DELETE CASCADE,
  CONSTRAINT fk_sub_grader FOREIGN KEY (graded_by) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB;

CREATE TABLE study_materials (
  id           INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  class_id     INT UNSIGNED NOT NULL,
  subject_id   INT UNSIGNED NOT NULL,
  uploaded_by  INT UNSIGNED NULL,
  title        VARCHAR(150) NOT NULL,
  description  VARCHAR(500) NOT NULL DEFAULT '',
  file_path    VARCHAR(120) NOT NULL,
  file_name    VARCHAR(100) NOT NULL,
  mime_type    VARCHAR(50)  NOT NULL,
  created_at   DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY ix_materials_class (class_id),
  CONSTRAINT fk_sm_class FOREIGN KEY (class_id) REFERENCES classes(id) ON DELETE CASCADE,
  CONSTRAINT fk_sm_subject FOREIGN KEY (subject_id) REFERENCES subjects(id) ON DELETE RESTRICT,
  CONSTRAINT fk_sm_user FOREIGN KEY (uploaded_by) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB;

CREATE TABLE timetables (
  id           INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  session_id   INT UNSIGNED NOT NULL,
  class_id     INT UNSIGNED NOT NULL,
  subject_id   INT UNSIGNED NOT NULL,
  teacher_id   INT UNSIGNED NULL,
  day_of_week  TINYINT UNSIGNED NOT NULL,
  start_time   TIME NOT NULL,
  end_time     TIME NOT NULL,
  room         VARCHAR(40) NOT NULL DEFAULT '',
  KEY ix_tt_class_day (class_id, day_of_week),
  KEY ix_tt_teacher_day (teacher_id, day_of_week),
  CONSTRAINT fk_tt_session FOREIGN KEY (session_id) REFERENCES academic_sessions(id) ON DELETE CASCADE,
  CONSTRAINT fk_tt_class FOREIGN KEY (class_id) REFERENCES classes(id) ON DELETE CASCADE,
  CONSTRAINT fk_tt_subject FOREIGN KEY (subject_id) REFERENCES subjects(id) ON DELETE RESTRICT,
  CONSTRAINT fk_tt_teacher FOREIGN KEY (teacher_id) REFERENCES teacher_profiles(id) ON DELETE SET NULL,
  CHECK (day_of_week BETWEEN 1 AND 6),
  CHECK (end_time > start_time)
) ENGINE=InnoDB;

CREATE TABLE fee_records (
  id           INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  student_id   INT UNSIGNED NOT NULL,
  session_id   INT UNSIGNED NOT NULL,
  title        VARCHAR(80) NOT NULL,
  period       CHAR(7) NOT NULL,
  amount       DECIMAL(10,2) NOT NULL,
  discount     DECIMAL(10,2) NOT NULL DEFAULT 0,
  amount_paid  DECIMAL(10,2) NOT NULL DEFAULT 0,
  items        JSON NOT NULL DEFAULT (JSON_ARRAY()),
  due_date     DATE NOT NULL,
  status       ENUM('unpaid','partial','paid','overdue') NOT NULL DEFAULT 'unpaid',
  created_at   DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY ux_fee (student_id, title, period),
  KEY ix_fees_status_due (status, due_date),
  CONSTRAINT fk_fr_student FOREIGN KEY (student_id) REFERENCES student_profiles(id) ON DELETE CASCADE,
  CONSTRAINT fk_fr_session FOREIGN KEY (session_id) REFERENCES academic_sessions(id) ON DELETE CASCADE,
  CHECK (amount > 0 AND discount >= 0 AND amount_paid >= 0 AND amount_paid <= amount - discount + 0.001)
) ENGINE=InnoDB;

CREATE TABLE fee_payments (
  id             INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  fee_record_id  INT UNSIGNED NOT NULL,
  amount         DECIMAL(10,2) NOT NULL,
  paid_on        DATE NOT NULL,
  method         ENUM('cash','bank_transfer','cheque','online') NOT NULL,
  receipt_no     VARCHAR(30) NOT NULL UNIQUE,
  notes          VARCHAR(200) NOT NULL DEFAULT '',
  recorded_by    INT UNSIGNED NULL,
  created_at     DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY ix_payments_fee (fee_record_id),
  CONSTRAINT fk_fp_fee FOREIGN KEY (fee_record_id) REFERENCES fee_records(id) ON DELETE RESTRICT,
  CONSTRAINT fk_fp_user FOREIGN KEY (recorded_by) REFERENCES users(id) ON DELETE SET NULL,
  CHECK (amount > 0)
) ENGINE=InnoDB;

CREATE TABLE announcements (
  id            INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  title         VARCHAR(150) NOT NULL,
  body          TEXT NOT NULL,
  category      ENUM('general','exam','admission','meeting','holiday','fee','event') NOT NULL DEFAULT 'general',
  audience      ENUM('all','students','teachers','parents','staff') NOT NULL DEFAULT 'all',
  is_public     TINYINT(1) NOT NULL DEFAULT 1,
  is_pinned     TINYINT(1) NOT NULL DEFAULT 0,
  is_important  TINYINT(1) NOT NULL DEFAULT 0,
  event_date    DATE NULL,
  published_at  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  created_by    INT UNSIGNED NULL,
  updated_at    DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  KEY ix_announcements_pub (is_public, published_at),
  CONSTRAINT fk_an_user FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB;

CREATE TABLE notifications (
  id          INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id     INT UNSIGNED NOT NULL,
  type        ENUM('announcement','attendance','result','fee','homework','admission','system') NOT NULL,
  title       VARCHAR(160) NOT NULL,
  body        VARCHAR(600) NOT NULL DEFAULT '',
  link        VARCHAR(200) NULL,
  dedupe_key  VARCHAR(120) NULL,
  read_at     DATETIME NULL,
  created_at  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY ux_note_dedupe (user_id, dedupe_key),
  KEY ix_notifications_user (user_id, read_at, created_at),
  CONSTRAINT fk_no_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE teacher_feedback (
  id          INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  student_id  INT UNSIGNED NOT NULL,
  teacher_id  INT UNSIGNED NOT NULL,
  subject_id  INT UNSIGNED NULL,
  comment     VARCHAR(1000) NOT NULL,
  created_at  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY ix_feedback_student (student_id),
  CONSTRAINT fk_tf_student FOREIGN KEY (student_id) REFERENCES student_profiles(id) ON DELETE CASCADE,
  CONSTRAINT fk_tf_teacher FOREIGN KEY (teacher_id) REFERENCES teacher_profiles(id) ON DELETE CASCADE,
  CONSTRAINT fk_tf_subject FOREIGN KEY (subject_id) REFERENCES subjects(id) ON DELETE SET NULL
) ENGINE=InnoDB;

CREATE TABLE gallery_items (
  id          INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  title       VARCHAR(80) NOT NULL,
  category    ENUM('building','classrooms','teachers','activities','sports','functions') NOT NULL,
  image_url   VARCHAR(200) NOT NULL,
  sort_order  SMALLINT NOT NULL DEFAULT 0,
  created_at  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB;

CREATE TABLE contact_messages (
  id          INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  name        VARCHAR(80) NOT NULL,
  email       VARCHAR(190) NULL,
  phone       VARCHAR(20) NULL,
  subject     VARCHAR(120) NOT NULL,
  message     VARCHAR(2000) NOT NULL,
  is_read     TINYINT(1) NOT NULL DEFAULT 0,
  created_at  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB;

CREATE TABLE settings (
  `key`       VARCHAR(60) PRIMARY KEY,
  value       JSON NOT NULL,
  updated_at  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB;

CREATE TABLE job_runs (
  id           INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  job          VARCHAR(40) NOT NULL,
  started_at   DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  finished_at  DATETIME NULL,
  status       ENUM('running','ok','error') NOT NULL DEFAULT 'running',
  summary      VARCHAR(500) NOT NULL DEFAULT '',
  KEY ix_job_runs_job (job, started_at)
) ENGINE=InnoDB;

CREATE TABLE activity_logs (
  id          BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id     INT UNSIGNED NULL,
  action      VARCHAR(40) NOT NULL,
  entity      VARCHAR(40) NOT NULL,
  entity_id   INT UNSIGNED NULL,
  details     TEXT NOT NULL,
  ip          VARCHAR(64) NULL,
  created_at  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY ix_activity_created (created_at),
  KEY ix_activity_entity (entity, entity_id),
  CONSTRAINT fk_al_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB;

-- School calendar events (added with the planner feature)
CREATE TABLE calendar_events (
  id           INT AUTO_INCREMENT PRIMARY KEY,
  title        VARCHAR(150) NOT NULL,
  description  TEXT NOT NULL,
  category     ENUM('event','holiday','exam','meeting','sports','trip','other') NOT NULL DEFAULT 'event',
  start_date   DATE NOT NULL,
  end_date     DATE NOT NULL,
  start_time   CHAR(5) NULL,
  end_time     CHAR(5) NULL,
  audience     ENUM('all','students','teachers','parents','staff') NOT NULL DEFAULT 'all',
  class_id     INT NULL,
  location     VARCHAR(150) NOT NULL DEFAULT '',
  created_by   INT NULL,
  created_at   DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at   DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_calev_class FOREIGN KEY (class_id) REFERENCES classes(id) ON DELETE CASCADE,
  CONSTRAINT fk_calev_user FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL,
  CONSTRAINT chk_calev_dates CHECK (end_date >= start_date),
  INDEX ix_calendar_events_dates (start_date, end_date)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Personal to-do lists
CREATE TABLE todos (
  id          INT AUTO_INCREMENT PRIMARY KEY,
  user_id     INT NOT NULL,
  title       VARCHAR(200) NOT NULL,
  notes       TEXT NOT NULL,
  due_date    DATE NULL,
  priority    ENUM('low','normal','high') NOT NULL DEFAULT 'normal',
  is_done     TINYINT(1) NOT NULL DEFAULT 0,
  done_at     DATETIME NULL,
  created_at  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_todos_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  INDEX ix_todos_user (user_id, is_done, due_date)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
