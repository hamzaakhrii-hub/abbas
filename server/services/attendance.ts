import { all, get, getSetting, run, tx, type DB } from '../db.ts';
import { adminIds, classTeacherUserIds, notify, round2, studentUserIds } from '../lib/util.ts';
import { bad } from '../lib/http.ts';

export interface AttendanceSettings { threshold: number; minDays: number }
export const attendanceSettings = (db: DB): AttendanceSettings => ({
  threshold: getSetting(db, 'attendance_threshold', 75),
  minDays: getSetting(db, 'attendance_min_days', 5),
});

/** Late counts as attended; leave is excluded from the denominator. */
export function attendancePercentage(c: { present: number; late: number; absent: number }): number {
  const counted = c.present + c.late + c.absent;
  return counted === 0 ? 100 : round2(((c.present + c.late) / counted) * 100);
}

/** Recomputes the cached summary row. Returns whether the student just dropped below the threshold. */
export function recomputeSummary(db: DB, studentId: number, sessionId: number): { percentage: number; below: boolean; newlyBelow: boolean; total: number } {
  const c = get<any>(db, `SELECT COUNT(*) total,
      SUM(status='present') present, SUM(status='absent') absent, SUM(status='late') late, SUM(status='leave') leave
      FROM attendance_records WHERE student_id = ? AND session_id = ?`, studentId, sessionId)!;
  const counts = { present: c.present ?? 0, absent: c.absent ?? 0, late: c.late ?? 0, leave: c.leave ?? 0 };
  const pct = attendancePercentage(counts);
  const s = attendanceSettings(db);
  const below = c.total >= s.minDays && pct < s.threshold;
  const prev = get<{ below_threshold: number }>(db, 'SELECT below_threshold FROM attendance_summaries WHERE student_id = ? AND session_id = ?', studentId, sessionId);
  run(db, `INSERT INTO attendance_summaries(student_id, session_id, total_days, present_days, absent_days, late_days, leave_days, percentage, below_threshold, updated_at)
           VALUES (?,?,?,?,?,?,?,?,?, datetime('now'))
           ON CONFLICT(student_id, session_id) DO UPDATE SET total_days=excluded.total_days, present_days=excluded.present_days,
             absent_days=excluded.absent_days, late_days=excluded.late_days, leave_days=excluded.leave_days,
             percentage=excluded.percentage, below_threshold=excluded.below_threshold, updated_at=excluded.updated_at`,
    studentId, sessionId, c.total, counts.present, counts.absent, counts.late, counts.leave, pct, below ? 1 : 0);
  return { percentage: pct, below, newlyBelow: below && !prev?.below_threshold, total: c.total };
}

/** Notifies admins, the class teacher and linked parents. Deduplicated per student per month. */
export function alertLowAttendance(db: DB, studentId: number, sessionId: number, pct: number, month: string): number {
  const s = get<any>(db, `SELECT sp.class_id, u.full_name, c.name AS class_name FROM student_profiles sp
                          JOIN users u ON u.id = sp.user_id JOIN classes c ON c.id = sp.class_id WHERE sp.id = ?`, studentId);
  if (!s) return 0;
  const { threshold } = attendanceSettings(db);
  const key = `att-low:${studentId}:${sessionId}:${month}`;
  const staff = [...adminIds(db), ...classTeacherUserIds(db, s.class_id, sessionId)];
  let n = notify(db, staff, {
    type: 'attendance', title: `Low attendance: ${s.full_name} (${s.class_name})`,
    body: `Attendance is ${pct}% — below the ${threshold}% threshold.`, link: `/admin/students/${studentId}`, dedupeKey: key,
  });
  n += notify(db, studentUserIds(db, studentId).parents, {
    type: 'attendance', title: `Attendance concern for ${s.full_name}`,
    body: `Attendance is currently ${pct}%, below the school's ${threshold}% requirement. Please contact the class teacher.`,
    link: '/parent/attendance', dedupeKey: key,
  });
  return n;
}

export interface MarkEntry { student_id: number; status: string; remarks?: string }

/** Upserts a class register for one day, refreshes summaries, and raises threshold alerts. */
export function markAttendance(db: DB, args: { classId: number; sessionId: number; date: string; entries: MarkEntry[]; markedBy: number }) {
  const valid = new Set(all<{ id: number }>(db, `SELECT sp.id FROM student_profiles sp JOIN users u ON u.id = sp.user_id
                                                WHERE sp.class_id = ? AND sp.session_id = ? AND u.is_active = 1`, args.classId, args.sessionId).map((r) => r.id));
  for (const e of args.entries) {
    if (!valid.has(e.student_id)) throw bad(`Student ${e.student_id} is not enrolled in this class.`);
    if (!['present', 'absent', 'late', 'leave'].includes(e.status)) throw bad(`Invalid status "${e.status}".`);
  }
  const alerts: number[] = [];
  const result = tx(db, () => {
    for (const e of args.entries) {
      run(db, `INSERT INTO attendance_records(student_id, class_id, session_id, date, status, remarks, marked_by)
               VALUES (?,?,?,?,?,?,?)
               ON CONFLICT(student_id, date) DO UPDATE SET status=excluded.status, remarks=excluded.remarks,
                 marked_by=excluded.marked_by, marked_at=datetime('now')`,
        e.student_id, args.classId, args.sessionId, args.date, e.status, String(e.remarks ?? '').slice(0, 200), args.markedBy);
    }
    let flagged = 0;
    for (const e of args.entries) {
      const r = recomputeSummary(db, e.student_id, args.sessionId);
      if (r.newlyBelow) { flagged++; alerts.push(e.student_id); alertLowAttendance(db, e.student_id, args.sessionId, r.percentage, args.date.slice(0, 7)); }
    }
    return { saved: args.entries.length, flagged };
  });
  return { ...result, flaggedStudents: alerts };
}
