export default `
CREATE TABLE calendar_events (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  title        TEXT    NOT NULL,
  description  TEXT    NOT NULL DEFAULT '',
  category     TEXT    NOT NULL DEFAULT 'event'
               CHECK (category IN ('event','holiday','exam','meeting','sports','trip','other')),
  start_date   TEXT    NOT NULL,
  end_date     TEXT    NOT NULL,
  start_time   TEXT,
  end_time     TEXT,
  audience     TEXT    NOT NULL DEFAULT 'all' CHECK (audience IN ('all','students','teachers','parents','staff')),
  class_id     INTEGER REFERENCES classes(id) ON DELETE CASCADE,
  location     TEXT    NOT NULL DEFAULT '',
  created_by   INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at   TEXT    NOT NULL DEFAULT (datetime('now')),
  updated_at   TEXT    NOT NULL DEFAULT (datetime('now')),
  CHECK (end_date >= start_date)
);
CREATE INDEX ix_calendar_events_dates ON calendar_events(start_date, end_date);

CREATE TABLE todos (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title       TEXT    NOT NULL,
  notes       TEXT    NOT NULL DEFAULT '',
  due_date    TEXT,
  priority    TEXT    NOT NULL DEFAULT 'normal' CHECK (priority IN ('low','normal','high')),
  is_done     INTEGER NOT NULL DEFAULT 0 CHECK (is_done IN (0,1)),
  done_at     TEXT,
  created_at  TEXT    NOT NULL DEFAULT (datetime('now')),
  updated_at  TEXT    NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX ix_todos_user ON todos(user_id, is_done, due_date);
`;
