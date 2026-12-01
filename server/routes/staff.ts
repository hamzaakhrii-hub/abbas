// Endpoints shared by administrators and teachers. Teachers are limited to their assigned classes/subjects.
import { all, currentSession, get, run, today } from '../db.ts';
import { Router, bad, forbidden, int, notFound, optInt, requireFields, type Ctx } from '../lib/http.ts';
import { assertClassAccess, assertSubjectAccess, canViewStudent, requireRole, teacherClassIds, teacherOf } from '../lib/auth.ts';
import { audit, notify, saveUpload, studentUserIds } from '../lib/util.ts';
import { markAttendance } from '../services/attendance.ts';
import { computeRanks, examTotals, reportCard, saveMarks } from '../services/results.ts';
import { studentAttendance, studentFeedback, studentFees, studentProfile, studentResults, studentAssignments } from '../services/studentData.ts';
import { isValidDate, str } from '../../shared/validation.ts';

const staff = requireRole('admin', 'teacher');

function accessibleClasses(ctx: Ctx) {
  const s = currentSession(ctx.db);
  const ids = ctx.user!.role === 'admin' ? null : teacherClassIds(ctx.db, ctx.user!.id, s.id);
  const rows = all<any>(ctx.db, `SELECT c.id, c.grade, c.name, c.room,
      (SELECT COUNT(*) FROM student_profiles sp JOIN users u ON u.id = sp.user_id WHERE sp.class_id = c.id AND sp.session_id = ? AND u.is_active = 1) students
      FROM classes c WHERE c.is_active = 1 ORDER BY c.grade`, s.id);
  const t = ctx.user!.role === 'teacher' ? teacherOf(ctx.db, ctx.user!.id) : null;
  return rows.filter((c) => ids === null || ids.includes(c.id)).map((c) => ({
    ...c,
    subjects: t && !t.can_manage_all_classes
      ? all(ctx.db, `SELECT s.id, s.name, ta.is_class_teacher FROM teacher_assignments ta JOIN subjects s ON s.id = ta.subject_id WHERE ta.teacher_id = ? AND ta.class_id = ? AND ta.session_id = ? ORDER BY s.name`, t.id, c.id, s.id)
      : all(ctx.db, `SELECT s.id, s.name, 0 is_class_teacher FROM class_subjects cs JOIN subjects s ON s.id = cs.subject_id WHERE cs.class_id = ? ORDER BY s.name`, c.id),
  }));
}

function classStudents(ctx: Ctx, classId: number) {
  const s = currentSession(ctx.db);
  return all(ctx.db, `SELECT sp.id, u.full_name, sp.roll_no, sp.admission_no, sp.gender, sp.guardian_name, sp.guardian_phone,
      COALESCE(a.percentage, 100) attendance_pct, COALESCE(a.below_threshold, 0) below_threshold
      FROM student_profiles sp JOIN users u ON u.id = sp.user_id
      LEFT JOIN attendance_summaries a ON a.student_id = sp.id AND a.session_id = sp.session_id
      WHERE sp.class_id = ? AND sp.session_id = ? AND u.is_active = 1 ORDER BY sp.roll_no`, classId, s.id);
}

function loadAssignment(ctx: Ctx, id: number) {
  const a = get<any>(ctx.db, 'SELECT * FROM assignments WHERE id = ?', id);
  if (!a) throw notFound('Assignment not found.');
  assertSubjectAccess(ctx, a.class_id, a.subject_id, a.session_id);
  return a;
}

