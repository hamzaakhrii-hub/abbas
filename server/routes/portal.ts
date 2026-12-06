// Teacher, student and parent portals. Every query is scoped to the signed-in user's own records.
import { all, currentSession, get, run, today } from '../db.ts';
import { Router, bad, forbidden, int, notFound } from '../lib/http.ts';
import { canViewStudent, parentOf, requireRole, studentOf, teacherOf } from '../lib/auth.ts';
import { audit, notify } from '../lib/util.ts';
import { myTimetable, upcoming } from './common.ts';
import { studentAssignments, studentAttendance, studentFeedback, studentFees, studentOverview, studentProfile, studentResults } from '../services/studentData.ts';
import { str } from '../../shared/validation.ts';

export function portalRoutes() {
  const r = new Router('/api');

  // ================= teacher =================
  const teacher = requireRole('teacher');
  r.get('/teacher/overview', teacher, (ctx) => {
    const t = teacherOf(ctx.db, ctx.user!.id);
    if (!t) throw notFound('Teacher profile not found.');
    const s = currentSession(ctx.db);
    const d = today(ctx.db);
    const profile = get(ctx.db, `SELECT tp.*, u.full_name, u.email, u.phone, u.username FROM teacher_profiles tp JOIN users u ON u.id = tp.user_id WHERE tp.id = ?`, t.id);
    const assignments = all<any>(ctx.db, `SELECT ta.class_id, c.name class_name, s.name subject, ta.is_class_teacher,
        (SELECT COUNT(*) FROM student_profiles sp JOIN users u ON u.id = sp.user_id WHERE sp.class_id = ta.class_id AND sp.session_id = ta.session_id AND u.is_active = 1) students
        FROM teacher_assignments ta JOIN classes c ON c.id = ta.class_id JOIN subjects s ON s.id = ta.subject_id WHERE ta.teacher_id = ? AND ta.session_id = ? ORDER BY c.grade, s.name`, t.id, s.id);
    const classIds = [...new Set(assignments.map((a) => a.class_id))];
    const attendancePending = classIds.filter((cid) => !get(ctx.db, 'SELECT 1 FROM attendance_records WHERE class_id = ? AND date = ? LIMIT 1', cid, d))
      .map((cid) => assignments.find((a) => a.class_id === cid)!.class_name);
    const ungraded = get<{ c: number }>(ctx.db, `SELECT COUNT(*) c FROM assignment_submissions x JOIN assignments a ON a.id = x.assignment_id WHERE a.teacher_id = ? AND x.marks IS NULL`, t.id)!.c;
    const lowAttendance = classIds.length ? all(ctx.db, `SELECT sp.id, u.full_name, c.name class_name, a.percentage FROM attendance_summaries a JOIN student_profiles sp ON sp.id = a.student_id
        JOIN users u ON u.id = sp.user_id JOIN classes c ON c.id = sp.class_id WHERE a.below_threshold = 1 AND a.session_id = ? AND sp.class_id IN (${classIds.map(() => '?').join(',')}) ORDER BY a.percentage LIMIT 8`, s.id, ...classIds) : [];
    const slots = myTimetable(ctx.db, ctx);
    return { profile, assignments, students_total: new Set(classIds).size ? all(ctx.db, `SELECT COUNT(*) c FROM student_profiles WHERE session_id = ? AND class_id IN (${classIds.map(() => '?').join(',')})`, s.id, ...classIds)[0].c : 0,
      attendance_pending: attendancePending, ungraded, low_attendance: lowAttendance, upcoming: upcoming(slots), today: d };
  });

  // ================= student =================
  const student = requireRole('student');
  const me = (ctx: any) => {
    const sp = studentOf(ctx.db, ctx.user!.id);
    if (!sp) throw notFound('Student profile not found.');
    return sp;
  };
  r.get('/student/overview', student, (ctx) => studentOverview(ctx.db, me(ctx).id));
  r.get('/student/profile', student, (ctx) => studentProfile(ctx.db, me(ctx).id));
  r.get('/student/attendance', student, (ctx) => { const sp = me(ctx); return studentAttendance(ctx.db, sp.id, sp.session_id); });
  r.get('/student/results', student, (ctx) => studentResults(ctx.db, me(ctx).id, false));
  r.get('/student/assignments', student, (ctx) => studentAssignments(ctx.db, me(ctx).id));
  r.get('/student/fees', student, (ctx) => studentFees(ctx.db, me(ctx).id));
  r.get('/student/materials', student, (ctx) => all(ctx.db, `SELECT m.id, m.title, m.description, m.file_name, m.mime_type, m.created_at, s.name subject, u.full_name uploaded_by
      FROM study_materials m JOIN subjects s ON s.id = m.subject_id LEFT JOIN users u ON u.id = m.uploaded_by WHERE m.class_id = ? ORDER BY m.created_at DESC`, me(ctx).class_id));
  r.post('/student/assignments/:id/submit', student, (ctx) => {
    const sp = me(ctx);
    const a = get<any>(ctx.db, 'SELECT * FROM assignments WHERE id = ?', int(ctx.params.id));
    if (!a || a.class_id !== sp.class_id || a.session_id !== sp.session_id) throw notFound('Assignment not found.');
    const content = str(ctx.body?.content);
    if (content.length < 5 || content.length > 5000) throw bad('Your answer should be 5–5000 characters.', { content: 'Required.' });
    const existing = get<any>(ctx.db, 'SELECT id, marks FROM assignment_submissions WHERE assignment_id = ? AND student_id = ?', a.id, sp.id);
    if (existing?.marks != null) throw bad('This work has already been graded and can no longer be changed.');
    const late = today(ctx.db) > a.due_date ? 1 : 0;
    if (existing) run(ctx.db, `UPDATE assignment_submissions SET content = ?, submitted_at = datetime('now'), is_late = ? WHERE id = ?`, content, late, existing.id);
    else run(ctx.db, 'INSERT INTO assignment_submissions(assignment_id, student_id, content, is_late) VALUES (?,?,?,?)', a.id, sp.id, content, late);
    if (a.teacher_id) {
      const tu = get<{ user_id: number }>(ctx.db, 'SELECT user_id FROM teacher_profiles WHERE id = ?', a.teacher_id);
      if (tu && !existing) notify(ctx.db, [tu.user_id], { type: 'homework', title: `New submission: ${a.title}`, body: `${ctx.user!.full_name} submitted${late ? ' (late)' : ''}.`, link: '/teacher/homework', dedupeKey: `hw-sub:${a.id}:${sp.id}` });
    }
    audit(ctx, existing ? 'resubmit' : 'submit', 'assignment', a.id);
    return { ok: true, late: !!late };
  });

  // ================= parent =================
  const parent = requireRole('parent');
  r.get('/parent/children', parent, (ctx) => {
    const p = parentOf(ctx.db, ctx.user!.id);
    if (!p) throw notFound('Parent profile not found.');
    return all(ctx.db, `SELECT sp.id, u.full_name, c.name class_name, sp.roll_no, l.relationship, CASE WHEN sp.photo IS NULL THEN NULL ELSE '/api/students/' || sp.id || '/photo?v=' || substr(sp.photo, 1, 13) END photo_url, COALESCE(a.percentage, 100) attendance_pct,
        COALESCE((SELECT SUM(amount - discount - amount_paid) FROM fee_records f WHERE f.student_id = sp.id AND f.status != 'paid'), 0) fee_balance
        FROM parent_student_links l JOIN student_profiles sp ON sp.id = l.student_id JOIN users u ON u.id = sp.user_id JOIN classes c ON c.id = sp.class_id
        LEFT JOIN attendance_summaries a ON a.student_id = sp.id AND a.session_id = sp.session_id WHERE l.parent_id = ? AND u.is_active = 1 ORDER BY c.grade`, p.id);
  });
  const child = (ctx: any) => {
    const id = int(ctx.params.id, 'student');
    if (!canViewStudent(ctx, id)) throw forbidden('This student is not linked to your account.');
    return id;
  };
  r.get('/parent/children/:id/overview', parent, (ctx) => studentOverview(ctx.db, child(ctx)));
  r.get('/parent/children/:id/attendance', parent, (ctx) => { const id = child(ctx); return studentAttendance(ctx.db, id, studentProfile(ctx.db, id).session_id); });
  r.get('/parent/children/:id/results', parent, (ctx) => studentResults(ctx.db, child(ctx), false));
  r.get('/parent/children/:id/assignments', parent, (ctx) => studentAssignments(ctx.db, child(ctx)).map(({ content, ...rest }) => rest));
  r.get('/parent/children/:id/fees', parent, (ctx) => studentFees(ctx.db, child(ctx)));
  r.get('/parent/children/:id/feedback', parent, (ctx) => studentFeedback(ctx.db, child(ctx)));

  return r;
}
