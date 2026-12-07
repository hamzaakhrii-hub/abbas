import fs from 'node:fs';
import path from 'node:path';
import { all, currentSession, get, run, today, type DB } from '../db.ts';
import { Router, RawResponse, bad, forbidden, int, notFound, type Ctx } from '../lib/http.ts';
import { canViewStudent, requireAuth, requireRole, studentOf, teacherOf, parentOf } from '../lib/auth.ts';
import { calendarItems, readRange, validateEvent, validateTodo } from '../services/planner.ts';
import { audienceUserIds, audit, notify } from '../lib/util.ts';
import { reportCard } from '../services/results.ts';
import { classTimetable } from '../services/studentData.ts';
import { challanData } from '../services/challan.ts';

export function audiencesFor(role: string): string[] {
  return ({ admin: ['all', 'students', 'teachers', 'parents', 'staff'], teacher: ['all', 'teachers', 'staff'], student: ['all', 'students'], parent: ['all', 'parents'] } as Record<string, string[]>)[role] ?? ['all'];
}

export function myTimetable(db: DB, ctx: Ctx) {
  const s = currentSession(db);
  const u = ctx.user!;
  if (u.role === 'student') {
    const sp = studentOf(db, u.id);
    return sp ? classTimetable(db, sp.class_id, sp.session_id) : [];
  }
  if (u.role === 'teacher') {
    const t = teacherOf(db, u.id);
    return t ? all(db, `SELECT t.id, t.day_of_week, t.start_time, t.end_time, t.room, s.name subject, c.name class_name, t.class_id
        FROM timetables t JOIN subjects s ON s.id = t.subject_id JOIN classes c ON c.id = t.class_id
        WHERE t.teacher_id = ? AND t.session_id = ? ORDER BY t.day_of_week, t.start_time`, t.id, s.id) : [];
  }
  return [];
}

/** Next few periods from now (school time zone), for dashboard "upcoming classes". */
export function upcoming(slots: any[], now = new Date(), tz = 'Asia/Karachi', limit = 4) {
  const parts = new Intl.DateTimeFormat('en-GB', { timeZone: tz, weekday: 'short', hour: '2-digit', minute: '2-digit', hour12: false }).formatToParts(now);
  const wd = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].indexOf(parts.find((p) => p.type === 'weekday')!.value) + 1;
  const hm = `${parts.find((p) => p.type === 'hour')!.value}:${parts.find((p) => p.type === 'minute')!.value}`;
  const ordered = [...slots].sort((a, b) => a.day_of_week - b.day_of_week || a.start_time.localeCompare(b.start_time));
  const key = (s: any) => ((s.day_of_week - wd + 7) % 7) * 10000 + (s.day_of_week === wd && s.end_time <= hm ? 70000 : 0) + Number(s.start_time.replace(':', ''));
  return ordered.sort((a, b) => key(a) - key(b)).slice(0, limit).map((s) => ({ ...s, is_today: s.day_of_week === wd && s.end_time > hm, is_now: s.day_of_week === wd && s.start_time <= hm && s.end_time > hm }));
}

