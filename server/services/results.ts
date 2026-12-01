import { all, get, getSetting, run, tx, type DB } from '../db.ts';
import { DEFAULT_GRADING, gradeFor, type GradeRule } from '../../shared/school.ts';
import { notify, round2, studentUserIds } from '../lib/util.ts';
import { bad, notFound } from '../lib/http.ts';

export const gradingRules = (db: DB): GradeRule[] => getSetting(db, 'grading_rules', DEFAULT_GRADING);

export interface SubjectLine { subject_id: number; subject: string; marks_obtained: number | null; max_marks: number; percentage: number | null; grade: string | null; remarks: string }
export interface ReportCard {
  exam: { id: number; name: string; term: string; status: string; start_date: string; end_date: string; published_at: string | null };
  student: { id: number; full_name: string; roll_no: number; admission_no: string; class_name: string; session: string };
  subjects: SubjectLine[];
  total_obtained: number; total_max: number; percentage: number; grade: string; remark: string;
  complete: boolean; position: number | null; class_size: number;
  attendance_percentage: number | null;
}

/** Totals for every student in an exam (used for class ranking). */
export function examTotals(db: DB, examId: number) {
  return all<{ student_id: number; obtained: number; max: number }>(db,
    `SELECT student_id, SUM(marks_obtained) obtained, SUM(max_marks) max FROM examination_results WHERE examination_id = ? GROUP BY student_id`, examId);
}

export function computeRanks(rows: { student_id: number; obtained: number; max: number }[]): Map<number, number> {
  const scored = rows.map((r) => ({ id: r.student_id, pct: r.max ? r.obtained / r.max : 0 })).sort((a, b) => b.pct - a.pct);
  const ranks = new Map<number, number>();
  scored.forEach((s, i) => ranks.set(s.id, i > 0 && Math.abs(s.pct - scored[i - 1].pct) < 1e-9 ? ranks.get(scored[i - 1].id)! : i + 1));
  return ranks;
}

export function reportCard(db: DB, examId: number, studentId: number): ReportCard {
  const exam = get<any>(db, 'SELECT id, name, term, status, start_date, end_date, published_at, class_id, session_id FROM examinations WHERE id = ?', examId);
  if (!exam) throw notFound('Examination not found.');
  const student = get<any>(db, `SELECT sp.id, u.full_name, sp.roll_no, sp.admission_no, c.name class_name, a.name session
                                FROM student_profiles sp JOIN users u ON u.id = sp.user_id JOIN classes c ON c.id = sp.class_id
                                JOIN academic_sessions a ON a.id = sp.session_id WHERE sp.id = ?`, studentId);
  if (!student) throw notFound('Student not found.');
  const rules = gradingRules(db);
  const lines = all<any>(db, `SELECT cs.subject_id, s.name subject, cs.max_marks cs_max, r.marks_obtained, r.max_marks, r.remarks
                              FROM class_subjects cs JOIN subjects s ON s.id = cs.subject_id
                              LEFT JOIN examination_results r ON r.subject_id = cs.subject_id AND r.examination_id = ? AND r.student_id = ?
                              WHERE cs.class_id = ? ORDER BY s.name`, examId, studentId, exam.class_id);
  const subjects: SubjectLine[] = lines.map((l) => {
    const max = l.max_marks ?? l.cs_max;
    const pct = l.marks_obtained == null ? null : round2((l.marks_obtained / max) * 100);
    return { subject_id: l.subject_id, subject: l.subject, marks_obtained: l.marks_obtained, max_marks: max, percentage: pct, grade: pct == null ? null : gradeFor(pct, rules).grade, remarks: l.remarks ?? '' };
  });
  const entered = subjects.filter((s) => s.marks_obtained != null);
  const total_obtained = round2(entered.reduce((a, s) => a + (s.marks_obtained ?? 0), 0));
  const total_max = entered.reduce((a, s) => a + s.max_marks, 0);
  const percentage = total_max ? round2((total_obtained / total_max) * 100) : 0;
  const g = gradeFor(percentage, rules);
  const totals = examTotals(db, examId);
  const ranks = computeRanks(totals);
  const att = get<{ percentage: number }>(db, 'SELECT percentage FROM attendance_summaries WHERE student_id = ? AND session_id = ?', studentId, exam.session_id);
  return {
    exam: { id: exam.id, name: exam.name, term: exam.term, status: exam.status, start_date: exam.start_date, end_date: exam.end_date, published_at: exam.published_at },
    student, subjects, total_obtained, total_max, percentage, grade: g.grade, remark: g.remark,
    complete: entered.length === subjects.length && subjects.length > 0,
    position: ranks.get(studentId) ?? null, class_size: totals.length,
    attendance_percentage: att?.percentage ?? null,
  };
}

