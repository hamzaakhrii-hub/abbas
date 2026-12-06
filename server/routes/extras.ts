// Leave applications, staff attendance, complaints & suggestions, new session / promotion, ID cards and certificates.
import fs from 'node:fs';
import path from 'node:path';
import { all, currentSession, get, run, today, tx } from '../db.ts';
import { Router, RawResponse, bad, forbidden, int, notFound, type Ctx } from '../lib/http.ts';
import { assertClassAccess, canViewStudent, parentOf, requireAuth, requireRole, studentOf, teacherOf } from '../lib/auth.ts';
import { addDays, adminIds, audit, classTeacherUserIds, mimeFor, notify, saveUpload, studentUserIds } from '../lib/util.ts';
import { recomputeSummary } from '../services/attendance.ts';
import { amountInWords } from '../services/challan.ts';
import { TEMPLATE_CSV, previewImport, readSheet, runImport } from '../services/importer.ts';
import { schoolInfo } from './public.ts';
import { DATE_RE, isValidDate, str } from '../../shared/validation.ts';

const admin = requireRole('admin');
const staff = requireRole('admin', 'teacher');

const dateOf = (v: unknown, field: string) => {
  const s = str(v);
  if (!DATE_RE.test(s) || !isValidDate(s)) throw bad('Please check the highlighted fields.', { [field]: 'Enter a valid date.' });
  return s;
};

/** Students the signed-in user may apply leave for. */
function ownStudentIds(ctx: Ctx): number[] {
  const u = ctx.user!;
  if (u.role === 'student') { const s = studentOf(ctx.db, u.id); return s ? [s.id] : []; }
  if (u.role === 'parent') {
    const p = parentOf(ctx.db, u.id);
    return p ? all<{ student_id: number }>(ctx.db, 'SELECT student_id FROM parent_student_links WHERE parent_id = ?', p.id).map((r) => r.student_id) : [];
  }
  return [];
}

const LEAVE_SELECT = `SELECT l.*, u.full_name student_name, sp.roll_no, c.name class_name, sp.class_id, rb.full_name requested_by_name, db.full_name decided_by_name
  FROM leave_requests l JOIN student_profiles sp ON sp.id = l.student_id JOIN users u ON u.id = sp.user_id JOIN classes c ON c.id = sp.class_id
  LEFT JOIN users rb ON rb.id = l.requested_by LEFT JOIN users db ON db.id = l.decided_by`;

/** School days (Mon–Sat) between two dates, inclusive. */
function schoolDays(from: string, to: string): string[] {
  const out: string[] = [];
  for (let d = from; d <= to && out.length < 62; d = addDays(d, 1)) if (new Date(d + 'T00:00:00Z').getUTCDay() !== 0) out.push(d);
  return out;
}

/** Private URL of a student's photo (null if none). The ?v= part changes when the photo changes, so browsers refresh it. */
export const photoUrl = (id: number, photo: string | null | undefined) => (photo ? `/api/students/${id}/photo?v=${photo.slice(0, 13)}` : null);
const photoDir = (ctx: Ctx) => path.join(ctx.cfg.uploadDir, 'photos');

