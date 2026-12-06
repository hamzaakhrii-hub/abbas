import { all, currentSession, type DB } from '../db.ts';
import { bad, type SessionUser } from '../lib/http.ts';
import { parentOf, studentOf, teacherClassIds, teacherOf } from '../lib/auth.ts';
import { DATE_RE, TIME_RE, isValidDate, str } from '../../shared/validation.ts';

export const EVENT_CATEGORIES = ['event', 'holiday', 'exam', 'meeting', 'sports', 'trip', 'other'] as const;
export const AUDIENCES = ['all', 'students', 'teachers', 'parents', 'staff'] as const;
const PRIORITIES = ['low', 'normal', 'high'] as const;

const AUDIENCE_BY_ROLE: Record<string, string[]> = {
  admin: [...AUDIENCES], teacher: ['all', 'teachers', 'staff'], student: ['all', 'students'], parent: ['all', 'parents'],
};

// ---------------- validation ----------------
function optDate(v: unknown, field: string, errors: Record<string, string>): string | null {
  const s = str(v);
  if (!s) return null;
  if (!DATE_RE.test(s) || !isValidDate(s)) { errors[field] = 'Enter a valid date.'; return null; }
  return s;
}
function optTime(v: unknown, field: string, errors: Record<string, string>): string | null {
  const s = str(v);
  if (!s) return null;
  if (!TIME_RE.test(s)) { errors[field] = 'Use HH:MM (24-hour).'; return null; }
  return s;
}

export function validateTodo(raw: Record<string, any>) {
  const errors: Record<string, string> = {};
  const title = str(raw.title).slice(0, 200);
  if (title.length < 1) errors.title = 'Write what needs to be done.';
  const notes = str(raw.notes).slice(0, 1000);
  const due_date = optDate(raw.due_date, 'due_date', errors);
  const priority = PRIORITIES.includes(raw.priority) ? raw.priority as string : 'normal';
  if (Object.keys(errors).length) throw bad('Please check the highlighted fields.', errors);
  return { title, notes, due_date, priority };
}

export function validateEvent(raw: Record<string, any>) {
  const errors: Record<string, string> = {};
  const title = str(raw.title).slice(0, 150);
  if (title.length < 2) errors.title = 'Give the event a title.';
  const description = str(raw.description).slice(0, 2000);
  const category = EVENT_CATEGORIES.includes(raw.category) ? raw.category as string : 'event';
  const audience = AUDIENCES.includes(raw.audience) ? raw.audience as string : 'all';
  const start_date = optDate(raw.start_date, 'start_date', errors);
  if (!start_date && !errors.start_date) errors.start_date = 'Choose a date.';
  const end_date = optDate(raw.end_date, 'end_date', errors) ?? start_date;
  if (start_date && end_date && end_date < start_date) errors.end_date = 'End date cannot be before the start date.';
  const all_day = raw.all_day === undefined ? true : !!raw.all_day;
  const start_time = all_day ? null : optTime(raw.start_time, 'start_time', errors);
  const end_time = all_day ? null : optTime(raw.end_time, 'end_time', errors);
  if (!all_day && !start_time && !errors.start_time) errors.start_time = 'Choose a start time, or tick "All day".';
  if (start_time && end_time && start_date === end_date && end_time <= start_time) errors.end_time = 'End time must be after the start time.';
  const class_id = raw.class_id ? Number(raw.class_id) : null;
  if (class_id !== null && !(Number.isInteger(class_id) && class_id > 0)) errors.class_id = 'Choose a class.';
  const location = str(raw.location).slice(0, 150);
  if (Object.keys(errors).length) throw bad('Please check the highlighted fields.', errors);
  return { title, description, category, audience, start_date: start_date!, end_date: end_date!, start_time, end_time, class_id, location };
}

// ---------------- calendar feed ----------------
export interface CalendarItem {
  id: string;
  kind: 'event' | 'holiday' | 'public_holiday' | 'exam' | 'homework' | 'fee' | 'notice' | 'todo';
  title: string;
  start: string;
  end: string;
  time?: string | null;
  detail?: string;
  location?: string;
  audience?: string;
  link?: string;
  event_id?: number;
  todo_id?: number;
  done?: boolean;
  category?: string;
}

/** Fixed-date national holidays of Pakistan (Islamic holidays move with the moon, so the school adds those itself). */
const NATIONAL_HOLIDAYS: [string, string][] = [
  ['02-05', 'Kashmir Solidarity Day'], ['03-23', 'Pakistan Day'], ['05-01', 'Labour Day'], ['05-28', 'Youm-e-Takbeer'],
  ['08-14', 'Independence Day'], ['11-09', 'Iqbal Day'], ['12-25', 'Quaid-e-Azam Day'],
];