/** Saves marks for one subject. Validates bounds and enrolment. */
export function saveMarks(db: DB, args: { examId: number; subjectId: number; enteredBy: number; marks: { student_id: number; marks_obtained: number | null; remarks?: string }[] }) {
  const exam = get<any>(db, 'SELECT id, class_id, session_id, status FROM examinations WHERE id = ?', args.examId);
  if (!exam) throw notFound('Examination not found.');
  const cs = get<{ max_marks: number }>(db, 'SELECT max_marks FROM class_subjects WHERE class_id = ? AND subject_id = ?', exam.class_id, args.subjectId);
  if (!cs) throw bad('This subject is not taught in the examination’s class.');
  const enrolled = new Set(all<{ id: number }>(db, 'SELECT id FROM student_profiles WHERE class_id = ? AND session_id = ?', exam.class_id, exam.session_id).map((r) => r.id));
  const errors: Record<string, string> = {};
  for (const m of args.marks) {
    if (!enrolled.has(m.student_id)) errors[m.student_id] = 'Student is not in this class.';
    else if (m.marks_obtained != null && (typeof m.marks_obtained !== 'number' || Number.isNaN(m.marks_obtained) || m.marks_obtained < 0 || m.marks_obtained > cs.max_marks))
      errors[m.student_id] = `Marks must be between 0 and ${cs.max_marks}.`;
  }
  if (Object.keys(errors).length) throw bad('Some marks are invalid.', errors);
  return tx(db, () => {
    let saved = 0;
    for (const m of args.marks) {
      if (m.marks_obtained == null) {
        run(db, 'DELETE FROM examination_results WHERE examination_id = ? AND student_id = ? AND subject_id = ?', args.examId, m.student_id, args.subjectId);
        continue;
      }
      run(db, `INSERT INTO examination_results(examination_id, student_id, subject_id, marks_obtained, max_marks, remarks, entered_by)
               VALUES (?,?,?,?,?,?,?) ON CONFLICT(examination_id, student_id, subject_id)
               DO UPDATE SET marks_obtained=excluded.marks_obtained, max_marks=excluded.max_marks, remarks=excluded.remarks,
                             entered_by=excluded.entered_by, updated_at=datetime('now')`,
        args.examId, m.student_id, args.subjectId, round2(m.marks_obtained), cs.max_marks, String(m.remarks ?? '').slice(0, 200), args.enteredBy);
      saved++;
    }
    if (exam.status === 'scheduled') run(db, `UPDATE examinations SET status = 'marking' WHERE id = ?`, args.examId);
    return { saved };
  });
}

/** Marks an exam as published and notifies each student and their linked parents. */
export function publishExam(db: DB, examId: number): { notified: number; students: number } {
  const exam = get<any>(db, `SELECT e.*, c.name class_name FROM examinations e JOIN classes c ON c.id = e.class_id WHERE e.id = ?`, examId);
  if (!exam) throw notFound('Examination not found.');
  const students = all<{ student_id: number }>(db, 'SELECT DISTINCT student_id FROM examination_results WHERE examination_id = ?', examId);
  if (!students.length) throw bad('No marks have been entered for this examination yet.');
  return tx(db, () => {
    run(db, `UPDATE examinations SET status = 'published', published_at = COALESCE(published_at, datetime('now')) WHERE id = ?`, examId);
    let notified = 0;
    for (const s of students) {
      const ids = studentUserIds(db, s.student_id);
      notified += notify(db, ids.student, { type: 'result', title: `${exam.name} results are out`, body: `Your ${exam.class_name} report card is now available.`, link: '/student/results', dedupeKey: `result:${examId}` });
      notified += notify(db, ids.parents, { type: 'result', title: `${exam.name} results published`, body: `Your child's ${exam.class_name} report card is now available.`, link: '/parent/results', dedupeKey: `result:${examId}:${s.student_id}` });
    }
    return { notified, students: students.length };
  });
}
