import fs from 'node:fs';
import path from 'node:path';
import { all, currentSession, get, getSetting, run, setSetting, today, tx } from '../db.ts';
import { Router, HttpError, RawResponse, bad, int, notFound, optInt, requireFields, type Ctx } from '../lib/http.ts';
import { requireRole } from '../lib/auth.ts';
import { addDays, audienceUserIds, audit, mimeFor, notify, saveUpload, toCsv } from '../lib/util.ts';
import { createParent, createStudent, createTeacher, deactivateUser, enrollAdmission, linkParent, resetPassword, validateStudent } from '../services/accounts.ts';
import { publishExam, gradingRules } from '../services/results.ts';
import { findConflicts, scanConflicts } from '../services/timetable.ts';
import { generateFees, recordPayment, refreshAllFeeStatuses } from '../services/fees.ts';
import { lastRuns, runAllJobs, runJob, JOBS } from '../services/automation.ts';
import { attendanceSettings } from '../services/attendance.ts';
import { challanData, challanIdsFor, challanSettings, createFee, validateItems } from '../services/challan.ts';
import { publicStats, schoolInfo } from './public.ts';
import { mediaDirOf } from '../config.ts';
import { backupName, emailBackup, fullBackup, getBackupDir, listBackups, restoreDatabase, restoreFiles, snapshot } from '../services/backup.ts';
import { mailEnabled, mailProvider, sendMail } from '../lib/mailer.ts';
import { ANNOUNCEMENT_CATEGORIES, AUDIENCES, GALLERY_CATEGORIES, PAYMENT_METHODS, type GradeRule } from '../../shared/school.ts';
import { EMAIL_RE, PHONE_RE, TIME_RE, isValidDate, str } from '../../shared/validation.ts';

const admin = requireRole('admin');