export function extrasRoutes() {
  const r = new Router('/api');

  // ======================= Bulk student import (Excel / CSV) =======================
  r.get('/admin/students/import-template', admin, () => new RawResponse('\uFEFF' + TEMPLATE_CSV, { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': 'attachment; filename="students-import-template.csv"' }));
  r.post('/admin/students/import', admin, (ctx) => {
    const raw = String(ctx.body?.file?.data ?? '').replace(/^data:[^;]+;base64,/, '');
    if (!raw) throw bad('Choose an Excel or CSV file.');
    const pv = previewImport(ctx.db, readSheet(Buffer.from(raw, 'base64')));
    const valid = pv.rows.filter((x) => !x.errors.length).length;
    if (ctx.body?.dry_run !== false) return { ...pv, valid, invalid: pv.rows.length - valid };
    if (!valid) throw bad('No valid rows to import. Fix the errors shown and try again.');
    const out = runImport(ctx.db, pv.rows, { createParents: ctx.body?.create_parents !== false });
    audit(ctx, 'import', 'students', null, { created: out.created.length, parents: out.parents.length, skipped: out.skipped });
    return out;
  });

  // ======================= Fee receipts =======================
  r.get('/receipts/:id', requireAuth, (ctx) => {
    const p = get<any>(ctx.db, `SELECT p.*, f.title, f.period, f.amount fee_amount, f.discount, f.amount_paid, f.items, f.student_id, f.due_date,
        u.full_name, sp.admission_no, sp.roll_no, sp.guardian_name, c.name class_name, a.name session_name, ru.full_name recorded_by_name
        FROM fee_payments p JOIN fee_records f ON f.id = p.fee_record_id JOIN student_profiles sp ON sp.id = f.student_id JOIN users u ON u.id = sp.user_id
        JOIN classes c ON c.id = sp.class_id JOIN academic_sessions a ON a.id = f.session_id LEFT JOIN users ru ON ru.id = p.recorded_by WHERE p.id = ?`, int(ctx.params.id));
    if (!p) throw notFound('Receipt not found.');
    if (ctx.user!.role === 'teacher' || !canViewStudent(ctx, p.student_id)) throw forbidden();
    const paidBefore = get<{ s: number }>(ctx.db, 'SELECT COALESCE(SUM(amount), 0) s FROM fee_payments WHERE fee_record_id = ? AND (paid_on < ? OR (paid_on = ? AND id < ?))', p.fee_record_id, p.paid_on, p.paid_on, p.id)!.s;
    const payable = Math.round((p.fee_amount - p.discount) * 100) / 100;
    const balance = Math.max(0, Math.round((payable - paidBefore - p.amount) * 100) / 100);
    let items: { label: string; amount: number }[] = [];
    try { items = JSON.parse(p.items || '[]'); } catch { /* old records */ }
    return {
      id: p.id, receipt_no: p.receipt_no, paid_on: p.paid_on, method: p.method, notes: p.notes, amount: p.amount, amount_in_words: amountInWords(p.amount),
      fee: { title: p.title, period: p.period, total: p.fee_amount, discount: p.discount, payable, paid_before: paidBefore, balance, items: items.length ? items : [{ label: p.title, amount: p.fee_amount }] },
      student: { name: p.full_name, admission_no: p.admission_no, roll_no: p.roll_no, father: p.guardian_name, class_name: p.class_name, session: p.session_name },
      received_by: p.recorded_by_name, school: schoolInfo(ctx.db),
    };
  });

  // ======================= Student photos (private: only people who may see the student) =======================
  r.get('/students/:id/photo', requireAuth, (ctx) => {
    const id = int(ctx.params.id, 'student');
    if (!canViewStudent(ctx, id)) throw forbidden();
    const p = get<{ photo: string | null }>(ctx.db, 'SELECT photo FROM student_profiles WHERE id = ?', id);
    const file = p?.photo ? path.join(photoDir(ctx), path.basename(p.photo)) : '';
    if (!file || !fs.existsSync(file)) throw notFound('No photo.');
    return new RawResponse(fs.readFileSync(file), { 'Content-Type': mimeFor(file), 'Cache-Control': 'private, max-age=86400' });
  });
  r.post('/admin/students/:id/photo', admin, (ctx) => {
    const id = int(ctx.params.id, 'student');
    const cur = get<{ photo: string | null }>(ctx.db, 'SELECT photo FROM student_profiles WHERE id = ?', id);
    if (!cur) throw notFound('Student not found.');
    const f = saveUpload(photoDir(ctx), ctx.body?.file, { allowed: ['image/jpeg', 'image/png', 'image/webp'], maxBytes: 3 * 1024 * 1024 });
    if (!f) throw bad('Choose a photo to upload.');
    run(ctx.db, 'UPDATE student_profiles SET photo = ? WHERE id = ?', f.storedName, id);
    if (cur.photo) fs.rmSync(path.join(photoDir(ctx), path.basename(cur.photo)), { force: true });
    audit(ctx, 'upload_photo', 'student', id);
    return { photo_url: photoUrl(id, f.storedName) };
  });
  r.delete('/admin/students/:id/photo', admin, (ctx) => {
    const id = int(ctx.params.id, 'student');
    const cur = get<{ photo: string | null }>(ctx.db, 'SELECT photo FROM student_profiles WHERE id = ?', id);
    if (cur?.photo) fs.rmSync(path.join(photoDir(ctx), path.basename(cur.photo)), { force: true });
    run(ctx.db, 'UPDATE student_profiles SET photo = NULL WHERE id = ?', id);
    return { ok: true };
  });

  // ======================= Leave applications =======================
  r.get('/leave', requireAuth, (ctx) => {
    const u = ctx.user!;
    const status = ctx.query.get('status');
    const st = status && ['pending', 'approved', 'rejected', 'cancelled'].includes(status) ? status : null;
    if (u.role === 'admin') return all(ctx.db, `${LEAVE_SELECT} WHERE (? IS NULL OR l.status = ?) ORDER BY l.status = 'pending' DESC, l.created_at DESC LIMIT 300`, st, st);
    if (u.role === 'teacher') {
      const t = teacherOf(ctx.db, u.id);
      if (!t) return [];
      const s = currentSession(ctx.db);
      const classes = t.can_manage_all_classes ? null : all<{ class_id: number }>(ctx.db, 'SELECT DISTINCT class_id FROM teacher_assignments WHERE teacher_id = ? AND session_id = ?', t.id, s.id).map((x) => x.class_id);
      if (classes && !classes.length) return [];
      return all(ctx.db, `${LEAVE_SELECT} WHERE (? IS NULL OR l.status = ?)${classes ? ` AND sp.class_id IN (${classes.map(() => '?').join(',')})` : ''}
        ORDER BY l.status = 'pending' DESC, l.created_at DESC LIMIT 300`, st, st, ...(classes ?? []));
    }
    const ids = ownStudentIds(ctx);
    if (!ids.length) return [];
    return all(ctx.db, `${LEAVE_SELECT} WHERE l.student_id IN (${ids.map(() => '?').join(',')}) ORDER BY l.created_at DESC LIMIT 100`, ...ids);
  });

  r.post('/leave', requireRole('student', 'parent'), (ctx) => {
    const ids = ownStudentIds(ctx);
    const studentId = ctx.user!.role === 'student' ? ids[0] : int(ctx.body?.student_id, 'student');
    if (!studentId || !ids.includes(studentId)) throw forbidden('You can only apply for your own child.');
    const from = dateOf(ctx.body?.from_date, 'from_date');
    const to = ctx.body?.to_date ? dateOf(ctx.body?.to_date, 'to_date') : from;
    if (to < from) throw bad('Please check the highlighted fields.', { to_date: 'End date cannot be before the start date.' });
    if ((Date.parse(to) - Date.parse(from)) / 86400000 > 30) throw bad('Please check the highlighted fields.', { to_date: 'A single application can cover up to 30 days.' });
    if (from < addDays(today(ctx.db), -7)) throw bad('Please check the highlighted fields.', { from_date: 'Leave can be applied up to 7 days after the absence at most.' });
    const reason = str(ctx.body?.reason).slice(0, 600);
    if (reason.length < 5) throw bad('Please check the highlighted fields.', { reason: 'Please write the reason (at least a few words).' });
    if (get(ctx.db, `SELECT 1 FROM leave_requests WHERE student_id = ? AND status IN ('pending','approved') AND from_date <= ? AND to_date >= ?`, studentId, to, from)) {
      throw bad('There is already a leave application for these dates.');
    }
    const id = run(ctx.db, 'INSERT INTO leave_requests(student_id, requested_by, from_date, to_date, reason) VALUES (?,?,?,?,?)', studentId, ctx.user!.id, from, to, reason).id;
    const sp = get<any>(ctx.db, 'SELECT sp.class_id, sp.session_id, u.full_name FROM student_profiles sp JOIN users u ON u.id = sp.user_id WHERE sp.id = ?', studentId)!;
    notify(ctx.db, [...classTeacherUserIds(ctx.db, sp.class_id, sp.session_id), ...adminIds(ctx.db)], {
      type: 'attendance', title: `Leave request: ${sp.full_name}`, body: `${from === to ? from : `${from} to ${to}`} — ${reason.slice(0, 120)}`, link: '/leave', dedupeKey: `leave:${id}`,
    });
    audit(ctx, 'apply', 'leave', id);
    return { id };
  });

  r.post('/leave/:id/cancel', requireRole('student', 'parent'), (ctx) => {
    const id = int(ctx.params.id);
    const l = get<any>(ctx.db, 'SELECT * FROM leave_requests WHERE id = ?', id);
    if (!l || !ownStudentIds(ctx).includes(l.student_id)) throw notFound('Leave application not found.');
    if (l.status !== 'pending') throw bad('Only a pending application can be cancelled.');
    run(ctx.db, `UPDATE leave_requests SET status = 'cancelled' WHERE id = ?`, id);
    return { ok: true };
  });

  r.post('/leave/:id/decision', staff, (ctx) => {
    const id = int(ctx.params.id);
    const l = get<any>(ctx.db, `SELECT l.*, sp.class_id, sp.session_id, u.full_name FROM leave_requests l JOIN student_profiles sp ON sp.id = l.student_id JOIN users u ON u.id = sp.user_id WHERE l.id = ?`, id);
    if (!l) throw notFound('Leave application not found.');
    assertClassAccess(ctx, l.class_id, l.session_id);
    if (l.status !== 'pending') throw bad('This application has already been decided.');
    const decision = str(ctx.body?.status);
    if (decision !== 'approved' && decision !== 'rejected') throw bad('Choose approve or reject.');
    const note = str(ctx.body?.note).slice(0, 300);
    if (decision === 'rejected' && note.length < 3) throw bad('Please give a short reason for rejecting.', { note: 'Required when rejecting.' });
    let marked = 0;
    tx(ctx.db, () => {
      run(ctx.db, `UPDATE leave_requests SET status = ?, decided_by = ?, decided_at = datetime('now'), decision_note = ? WHERE id = ?`, decision, ctx.user!.id, note, id);
      if (decision === 'approved') {
        for (const d of schoolDays(l.from_date, l.to_date)) {
          marked += run(ctx.db, `INSERT INTO attendance_records(student_id, class_id, session_id, date, status, remarks, marked_by) VALUES (?,?,?,?, 'leave', ?, ?)
              ON CONFLICT(student_id, date) DO UPDATE SET status = 'leave', remarks = excluded.remarks, marked_by = excluded.marked_by, marked_at = datetime('now')`,
            l.student_id, l.class_id, l.session_id, d, 'Approved leave', ctx.user!.id).changes;
        }
        recomputeSummary(ctx.db, l.student_id, l.session_id);
      }
    });
    const ids = studentUserIds(ctx.db, l.student_id);
    notify(ctx.db, [...ids.student, ...ids.parents], {
      type: 'attendance', title: `Leave ${decision}: ${l.full_name}`,
      body: `${l.from_date === l.to_date ? l.from_date : `${l.from_date} to ${l.to_date}`}${note ? ` — ${note}` : ''}`, link: '/leave', dedupeKey: `leave-decision:${id}`,
    });
    audit(ctx, decision === 'approved' ? 'approve' : 'reject', 'leave', id);
    return { ok: true, days_marked: marked };
  });

  // ======================= Staff attendance =======================
  r.get('/admin/staff-attendance', admin, (ctx) => {
    const date = ctx.query.get('date') ? dateOf(ctx.query.get('date'), 'date') : today(ctx.db);
    const teachers = all(ctx.db, `SELECT tp.id, u.full_name, tp.employee_no, tp.specialization, sa.status, sa.remarks
        FROM teacher_profiles tp JOIN users u ON u.id = tp.user_id LEFT JOIN staff_attendance sa ON sa.teacher_id = tp.id AND sa.date = ?
        WHERE u.is_active = 1 ORDER BY u.full_name`, date);
    return { date, teachers };
  });
  r.post('/admin/staff-attendance', admin, (ctx) => {
    const date = dateOf(ctx.body?.date, 'date');
    if (date > today(ctx.db)) throw bad('Attendance cannot be marked for a future date.');
    const records = Array.isArray(ctx.body?.records) ? ctx.body.records : [];
    if (!records.length) throw bad('Nothing to save.');
    let saved = 0;
    tx(ctx.db, () => {
      for (const rec of records.slice(0, 500)) {
        const st = str(rec?.status);
        if (!['present', 'absent', 'late', 'leave'].includes(st)) continue;
        const tid = Number(rec?.teacher_id);
        if (!get(ctx.db, 'SELECT 1 FROM teacher_profiles WHERE id = ?', tid)) continue;
        run(ctx.db, `INSERT INTO staff_attendance(teacher_id, date, status, remarks, marked_by) VALUES (?,?,?,?,?)
            ON CONFLICT(teacher_id, date) DO UPDATE SET status = excluded.status, remarks = excluded.remarks, marked_by = excluded.marked_by, marked_at = datetime('now')`,
          tid, date, st, str(rec?.remarks).slice(0, 200), ctx.user!.id);
        saved++;
      }
    });
    audit(ctx, 'mark', 'staff_attendance', null, { date, saved });
    return { saved };
  });
  r.get('/admin/staff-attendance/summary', admin, (ctx) => {
    const month = /^\d{4}-\d{2}$/.test(ctx.query.get('month') ?? '') ? ctx.query.get('month')! : today(ctx.db).slice(0, 7);
    return { month, rows: all(ctx.db, `SELECT tp.id, u.full_name, tp.employee_no,
        SUM(sa.status='present') present, SUM(sa.status='absent') absent, SUM(sa.status='late') late, SUM(sa.status='leave') leave, COUNT(sa.id) marked
        FROM teacher_profiles tp JOIN users u ON u.id = tp.user_id LEFT JOIN staff_attendance sa ON sa.teacher_id = tp.id AND substr(sa.date, 1, 7) = ?
        WHERE u.is_active = 1 GROUP BY tp.id ORDER BY u.full_name`, month) };
  });
  r.get('/teacher/my-attendance', requireRole('teacher'), (ctx) => {
    const t = teacherOf(ctx.db, ctx.user!.id);
    if (!t) return { records: [], totals: {} };
    const records = all(ctx.db, 'SELECT date, status, remarks FROM staff_attendance WHERE teacher_id = ? ORDER BY date DESC LIMIT 120', t.id);
    const totals = get(ctx.db, `SELECT SUM(status='present') present, SUM(status='absent') absent, SUM(status='late') late, SUM(status='leave') leave, COUNT(*) total
        FROM staff_attendance WHERE teacher_id = ? AND substr(date, 1, 7) = ?`, t.id, today(ctx.db).slice(0, 7));
    return { records, totals };
  });

  // ======================= Complaints & suggestions =======================
  r.get('/tickets', requireAuth, (ctx) => {
    if (ctx.user!.role === 'admin') {
      const st = ctx.query.get('status');
      return all(ctx.db, `SELECT t.*, u.full_name, u.role, u.phone, ru.full_name replied_by_name FROM tickets t JOIN users u ON u.id = t.user_id LEFT JOIN users ru ON ru.id = t.replied_by
          WHERE (? IS NULL OR t.status = ?) ORDER BY t.status = 'resolved', t.created_at DESC LIMIT 300`, st, st);
    }
    return all(ctx.db, `SELECT t.*, ru.full_name replied_by_name FROM tickets t LEFT JOIN users ru ON ru.id = t.replied_by WHERE t.user_id = ? ORDER BY t.created_at DESC LIMIT 100`, ctx.user!.id);
  });
  r.post('/tickets', requireRole('teacher', 'student', 'parent'), (ctx) => {
    const category = ['complaint', 'suggestion', 'question'].includes(ctx.body?.category) ? ctx.body.category : 'complaint';
    const subject = str(ctx.body?.subject).slice(0, 150);
    const message = str(ctx.body?.message).slice(0, 2000);
    const errors: Record<string, string> = {};
    if (subject.length < 3) errors.subject = 'Write a short subject.';
    if (message.length < 10) errors.message = 'Please explain in a few more words.';
    if (Object.keys(errors).length) throw bad('Please check the highlighted fields.', errors);
    const open = get<{ c: number }>(ctx.db, `SELECT COUNT(*) c FROM tickets WHERE user_id = ? AND created_at > datetime('now','-1 day')`, ctx.user!.id)!.c;
    if (open >= 5) throw bad('You have sent several messages today. Please wait for a reply.');
    const id = run(ctx.db, 'INSERT INTO tickets(user_id, category, subject, message) VALUES (?,?,?,?)', ctx.user!.id, category, subject, message).id;
    notify(ctx.db, adminIds(ctx.db), { type: 'system', title: `New ${category}: ${subject}`, body: `From ${ctx.user!.full_name} (${ctx.user!.role})`, link: '/admin/complaints', dedupeKey: `ticket:${id}` });
    return { id };
  });
  r.post('/tickets/:id/reply', admin, (ctx) => {
    const id = int(ctx.params.id);
    const t = get<any>(ctx.db, 'SELECT * FROM tickets WHERE id = ?', id);
    if (!t) throw notFound();
    const reply = str(ctx.body?.reply).slice(0, 2000);
    const status = ['open', 'in_progress', 'resolved'].includes(ctx.body?.status) ? ctx.body.status : 'resolved';
    if (!reply && status === t.status) throw bad('Write a reply or change the status.');
    run(ctx.db, `UPDATE tickets SET reply = CASE WHEN ? <> '' THEN ? ELSE reply END, status = ?, replied_by = ?, replied_at = datetime('now') WHERE id = ?`, reply, reply, status, ctx.user!.id, id);
    const role = get<{ role: string }>(ctx.db, 'SELECT role FROM users WHERE id = ?', t.user_id)?.role ?? 'student';
    notify(ctx.db, [t.user_id], { type: 'system', title: `Reply from school: ${t.subject}`, body: (reply || `Status: ${status.replace('_', ' ')}`).slice(0, 300), link: `/${role}/complaints`, dedupeKey: `ticket-reply:${id}:${Date.now()}` });
    audit(ctx, 'reply', 'ticket', id);
    return { ok: true };
  });

  // ======================= New session & promotion =======================
  r.get('/admin/promotion/preview', admin, (ctx) => {
    const s = currentSession(ctx.db);
    const classes = all<any>(ctx.db, `SELECT c.id, c.grade, c.name, COUNT(sp.id) students FROM classes c
        LEFT JOIN student_profiles sp ON sp.class_id = c.id AND sp.session_id = ? AND sp.status = 'active'
        LEFT JOIN users u ON u.id = sp.user_id WHERE c.is_active = 1 AND (sp.id IS NULL OR u.is_active = 1) GROUP BY c.id ORDER BY c.grade`, s.id);
    const students = all(ctx.db, `SELECT sp.id, u.full_name, sp.roll_no, sp.class_id, COALESCE(sum.percentage, 100) attendance_pct
        FROM student_profiles sp JOIN users u ON u.id = sp.user_id LEFT JOIN attendance_summaries sum ON sum.student_id = sp.id AND sum.session_id = sp.session_id
        WHERE sp.session_id = ? AND sp.status = 'active' AND u.is_active = 1 ORDER BY sp.class_id, sp.roll_no`, s.id);
    const [y] = s.name.split('-').map(Number);
    const next = Number.isFinite(y) ? { name: `${y + 1}-${y + 2}`, start_date: addDays(s.end_date, 1), end_date: `${y + 2}${s.end_date.slice(4)}` } : null;
    return { current: s, next, classes, students };
  });

  r.post('/admin/promotion', admin, (ctx) => {
    const s = currentSession(ctx.db);
    const name = str(ctx.body?.name).slice(0, 20);
    if (!/^\d{4}-\d{4}$/.test(name)) throw bad('Please check the highlighted fields.', { name: 'Use the form 2027-2028.' });
    const start = dateOf(ctx.body?.start_date, 'start_date');
    const end = dateOf(ctx.body?.end_date, 'end_date');
    if (end <= start) throw bad('Please check the highlighted fields.', { end_date: 'End date must be after the start date.' });
    if (get(ctx.db, 'SELECT 1 FROM academic_sessions WHERE name = ?', name)) throw bad('A session with this name already exists.', { name: 'Already exists.' });
    if (str(ctx.body?.confirm) !== 'PROMOTE') throw bad('Type PROMOTE to confirm.');
    const keepBack = new Set<number>((Array.isArray(ctx.body?.keep_back) ? ctx.body.keep_back : []).map(Number));
    const copySetup = ctx.body?.copy_setup !== false;
    const classByGrade = new Map(all<{ id: number; grade: number }>(ctx.db, 'SELECT id, grade FROM classes WHERE is_active = 1').map((c) => [c.grade, c.id]));
    const gradeOf = new Map(all<{ id: number; grade: number }>(ctx.db, 'SELECT id, grade FROM classes').map((c) => [c.id, c.grade]));
    const result = { promoted: 0, kept_back: 0, passed_out: 0 };
    const newId = tx(ctx.db, () => {
      const id = run(ctx.db, 'INSERT INTO academic_sessions(name, start_date, end_date, is_current) VALUES (?,?,?,0)', name, start, end).id;
      const students = all<any>(ctx.db, `SELECT sp.id, sp.class_id, sp.roll_no FROM student_profiles sp JOIN users u ON u.id = sp.user_id
          WHERE sp.session_id = ? AND sp.status = 'active' AND u.is_active = 1 ORDER BY sp.roll_no`, s.id);
      const target = new Map<number, { id: number; roll: number; kept: boolean }[]>();
      for (const st of students) {
        const g = gradeOf.get(st.class_id) ?? 0;
        if (keepBack.has(st.id)) { result.kept_back++; (target.get(st.class_id) ?? target.set(st.class_id, []).get(st.class_id)!).push({ id: st.id, roll: st.roll_no, kept: true }); continue; }
        if (g >= 10 || !classByGrade.get(g + 1)) {
          run(ctx.db, `UPDATE student_profiles SET status = 'passed_out' WHERE id = ?`, st.id);
          result.passed_out++;
          continue;
        }
        const to = classByGrade.get(g + 1)!;
        result.promoted++;
        (target.get(to) ?? target.set(to, []).get(to)!).push({ id: st.id, roll: st.roll_no, kept: false });
      }
      // move everyone to the new session with temporary roll numbers, then number each class 1..n (promoted first, kept-back after)
      for (const [cls, list] of target) for (const x of list) run(ctx.db, 'UPDATE student_profiles SET class_id = ?, session_id = ?, roll_no = ? WHERE id = ?', cls, id, 100000 + x.id, x.id);
      for (const list of target.values()) {
        list.sort((a, b) => Number(a.kept) - Number(b.kept) || a.roll - b.roll).forEach((x, i) => run(ctx.db, 'UPDATE student_profiles SET roll_no = ? WHERE id = ?', i + 1, x.id));
      }
      if (copySetup) {
        run(ctx.db, `INSERT OR IGNORE INTO teacher_assignments(teacher_id, class_id, subject_id, session_id, is_class_teacher)
            SELECT teacher_id, class_id, subject_id, ?, is_class_teacher FROM teacher_assignments WHERE session_id = ?`, id, s.id);
        run(ctx.db, `INSERT OR IGNORE INTO timetables(session_id, class_id, subject_id, teacher_id, day_of_week, start_time, end_time, room)
            SELECT ?, class_id, subject_id, teacher_id, day_of_week, start_time, end_time, room FROM timetables WHERE session_id = ?`, id, s.id);
      }
      run(ctx.db, 'UPDATE academic_sessions SET is_current = 0 WHERE is_current = 1');
      run(ctx.db, 'UPDATE academic_sessions SET is_current = 1 WHERE id = ?', id);
      return id;
    });
    audit(ctx, 'promote', 'session', newId, { name, ...result });
    return { session_id: newId, ...result };
  });

  // ======================= ID cards & certificates =======================
  r.get('/admin/id-cards', admin, (ctx) => {
    const s = currentSession(ctx.db);
    const classId = ctx.query.get('class_id') ? int(ctx.query.get('class_id'), 'class') : null;
    const ids = (ctx.query.get('ids') ?? '').split(',').map(Number).filter((n) => n > 0).slice(0, 200);
    const where = ids.length ? `sp.id IN (${ids.map(() => '?').join(',')})` : 'sp.session_id = ? AND (? IS NULL OR sp.class_id = ?)';
    const args = ids.length ? ids : [s.id, classId, classId];
    const students = all<any>(ctx.db, `SELECT sp.id, u.full_name, sp.admission_no, sp.roll_no, sp.date_of_birth, sp.gender, sp.guardian_name, sp.guardian_phone, sp.address, sp.photo, c.name class_name
        FROM student_profiles sp JOIN users u ON u.id = sp.user_id JOIN classes c ON c.id = sp.class_id
        WHERE ${where} AND sp.status = 'active' AND u.is_active = 1 ORDER BY c.grade, sp.roll_no LIMIT 400`, ...args);
    return { session: s, school: schoolInfo(ctx.db), students: students.map(({ photo, ...x }) => ({ ...x, photo_url: photoUrl(x.id, photo) })) };
  });

  r.get('/admin/certificates', admin, (ctx) => all(ctx.db, `SELECT ce.id, ce.type, ce.serial_no, ce.issued_at, u.full_name, c.name class_name
      FROM certificates ce JOIN student_profiles sp ON sp.id = ce.student_id JOIN users u ON u.id = sp.user_id JOIN classes c ON c.id = sp.class_id
      ORDER BY ce.issued_at DESC LIMIT 200`));

  r.post('/admin/certificates', admin, (ctx) => {
    const studentId = int(ctx.body?.student_id, 'student');
    const type = ctx.body?.type === 'character' ? 'character' : ctx.body?.type === 'leaving' ? 'leaving' : null;
    if (!type) throw bad('Choose a certificate type.');
    if (!get(ctx.db, 'SELECT 1 FROM student_profiles WHERE id = ?', studentId)) throw notFound('Student not found.');
    const d = ctx.body?.details ?? {};
    const details = {
      conduct: str(d.conduct).slice(0, 40) || 'Good',
      remarks: str(d.remarks).slice(0, 300),
      leaving_date: type === 'leaving' ? dateOf(d.leaving_date || today(ctx.db), 'leaving_date') : undefined,
      reason: type === 'leaving' ? str(d.reason).slice(0, 150) || "Parent's request" : undefined,
      last_exam: str(d.last_exam).slice(0, 120),
    };
    const year = today(ctx.db).slice(0, 4);
    const prefix = type === 'leaving' ? 'SLC' : 'CC';
    const n = (get<{ c: number }>(ctx.db, `SELECT COUNT(*) c FROM certificates WHERE type = ? AND substr(issued_at, 1, 4) = ?`, type, year)!.c ?? 0) + 1;
    const serial = `APS/${prefix}/${year}/${String(n).padStart(4, '0')}`;
    const id = tx(ctx.db, () => {
      const cid = run(ctx.db, 'INSERT INTO certificates(student_id, type, serial_no, details, issued_by) VALUES (?,?,?,?,?)', studentId, type, serial, JSON.stringify(details), ctx.user!.id).id;
      if (type === 'leaving' && ctx.body?.mark_left) {
        run(ctx.db, `UPDATE student_profiles SET status = 'left' WHERE id = ?`, studentId);
        run(ctx.db, `UPDATE users SET is_active = 0 WHERE id = (SELECT user_id FROM student_profiles WHERE id = ?)`, studentId);
      }
      return cid;
    });
    audit(ctx, 'issue', 'certificate', id, { serial });
    return { id, serial_no: serial };
  });

  r.get('/admin/certificates/:id', admin, (ctx) => {
    const ce = get<any>(ctx.db, `SELECT ce.*, u.full_name, sp.admission_no, sp.date_of_birth, sp.gender, sp.guardian_name, sp.enrolled_on, sp.roll_no, c.name class_name, a.name session_name, iu.full_name issued_by_name
        FROM certificates ce JOIN student_profiles sp ON sp.id = ce.student_id JOIN users u ON u.id = sp.user_id JOIN classes c ON c.id = sp.class_id
        JOIN academic_sessions a ON a.id = sp.session_id LEFT JOIN users iu ON iu.id = ce.issued_by WHERE ce.id = ?`, int(ctx.params.id));
    if (!ce) throw notFound('Certificate not found.');
    return { ...ce, details: JSON.parse(ce.details || '{}'), school: schoolInfo(ctx.db) };
  });

  return r;
}

