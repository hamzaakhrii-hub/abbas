// Background jobs. Run by the server-side scheduler (server/index.ts) and on demand from Admin → Automation.
// Every job is idempotent: notifications use dedupe keys, so repeated runs never spam users.
import { all, currentSession, get, run, today, type DB } from '../db.ts';
import { addDays, adminIds, isoWeek, notify, studentUserIds } from '../lib/util.ts';
import { refreshAllFeeStatuses } from './fees.ts';
import { alertLowAttendance, recomputeSummary } from './attendance.ts';
import { scanConflicts } from './timetable.ts';
import { backupJob } from './backup.ts';

export function feeReminders(db: DB): string {
  const changed = refreshAllFeeStatuses(db);
  const t = today(db);
  const week = isoWeek(t);
  const soon = addDays(t, 3);
  let sent = 0;
  const overdue = all<any>(db, `SELECT f.id, f.student_id, f.title, f.due_date, ROUND(f.amount - f.discount - f.amount_paid, 2) balance, u.full_name
      FROM fee_records f JOIN student_profiles sp ON sp.id = f.student_id JOIN users u ON u.id = sp.user_id
      WHERE f.status = 'overdue' AND u.is_active = 1`);
  for (const f of overdue) {
    const ids = studentUserIds(db, f.student_id);
    sent += notify(db, [...ids.student, ...ids.parents], { type: 'fee', title: `Fee overdue: ${f.title}`,
      body: `Rs ${f.balance.toLocaleString('en-PK')} outstanding for ${f.full_name} (due ${f.due_date}). Please clear it at the school office.`,
      link: '/student/fees', dedupeKey: `fee-overdue:${f.id}:${week}` });
  }
  const upcoming = all<any>(db, `SELECT f.id, f.student_id, f.title, f.due_date, ROUND(f.amount - f.discount - f.amount_paid, 2) balance
      FROM fee_records f WHERE f.status IN ('unpaid','partial') AND f.due_date BETWEEN ? AND ?`, t, soon);
  for (const f of upcoming) {
    const ids = studentUserIds(db, f.student_id);
    sent += notify(db, [...ids.student, ...ids.parents], { type: 'fee', title: `Fee due soon: ${f.title}`,
      body: `Rs ${f.balance.toLocaleString('en-PK')} is due on ${f.due_date}.`, link: '/student/fees', dedupeKey: `fee-due:${f.id}` });
  }
  if (overdue.length) {
    const total = overdue.reduce((a, f) => a + f.balance, 0);
    sent += notify(db, adminIds(db), { type: 'fee', title: `${overdue.length} overdue fee record(s)`,
      body: `Total outstanding on overdue records: Rs ${total.toLocaleString('en-PK')}.`, link: '/admin/fees?status=overdue', dedupeKey: `fee-admin:${t}` });
  }
  return `statuses changed ${changed}; overdue ${overdue.length}; due soon ${upcoming.length}; notifications ${sent}`;
}

export function homeworkDeadlines(db: DB): string {
  const t = today(db);
  const tomorrow = addDays(t, 1);
  let sent = 0;
  const pending = (dueFrom: string, dueTo: string) => all<any>(db, `SELECT a.id, a.title, a.due_date, sp.id student_id, s.name subject
      FROM assignments a JOIN student_profiles sp ON sp.class_id = a.class_id AND sp.session_id = a.session_id
      JOIN users u ON u.id = sp.user_id JOIN subjects s ON s.id = a.subject_id
      LEFT JOIN assignment_submissions ss ON ss.assignment_id = a.id AND ss.student_id = sp.id
      WHERE ss.id IS NULL AND u.is_active = 1 AND a.due_date BETWEEN ? AND ?`, dueFrom, dueTo);
  for (const r of pending(t, tomorrow)) {
    sent += notify(db, studentUserIds(db, r.student_id).student, { type: 'homework', title: `Due ${r.due_date === t ? 'today' : 'tomorrow'}: ${r.title}`,
      body: `${r.subject} homework is due on ${r.due_date}.`, link: '/student/homework', dedupeKey: `hw-due:${r.id}` });
  }
  const overdue = pending(addDays(t, -7), addDays(t, -1));
  for (const r of overdue) {
    const ids = studentUserIds(db, r.student_id);
    sent += notify(db, [...ids.student, ...ids.parents], { type: 'homework', title: `Overdue: ${r.title}`,
      body: `${r.subject} homework was due on ${r.due_date} and has not been submitted.`, link: '/student/homework', dedupeKey: `hw-overdue:${r.id}:${r.student_id}` });
  }
  return `reminders/overdue notices sent ${sent}; overdue items ${overdue.length}`;
}

export function attendanceScan(db: DB): string {
  const session = currentSession(db);
  const students = all<{ id: number }>(db, `SELECT sp.id FROM student_profiles sp JOIN users u ON u.id = sp.user_id WHERE sp.session_id = ? AND u.is_active = 1`, session.id);
  const month = today(db).slice(0, 7);
  let below = 0, sent = 0;
  for (const s of students) {
    const r = recomputeSummary(db, s.id, session.id);
    if (r.below) { below++; sent += alertLowAttendance(db, s.id, session.id, r.percentage, month); }
  }
  return `summaries refreshed ${students.length}; below threshold ${below}; notifications ${sent}`;
}

export function timetableCheck(db: DB): string {
  const session = currentSession(db);
  const conflicts = scanConflicts(db, session.id);
  if (conflicts.length) notify(db, adminIds(db), { type: 'system', title: `${conflicts.length} timetable conflict(s) detected`,
    body: conflicts.slice(0, 3).map((c) => c.message).join(' '), link: '/admin/timetable', dedupeKey: `tt-conflicts:${today(db)}` });
  return `conflicts ${conflicts.length}`;
}

export function housekeeping(db: DB): string {
  const s = run(db, 'DELETE FROM auth_sessions WHERE expires_at < ?', new Date().toISOString()).changes;
  const n = run(db, `DELETE FROM notifications WHERE read_at IS NOT NULL AND created_at < datetime('now', '-120 days')`).changes;
  return `expired sessions removed ${s}; old read notifications removed ${n}`;
}

export const JOBS: Record<string, (db: DB) => string> = {
  fee_reminders: feeReminders,
  homework_deadlines: homeworkDeadlines,
  attendance_scan: attendanceScan,
  timetable_check: timetableCheck,
  housekeeping,
  backup: backupJob,
};

export function runJob(db: DB, name: string): { job: string; status: string; summary: string } {
  const fn = JOBS[name];
  if (!fn) throw new Error(`Unknown job ${name}`);
  const id = run(db, 'INSERT INTO job_runs(job) VALUES (?)', name).id;
  try {
    const summary = fn(db);
    run(db, `UPDATE job_runs SET status='ok', summary=?, finished_at=datetime('now') WHERE id = ?`, summary, id);
    return { job: name, status: 'ok', summary };
  } catch (err: any) {
    run(db, `UPDATE job_runs SET status='error', summary=?, finished_at=datetime('now') WHERE id = ?`, String(err?.message ?? err).slice(0, 500), id);
    return { job: name, status: 'error', summary: String(err?.message ?? err) };
  }
}

export function runAllJobs(db: DB) {
  return Object.keys(JOBS).map((j) => runJob(db, j));
}

export function lastRuns(db: DB) {
  return Object.keys(JOBS).map((job) => get<any>(db, 'SELECT * FROM job_runs WHERE job = ? ORDER BY id DESC LIMIT 1', job) ?? { job, status: 'never', summary: '' });
}