export function adminRoutes() {
  const r = new Router('/api/admin');

  // ---------------- overview ----------------
  r.get('/overview', admin, (ctx) => {
    const db = ctx.db;
    const s = currentSession(db);
    const t = today(db);
    const one = (sql: string, ...p: unknown[]) => Number(Object.values(get<any>(db, sql, ...p) ?? { v: 0 })[0] ?? 0);
    const attToday = get<any>(db, `SELECT COUNT(*) total, SUM(status IN ('present','late')) present FROM attendance_records WHERE date = ? AND session_id = ?`, t, s.id);
    const classesMarked = one('SELECT COUNT(DISTINCT class_id) FROM attendance_records WHERE date = ?', t);
    const trendFrom = addDays(t, -30);
    return {
      session: s,
      stats: {
        students: one(`SELECT COUNT(*) FROM student_profiles sp JOIN users u ON u.id = sp.user_id WHERE u.is_active = 1 AND sp.session_id = ?`, s.id),
        teachers: one(`SELECT COUNT(*) FROM users WHERE role = 'teacher' AND is_active = 1`),
        classes: one('SELECT COUNT(*) FROM classes WHERE is_active = 1'),
        pending_admissions: one(`SELECT COUNT(*) FROM admissions WHERE status IN ('pending','under_review')`),
        attendance_today: { total: attToday?.total ?? 0, present: attToday?.present ?? 0, classes_marked: classesMarked,
          pct: attToday?.total ? Math.round((attToday.present / attToday.total) * 1000) / 10 : null },
        outstanding_fees: one(`SELECT COALESCE(SUM(amount - discount - amount_paid), 0) FROM fee_records WHERE status != 'paid'`),
        overdue_fee_records: one(`SELECT COUNT(*) FROM fee_records WHERE status = 'overdue'`),
        low_attendance: one('SELECT COUNT(*) FROM attendance_summaries WHERE session_id = ? AND below_threshold = 1', s.id),
      },
      charts: {
        attendance_trend: all(db, `SELECT date, ROUND(100.0 * SUM(status IN ('present','late')) / NULLIF(SUM(status != 'leave'), 0), 1) pct
            FROM attendance_records WHERE session_id = ? AND date >= ? GROUP BY date ORDER BY date`, s.id, trendFrom),
        students_per_class: all(db, `SELECT c.name, COUNT(sp.id) students FROM classes c LEFT JOIN student_profiles sp ON sp.class_id = c.id AND sp.session_id = ?
            LEFT JOIN users u ON u.id = sp.user_id AND u.is_active = 1 GROUP BY c.id ORDER BY c.grade`, s.id),
        fee_collection: all(db, `SELECT substr(paid_on, 1, 7) month, ROUND(SUM(amount)) collected FROM fee_payments GROUP BY month ORDER BY month DESC LIMIT 6`).reverse(),
        admissions_by_status: all(db, 'SELECT status, COUNT(*) count FROM admissions GROUP BY status'),
      },
      recent_admissions: all(db, `SELECT id, reference_no, student_name, class_grade, status, created_at FROM admissions ORDER BY created_at DESC LIMIT 5`),
      recent_activity: all(db, `SELECT l.action, l.entity, l.created_at, u.full_name FROM activity_logs l LEFT JOIN users u ON u.id = l.user_id ORDER BY l.id DESC LIMIT 8`),
      unread_messages: one('SELECT COUNT(*) FROM contact_messages WHERE is_read = 0'),
    };
  });

  // ---------------- students ----------------
  r.get('/students', admin, (ctx) => {
    const s = currentSession(ctx.db);
    const classId = optInt(ctx.query.get('class_id'));
    const q = `%${str(ctx.query.get('q')).toLowerCase()}%`;
    const status = ctx.query.get('status') ?? 'active';
    return all(ctx.db, `SELECT sp.id, sp.user_id, u.full_name, u.username, u.is_active, sp.admission_no, sp.roll_no, sp.gender, sp.guardian_name, sp.guardian_phone,
        c.name class_name, c.id class_id, COALESCE(a.percentage, 100) attendance_pct,
        COALESCE((SELECT SUM(amount - discount - amount_paid) FROM fee_records f WHERE f.student_id = sp.id AND f.status != 'paid'), 0) fee_balance
        FROM student_profiles sp JOIN users u ON u.id = sp.user_id JOIN classes c ON c.id = sp.class_id
        LEFT JOIN attendance_summaries a ON a.student_id = sp.id AND a.session_id = sp.session_id
        WHERE sp.session_id = ? AND (? IS NULL OR sp.class_id = ?)
          AND (lower(u.full_name) LIKE ? OR lower(sp.admission_no) LIKE ? OR lower(sp.guardian_name) LIKE ?)
          AND (? = 'all' OR u.is_active = (? = 'active'))
        ORDER BY c.grade, sp.roll_no LIMIT 1000`, s.id, classId, classId, q, q, q, status, status);
  });

  r.post('/students', admin, (ctx) => {
    const { data, errors } = validateStudent(ctx.body ?? {});
    requireFields(errors);
    const out = createStudent(ctx.db, data);
    audit(ctx, 'create', 'student', out.student_id, { name: data.full_name });
    return out;
  });

  r.put('/students/:id', admin, (ctx) => {
    const id = int(ctx.params.id);
    const sp = get<any>(ctx.db, 'SELECT * FROM student_profiles WHERE id = ?', id);
    if (!sp) throw notFound('Student not found.');
    const { data, errors } = validateStudent(ctx.body ?? {}, true);
    requireFields(errors);
    const roll = data.roll_no ?? sp.roll_no;
    if (get(ctx.db, 'SELECT 1 FROM student_profiles WHERE class_id = ? AND session_id = ? AND roll_no = ? AND id != ?', data.class_id, sp.session_id, roll, id))
      throw new HttpError(409, `Roll number ${roll} is already used in that class.`);
    tx(ctx.db, () => {
      run(ctx.db, `UPDATE users SET full_name = ?, email = ?, phone = ?, updated_at = datetime('now') WHERE id = ?`, data.full_name, data.email || null, data.phone || null, sp.user_id);
      run(ctx.db, `UPDATE student_profiles SET class_id = ?, roll_no = ?, date_of_birth = ?, gender = ?, guardian_name = ?, guardian_phone = ?, address = ? WHERE id = ?`,
        data.class_id, roll, data.date_of_birth, data.gender, data.guardian_name, data.guardian_phone, data.address, id);
    });
    audit(ctx, 'update', 'student', id);
    return { ok: true };
  });

  const toggleUser = (role: string, active: boolean) => (ctx: Ctx) => {
    const table = role === 'student' ? 'student_profiles' : role === 'teacher' ? 'teacher_profiles' : 'parent_profiles';
    const p = get<{ user_id: number }>(ctx.db, `SELECT user_id FROM ${table} WHERE id = ?`, int(ctx.params.id));
    if (!p) throw notFound();
    deactivateUser(ctx.db, p.user_id, active);
    audit(ctx, active ? 'activate' : 'deactivate', role, int(ctx.params.id));
    return { ok: true };
  };
  const resetFor = (role: string) => (ctx: Ctx) => {
    const table = role === 'student' ? 'student_profiles' : role === 'teacher' ? 'teacher_profiles' : 'parent_profiles';
    const p = get<{ user_id: number }>(ctx.db, `SELECT user_id FROM ${table} WHERE id = ?`, int(ctx.params.id));
    if (!p) throw notFound();
    const password = resetPassword(ctx.db, p.user_id);
    const u = get<{ username: string }>(ctx.db, 'SELECT username FROM users WHERE id = ?', p.user_id)!;
    audit(ctx, 'reset_password', role, int(ctx.params.id));
    return { username: u.username, password };
  };
  for (const role of ['student', 'teacher', 'parent']) {
    r.post(`/${role}s/:id/deactivate`, admin, toggleUser(role, false));
    r.post(`/${role}s/:id/activate`, admin, toggleUser(role, true));
    r.post(`/${role}s/:id/reset-password`, admin, resetFor(role));
  }

  // ---------------- teachers ----------------
  r.get('/teachers', admin, (ctx) => {
    const s = currentSession(ctx.db);
    return all<any>(ctx.db, `SELECT tp.id, tp.user_id, u.full_name, u.username, u.email, u.phone, u.is_active, tp.employee_no, tp.qualification, tp.specialization, tp.joining_date, tp.can_manage_all_classes
        FROM teacher_profiles tp JOIN users u ON u.id = tp.user_id ORDER BY u.is_active DESC, u.full_name`).map((t) => ({
      ...t,
      assignments: all(ctx.db, `SELECT ta.id, ta.class_id, c.name class_name, s.name subject, ta.subject_id, ta.is_class_teacher FROM teacher_assignments ta
          JOIN classes c ON c.id = ta.class_id JOIN subjects s ON s.id = ta.subject_id WHERE ta.teacher_id = ? AND ta.session_id = ? ORDER BY c.grade, s.name`, t.id, s.id),
    }));
  });
  r.post('/teachers', admin, (ctx) => {
    const out = createTeacher(ctx.db, ctx.body ?? {});
    audit(ctx, 'create', 'teacher', out.teacher_id);
    return out;
  });
  r.put('/teachers/:id', admin, (ctx) => {
    const id = int(ctx.params.id);
    const tp = get<any>(ctx.db, 'SELECT * FROM teacher_profiles WHERE id = ?', id);
    if (!tp) throw notFound();
    const b = ctx.body ?? {};
    const d = { full_name: str(b.full_name), email: str(b.email).toLowerCase(), phone: str(b.phone), qualification: str(b.qualification), specialization: str(b.specialization), joining_date: str(b.joining_date), all: b.can_manage_all_classes ? 1 : 0 };
    const e: Record<string, string> = {};
    if (d.full_name.length < 2) e.full_name = 'Required.';
    if (d.email && !EMAIL_RE.test(d.email)) e.email = 'Invalid email.';
    if (d.phone && !PHONE_RE.test(d.phone)) e.phone = 'Invalid phone.';
    if (d.joining_date && !isValidDate(d.joining_date)) e.joining_date = 'Invalid date.';
    requireFields(e);
    if (d.email && get(ctx.db, 'SELECT 1 FROM users WHERE email = ? AND id != ?', d.email, tp.user_id)) throw new HttpError(409, 'Email already in use.');
    tx(ctx.db, () => {
      run(ctx.db, `UPDATE users SET full_name=?, email=?, phone=?, updated_at=datetime('now') WHERE id = ?`, d.full_name, d.email || null, d.phone || null, tp.user_id);
      run(ctx.db, 'UPDATE teacher_profiles SET qualification=?, specialization=?, joining_date=?, can_manage_all_classes=? WHERE id = ?', d.qualification, d.specialization, d.joining_date || null, d.all, id);
    });
    audit(ctx, 'update', 'teacher', id, { can_manage_all_classes: d.all });
    return { ok: true };
  });

  // ---------------- parents ----------------
  r.get('/parents', admin, (ctx) => all<any>(ctx.db, `SELECT pp.id, pp.user_id, u.full_name, u.username, u.email, u.phone, u.is_active, pp.occupation
      FROM parent_profiles pp JOIN users u ON u.id = pp.user_id ORDER BY u.full_name`).map((p) => ({
    ...p,
    children: all(ctx.db, `SELECT l.id link_id, sp.id student_id, u.full_name, c.name class_name, l.relationship FROM parent_student_links l
        JOIN student_profiles sp ON sp.id = l.student_id JOIN users u ON u.id = sp.user_id JOIN classes c ON c.id = sp.class_id WHERE l.parent_id = ?`, p.id),
  })));
  r.post('/parents', admin, (ctx) => {
    const out = createParent(ctx.db, ctx.body ?? {});
    audit(ctx, 'create', 'parent', out.parent_id);
    return out;
  });
  r.post('/parents/:id/links', admin, (ctx) => {
    const pid = int(ctx.params.id);
    if (!get(ctx.db, 'SELECT 1 FROM parent_profiles WHERE id = ?', pid)) throw notFound('Parent not found.');
    const added = linkParent(ctx.db, pid, int(ctx.body?.student_id, 'student'), str(ctx.body?.relationship) || 'guardian');
    audit(ctx, 'link', 'parent', pid, { student_id: ctx.body?.student_id });
    return { added };
  });
  r.delete('/parent-links/:id', admin, (ctx) => {
    run(ctx.db, 'DELETE FROM parent_student_links WHERE id = ?', int(ctx.params.id));
    audit(ctx, 'unlink', 'parent_link', int(ctx.params.id));
    return { ok: true };
  });

  // ---------------- classes & subjects ----------------
  r.get('/classes', admin, (ctx) => {
    const s = currentSession(ctx.db);
    return all<any>(ctx.db, `SELECT c.*, (SELECT COUNT(*) FROM student_profiles sp JOIN users u ON u.id = sp.user_id WHERE sp.class_id = c.id AND sp.session_id = ? AND u.is_active = 1) students,
        (SELECT u.full_name FROM teacher_assignments ta JOIN teacher_profiles tp ON tp.id = ta.teacher_id JOIN users u ON u.id = tp.user_id WHERE ta.class_id = c.id AND ta.session_id = ? AND ta.is_class_teacher = 1 LIMIT 1) class_teacher
        FROM classes c ORDER BY c.grade`, s.id, s.id).map((c) => ({
      ...c,
      subjects: all(ctx.db, `SELECT cs.id, s.id subject_id, s.name, s.code, cs.max_marks FROM class_subjects cs JOIN subjects s ON s.id = cs.subject_id WHERE cs.class_id = ? ORDER BY s.name`, c.id),
    }));
  });
  r.put('/classes/:id', admin, (ctx) => {
    const id = int(ctx.params.id);
    const b = ctx.body ?? {};
    const capacity = Number(b.capacity);
    if (!Number.isInteger(capacity) || capacity < 1 || capacity > 200) throw bad('Capacity must be 1–200.');
    const r2 = run(ctx.db, 'UPDATE classes SET description = ?, room = ?, capacity = ?, section = ?, is_active = ? WHERE id = ?',
      str(b.description).slice(0, 300), str(b.room).slice(0, 40), capacity, str(b.section).slice(0, 5) || 'A', b.is_active === false ? 0 : 1, id);
    if (!r2.changes) throw notFound();
    audit(ctx, 'update', 'class', id);
    return { ok: true };
  });
  r.post('/classes/:id/subjects', admin, (ctx) => {
    const id = int(ctx.params.id);
    const sid = int(ctx.body?.subject_id, 'subject');
    const max = Number(ctx.body?.max_marks ?? 100);
    if (!Number.isInteger(max) || max < 1 || max > 1000) throw bad('Max marks must be 1–1000.');
    const res = run(ctx.db, 'INSERT OR IGNORE INTO class_subjects(class_id, subject_id, max_marks) VALUES (?,?,?)', id, sid, max);
    if (!res.changes) throw new HttpError(409, 'Subject already added to this class.');
    audit(ctx, 'add_subject', 'class', id, { subject_id: sid });
    return { id: res.id };
  });
  r.put('/class-subjects/:id', admin, (ctx) => {
    const max = Number(ctx.body?.max_marks);
    if (!Number.isInteger(max) || max < 1 || max > 1000) throw bad('Max marks must be 1–1000.');
    run(ctx.db, 'UPDATE class_subjects SET max_marks = ? WHERE id = ?', max, int(ctx.params.id));
    return { ok: true };
  });
  r.delete('/class-subjects/:id', admin, (ctx) => {
    const cs = get<any>(ctx.db, 'SELECT * FROM class_subjects WHERE id = ?', int(ctx.params.id));
    if (!cs) throw notFound();
    if (get(ctx.db, 'SELECT 1 FROM examination_results r JOIN examinations e ON e.id = r.examination_id WHERE e.class_id = ? AND r.subject_id = ?', cs.class_id, cs.subject_id))
      throw new HttpError(409, 'Marks already exist for this subject in this class; it cannot be removed.');
    run(ctx.db, 'DELETE FROM class_subjects WHERE id = ?', cs.id);
    audit(ctx, 'remove_subject', 'class', cs.class_id, { subject_id: cs.subject_id });
    return { ok: true };
  });

  r.get('/subjects', admin, (ctx) => all(ctx.db, `SELECT s.*, (SELECT COUNT(*) FROM class_subjects cs WHERE cs.subject_id = s.id) classes FROM subjects s ORDER BY s.name`));
  const readSubject = (ctx: Ctx) => {
    const d = { code: str(ctx.body?.code).toUpperCase(), name: str(ctx.body?.name), description: str(ctx.body?.description).slice(0, 300) };
    const e: Record<string, string> = {};
    if (!/^[A-Z0-9-]{2,12}$/.test(d.code)) e.code = 'Code: 2–12 letters/digits.';
    if (d.name.length < 2 || d.name.length > 60) e.name = 'Name: 2–60 characters.';
    requireFields(e);
    return d;
  };
  r.post('/subjects', admin, (ctx) => {
    const d = readSubject(ctx);
    if (get(ctx.db, 'SELECT 1 FROM subjects WHERE code = ? OR name = ?', d.code, d.name)) throw new HttpError(409, 'A subject with that code or name exists.');
    const id = run(ctx.db, 'INSERT INTO subjects(code, name, description) VALUES (?,?,?)', d.code, d.name, d.description).id;
    audit(ctx, 'create', 'subject', id);
    return { id };
  });
  r.put('/subjects/:id', admin, (ctx) => {
    const d = readSubject(ctx);
    const id = int(ctx.params.id);
    if (get(ctx.db, 'SELECT 1 FROM subjects WHERE (code = ? OR name = ?) AND id != ?', d.code, d.name, id)) throw new HttpError(409, 'A subject with that code or name exists.');
    run(ctx.db, 'UPDATE subjects SET code=?, name=?, description=?, is_active=? WHERE id = ?', d.code, d.name, d.description, ctx.body?.is_active === false ? 0 : 1, id);
    audit(ctx, 'update', 'subject', id);
    return { ok: true };
  });

  // ---------------- teacher assignments ----------------
  r.get('/teacher-assignments', admin, (ctx) => {
    const s = currentSession(ctx.db);
    return all(ctx.db, `SELECT ta.id, ta.teacher_id, ta.class_id, ta.subject_id, ta.is_class_teacher, u.full_name teacher, c.name class_name, s.name subject
        FROM teacher_assignments ta JOIN teacher_profiles tp ON tp.id = ta.teacher_id JOIN users u ON u.id = tp.user_id
        JOIN classes c ON c.id = ta.class_id JOIN subjects s ON s.id = ta.subject_id WHERE ta.session_id = ? ORDER BY c.grade, s.name`, s.id);
  });
  r.post('/teacher-assignments', admin, (ctx) => {
    const s = currentSession(ctx.db);
    const teacherId = int(ctx.body?.teacher_id, 'teacher');
    const classId = int(ctx.body?.class_id, 'class');
    const subjectId = int(ctx.body?.subject_id, 'subject');
    if (!get(ctx.db, 'SELECT 1 FROM class_subjects WHERE class_id = ? AND subject_id = ?', classId, subjectId)) throw bad('That subject is not taught in the selected class. Add it to the class first.');
    const isCT = ctx.body?.is_class_teacher ? 1 : 0;
    return tx(ctx.db, () => {
      if (isCT) run(ctx.db, 'UPDATE teacher_assignments SET is_class_teacher = 0 WHERE class_id = ? AND session_id = ?', classId, s.id);
      const existing = get<any>(ctx.db, 'SELECT id FROM teacher_assignments WHERE class_id = ? AND subject_id = ? AND session_id = ?', classId, subjectId, s.id);
      let id: number;
      if (existing) { run(ctx.db, 'UPDATE teacher_assignments SET teacher_id = ?, is_class_teacher = ? WHERE id = ?', teacherId, isCT, existing.id); id = existing.id; }
      else id = run(ctx.db, 'INSERT INTO teacher_assignments(teacher_id, class_id, subject_id, session_id, is_class_teacher) VALUES (?,?,?,?,?)', teacherId, classId, subjectId, s.id, isCT).id;
      audit(ctx, 'assign', 'teacher', teacherId, { class_id: classId, subject_id: subjectId, is_class_teacher: isCT });
      return { id, replaced: !!existing };
    });
  });
  r.delete('/teacher-assignments/:id', admin, (ctx) => {
    run(ctx.db, 'DELETE FROM teacher_assignments WHERE id = ?', int(ctx.params.id));
    audit(ctx, 'unassign', 'teacher_assignment', int(ctx.params.id));
    return { ok: true };
  });

  // ---------------- backup & email ----------------
  r.get('/backups', admin, (ctx) => ({
    backups: listBackups(), folder: getBackupDir(), email: { enabled: mailEnabled(), provider: mailProvider(), to: schoolInfo(ctx.db).email },
    last_email: getSetting(ctx.db, 'backup_email', null),
  }));
  r.get('/backups/download', admin, (ctx) => {
    const buf = snapshot(ctx.db);
    audit(ctx, 'download_backup', 'system', null);
    return new RawResponse(buf, { 'Content-Type': 'application/gzip', 'Content-Disposition': `attachment; filename="${backupName(today(ctx.db))}"` });
  });
  const fileDirs = (ctx: Ctx) => ({ uploads: ctx.cfg.uploadDir, media: mediaDirOf(ctx.cfg) });
  r.get('/backups/full', admin, (ctx) => {
    const buf = fullBackup(ctx.db, fileDirs(ctx));
    audit(ctx, 'download_full_backup', 'system', null, { bytes: buf.length });
    return new RawResponse(buf, { 'Content-Type': 'application/gzip', 'Content-Disposition': `attachment; filename="abbas-school-full-backup-${today(ctx.db)}.tar.gz"` });
  });
  r.post('/backups/restore-db', admin, (ctx) => {
    if (str(ctx.body?.confirm) !== 'RESTORE') throw bad('Type RESTORE to confirm.');
    const data = String(ctx.body?.data ?? '').replace(/^data:[^;]+;base64,/, '');
    if (!data) throw bad('Choose a backup file.');
    let out;
    try { out = restoreDatabase(ctx.db, Buffer.from(data, 'base64')); }
    catch (e: any) { throw bad(e?.message ?? 'The backup could not be restored.'); }
    run(ctx.db, 'INSERT INTO activity_logs(user_id, action, entity, details, ip) VALUES (NULL, ?, ?, ?, ?)', 'restore_backup', 'system', `${out.rows} rows restored by ${ctx.user!.username}`, ctx.ip);
    return out;
  });
  r.post('/backups/restore-files', admin, (ctx) => {
    const files = Array.isArray(ctx.body?.files) ? ctx.body.files : [];
    return { written: restoreFiles(files, fileDirs(ctx)) };
  });
  r.get('/backups/:name', admin, (ctx) => {
    const name = path.basename(ctx.params.name);
    const b = listBackups().find((x) => x.name === name);
    if (!b) throw notFound('Backup not found.');
    audit(ctx, 'download_backup', 'system', null, { name });
    return new RawResponse(fs.readFileSync(path.join(getBackupDir(), name)), { 'Content-Type': 'application/gzip', 'Content-Disposition': `attachment; filename="${name}"` });
  });
  r.post('/backups/email', admin, async (ctx) => {
    const res = await emailBackup(ctx.db);
    if (!res.ok) throw bad(res.error ?? 'Could not send the backup.');
    audit(ctx, 'email_backup', 'system', null);
    return { ok: true };
  });
  r.post('/email/test', admin, async (ctx) => {
    if (!mailEnabled()) throw bad('Email is not set up yet. Follow the steps on this page first.');
    const to = schoolInfo(ctx.db).email;
    const res = await sendMail({ to, subject: 'Test email from your school website', text: 'Assalam-o-Alaikum!\n\nIf you can read this, the school website can send emails. Password-reset links, website messages, new admission alerts and weekly backups will now arrive by email.' });
    if (!res.ok) throw bad(`The email could not be sent: ${res.error}`);
    return { ok: true, to };
  });

  // ---------------- admissions ----------------
  r.get('/admissions', admin, (ctx) => {
    const status = ctx.query.get('status');
    return all(ctx.db, `SELECT id, reference_no, student_name, guardian_name, date_of_birth, gender, class_grade, previous_school, guardian_phone, email, address,
        document_name, status, admin_remarks, decided_at, created_at FROM admissions WHERE (? IS NULL OR status = ?) ORDER BY created_at DESC LIMIT 500`, status, status);
  });
  r.post('/admissions/:id/decision', admin, (ctx) => {
    const id = int(ctx.params.id);
    const status = str(ctx.body?.status);
    if (!['under_review', 'approved', 'rejected'].includes(status)) throw bad('Choose a valid decision.');
    const a = get<any>(ctx.db, 'SELECT * FROM admissions WHERE id = ?', id);
    if (!a) throw notFound('Application not found.');
    if (a.status === 'enrolled') throw bad('This applicant is already enrolled.');
    const remarks = str(ctx.body?.remarks).slice(0, 500);
    if (status === 'rejected' && remarks.length < 5) throw bad('Please give a short reason for the rejection.', { remarks: 'Required for rejections.' });
    run(ctx.db, `UPDATE admissions SET status = ?, admin_remarks = ?, decided_by = ?, decided_at = datetime('now') WHERE id = ?`, status, remarks, ctx.user!.id, id);
    audit(ctx, `admission_${status}`, 'admission', id, { ref: a.reference_no });
    return { ok: true, status };
  });
  r.post('/admissions/:id/enroll', admin, (ctx) => {
    const id = int(ctx.params.id);
    const out = enrollAdmission(ctx.db, id, { createParent: !!ctx.body?.create_parent, rollNo: optInt(ctx.body?.roll_no) ?? undefined });
    audit(ctx, 'enroll', 'admission', id, { student_id: out.student.student_id });
    return out;
  });
  r.get('/admissions/:id/document', admin, (ctx) => {
    const a = get<any>(ctx.db, 'SELECT document_path, document_name FROM admissions WHERE id = ?', int(ctx.params.id));
    if (!a?.document_path) throw notFound('No document attached.');
    const file = path.join(ctx.cfg.uploadDir, path.basename(a.document_path));
    if (!fs.existsSync(file)) throw notFound('Document file missing.');
    audit(ctx, 'view_document', 'admission', int(ctx.params.id));
    return new RawResponse(fs.readFileSync(file), { 'Content-Type': mimeFor(file), 'Content-Disposition': `attachment; filename="${String(a.document_name).replace(/"/g, '')}"` });
  });

  // ---------------- examinations ----------------
  const readExam = (ctx: Ctx) => {
    const d = { class_id: Number(ctx.body?.class_id), name: str(ctx.body?.name), term: str(ctx.body?.term) || 'term', start_date: str(ctx.body?.start_date), end_date: str(ctx.body?.end_date) };
    const e: Record<string, string> = {};
    if (!Number.isInteger(d.class_id) || d.class_id <= 0) e.class_id = 'Select a class.';
    if (d.name.length < 3 || d.name.length > 80) e.name = 'Name: 3–80 characters.';
    if (!isValidDate(d.start_date)) e.start_date = 'Invalid date.';
    if (!isValidDate(d.end_date)) e.end_date = 'Invalid date.';
    else if (d.end_date < d.start_date) e.end_date = 'End date must be on or after the start date.';
    requireFields(e);
    return d;
  };
  r.post('/exams', admin, (ctx) => {
    const s = currentSession(ctx.db);
    const classIds: number[] = ctx.body?.all_classes ? all<{ id: number }>(ctx.db, 'SELECT id FROM classes WHERE is_active = 1').map((c) => c.id) : [Number(ctx.body?.class_id)];
    const created: number[] = [];
    tx(ctx.db, () => {
      for (const cid of classIds) {
        const d = readExam({ ...ctx, body: { ...ctx.body, class_id: cid } } as Ctx);
        if (get(ctx.db, 'SELECT 1 FROM examinations WHERE session_id = ? AND class_id = ? AND name = ?', s.id, cid, d.name)) continue;
        created.push(run(ctx.db, 'INSERT INTO examinations(session_id, class_id, name, term, start_date, end_date, created_by) VALUES (?,?,?,?,?,?,?)', s.id, cid, d.name, d.term, d.start_date, d.end_date, ctx.user!.id).id);
      }
    });
    if (!created.length) throw new HttpError(409, 'An examination with this name already exists for the selected class(es).');
    audit(ctx, 'create', 'examination', created[0], { count: created.length });
    return { created: created.length, ids: created };
  });
  r.put('/exams/:id', admin, (ctx) => {
    const id = int(ctx.params.id);
    const e = get<any>(ctx.db, 'SELECT * FROM examinations WHERE id = ?', id);
    if (!e) throw notFound();
    const d = readExam({ ...ctx, body: { ...ctx.body, class_id: e.class_id } } as Ctx);
    run(ctx.db, 'UPDATE examinations SET name=?, term=?, start_date=?, end_date=? WHERE id = ?', d.name, d.term, d.start_date, d.end_date, id);
    audit(ctx, 'update', 'examination', id);
    return { ok: true };
  });
  r.delete('/exams/:id', admin, (ctx) => {
    const id = int(ctx.params.id);
    const e = get<any>(ctx.db, 'SELECT status FROM examinations WHERE id = ?', id);
    if (!e) throw notFound();
    if (e.status === 'published') throw new HttpError(409, 'Published examinations cannot be deleted. Unpublish first.');
    run(ctx.db, 'DELETE FROM examinations WHERE id = ?', id);
    audit(ctx, 'delete', 'examination', id);
    return { ok: true };
  });
  r.post('/exams/:id/publish', admin, (ctx) => {
    const id = int(ctx.params.id);
    const out = publishExam(ctx.db, id);
    audit(ctx, 'publish', 'examination', id, out);
    return out;
  });
  r.post('/exams/:id/unpublish', admin, (ctx) => {
    const id = int(ctx.params.id);
    run(ctx.db, `UPDATE examinations SET status = 'marking' WHERE id = ? AND status = 'published'`, id);
    audit(ctx, 'unpublish', 'examination', id);
    return { ok: true };
  });

  // ---------------- fees ----------------
  r.get('/fees', admin, (ctx) => {
    refreshAllFeeStatuses(ctx.db);
    const s = currentSession(ctx.db);
    const status = ctx.query.get('status');
    const classId = optInt(ctx.query.get('class_id'));
    const q = `%${str(ctx.query.get('q')).toLowerCase()}%`;
    const rows = all(ctx.db, `SELECT f.id, f.title, f.period, f.amount, f.discount, f.amount_paid, ROUND(f.amount - f.discount - f.amount_paid, 2) balance, f.due_date, f.status,
        sp.id student_id, u.full_name, sp.roll_no, c.name class_name
        FROM fee_records f JOIN student_profiles sp ON sp.id = f.student_id JOIN users u ON u.id = sp.user_id JOIN classes c ON c.id = sp.class_id
        WHERE f.session_id = ? AND (? IS NULL OR f.status = ?) AND (? IS NULL OR sp.class_id = ?) AND lower(u.full_name) LIKE ?
        ORDER BY f.due_date DESC, c.grade, sp.roll_no LIMIT 1500`, s.id, status, status, classId, classId, q);
    const totals = get(ctx.db, `SELECT ROUND(SUM(amount - discount)) billed, ROUND(SUM(amount_paid)) collected, ROUND(SUM(amount - discount - amount_paid)) outstanding,
        SUM(status = 'overdue') overdue FROM fee_records WHERE session_id = ?`, s.id);
    return { rows, totals };
  });
  const readFeeBasics = (b: any) => {
    const d = { title: str(b.title), period: str(b.period), dueDate: str(b.due_date) };
    const e: Record<string, string> = {};
    if (d.title.length < 3 || d.title.length > 80) e.title = 'Title: 3–80 characters.';
    if (!/^\d{4}-\d{2}$/.test(d.period)) e.period = 'Period format YYYY-MM.';
    if (!isValidDate(d.dueDate)) e.due_date = 'Invalid date.';
    requireFields(e);
    return d;
  };
  r.post('/fees/generate', admin, (ctx) => {
    const b = ctx.body ?? {};
    const d = readFeeBasics(b);
    const { items, total } = validateItems(b.items, d.title, Number(b.amount));
    const out = generateFees(ctx.db, { ...d, classId: optInt(b.class_id), amount: total, items, sessionId: currentSession(ctx.db).id });
    audit(ctx, 'generate', 'fee_records', null, { ...d, class_id: b.class_id, total, ...out });
    return out;
  });
  r.post('/fees', admin, (ctx) => {
    const b = ctx.body ?? {};
    const d = readFeeBasics(b);
    const { items, total } = validateItems(b.items, d.title, Number(b.amount));
    const out = createFee(ctx.db, { ...d, studentId: int(b.student_id, 'student'), sessionId: currentSession(ctx.db).id, items, total });
    audit(ctx, 'create', 'fee_record', out.id, { ...d, total });
    return out;
  });
  r.get('/challans', admin, (ctx) => {
    const ids = challanIdsFor(ctx.db, { sessionId: currentSession(ctx.db).id, classId: optInt(ctx.query.get('class_id')), period: ctx.query.get('period') || null, unpaidOnly: ctx.query.get('unpaid') !== '0' });
    return ids.map((id) => challanData(ctx.db, id));
  });
  r.post('/fees/:id/discount', admin, (ctx) => {
    const id = int(ctx.params.id);
    const f = get<any>(ctx.db, 'SELECT * FROM fee_records WHERE id = ?', id);
    if (!f) throw notFound();
    const discount = Number(ctx.body?.discount);
    if (!(discount >= 0) || discount > f.amount - f.amount_paid) throw bad('Discount cannot exceed the unpaid amount.');
    run(ctx.db, 'UPDATE fee_records SET discount = ? WHERE id = ?', discount, id);
    refreshAllFeeStatuses(ctx.db);
    audit(ctx, 'discount', 'fee_record', id, { discount });
    return { ok: true };
  });
  r.get('/fees/:id/payments', admin, (ctx) => all(ctx.db, `SELECT p.*, u.full_name recorded_by_name FROM fee_payments p LEFT JOIN users u ON u.id = p.recorded_by WHERE fee_record_id = ? ORDER BY paid_on DESC`, int(ctx.params.id)));
  r.post('/fees/:id/payments', admin, (ctx) => {
    const id = int(ctx.params.id);
    const method = str(ctx.body?.method);
    const paidOn = str(ctx.body?.paid_on) || today(ctx.db);
    if (!(PAYMENT_METHODS as readonly string[]).includes(method)) throw bad('Choose a payment method.', { method: 'Required.' });
    if (!isValidDate(paidOn) || paidOn > today(ctx.db)) throw bad('Payment date cannot be in the future.', { paid_on: 'Invalid date.' });
    const out = recordPayment(ctx.db, { feeId: id, amount: Number(ctx.body?.amount), paidOn, method, notes: str(ctx.body?.notes), recordedBy: ctx.user!.id });
    audit(ctx, 'record_payment', 'fee_record', id, { amount: ctx.body?.amount, receipt: out.receipt_no });
    return out;
  });

  // ---------------- announcements ----------------
  r.get('/announcements', admin, (ctx) => all(ctx.db, `SELECT a.*, u.full_name author FROM announcements a LEFT JOIN users u ON u.id = a.created_by ORDER BY a.is_pinned DESC, a.published_at DESC`));
  const readAnnouncement = (ctx: Ctx) => {
    const b = ctx.body ?? {};
    const d = { title: str(b.title), body: str(b.body), category: str(b.category) || 'general', audience: str(b.audience) || 'all',
      is_public: b.is_public ? 1 : 0, is_pinned: b.is_pinned ? 1 : 0, is_important: b.is_important ? 1 : 0, event_date: str(b.event_date) || null };
    const e: Record<string, string> = {};
    if (d.title.length < 3 || d.title.length > 150) e.title = 'Title: 3–150 characters.';
    if (d.body.length < 5 || d.body.length > 5000) e.body = 'Message: 5–5000 characters.';
    if (!(ANNOUNCEMENT_CATEGORIES as readonly string[]).includes(d.category)) e.category = 'Invalid category.';
    if (!(AUDIENCES as readonly string[]).includes(d.audience)) e.audience = 'Invalid audience.';
    if (d.event_date && !isValidDate(d.event_date)) e.event_date = 'Invalid date.';
    requireFields(e);
    return d;
  };
  r.post('/announcements', admin, (ctx) => {
    const d = readAnnouncement(ctx);
    const id = run(ctx.db, 'INSERT INTO announcements(title, body, category, audience, is_public, is_pinned, is_important, event_date, created_by) VALUES (?,?,?,?,?,?,?,?,?)',
      d.title, d.body, d.category, d.audience, d.is_public, d.is_pinned, d.is_important, d.event_date, ctx.user!.id).id;
    const sent = notify(ctx.db, audienceUserIds(ctx.db, d.audience).filter((u) => u !== ctx.user!.id), { type: 'announcement', title: (d.is_important ? '⚠ ' : '') + d.title, body: d.body.slice(0, 160), link: '/notices', dedupeKey: `ann:${id}` });
    audit(ctx, 'publish', 'announcement', id, { title: d.title, notified: sent });
    return { id, notified: sent };
  });
  r.put('/announcements/:id', admin, (ctx) => {
    const d = readAnnouncement(ctx);
    const id = int(ctx.params.id);
    const res = run(ctx.db, `UPDATE announcements SET title=?, body=?, category=?, audience=?, is_public=?, is_pinned=?, is_important=?, event_date=?, updated_at=datetime('now') WHERE id = ?`,
      d.title, d.body, d.category, d.audience, d.is_public, d.is_pinned, d.is_important, d.event_date, id);
    if (!res.changes) throw notFound();
    audit(ctx, 'update', 'announcement', id);
    return { ok: true };
  });
  r.delete('/announcements/:id', admin, (ctx) => {
    run(ctx.db, 'DELETE FROM announcements WHERE id = ?', int(ctx.params.id));
    audit(ctx, 'delete', 'announcement', int(ctx.params.id));
    return { ok: true };
  });

  // ---------------- timetable ----------------
  r.get('/timetable', admin, (ctx) => {
    const s = currentSession(ctx.db);
    const classId = optInt(ctx.query.get('class_id'));
    const teacherId = optInt(ctx.query.get('teacher_id'));
    return all(ctx.db, `SELECT t.*, s.name subject, c.name class_name, u.full_name teacher FROM timetables t JOIN subjects s ON s.id = t.subject_id JOIN classes c ON c.id = t.class_id
        LEFT JOIN teacher_profiles tp ON tp.id = t.teacher_id LEFT JOIN users u ON u.id = tp.user_id
        WHERE t.session_id = ? AND (? IS NULL OR t.class_id = ?) AND (? IS NULL OR t.teacher_id = ?) ORDER BY t.day_of_week, t.start_time, c.grade`, s.id, classId, classId, teacherId, teacherId);
  });
  const readSlot = (ctx: Ctx, id?: number) => {
    const b = ctx.body ?? {};
    const s = currentSession(ctx.db);
    const d = { id, session_id: s.id, class_id: Number(b.class_id), subject_id: Number(b.subject_id), teacher_id: optInt(b.teacher_id),
      day_of_week: Number(b.day_of_week), start_time: str(b.start_time), end_time: str(b.end_time), room: str(b.room).slice(0, 40) };
    const e: Record<string, string> = {};
    if (!Number.isInteger(d.class_id) || d.class_id <= 0) e.class_id = 'Select a class.';
    if (!Number.isInteger(d.subject_id) || d.subject_id <= 0) e.subject_id = 'Select a subject.';
    if (!(d.day_of_week >= 1 && d.day_of_week <= 6)) e.day_of_week = 'Select a day.';
    if (!TIME_RE.test(d.start_time)) e.start_time = 'HH:MM';
    if (!TIME_RE.test(d.end_time)) e.end_time = 'HH:MM';
    else if (d.end_time <= d.start_time) e.end_time = 'End must be after start.';
    requireFields(e);
    if (!get(ctx.db, 'SELECT 1 FROM class_subjects WHERE class_id = ? AND subject_id = ?', d.class_id, d.subject_id)) throw bad('That subject is not taught in this class.');
    const conflicts = findConflicts(ctx.db, d);
    if (conflicts.length && !b.force) throw new HttpError(409, 'This period clashes with the existing timetable.', { conflicts });
    return d;
  };
  r.post('/timetable', admin, (ctx) => {
    const d = readSlot(ctx);
    const id = run(ctx.db, 'INSERT INTO timetables(session_id, class_id, subject_id, teacher_id, day_of_week, start_time, end_time, room) VALUES (?,?,?,?,?,?,?,?)',
      d.session_id, d.class_id, d.subject_id, d.teacher_id, d.day_of_week, d.start_time, d.end_time, d.room).id;
    audit(ctx, 'create', 'timetable', id);
    return { id };
  });
  r.put('/timetable/:id', admin, (ctx) => {
    const id = int(ctx.params.id);
    if (!get(ctx.db, 'SELECT 1 FROM timetables WHERE id = ?', id)) throw notFound();
    const d = readSlot(ctx, id);
    run(ctx.db, 'UPDATE timetables SET class_id=?, subject_id=?, teacher_id=?, day_of_week=?, start_time=?, end_time=?, room=? WHERE id = ?',
      d.class_id, d.subject_id, d.teacher_id, d.day_of_week, d.start_time, d.end_time, d.room, id);
    audit(ctx, 'update', 'timetable', id);
    return { ok: true };
  });
  r.delete('/timetable/:id', admin, (ctx) => {
    run(ctx.db, 'DELETE FROM timetables WHERE id = ?', int(ctx.params.id));
    audit(ctx, 'delete', 'timetable', int(ctx.params.id));
    return { ok: true };
  });
  r.get('/timetable/conflicts', admin, (ctx) => scanConflicts(ctx.db, currentSession(ctx.db).id));

  // ---------------- exports ----------------
  r.get('/export/:type', admin, (ctx) => {
    const s = currentSession(ctx.db);
    const classId = optInt(ctx.query.get('class_id'));
    const type = ctx.params.type;
    let rows: Record<string, unknown>[] = [];
    if (type === 'students') rows = all(ctx.db, `SELECT sp.admission_no, u.full_name, c.name class, sp.roll_no, sp.gender, sp.date_of_birth, sp.guardian_name, sp.guardian_phone, sp.address,
        u.username, CASE u.is_active WHEN 1 THEN 'active' ELSE 'inactive' END status, COALESCE(a.percentage, '') attendance_pct
        FROM student_profiles sp JOIN users u ON u.id = sp.user_id JOIN classes c ON c.id = sp.class_id LEFT JOIN attendance_summaries a ON a.student_id = sp.id AND a.session_id = sp.session_id
        WHERE sp.session_id = ? AND (? IS NULL OR sp.class_id = ?) ORDER BY c.grade, sp.roll_no`, s.id, classId, classId);
    else if (type === 'attendance') {
      const from = ctx.query.get('from') ?? s.start_date;
      const to = ctx.query.get('to') ?? today(ctx.db);
      if (!isValidDate(from) || !isValidDate(to)) throw bad('Invalid date range.');
      rows = all(ctx.db, `SELECT ar.date, c.name class, sp.roll_no, u.full_name student, ar.status, ar.remarks FROM attendance_records ar
          JOIN student_profiles sp ON sp.id = ar.student_id JOIN users u ON u.id = sp.user_id JOIN classes c ON c.id = ar.class_id
          WHERE ar.session_id = ? AND ar.date BETWEEN ? AND ? AND (? IS NULL OR ar.class_id = ?) ORDER BY ar.date, c.grade, sp.roll_no`, s.id, from, to, classId, classId);
    } else if (type === 'fees') rows = all(ctx.db, `SELECT u.full_name student, c.name class, sp.roll_no, f.title, f.period, f.amount, f.discount, f.amount_paid, ROUND(f.amount - f.discount - f.amount_paid, 2) balance, f.due_date, f.status
        FROM fee_records f JOIN student_profiles sp ON sp.id = f.student_id JOIN users u ON u.id = sp.user_id JOIN classes c ON c.id = sp.class_id
        WHERE f.session_id = ? AND (? IS NULL OR sp.class_id = ?) ORDER BY c.grade, sp.roll_no, f.due_date`, s.id, classId, classId);
    else if (type === 'results') {
      const examId = int(ctx.query.get('exam_id'), 'exam');
      rows = all(ctx.db, `SELECT e.name exam, c.name class, sp.roll_no, u.full_name student, sub.name subject, r.marks_obtained, r.max_marks, ROUND(100.0 * r.marks_obtained / r.max_marks, 2) percentage
          FROM examination_results r JOIN examinations e ON e.id = r.examination_id JOIN student_profiles sp ON sp.id = r.student_id JOIN users u ON u.id = sp.user_id
          JOIN classes c ON c.id = e.class_id JOIN subjects sub ON sub.id = r.subject_id WHERE r.examination_id = ? ORDER BY sp.roll_no, sub.name`, examId);
    } else if (type === 'admissions') rows = all(ctx.db, `SELECT reference_no, student_name, guardian_name, class_grade, gender, date_of_birth, guardian_phone, email, status, created_at, decided_at FROM admissions ORDER BY created_at DESC`);
    else throw notFound('Unknown export type.');
    audit(ctx, 'export', type, null, { rows: rows.length, class_id: classId });
    return new RawResponse(toCsv(rows), { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': `attachment; filename="aps-${type}-${today(ctx.db)}.csv"` });
  });

  // ---------------- gallery ----------------
  r.post('/gallery', admin, (ctx) => {
    const title = str(ctx.body?.title);
    const category = str(ctx.body?.category);
    if (title.length < 2 || title.length > 80) throw bad('Add a title.', { title: 'Required.' });
    if (!(GALLERY_CATEGORIES as readonly string[]).includes(category)) throw bad('Choose a category.', { category: 'Required.' });
    const dir = mediaDirOf(ctx.cfg);
    const f = saveUpload(dir, ctx.body?.file, { allowed: ['image/png', 'image/jpeg', 'image/webp'], maxBytes: 4 * 1024 * 1024 });
    if (!f) throw bad('Choose an image.', { file: 'Required.' });
    fs.chmodSync(path.join(dir, f.storedName), 0o644);
    const id = run(ctx.db, 'INSERT INTO gallery_items(title, category, image_url, sort_order) VALUES (?,?,?,?)', title, category, `/media/${f.storedName}`, 100).id;
    audit(ctx, 'create', 'gallery_item', id);
    return { id };
  });
  r.delete('/gallery/:id', admin, (ctx) => {
    const g = get<any>(ctx.db, 'SELECT * FROM gallery_items WHERE id = ?', int(ctx.params.id));
    if (!g) throw notFound();
    run(ctx.db, 'DELETE FROM gallery_items WHERE id = ?', g.id);
    if (g.image_url.startsWith('/media/')) fs.rmSync(path.join(mediaDirOf(ctx.cfg), path.basename(g.image_url)), { force: true });
    audit(ctx, 'delete', 'gallery_item', g.id);
    return { ok: true };
  });

  // ---------------- settings ----------------
  r.get('/settings', admin, (ctx) => ({
    school: schoolInfo(ctx.db, ctx.cfg.mapsEmbedUrl),
    homepage_stats: getSetting(ctx.db, 'homepage_stats', { mode: 'custom', students: 850, teachers: 42, years: 15 }),
    live_stats: publicStats(ctx.db),
    grading_rules: gradingRules(ctx.db),
    attendance: attendanceSettings(ctx.db),
    timezone: getSetting(ctx.db, 'timezone', 'Asia/Karachi'),
    challan: challanSettings(ctx.db),
  }));
  r.put('/settings', admin, (ctx) => {
    const b = ctx.body ?? {};
    tx(ctx.db, () => {
      if (b.school) {
        const sc = b.school;
        const info = { phone: str(sc.phone).slice(0, 40), email: str(sc.email).slice(0, 120), address: str(sc.address).slice(0, 200), hours: str(sc.hours).slice(0, 80),
          founded_year: Number(sc.founded_year) || null, maps_embed_url: str(sc.maps_embed_url), socials: {} as Record<string, string> };
        if (info.email && !EMAIL_RE.test(info.email)) throw bad('Invalid school email.');
        if (info.maps_embed_url && !/^https:\/\/(www\.)?google\.com\/maps\/embed\?/.test(info.maps_embed_url)) throw bad('Maps URL must be a Google Maps embed link (https://www.google.com/maps/embed?...).');
        for (const k of ['facebook', 'instagram', 'youtube', 'x', 'whatsapp']) {
          const v = str(sc.socials?.[k]);
          if (v && !/^https:\/\//.test(v)) throw bad(`${k} link must start with https://`);
          if (v) info.socials[k] = v.slice(0, 200);
        }
        setSetting(ctx.db, 'school_info', info);
      }
      if (b.homepage_stats) {
        const h = b.homepage_stats;
        setSetting(ctx.db, 'homepage_stats', { mode: h.mode === 'live' ? 'live' : 'custom', students: Math.max(0, Number(h.students) || 0), teachers: Math.max(0, Number(h.teachers) || 0), years: Math.max(0, Number(h.years) || 0) });
      }
      if (b.grading_rules) {
        const rules: GradeRule[] = (Array.isArray(b.grading_rules) ? b.grading_rules : []).map((x: any) => ({ min: Number(x.min), grade: str(x.grade).slice(0, 4), remark: str(x.remark).slice(0, 40) }));
        if (!rules.length || rules.some((x) => !(x.min >= 0 && x.min <= 100) || !x.grade)) throw bad('Each grade needs a name and a minimum percentage between 0 and 100.');
        if (!rules.some((x) => x.min === 0)) throw bad('Include a grade that starts at 0%.');
        if (new Set(rules.map((x) => x.min)).size !== rules.length) throw bad('Minimum percentages must be unique.');
        setSetting(ctx.db, 'grading_rules', rules.sort((a, z) => z.min - a.min));
      }
      if (b.challan) {
        const c = b.challan;
        const v = { bank_name: str(c.bank_name).slice(0, 80), account_title: str(c.account_title).slice(0, 80), account_no: str(c.account_no).slice(0, 40),
          branch: str(c.branch).slice(0, 80), late_fee: Number(c.late_fee), validity_days: Number(c.validity_days), instructions: str(c.instructions).slice(0, 400) };
        if (!(v.late_fee >= 0 && v.late_fee <= 100000)) throw bad('Late fee must be between 0 and 100,000.');
        if (!(Number.isInteger(v.validity_days) && v.validity_days >= 0 && v.validity_days <= 90)) throw bad('Validity days must be 0–90.');
        setSetting(ctx.db, 'challan', v);
      }
      if (b.attendance) {
        const t = Number(b.attendance.threshold);
        const m = Number(b.attendance.minDays);
        if (!(t >= 1 && t <= 100) || !(m >= 0 && m <= 60)) throw bad('Threshold must be 1–100% and minimum days 0–60.');
        setSetting(ctx.db, 'attendance_threshold', t);
        setSetting(ctx.db, 'attendance_min_days', m);
      }
    });
    audit(ctx, 'update', 'settings', null, Object.keys(b));
    return { ok: true };
  });

  // ---------------- logs, messages, automation ----------------
  r.get('/activity', admin, (ctx) => {
    const page = Math.max(1, Number(ctx.query.get('page')) || 1);
    const entity = ctx.query.get('entity');
    return all(ctx.db, `SELECT l.*, u.full_name, u.role FROM activity_logs l LEFT JOIN users u ON u.id = l.user_id WHERE (? IS NULL OR l.entity = ?) ORDER BY l.id DESC LIMIT 50 OFFSET ?`, entity, entity, (page - 1) * 50);
  });
  r.get('/messages', admin, (ctx) => all(ctx.db, 'SELECT * FROM contact_messages ORDER BY created_at DESC LIMIT 200'));
  r.post('/messages/:id/read', admin, (ctx) => { run(ctx.db, 'UPDATE contact_messages SET is_read = 1 WHERE id = ?', int(ctx.params.id)); return { ok: true }; });

  r.get('/automation', admin, (ctx) => ({ jobs: lastRuns(ctx.db), history: all(ctx.db, 'SELECT * FROM job_runs ORDER BY id DESC LIMIT 30'), interval_minutes: ctx.cfg.schedulerIntervalMinutes }));
  r.post('/automation/run', admin, (ctx) => {
    const job = str(ctx.body?.job);
    const out = job ? (JOBS[job] ? [runJob(ctx.db, job)] : (() => { throw bad('Unknown job.'); })()) : runAllJobs(ctx.db);
    audit(ctx, 'run_automation', 'job', null, job || 'all');
    return out;
  });

  return r;
}
