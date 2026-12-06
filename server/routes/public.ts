import { all, currentSession, get, getSetting, run, type DB } from '../db.ts';
import { Router, bad, notFound, requireFields, type Ctx } from '../lib/http.ts';
import { RateLimiter } from '../lib/security.ts';
import { audit, saveUpload } from '../lib/util.ts';
import { validateAdmission, validateContact, str } from '../../shared/validation.ts';
import { newReference, notifyNewAdmission } from '../services/accounts.ts';
import { answer } from '../services/assistant.ts';
import { sendMailLater } from '../lib/mailer.ts';
import { SCHOOL } from '../../shared/school.ts';

export function schoolInfo(db: DB, mapsUrl = '') {
  const info = getSetting<any>(db, 'school_info', {});
  return {
    name: SCHOOL.name, tagline: SCHOOL.tagline,
    phone: info.phone || SCHOOL.phone, email: info.email || SCHOOL.email, address: info.address || SCHOOL.address,
    hours: info.hours || SCHOOL.hours, socials: info.socials ?? {}, founded_year: info.founded_year ?? null,
    maps_embed_url: info.maps_embed_url || mapsUrl || '',
  };
}

export function publicStats(db: DB) {
  const s = getSetting<any>(db, 'homepage_stats', { mode: 'custom', students: 850, teachers: 42, years: 15 });
  const live = {
    students: get<{ c: number }>(db, `SELECT COUNT(*) c FROM student_profiles sp JOIN users u ON u.id = sp.user_id WHERE u.is_active = 1`)!.c,
    teachers: get<{ c: number }>(db, `SELECT COUNT(*) c FROM users WHERE role = 'teacher' AND is_active = 1`)!.c,
  };
  return {
    students: s.mode === 'live' ? live.students : Number(s.students) || 0,
    teachers: s.mode === 'live' ? live.teachers : Number(s.teachers) || 0,
    classes: get<{ c: number }>(db, 'SELECT COUNT(*) c FROM classes WHERE is_active = 1')!.c,
    years: Number(s.years) || 0,
    mode: s.mode,
  };
}