export function publicHolidays(from: string, to: string): CalendarItem[] {
  const out: CalendarItem[] = [];
  for (let y = Number(from.slice(0, 4)); y <= Number(to.slice(0, 4)); y++) {
    for (const [md, name] of NATIONAL_HOLIDAYS) {
      const d = `${y}-${md}`;
      if (d >= from && d <= to) out.push({ id: `ph-${d}`, kind: 'public_holiday', title: name, start: d, end: d, detail: 'Public holiday in Pakistan' });
    }
  }
  return out;
}

const placeholders = (n: number) => Array(n).fill('?').join(',');

/** Class ids whose school events, exams and homework this user should see (null = every class). */
function scope(db: DB, user: SessionUser, sessionId: number) {
  if (user.role === 'admin') return { classIds: null as number[] | null, studentIds: null as number[] | null };
  if (user.role === 'teacher') return { classIds: teacherClassIds(db, user.id, sessionId), studentIds: [] as number[] };
  if (user.role === 'student') {
    const s = studentOf(db, user.id);
    return { classIds: s ? [s.class_id] : [], studentIds: s ? [s.id] : [] };
  }
  const p = parentOf(db, user.id);
  const kids = p ? all<{ id: number; class_id: number }>(db, 'SELECT sp.id, sp.class_id FROM parent_student_links l JOIN student_profiles sp ON sp.id = l.student_id WHERE l.parent_id = ?', p.id) : [];
  return { classIds: [...new Set(kids.map((k) => k.class_id))], studentIds: kids.map((k) => k.id) };
}