export function staffRoutes() {
  const r = new Router('/api/staff');

  r.get('/classes', staff, (ctx) => accessibleClasses(ctx));

  r.get('/classes/:id/students', staff, (ctx) => {
    const classId = int(ctx.params.id);
    assertClassAccess(ctx, classId, currentSession(ctx.db).id);
    return classStudents(ctx, classId);
  });

  r.get('/students/:id', staff, (ctx) => {
    const id = int(ctx.params.id);
    if (!canViewStudent(ctx, id)) throw forbidden('This student is not in one of your classes.');
    const p = studentProfile(ctx.db, id);
    return {
      profile: p,
      attendance: studentAttendance(ctx.db, id, p.session_id),
      results: studentResults(ctx.db, id, true),
      assignments: studentAssignments(ctx.db, id),
      feedback: studentFeedback(ctx.db, id),
      fees: ctx.user!.role === 'admin' ? studentFees(ctx.db, id) : null,
    };
  });

  // ---------- attendance ----------
  r.get('/attendance', staff, (ctx) => {
    const classId = int(ctx.query.get('class_id'), 'class');
    const date = ctx.query.get('date') ?? today(ctx.db);
    if (!isValidDate(date)) throw bad('Invalid date.');
    const s = currentSession(ctx.db);
    assertClassAccess(ctx, classId, s.id);
    const students = all<any>(ctx.db, `SELECT sp.id, u.full_name, sp.roll_no, ar.status, ar.remarks, COALESCE(sum.percentage, 100) attendance_pct
        FROM student_profiles sp JOIN users u ON u.id = sp.user_id
        LEFT JOIN attendance_records ar ON ar.student_id = sp.id AND ar.date = ?
        LEFT JOIN attendance_summaries sum ON sum.student_id = sp.id AND sum.session_id = sp.session_id
        WHERE sp.class_id = ? AND sp.session_id = ? AND u.is_active = 1 ORDER BY sp.roll_no`, date, classId, s.id);
    return { date, class_id: classId, marked: students.some((x) => x.status), students };
  });

  r.post('/attendance', staff, (ctx) => {
    const classId = int(ctx.body?.class_id, 'class');
    const date = str(ctx.body?.date);
    if (!isValidDate(date)) throw bad('Invalid date.');
    if (date > today(ctx.db)) throw bad('Attendance cannot be marked for a future date.');
    const s = currentSession(ctx.db);
    if (date < s.start_date || date > s.end_date) throw bad('Date is outside the current academic session.');
    assertClassAccess(ctx, classId, s.id);
    const entries = Array.isArray(ctx.body?.entries) ? ctx.body.entries.map((e: any) => ({ student_id: Number(e.student_id), status: str(e.status), remarks: str(e.remarks) })) : [];
    if (!entries.length) throw bad('No attendance entries supplied.');
    const result = markAttendance(ctx.db, { classId, sessionId: s.id, date, entries, markedBy: ctx.user!.id });
    audit(ctx, 'mark', 'attendance', classId, { date, count: entries.length });
    return result;
  });

  r.get('/attendance/history', staff, (ctx) => {
    const classId = int(ctx.query.get('class_id'), 'class');
    const s = currentSession(ctx.db);
    assertClassAccess(ctx, classId, s.id);
    return all(ctx.db, `SELECT date, COUNT(*) total, SUM(status='present') present, SUM(status='absent') absent, SUM(status='late') late, SUM(status='leave') leave,
        ROUND(100.0 * SUM(status IN ('present','late')) / NULLIF(SUM(status != 'leave'), 0), 1) pct, MAX(u.full_name) marked_by
        FROM attendance_records ar LEFT JOIN users u ON u.id = ar.marked_by
        WHERE ar.class_id = ? AND ar.session_id = ? GROUP BY date ORDER BY date DESC LIMIT 120`, classId, s.id);
  });

  // ---------- examinations & marks ----------
  r.get('/exams', staff, (ctx) => {
    const s = currentSession(ctx.db);
    const classIds = accessibleClasses(ctx).map((c) => c.id);
    const classId = optInt(ctx.query.get('class_id'));
    return all<any>(ctx.db, `SELECT e.id, e.name, e.term, e.start_date, e.end_date, e.status, e.published_at, e.class_id, c.name class_name,
        (SELECT COUNT(DISTINCT student_id) FROM examination_results r WHERE r.examination_id = e.id) students_marked
        FROM examinations e JOIN classes c ON c.id = e.class_id WHERE e.session_id = ? AND (? IS NULL OR e.class_id = ?) ORDER BY e.start_date DESC, c.grade`, s.id, classId, classId)
      .filter((e) => classIds.includes(e.class_id));
  });

  r.get('/exams/:id/marks', staff, (ctx) => {
    const exam = get<any>(ctx.db, 'SELECT * FROM examinations WHERE id = ?', int(ctx.params.id));
    if (!exam) throw notFound('Examination not found.');
    const subjectId = int(ctx.query.get('subject_id'), 'subject');
    assertSubjectAccess(ctx, exam.class_id, subjectId, exam.session_id);
    const cs = get<any>(ctx.db, 'SELECT max_marks FROM class_subjects WHERE class_id = ? AND subject_id = ?', exam.class_id, subjectId);
    if (!cs) throw bad('Subject is not part of this class.');
    const students = all(ctx.db, `SELECT sp.id, u.full_name, sp.roll_no, r.marks_obtained, r.remarks FROM student_profiles sp JOIN users u ON u.id = sp.user_id
        LEFT JOIN examination_results r ON r.student_id = sp.id AND r.examination_id = ? AND r.subject_id = ?
        WHERE sp.class_id = ? AND sp.session_id = ? AND u.is_active = 1 ORDER BY sp.roll_no`, exam.id, subjectId, exam.class_id, exam.session_id);
    return { exam, max_marks: cs.max_marks, students, locked: exam.status === 'published' && ctx.user!.role !== 'admin' };
  });

  r.post('/exams/:id/marks', staff, (ctx) => {
    const examId = int(ctx.params.id);
    const exam = get<any>(ctx.db, 'SELECT * FROM examinations WHERE id = ?', examId);
    if (!exam) throw notFound('Examination not found.');
    const subjectId = int(ctx.body?.subject_id, 'subject');
    assertSubjectAccess(ctx, exam.class_id, subjectId, exam.session_id);
    if (exam.status === 'published' && ctx.user!.role !== 'admin') throw forbidden('Results are published. Ask an administrator to make corrections.');
    const marks = (Array.isArray(ctx.body?.marks) ? ctx.body.marks : []).map((m: any) => ({
      student_id: Number(m.student_id),
      marks_obtained: m.marks_obtained === '' || m.marks_obtained == null ? null : Number(m.marks_obtained),
      remarks: str(m.remarks),
    }));
    const out = saveMarks(ctx.db, { examId, subjectId, marks, enteredBy: ctx.user!.id });
    audit(ctx, 'enter_marks', 'examination', examId, { subject_id: subjectId, saved: out.saved });
    return out;
  });

  r.get('/exams/:id/results', staff, (ctx) => {
    const exam = get<any>(ctx.db, 'SELECT e.*, c.name class_name FROM examinations e JOIN classes c ON c.id = e.class_id WHERE e.id = ?', int(ctx.params.id));
    if (!exam) throw notFound('Examination not found.');
    assertClassAccess(ctx, exam.class_id, exam.session_id);
    const students = all<{ id: number }>(ctx.db, `SELECT sp.id FROM student_profiles sp JOIN users u ON u.id = sp.user_id WHERE sp.class_id = ? AND sp.session_id = ? AND u.is_active = 1 ORDER BY sp.roll_no`, exam.class_id, exam.session_id);
    const subjects = all(ctx.db, `SELECT s.id, s.name, cs.max_marks FROM class_subjects cs JOIN subjects s ON s.id = cs.subject_id WHERE cs.class_id = ? ORDER BY s.name`, exam.class_id);
    const progress = all(ctx.db, `SELECT subject_id, COUNT(*) entered FROM examination_results WHERE examination_id = ? GROUP BY subject_id`, exam.id);
    const ranks = computeRanks(examTotals(ctx.db, exam.id));
    const cards = students.map((s) => reportCard(ctx.db, exam.id, s.id));
    return { exam, subjects, progress, rows: cards.map((c) => ({ student: c.student, subjects: c.subjects, total: c.total_obtained, max: c.total_max, percentage: c.percentage, grade: c.grade, position: ranks.get(c.student.id) ?? null, complete: c.complete })) };
  });

  // ---------- homework & assignments ----------
  r.get('/assignments', staff, (ctx) => {
    const s = currentSession(ctx.db);
    const classIds = accessibleClasses(ctx).map((c) => c.id);
    const t = ctx.user!.role === 'teacher' ? teacherOf(ctx.db, ctx.user!.id) : null;
    const classId = optInt(ctx.query.get('class_id'));
    return all<any>(ctx.db, `SELECT a.*, c.name class_name, sub.name subject, u.full_name teacher,
        (SELECT COUNT(*) FROM assignment_submissions x WHERE x.assignment_id = a.id) submissions,
        (SELECT COUNT(*) FROM assignment_submissions x WHERE x.assignment_id = a.id AND x.marks IS NULL) ungraded,
        (SELECT COUNT(*) FROM student_profiles sp JOIN users uu ON uu.id = sp.user_id WHERE sp.class_id = a.class_id AND sp.session_id = a.session_id AND uu.is_active = 1) class_size
        FROM assignments a JOIN classes c ON c.id = a.class_id JOIN subjects sub ON sub.id = a.subject_id
        LEFT JOIN teacher_profiles tp ON tp.id = a.teacher_id LEFT JOIN users u ON u.id = tp.user_id
        WHERE a.session_id = ? AND (? IS NULL OR a.class_id = ?) ORDER BY a.due_date DESC`, s.id, classId, classId)
      .filter((a) => classIds.includes(a.class_id) && (!t || t.can_manage_all_classes || a.teacher_id === t.id || !!get(ctx.db, 'SELECT 1 FROM teacher_assignments WHERE teacher_id = ? AND class_id = ? AND subject_id = ? AND session_id = ?', t.id, a.class_id, a.subject_id, s.id)));
  });

  const readAssignment = (ctx: Ctx) => {
    const d = { class_id: Number(ctx.body?.class_id), subject_id: Number(ctx.body?.subject_id), title: str(ctx.body?.title), description: str(ctx.body?.description),
      kind: str(ctx.body?.kind) || 'homework', due_date: str(ctx.body?.due_date), max_marks: Number(ctx.body?.max_marks ?? 10) };
    const e: Record<string, string> = {};
    if (!Number.isInteger(d.class_id) || d.class_id <= 0) e.class_id = 'Select a class.';
    if (!Number.isInteger(d.subject_id) || d.subject_id <= 0) e.subject_id = 'Select a subject.';
    if (d.title.length < 3 || d.title.length > 150) e.title = 'Title should be 3–150 characters.';
    if (d.description.length > 3000) e.description = 'Description is too long.';
    if (!['homework', 'assignment', 'project'].includes(d.kind)) e.kind = 'Invalid type.';
    if (!isValidDate(d.due_date)) e.due_date = 'Choose a due date.';
    if (!Number.isInteger(d.max_marks) || d.max_marks < 1 || d.max_marks > 100) e.max_marks = 'Max marks must be 1–100.';
    requireFields(e);
    return d;
  };

  r.post('/assignments', staff, (ctx) => {
    const d = readAssignment(ctx);
    const s = currentSession(ctx.db);
    assertSubjectAccess(ctx, d.class_id, d.subject_id, s.id);
    if (d.due_date < today(ctx.db)) throw bad('Due date cannot be in the past.', { due_date: 'Choose today or a later date.' });
    const t = teacherOf(ctx.db, ctx.user!.id);
    const id = run(ctx.db, 'INSERT INTO assignments(session_id, class_id, subject_id, teacher_id, title, description, kind, due_date, max_marks) VALUES (?,?,?,?,?,?,?,?,?)',
      s.id, d.class_id, d.subject_id, t?.id ?? null, d.title, d.description, d.kind, d.due_date, d.max_marks).id;
    const studentUsers = all<{ user_id: number }>(ctx.db, `SELECT sp.user_id FROM student_profiles sp JOIN users u ON u.id = sp.user_id WHERE sp.class_id = ? AND sp.session_id = ? AND u.is_active = 1`, d.class_id, s.id).map((x) => x.user_id);
    const subject = get<{ name: string }>(ctx.db, 'SELECT name FROM subjects WHERE id = ?', d.subject_id)!.name;
    notify(ctx.db, studentUsers, { type: 'homework', title: `New ${d.kind}: ${d.title}`, body: `${subject} · due ${d.due_date}`, link: '/student/homework', dedupeKey: `hw-new:${id}` });
    audit(ctx, 'create', 'assignment', id, { title: d.title });
    return { id };
  });

  r.put('/assignments/:id', staff, (ctx) => {
    const a = loadAssignment(ctx, int(ctx.params.id));
    const d = readAssignment(ctx);
    if (d.class_id !== a.class_id || d.subject_id !== a.subject_id) assertSubjectAccess(ctx, d.class_id, d.subject_id, a.session_id);
    run(ctx.db, 'UPDATE assignments SET class_id=?, subject_id=?, title=?, description=?, kind=?, due_date=?, max_marks=? WHERE id = ?',
      d.class_id, d.subject_id, d.title, d.description, d.kind, d.due_date, d.max_marks, a.id);
    audit(ctx, 'update', 'assignment', a.id);
    return { ok: true };
  });

  r.delete('/assignments/:id', staff, (ctx) => {
    const a = loadAssignment(ctx, int(ctx.params.id));
    run(ctx.db, 'DELETE FROM assignments WHERE id = ?', a.id);
    audit(ctx, 'delete', 'assignment', a.id, { title: a.title });
    return { ok: true };
  });

  r.get('/assignments/:id/submissions', staff, (ctx) => {
    const a = loadAssignment(ctx, int(ctx.params.id));
    const rows = all(ctx.db, `SELECT sp.id student_id, u.full_name, sp.roll_no, x.id, x.content, x.submitted_at, x.is_late, x.marks, x.feedback
        FROM student_profiles sp JOIN users u ON u.id = sp.user_id
        LEFT JOIN assignment_submissions x ON x.student_id = sp.id AND x.assignment_id = ?
        WHERE sp.class_id = ? AND sp.session_id = ? AND u.is_active = 1 ORDER BY sp.roll_no`, a.id, a.class_id, a.session_id);
    return { assignment: a, rows };
  });

  r.post('/submissions/:id/grade', staff, (ctx) => {
    const sub = get<any>(ctx.db, 'SELECT * FROM assignment_submissions WHERE id = ?', int(ctx.params.id));
    if (!sub) throw notFound('Submission not found.');
    const a = loadAssignment(ctx, sub.assignment_id);
    const marks = Number(ctx.body?.marks);
    if (!Number.isFinite(marks) || marks < 0 || marks > a.max_marks) throw bad(`Marks must be between 0 and ${a.max_marks}.`);
    run(ctx.db, `UPDATE assignment_submissions SET marks = ?, feedback = ?, graded_by = ?, graded_at = datetime('now') WHERE id = ?`, marks, str(ctx.body?.feedback).slice(0, 500), ctx.user!.id, sub.id);
    notify(ctx.db, studentUserIds(ctx.db, sub.student_id).student, { type: 'homework', title: `Graded: ${a.title}`, body: `You scored ${marks}/${a.max_marks}.`, link: '/student/homework', dedupeKey: `hw-graded:${sub.id}:${marks}` });
    audit(ctx, 'grade', 'assignment_submission', sub.id, { marks });
    return { ok: true };
  });

  // ---------- study materials ----------
  r.get('/materials', staff, (ctx) => {
    const classIds = accessibleClasses(ctx).map((c) => c.id);
    return all<any>(ctx.db, `SELECT m.id, m.title, m.description, m.file_name, m.mime_type, m.created_at, m.class_id, c.name class_name, s.name subject, u.full_name uploaded_by
        FROM study_materials m JOIN classes c ON c.id = m.class_id JOIN subjects s ON s.id = m.subject_id LEFT JOIN users u ON u.id = m.uploaded_by ORDER BY m.created_at DESC`)
      .filter((m) => classIds.includes(m.class_id));
  });

  r.post('/materials', staff, (ctx) => {
    const classId = int(ctx.body?.class_id, 'class');
    const subjectId = int(ctx.body?.subject_id, 'subject');
    const title = str(ctx.body?.title);
    if (title.length < 3 || title.length > 150) throw bad('Title should be 3–150 characters.', { title: 'Required.' });
    assertSubjectAccess(ctx, classId, subjectId, currentSession(ctx.db).id);
    const f = saveUpload(ctx.cfg.uploadDir, ctx.body?.file, { allowed: ['application/pdf', 'image/png', 'image/jpeg'], maxBytes: 5 * 1024 * 1024 });
    if (!f) throw bad('Attach a PDF or image file.', { file: 'Required.' });
    const id = run(ctx.db, 'INSERT INTO study_materials(class_id, subject_id, uploaded_by, title, description, file_path, file_name, mime_type) VALUES (?,?,?,?,?,?,?,?)',
      classId, subjectId, ctx.user!.id, title, str(ctx.body?.description).slice(0, 500), f.storedName, f.originalName, f.mime).id;
    audit(ctx, 'upload', 'study_material', id, { title });
    return { id };
  });

  r.delete('/materials/:id', staff, (ctx) => {
    const m = get<any>(ctx.db, 'SELECT * FROM study_materials WHERE id = ?', int(ctx.params.id));
    if (!m) throw notFound();
    assertSubjectAccess(ctx, m.class_id, m.subject_id, currentSession(ctx.db).id);
    run(ctx.db, 'DELETE FROM study_materials WHERE id = ?', m.id);
    audit(ctx, 'delete', 'study_material', m.id);
    return { ok: true };
  });

  // ---------- teacher feedback ----------
  r.post('/feedback', requireRole('teacher'), (ctx) => {
    const studentId = int(ctx.body?.student_id, 'student');
    if (!canViewStudent(ctx, studentId)) throw forbidden('This student is not in one of your classes.');
    const comment = str(ctx.body?.comment);
    if (comment.length < 5 || comment.length > 1000) throw bad('Feedback should be 5–1000 characters.', { comment: 'Required.' });
    const t = teacherOf(ctx.db, ctx.user!.id)!;
    const subjectId = optInt(ctx.body?.subject_id);
    const id = run(ctx.db, 'INSERT INTO teacher_feedback(student_id, teacher_id, subject_id, comment) VALUES (?,?,?,?)', studentId, t.id, subjectId, comment).id;
    const ids = studentUserIds(ctx.db, studentId);
    notify(ctx.db, ids.parents, { type: 'system', title: 'New teacher feedback', body: `${ctx.user!.full_name} shared feedback about your child.`, link: '/parent/feedback', dedupeKey: `fb:${id}` });
    audit(ctx, 'create', 'teacher_feedback', id);
    return { id };
  });

  return r;
}