export function publicRoutes(admissionLimiter: RateLimiter, contactLimiter: RateLimiter, trackLimiter: RateLimiter, assistantLimiter?: RateLimiter) {
  const r = new Router('/api/public');

  r.get('/site', (ctx) => ({
    school: schoolInfo(ctx.db, ctx.cfg.mapsEmbedUrl),
    stats: publicStats(ctx.db),
    demo: getSetting(ctx.db, 'demo_mode', false),
    classes: all<any>(ctx.db, `SELECT c.id, c.grade, c.name, c.description,
        (SELECT group_concat(s.name, '|') FROM class_subjects cs JOIN subjects s ON s.id = cs.subject_id WHERE cs.class_id = c.id) subjects
        FROM classes c WHERE c.is_active = 1 ORDER BY c.grade`).map((c) => ({ ...c, subjects: c.subjects ? c.subjects.split('|') : [] })),
    notices: all(ctx.db, `SELECT id, title, body, category, is_pinned, is_important, event_date, published_at FROM announcements
        WHERE is_public = 1 AND published_at <= datetime('now') ORDER BY is_pinned DESC, published_at DESC LIMIT 6`),
    gallery: all(ctx.db, 'SELECT id, title, category, image_url FROM gallery_items ORDER BY sort_order, id LIMIT 24'),
  }));

  r.get('/notices', (ctx) => {
    const cat = ctx.query.get('category');
    const page = Math.max(1, Number(ctx.query.get('page')) || 1);
    const items = all(ctx.db, `SELECT id, title, body, category, is_pinned, is_important, event_date, published_at FROM announcements
        WHERE is_public = 1 AND published_at <= datetime('now') AND (? IS NULL OR category = ?)
        ORDER BY is_pinned DESC, published_at DESC LIMIT 12 OFFSET ?`, cat, cat, (page - 1) * 12);
    const total = get<{ c: number }>(ctx.db, `SELECT COUNT(*) c FROM announcements WHERE is_public = 1 AND (? IS NULL OR category = ?)`, cat, cat)!.c;
    return { items, total, page, pages: Math.max(1, Math.ceil(total / 12)) };
  });

  r.get('/notices/:id', (ctx) => {
    const n = get(ctx.db, `SELECT id, title, body, category, is_pinned, is_important, event_date, published_at FROM announcements WHERE id = ? AND is_public = 1`, Number(ctx.params.id));
    if (!n) throw notFound('Notice not found.');
    return n;
  });

  // Website helper ("Aapa") — answers questions about the school in English, Urdu or Roman Urdu.
  r.post('/assistant', async (ctx) => {
    assistantLimiter?.consume(`ai:${ctx.ip}`, 'You have sent a lot of messages. Please wait a few minutes, or contact the school on WhatsApp.');
    const message = str(ctx.body?.message).slice(0, 500);
    if (!message) throw bad('Please type a question.');
    return answer(ctx.db, message, { lang: str(ctx.body?.lang), history: ctx.body?.history });
  });

  r.get('/gallery', (ctx) => all(ctx.db, 'SELECT id, title, category, image_url FROM gallery_items ORDER BY sort_order, id'));

  r.get('/classes/:grade', (ctx) => {
    const c = get<any>(ctx.db, 'SELECT id, grade, name, description, room FROM classes WHERE grade = ? AND is_active = 1', Number(ctx.params.grade));
    if (!c) throw notFound('Class not found.');
    const s = currentSession(ctx.db);
    c.subjects = all(ctx.db, `SELECT s.name, s.description FROM class_subjects cs JOIN subjects s ON s.id = cs.subject_id WHERE cs.class_id = ? ORDER BY s.name`, c.id);
    c.class_teacher = get<any>(ctx.db, `SELECT u.full_name FROM teacher_assignments ta JOIN teacher_profiles tp ON tp.id = ta.teacher_id JOIN users u ON u.id = tp.user_id
        WHERE ta.class_id = ? AND ta.session_id = ? AND ta.is_class_teacher = 1 LIMIT 1`, c.id, s.id)?.full_name ?? null;
    return c;
  });

  r.post('/admissions', (ctx: Ctx) => {
    admissionLimiter.consume(`adm:${ctx.ip}`, 'Too many applications from this connection.');
    const { data, errors } = validateAdmission(ctx.body ?? {});
    requireFields(errors);
    const doc = saveUpload(ctx.cfg.uploadDir, ctx.body?.document, { allowed: ['application/pdf', 'image/png', 'image/jpeg'], maxBytes: 3 * 1024 * 1024 });
    const ref = newReference(ctx.db);
    const session = currentSession(ctx.db);
    const id = run(ctx.db, `INSERT INTO admissions(reference_no, student_name, guardian_name, date_of_birth, gender, class_grade, previous_school,
        guardian_phone, email, address, document_path, document_name, session_id) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      ref, data.student_name, data.guardian_name, data.date_of_birth, data.gender, data.class_grade, data.previous_school,
      data.guardian_phone, data.email || null, data.address, doc?.storedName ?? null, doc?.originalName ?? null, session.id).id;
    notifyNewAdmission(ctx.db, id, ref, data.student_name, data.class_grade);
    sendMailLater({ to: schoolInfo(ctx.db).email, subject: `New admission application ${ref} — Class ${data.class_grade}`,
      text: `A new admission application has arrived.\n\nReference: ${ref}\nStudent: ${data.student_name}\nClass applied for: ${data.class_grade}\nParent/guardian: ${data.guardian_name}\nPhone: ${data.guardian_phone}\n\nReview it in Admin → Admissions.` });
    audit(ctx, 'submit', 'admission', id, { ref });
    return { reference_no: ref, status: 'pending' };
  });

  // Tracking requires both the reference number and the guardian phone, so a guessed reference alone reveals nothing.
  r.post('/admissions/track', (ctx) => {
    trackLimiter.consume(`track:${ctx.ip}`, 'Too many lookups.');
    const ref = str(ctx.body?.reference_no).toUpperCase();
    const phone = str(ctx.body?.guardian_phone).replace(/[\s-]/g, '');
    if (!ref || !phone) throw bad('Enter your reference number and the phone number used on the application.');
    const a = get<any>(ctx.db, `SELECT reference_no, student_name, class_grade, status, admin_remarks, created_at, decided_at, guardian_phone FROM admissions WHERE reference_no = ?`, ref);
    if (!a || a.guardian_phone.replace(/[\s-]/g, '') !== phone) throw notFound('No application matches those details.');
    const firstName = a.student_name.split(' ')[0];
    return { reference_no: a.reference_no, student_first_name: firstName, class_grade: a.class_grade, status: a.status,
      remarks: a.status === 'pending' ? '' : a.admin_remarks, submitted_at: a.created_at, decided_at: a.decided_at };
  });

  r.post('/contact', (ctx) => {
    contactLimiter.consume(`contact:${ctx.ip}`, 'Too many messages from this connection.');
    const { data, errors } = validateContact(ctx.body ?? {});
    requireFields(errors);
    run(ctx.db, 'INSERT INTO contact_messages(name, email, phone, subject, message) VALUES (?,?,?,?,?)', data.name, data.email || null, data.phone || null, data.subject, data.message);
    sendMailLater({ to: schoolInfo(ctx.db).email, replyTo: data.email || undefined, subject: `Website message: ${data.subject}`,
      text: `New message from the school website.\n\nName: ${data.name}\nPhone: ${data.phone || '—'}\nEmail: ${data.email || '—'}\nSubject: ${data.subject}\n\n${data.message}\n\n(Also saved in Admin → Messages.)` });
    return { ok: true };
  });

  return r;
}