export function calendarItems(db: DB, user: SessionUser, from: string, to: string): CalendarItem[] {
  const session = currentSession(db);
  const { classIds, studentIds } = scope(db, user, session.id);
  const audiences = AUDIENCE_BY_ROLE[user.role] ?? ['all'];
  const classFilter = (col: string) => (classIds === null ? { sql: '', args: [] as unknown[] } : { sql: ` AND ${col} IN (${placeholders(classIds.length) || 'NULL'})`, args: classIds as unknown[] });
  const items: CalendarItem[] = [];
  const base = user.role === 'admin' ? '/admin' : `/${user.role}`;

  // School events set by the admin
  const evClass = classIds === null ? { sql: '', args: [] as unknown[] } : { sql: ` AND (e.class_id IS NULL OR e.class_id IN (${placeholders(classIds.length) || 'NULL'}))`, args: classIds as unknown[] };
  for (const e of all<any>(db, `SELECT e.*, c.name class_name FROM calendar_events e LEFT JOIN classes c ON c.id = e.class_id
      WHERE e.start_date <= ? AND e.end_date >= ? AND e.audience IN (${placeholders(audiences.length)})${evClass.sql}
      ORDER BY e.start_date, e.start_time`, to, from, ...audiences, ...evClass.args)) {
    items.push({
      id: `ev-${e.id}`, kind: e.category === 'holiday' ? 'holiday' : 'event', category: e.category, title: e.title, start: e.start_date, end: e.end_date,
      time: e.start_time ? `${e.start_time}${e.end_time ? `–${e.end_time}` : ''}` : null, detail: [e.description, e.class_name ? `For ${e.class_name}` : ''].filter(Boolean).join(' · '),
      location: e.location, audience: e.audience, event_id: e.id,
    });
  }

  // Examinations (grouped so one exam week shows once, with the classes listed)
  const ex = classFilter('x.class_id');
  for (const x of all<any>(db, `SELECT x.name, x.start_date, x.end_date, GROUP_CONCAT(c.name, ', ') classes, COUNT(*) n
      FROM examinations x JOIN classes c ON c.id = x.class_id
      WHERE x.session_id = ? AND x.start_date <= ? AND x.end_date >= ?${ex.sql}
      GROUP BY x.name, x.start_date, x.end_date ORDER BY x.start_date`, session.id, to, from, ...ex.args)) {
    items.push({ id: `ex-${x.name}-${x.start_date}`, kind: 'exam', title: x.name, start: x.start_date, end: x.end_date, detail: x.n > 3 ? `${x.n} classes` : x.classes, link: user.role === 'admin' ? '/admin/exams' : user.role === 'teacher' ? '/teacher/marks' : `${base}/results` });
  }

  // Homework due dates
  if (user.role !== 'admin') {
    const t = user.role === 'teacher' ? teacherOf(db, user.id) : null;
    const hwFilter = user.role === 'teacher' ? { sql: ' AND a.teacher_id = ?', args: [t?.id ?? 0] as unknown[] } : classFilter('a.class_id');
    for (const a of all<any>(db, `SELECT a.id, a.title, a.kind, a.due_date, s.name subject, c.name class_name FROM assignments a
        JOIN subjects s ON s.id = a.subject_id JOIN classes c ON c.id = a.class_id
        WHERE a.session_id = ? AND a.due_date BETWEEN ? AND ?${hwFilter.sql} ORDER BY a.due_date LIMIT 300`, session.id, from, to, ...hwFilter.args)) {
      items.push({ id: `hw-${a.id}`, kind: 'homework', title: `${a.subject}: ${a.title}`, start: a.due_date, end: a.due_date, detail: `${a.kind === 'homework' ? 'Homework' : a.kind === 'project' ? 'Project' : 'Assignment'} due · ${a.class_name}`, link: `${base}/homework` });
    }
  }

  // Fee due dates
  if (user.role === 'admin') {
    for (const f of all<any>(db, `SELECT due_date, COUNT(*) n, SUM(amount - discount - amount_paid) due FROM fee_records
        WHERE status <> 'paid' AND due_date BETWEEN ? AND ? GROUP BY due_date ORDER BY due_date`, from, to)) {
      items.push({ id: `fee-${f.due_date}`, kind: 'fee', title: `Fee due · ${f.n} challan${f.n === 1 ? '' : 's'}`, start: f.due_date, end: f.due_date, detail: `Rs ${Math.round(f.due).toLocaleString('en-PK')} outstanding`, link: '/admin/fees' });
    }
  } else if (studentIds && studentIds.length) {
    for (const f of all<any>(db, `SELECT f.id, f.title, f.due_date, f.amount - f.discount - f.amount_paid due, u.full_name FROM fee_records f
        JOIN student_profiles sp ON sp.id = f.student_id JOIN users u ON u.id = sp.user_id
        WHERE f.status <> 'paid' AND f.due_date BETWEEN ? AND ? AND f.student_id IN (${placeholders(studentIds.length)}) ORDER BY f.due_date`, from, to, ...studentIds)) {
      items.push({ id: `fee-${f.id}`, kind: 'fee', title: `${f.title} due`, start: f.due_date, end: f.due_date, detail: `Rs ${Math.round(f.due).toLocaleString('en-PK')}${user.role === 'parent' ? ` · ${f.full_name}` : ''}`, link: `/challan/${f.id}` });
    }
  }

  // Announcements that carry an event date
  for (const a of all<any>(db, `SELECT id, title, category, event_date FROM announcements WHERE event_date BETWEEN ? AND ? AND audience IN (${placeholders(audiences.length)})`, from, to, ...audiences)) {
    items.push({ id: `an-${a.id}`, kind: 'notice', category: a.category, title: a.title, start: a.event_date, end: a.event_date, detail: 'From the notice board', link: user.role === 'admin' ? '/admin/announcements' : `${base}/notices` });
  }

  // The user's own to-dos
  for (const t of all<any>(db, `SELECT id, title, due_date, priority, is_done FROM todos WHERE user_id = ? AND due_date BETWEEN ? AND ?`, user.id, from, to)) {
    items.push({ id: `td-${t.id}`, kind: 'todo', title: t.title, start: t.due_date, end: t.due_date, detail: t.priority === 'high' ? 'High priority' : undefined, todo_id: t.id, done: !!t.is_done, link: `${base}/todos` });
  }

  items.push(...publicHolidays(from, to));
  return items.sort((a, b) => a.start.localeCompare(b.start) || (a.time ?? '').localeCompare(b.time ?? ''));
}

/** Parses ?from&to, defaulting to the current month, and caps the range at ~6 months. */
export function readRange(q: URLSearchParams, todayStr: string): { from: string; to: string } {
  const from = q.get('from') ?? `${todayStr.slice(0, 7)}-01`;
  const to = q.get('to') ?? `${todayStr.slice(0, 7)}-31`;
  if (!DATE_RE.test(from) || !DATE_RE.test(to) || to < from) throw bad('Choose a valid date range.');
  if ((Date.parse(to) - Date.parse(from)) / 86400000 > 190) throw bad('Please choose a shorter range (up to 6 months).');
  return { from, to };
}
