// Read models for a single student. Callers must check access first (canViewStudent).
import { all, get, today, type DB } from '../db.ts';
import { notFound } from '../lib/http.ts';
import { reportCard } from './results.ts';
import { attendanceSettings } from './attendance.ts';

export function studentProfile(db: DB, studentId: number) {
  const p = get<any>(db, `SELECT sp.id, sp.user_id, u.full_name, u.username, u.email, u.phone, u.is_active, sp.admission_no, sp.roll_no,
      sp.date_of_birth, sp.gender, sp.guardian_name, sp.guardian_phone, sp.address, sp.enrolled_on, sp.class_id, sp.session_id, sp.photo,
      c.name class_name, c.grade, c.room, a.name session_name
      FROM student_profiles sp JOIN users u ON u.id = sp.user_id JOIN classes c ON c.id = sp.class_id
      JOIN academic_sessions a ON a.id = sp.session_id WHERE sp.id = ?`, studentId);
  if (!p) throw notFound('Student not found.');
  p.photo_url = p.photo ? `/api/students/${p.id}/photo?v=${String(p.photo).slice(0, 13)}` : null;
  delete p.photo;
  p.class_teacher = get<any>(db, `SELECT u.full_name, u.phone FROM teacher_assignments ta JOIN teacher_profiles tp ON tp.id = ta.teacher_id
      JOIN users u ON u.id = tp.user_id WHERE ta.class_id = ? AND ta.session_id = ? AND ta.is_class_teacher = 1 LIMIT 1`, p.class_id, p.session_id) ?? null;
  p.parents = all(db, `SELECT u.full_name, u.phone, l.relationship FROM parent_student_links l JOIN parent_profiles pp ON pp.id = l.parent_id
      JOIN users u ON u.id = pp.user_id WHERE l.student_id = ?`, studentId);
  return p;
}

export function studentAttendance(db: DB, studentId: number, sessionId: number) {
  const summary = get<any>(db, 'SELECT * FROM attendance_summaries WHERE student_id = ? AND session_id = ?', studentId, sessionId)
    ?? { total_days: 0, present_days: 0, absent_days: 0, late_days: 0, leave_days: 0, percentage: 100, below_threshold: 0 };
  const records = all(db, 'SELECT date, status, remarks FROM attendance_records WHERE student_id = ? AND session_id = ? ORDER BY date DESC LIMIT 400', studentId, sessionId);
  const monthly = all(db, `SELECT substr(date,1,7) month, COUNT(*) total, SUM(status IN ('present','late')) attended, SUM(status='absent') absent
      FROM attendance_records WHERE student_id = ? AND session_id = ? GROUP BY month ORDER BY month`, studentId, sessionId);
  return { summary, records, monthly, threshold: attendanceSettings(db).threshold };
}

export function studentResults(db: DB, studentId: number, includeUnpublished: boolean) {
  const s = get<{ class_id: number; session_id: number }>(db, 'SELECT class_id, session_id FROM student_profiles WHERE id = ?', studentId);
  if (!s) throw notFound('Student not found.');
  const exams = all<any>(db, `SELECT id FROM examinations WHERE class_id = ? AND session_id = ? ${includeUnpublished ? '' : "AND status = 'published'"} ORDER BY start_date`, s.class_id, s.session_id);
  return exams.map((e) => reportCard(db, e.id, studentId));
}

export function studentAssignments(db: DB, studentId: number) {
  const s = get<{ class_id: number; session_id: number }>(db, 'SELECT class_id, session_id FROM student_profiles WHERE id = ?', studentId);
  if (!s) throw notFound('Student not found.');
  const t = today(db);
  return all<any>(db, `SELECT a.id, a.title, a.description, a.kind, a.due_date, a.max_marks, a.created_at, sub.name subject, u.full_name teacher,
      ss.id submission_id, ss.submitted_at, ss.is_late, ss.marks, ss.feedback, ss.content
      FROM assignments a JOIN subjects sub ON sub.id = a.subject_id
      LEFT JOIN teacher_profiles tp ON tp.id = a.teacher_id LEFT JOIN users u ON u.id = tp.user_id
      LEFT JOIN assignment_submissions ss ON ss.assignment_id = a.id AND ss.student_id = ?
      WHERE a.class_id = ? AND a.session_id = ? ORDER BY a.due_date DESC`, studentId, s.class_id, s.session_id)
    .map((a) => ({ ...a, state: a.submission_id ? (a.marks != null ? 'graded' : 'submitted') : a.due_date < t ? 'overdue' : 'pending' }));
}

export function studentFees(db: DB, studentId: number) {
  const records = all<any>(db, `SELECT id, title, period, amount, discount, amount_paid, due_date, status,
      ROUND(amount - discount - amount_paid, 2) balance FROM fee_records WHERE student_id = ? ORDER BY due_date DESC`, studentId);
  const payments = all(db, `SELECT p.id, p.amount, p.paid_on, p.method, p.receipt_no, f.title, f.period FROM fee_payments p
      JOIN fee_records f ON f.id = p.fee_record_id WHERE f.student_id = ? ORDER BY p.paid_on DESC`, studentId);
  const outstanding = records.reduce((a, r) => a + Math.max(0, r.balance), 0);
  return { records, payments, outstanding: Math.round(outstanding * 100) / 100, overdue: records.filter((r) => r.status === 'overdue').length };
}

export function studentFeedback(db: DB, studentId: number) {
  return all(db, `SELECT f.id, f.comment, f.created_at, u.full_name teacher, s.name subject FROM teacher_feedback f
      JOIN teacher_profiles tp ON tp.id = f.teacher_id JOIN users u ON u.id = tp.user_id LEFT JOIN subjects s ON s.id = f.subject_id
      WHERE f.student_id = ? ORDER BY f.created_at DESC`, studentId);
}

export function classTimetable(db: DB, classId: number, sessionId: number) {
  return all(db, `SELECT t.id, t.day_of_week, t.start_time, t.end_time, t.room, s.name subject, s.id subject_id, u.full_name teacher, t.teacher_id, c.name class_name, t.class_id
      FROM timetables t JOIN subjects s ON s.id = t.subject_id JOIN classes c ON c.id = t.class_id
      LEFT JOIN teacher_profiles tp ON tp.id = t.teacher_id LEFT JOIN users u ON u.id = tp.user_id
      WHERE t.class_id = ? AND t.session_id = ? ORDER BY t.day_of_week, t.start_time`, classId, sessionId);
}

export function studentOverview(db: DB, studentId: number) {
  const p = studentProfile(db, studentId);
  const att = studentAttendance(db, studentId, p.session_id);
  const hw = studentAssignments(db, studentId);
  const fees = studentFees(db, studentId);
  const results = studentResults(db, studentId, false);
  return {
    profile: p,
    attendance: { ...att.summary, threshold: att.threshold, monthly: att.monthly },
    homework: { pending: hw.filter((h) => h.state === 'pending').sort((a, b) => a.due_date.localeCompare(b.due_date)).slice(0, 5), overdue: hw.filter((h) => h.state === 'overdue').length },
    fees: { outstanding: fees.outstanding, overdue: fees.overdue },
    latest_result: results.length ? results[results.length - 1] : null,
    trend: results.map((r) => ({ exam: r.exam.name, percentage: r.percentage })),
    timetable: classTimetable(db, p.class_id, p.session_id),
  };
}
