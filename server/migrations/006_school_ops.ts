export default `
CREATE TABLE leave_requests (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  student_id     INTEGER NOT NULL REFERENCES student_profiles(id) ON DELETE CASCADE,
  requested_by   INTEGER REFERENCES users(id) ON DELETE SET NULL,
  from_date      TEXT    NOT NULL,
  to_date        TEXT    NOT NULL,
  reason         TEXT    NOT NULL,
  status         TEXT    NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected','cancelled')),
  decided_by     INTEGER REFERENCES users(id) ON DELETE SET NULL,
  decided_at     TEXT,
  decision_note  TEXT    NOT NULL DEFAULT '',
  created_at     TEXT    NOT NULL DEFAULT (datetime('now')),
  CHECK (to_date >= from_date)
);
CREATE INDEX ix_leave_student ON leave_requests(student_id, status);

CREATE TABLE staff_attendance (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  teacher_id  INTEGER NOT NULL REFERENCES teacher_profiles(id) ON DELETE CASCADE,
  date        TEXT    NOT NULL,
  status      TEXT    NOT NULL CHECK (status IN ('present','absent','late','leave')),
  remarks     TEXT    NOT NULL DEFAULT '',
  marked_by   INTEGER REFERENCES users(id) ON DELETE SET NULL,
  marked_at   TEXT    NOT NULL DEFAULT (datetime('now')),
  UNIQUE (teacher_id, date)
);

CREATE TABLE tickets (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  category    TEXT    NOT NULL DEFAULT 'complaint' CHECK (category IN ('complaint','suggestion','question')),
  subject     TEXT    NOT NULL,
  message     TEXT    NOT NULL,
  status      TEXT    NOT NULL DEFAULT 'open' CHECK (status IN ('open','in_progress','resolved')),
  reply       TEXT    NOT NULL DEFAULT '',
  replied_by  INTEGER REFERENCES users(id) ON DELETE SET NULL,
  replied_at  TEXT,
  created_at  TEXT    NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX ix_tickets_status ON tickets(status, created_at);

CREATE TABLE certificates (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  student_id  INTEGER NOT NULL REFERENCES student_profiles(id) ON DELETE CASCADE,
  type        TEXT    NOT NULL CHECK (type IN ('leaving','character')),
  serial_no   TEXT    NOT NULL UNIQUE,
  details     TEXT    NOT NULL DEFAULT '{}',
  issued_by   INTEGER REFERENCES users(id) ON DELETE SET NULL,
  issued_at   TEXT    NOT NULL DEFAULT (datetime('now'))
);

ALTER TABLE student_profiles ADD COLUMN status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','passed_out','left'));
`;