export function commonRoutes() {
  const r = new Router('/api');

  // ---------------- to-do list (each user has their own) ----------------
  r.get('/todos', requireAuth, (ctx) => all(ctx.db, `SELECT id, title, notes, due_date, priority, is_done, done_at, created_at FROM todos WHERE user_id = ?
      ORDER BY is_done, CASE WHEN due_date IS NULL THEN 1 ELSE 0 END, due_date, CASE priority WHEN 'high' THEN 0 WHEN 'normal' THEN 1 ELSE 2 END, id DESC LIMIT 500`, ctx.user!.id));
  r.post('/todos', requireAuth, (ctx) => {
    const d = validateTodo(ctx.body ?? {});
    const count = get<{ c: number }>(ctx.db, 'SELECT COUNT(*) c FROM todos WHERE user_id = ?', ctx.user!.id)!.c;
    if (count >= 500) throw bad('Your list is full (500 tasks). Delete some completed tasks first.');
    const id = run(ctx.db, 'INSERT INTO todos(user_id, title, notes, due_date, priority) VALUES (?,?,?,?,?)', ctx.user!.id, d.title, d.notes, d.due_date, d.priority).id;
    return { id };
  });
  r.put('/todos/:id', requireAuth, (ctx) => {
    const id = int(ctx.params.id);
    const cur = get<any>(ctx.db, 'SELECT * FROM todos WHERE id = ? AND user_id = ?', id, ctx.user!.id);
    if (!cur) throw notFound('Task not found.');
    const b = ctx.body ?? {};
    const d = 'title' in b ? validateTodo(b) : { title: cur.title, notes: cur.notes, due_date: cur.due_date, priority: cur.priority };
    const done = 'is_done' in b ? (b.is_done ? 1 : 0) : cur.is_done;
    run(ctx.db, `UPDATE todos SET title=?, notes=?, due_date=?, priority=?, is_done=?, done_at=CASE WHEN ?=1 THEN COALESCE(done_at, datetime('now')) ELSE NULL END, updated_at=datetime('now') WHERE id = ?`,
      d.title, d.notes, d.due_date, d.priority, done, done, id);
    return { ok: true };
  });
  r.delete('/todos/:id', requireAuth, (ctx) => {
    if (!run(ctx.db, 'DELETE FROM todos WHERE id = ? AND user_id = ?', int(ctx.params.id), ctx.user!.id).changes) throw notFound('Task not found.');
    return { ok: true };
  });
  r.post('/todos/clear-done', requireAuth, (ctx) => ({ deleted: run(ctx.db, 'DELETE FROM todos WHERE user_id = ? AND is_done = 1', ctx.user!.id).changes }));

  // ---------------- calendar ----------------
  r.get('/calendar', requireAuth, (ctx) => {
    const { from, to } = readRange(ctx.query, today(ctx.db));
    return { from, to, today: today(ctx.db), items: calendarItems(ctx.db, ctx.user!, from, to), can_edit: ctx.user!.role === 'admin' };
  });
  const adminOnly = requireRole('admin');
  const saveEvent = (ctx: Ctx, id: number | null) => {
    const d = validateEvent(ctx.body ?? {});
    if (d.class_id && !get(ctx.db, 'SELECT 1 FROM classes WHERE id = ?', d.class_id)) throw bad('Please check the highlighted fields.', { class_id: 'Choose a class.' });
    if (id === null) {
      id = run(ctx.db, `INSERT INTO calendar_events(title, description, category, start_date, end_date, start_time, end_time, audience, class_id, location, created_by) VALUES (?,?,?,?,?,?,?,?,?,?,?)`,
        d.title, d.description, d.category, d.start_date, d.end_date, d.start_time, d.end_time, d.audience, d.class_id, d.location, ctx.user!.id).id;
      audit(ctx, 'create', 'calendar_event', id, { title: d.title });
    } else {
      const res = run(ctx.db, `UPDATE calendar_events SET title=?, description=?, category=?, start_date=?, end_date=?, start_time=?, end_time=?, audience=?, class_id=?, location=?, updated_at=datetime('now') WHERE id = ?`,
        d.title, d.description, d.category, d.start_date, d.end_date, d.start_time, d.end_time, d.audience, d.class_id, d.location, id);
      if (!res.changes) throw notFound('Event not found.');
      audit(ctx, 'update', 'calendar_event', id, { title: d.title });
    }
    let notified = 0;
    if (ctx.body?.notify) {
      let users = audienceUserIds(ctx.db, d.audience).filter((u) => u !== ctx.user!.id);
      if (d.class_id) {
        const inClass = new Set(all<{ u: number }>(ctx.db, `SELECT sp.user_id u FROM student_profiles sp WHERE sp.class_id = ?
            UNION SELECT pp.user_id FROM parent_profiles pp JOIN parent_student_links l ON l.parent_id = pp.id JOIN student_profiles sp ON sp.id = l.student_id WHERE sp.class_id = ?
            UNION SELECT tp.user_id FROM teacher_profiles tp JOIN teacher_assignments ta ON ta.teacher_id = tp.id WHERE ta.class_id = ?
            UNION SELECT id FROM users WHERE role = 'admin'`, d.class_id, d.class_id, d.class_id).map((r) => r.u));
        users = users.filter((u) => inClass.has(u));
      }
      const when = d.start_date === d.end_date ? d.start_date : `${d.start_date} to ${d.end_date}`;
      notified = notify(ctx.db, users, { type: 'announcement', title: `${d.category === 'holiday' ? 'Holiday' : 'Event'}: ${d.title}`, body: `${when}${d.start_time ? ` at ${d.start_time}` : ''}${d.location ? ` · ${d.location}` : ''}`, link: '/calendar', dedupeKey: `ev:${id}:${d.start_date}` });
    }
    return { id, notified };
  };
  r.get('/admin/calendar-events', adminOnly, (ctx) => all(ctx.db, `SELECT e.*, c.name class_name FROM calendar_events e LEFT JOIN classes c ON c.id = e.class_id WHERE e.end_date >= ? ORDER BY e.start_date LIMIT 300`, today(ctx.db)));
  r.post('/admin/calendar-events', adminOnly, (ctx) => saveEvent(ctx, null));
  r.put('/admin/calendar-events/:id', adminOnly, (ctx) => saveEvent(ctx, int(ctx.params.id)));
  r.delete('/admin/calendar-events/:id', adminOnly, (ctx) => {
    const id = int(ctx.params.id);
    run(ctx.db, 'DELETE FROM calendar_events WHERE id = ?', id);
    audit(ctx, 'delete', 'calendar_event', id);
    return { ok: true };
  });

  r.get('/notifications', requireAuth, (ctx) => {
    const items = all(ctx.db, `SELECT id, type, title, body, link, read_at, created_at FROM notifications WHERE user_id = ? ORDER BY created_at DESC, id DESC LIMIT 50`, ctx.user!.id);
    const unread = get<{ c: number }>(ctx.db, 'SELECT COUNT(*) c FROM notifications WHERE user_id = ? AND read_at IS NULL', ctx.user!.id)!.c;
    return { items, unread };
  });
  r.post('/notifications/:id/read', requireAuth, (ctx) => {
    run(ctx.db, `UPDATE notifications SET read_at = COALESCE(read_at, datetime('now')) WHERE id = ? AND user_id = ?`, int(ctx.params.id), ctx.user!.id);
    return { ok: true };
  });
  r.post('/notifications/:id/unread', requireAuth, (ctx) => {
    run(ctx.db, 'UPDATE notifications SET read_at = NULL WHERE id = ? AND user_id = ?', int(ctx.params.id), ctx.user!.id);
    return { ok: true };
  });
  r.post('/notifications/read-all', requireAuth, (ctx) => {
    const n = run(ctx.db, `UPDATE notifications SET read_at = datetime('now') WHERE user_id = ? AND read_at IS NULL`, ctx.user!.id).changes;
    return { updated: n };
  });

  r.get('/announcements', requireAuth, (ctx) => {
    const aud = audiencesFor(ctx.user!.role);
    return all(ctx.db, `SELECT a.id, a.title, a.body, a.category, a.audience, a.is_pinned, a.is_important, a.event_date, a.published_at, u.full_name author
        FROM announcements a LEFT JOIN users u ON u.id = a.created_by
        WHERE a.audience IN (${aud.map(() => '?').join(',')}) AND a.published_at <= datetime('now')
        ORDER BY a.is_pinned DESC, a.published_at DESC LIMIT 100`, ...aud);
  });

  r.get('/timetable/me', requireAuth, (ctx) => {
    const slots = myTimetable(ctx.db, ctx);
    return { slots, upcoming: upcoming(slots) };
  });

  r.get('/report-card', requireAuth, (ctx) => {
    const examId = int(ctx.query.get('exam_id'), 'exam');
    const studentId = int(ctx.query.get('student_id'), 'student');
    if (!canViewStudent(ctx, studentId)) throw forbidden('You cannot view this student’s report card.');
    const card = reportCard(ctx.db, examId, studentId);
    if ((ctx.user!.role === 'student' || ctx.user!.role === 'parent') && card.exam.status !== 'published') throw forbidden('Results for this examination have not been published yet.');
    return card;
  });

  // Fee challan: admins see any; students their own; parents their linked children; teachers none.
  r.get('/challan/:id', requireAuth, (ctx) => {
    const fee = get<{ student_id: number }>(ctx.db, 'SELECT student_id FROM fee_records WHERE id = ?', int(ctx.params.id));
    if (!fee) throw notFound('Challan not found.');
    if (ctx.user!.role === 'teacher' || !canViewStudent(ctx, fee.student_id)) throw forbidden('You cannot view this challan.');
    return challanData(ctx.db, int(ctx.params.id));
  });

  r.get('/materials/:id/download', requireAuth, (ctx) => {
    const m = get<any>(ctx.db, 'SELECT * FROM study_materials WHERE id = ?', int(ctx.params.id));
    if (!m) throw notFound('Material not found.');
    const u = ctx.user!;
    const s = currentSession(ctx.db);
    let allowed = u.role === 'admin';
    if (u.role === 'teacher') allowed = !!teacherOf(ctx.db, u.id);
    if (u.role === 'student') allowed = studentOf(ctx.db, u.id)?.class_id === m.class_id;
    if (u.role === 'parent') {
      const p = parentOf(ctx.db, u.id);
      allowed = !!p && !!get(ctx.db, `SELECT 1 FROM parent_student_links l JOIN student_profiles sp ON sp.id = l.student_id WHERE l.parent_id = ? AND sp.class_id = ? AND sp.session_id = ?`, p.id, m.class_id, s.id);
    }
    if (!allowed) throw forbidden('This material is not shared with your class.');
    const file = path.join(ctx.cfg.uploadDir, path.basename(m.file_path));
    if (!fs.existsSync(file)) throw notFound('File is missing on the server.');
    return new RawResponse(fs.readFileSync(file), {
      'Content-Type': m.mime_type,
      'Content-Disposition': `attachment; filename="${m.file_name.replace(/"/g, '')}"`,
    });
  });

  return r;
}
