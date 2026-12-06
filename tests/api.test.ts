import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { Client, as, startServer, tinyPdfBase64, type TestServer } from './helpers.ts';
import { all, currentSession, get, today } from '../server/db.ts';
import { runAllJobs } from '../server/services/automation.ts';

let s: TestServer;
before(async () => { s = await startServer({ loginMaxAttempts: 5 }); });
after(async () => { await s.close(); });

const demoStudentId = () => get<{ id: number }>(s.db, `SELECT sp.id FROM student_profiles sp JOIN users u ON u.id = sp.user_id WHERE u.username = 'student'`)!.id;
const otherStudentId = () => get<{ id: number }>(s.db, `SELECT sp.id FROM student_profiles sp JOIN users u ON u.id = sp.user_id JOIN classes c ON c.id = sp.class_id WHERE c.grade = 9 LIMIT 1`)!.id;

describe('security basics', () => {
  test('security headers are set', async () => {
    const r = await fetch(s.base + '/api/health');
    assert.equal(r.headers.get('x-frame-options'), 'DENY');
    assert.equal(r.headers.get('x-content-type-options'), 'nosniff');
    assert.match(r.headers.get('content-security-policy') ?? '', /script-src 'self'/);
  });

  test('login sets an HttpOnly SameSite cookie and never returns the hash', async () => {
    const r = await fetch(s.base + '/api/auth/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ username: 'admin', password: 'Admin@2026' }) });
    const cookie = r.headers.get('set-cookie') ?? '';
    assert.match(cookie, /HttpOnly/);
    assert.match(cookie, /SameSite=Strict/);
    const body = await r.json();
    assert.equal(body.user.password_hash, undefined);
  });

  test('wrong password is rejected; repeated failures are rate limited', async () => {
    const c = new Client(s.base);
    for (let i = 0; i < 5; i++) assert.equal((await c.login('usman.raza', 'wrong')).status, 401);
    const blocked = await c.login('usman.raza', 'Demo@2026');
    assert.equal(blocked.status, 429);
    assert.ok(get(s.db, `SELECT 1 FROM activity_logs WHERE action = 'login_failed'`));
  });

  test('mutations need the CSRF token and same origin', async () => {
    const c = await as(s.base, 'admin');
    assert.equal((await c.post('/api/notifications/read-all', {}, { 'x-csrf-token': '' })).status, 403);
    assert.equal((await c.post('/api/notifications/read-all', {}, { origin: 'https://evil.example' })).status, 403);
    assert.equal((await c.post('/api/notifications/read-all')).status, 200);
  });

  test('non-JSON bodies are refused', async () => {
    const r = await fetch(s.base + '/api/public/contact', { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: 'name=x' });
    assert.equal(r.status, 415);
  });

  test('SQL injection in search is treated as text', async () => {
    const c = await as(s.base, 'admin');
    const r = await c.get(`/api/admin/students?q=${encodeURIComponent("' OR 1=1 --")}`);
    assert.equal(r.status, 200);
    assert.equal(r.data.length, 0);
  });

  test('logout ends the session', async () => {
    const c = await as(s.base, 'parent');
    assert.equal((await c.post('/api/auth/logout')).status, 200);
    assert.equal((await c.get('/api/parent/children')).status, 401);
  });
});

describe('role-based access', () => {
  test('students and parents cannot reach admin or staff APIs', async () => {
    for (const role of ['student', 'parent']) {
      const c = await as(s.base, role);
      assert.equal((await c.get('/api/admin/overview')).status, 403);
      assert.equal((await c.get('/api/staff/classes')).status, 403);
    }
    assert.equal((await new Client(s.base).get('/api/admin/overview')).status, 401);
  });

  test('student only sees own report card', async () => {
    const c = await as(s.base, 'student');
    const exam = get<{ id: number }>(s.db, `SELECT e.id FROM examinations e JOIN student_profiles sp ON sp.class_id = e.class_id WHERE sp.id = ? AND e.status = 'published'`, demoStudentId())!;
    assert.equal((await c.get(`/api/report-card?exam_id=${exam.id}&student_id=${demoStudentId()}`)).status, 200);
    assert.equal((await c.get(`/api/report-card?exam_id=${exam.id}&student_id=${otherStudentId()}`)).status, 403);
  });

  test('student cannot see unpublished results', async () => {
    const c = await as(s.base, 'student');
    const r = await c.get('/api/student/results');
    assert.ok(r.data.every((x: any) => x.exam.status === 'published'));
    const unpub = get<{ id: number }>(s.db, `SELECT e.id FROM examinations e JOIN student_profiles sp ON sp.class_id = e.class_id WHERE sp.id = ? AND e.status = 'marking'`, demoStudentId())!;
    assert.equal((await c.get(`/api/report-card?exam_id=${unpub.id}&student_id=${demoStudentId()}`)).status, 403);
  });

  test('parent sees linked children only', async () => {
    const c = await as(s.base, 'parent');
    const kids = (await c.get('/api/parent/children')).data;
    assert.equal(kids.length, 2);
    assert.equal((await c.get(`/api/parent/children/${kids[0].id}/attendance`)).status, 200);
    assert.equal((await c.get(`/api/parent/children/${otherStudentId()}/attendance`)).status, 403);
  });

  test('teacher is limited to assigned classes and subjects', async () => {
    const c = await as(s.base, 'teacher');
    const classes = (await c.get('/api/staff/classes')).data;
    const mine = new Set(classes.map((x: any) => x.id));
    const g9 = all<{ id: number }>(s.db, 'SELECT id FROM classes').map((x) => x.id).find((id) => !mine.has(id))!;
    assert.ok(g9, 'teacher should not be assigned to every class');
    const outsider = get<{ id: number }>(s.db, 'SELECT id FROM student_profiles WHERE class_id = ? LIMIT 1', g9)!.id;
    assert.equal((await c.get(`/api/staff/attendance?class_id=${g9}`)).status, 403);
    assert.equal((await c.get(`/api/staff/students/${outsider}`)).status, 403);
    // marks for a subject in her class she does not teach (Urdu in Class 5)
    const c5 = get<{ id: number }>(s.db, 'SELECT id FROM classes WHERE grade = 5')!.id;
    const urdu = get<{ id: number }>(s.db, `SELECT id FROM subjects WHERE name = 'Urdu'`)!.id;
    const exam = get<{ id: number }>(s.db, `SELECT id FROM examinations WHERE class_id = ? AND status = 'marking'`, c5)!.id;
    assert.equal((await c.get(`/api/staff/exams/${exam}/marks?subject_id=${urdu}`)).status, 403);
    // admin grants all-class permission → access allowed
    const admin = await as(s.base, 'admin');
    const tid = get<{ id: number }>(s.db, `SELECT tp.id FROM teacher_profiles tp JOIN users u ON u.id = tp.user_id WHERE u.username = 'teacher'`)!.id;
    const t = (await admin.get('/api/admin/teachers')).data.find((x: any) => x.id === tid);
    await admin.put(`/api/admin/teachers/${tid}`, { ...t, can_manage_all_classes: true });
    assert.equal((await c.get(`/api/staff/attendance?class_id=${g9}`)).status, 200);
    await admin.put(`/api/admin/teachers/${tid}`, { ...t, can_manage_all_classes: false });
    assert.equal((await c.get(`/api/staff/attendance?class_id=${g9}`)).status, 403);
  });

  test('deactivated accounts cannot sign in', async () => {
    const admin = await as(s.base, 'admin');
    const sid = otherStudentId();
    const u = get<{ username: string }>(s.db, 'SELECT u.username FROM users u JOIN student_profiles sp ON sp.user_id = u.id WHERE sp.id = ?', sid)!;
    assert.equal((await admin.post(`/api/admin/students/${sid}/deactivate`)).status, 200);
    assert.equal((await new Client(s.base).login(u.username, 'Demo@2026')).status, 401);
    await admin.post(`/api/admin/students/${sid}/activate`);
    assert.equal((await new Client(s.base).login(u.username, 'Demo@2026')).status, 200);
  });
});

describe('admissions workflow', () => {
  test('invalid applications are rejected server-side', async () => {
    const r = await new Client(s.base).post('/api/public/admissions', { student_name: '', class_grade: 12 });
    assert.equal(r.status, 400);
    assert.ok(r.data.details.student_name && r.data.details.class_grade);
  });

  test('disguised uploads are refused', async () => {
    const r = await new Client(s.base).post('/api/public/admissions', {
      student_name: 'Test Child', guardian_name: 'Test Parent', date_of_birth: '2017-03-03', gender: 'female', class_grade: 3,
      guardian_phone: '0300-1112223', address: 'House 9, Street 9, Town', document: { name: 'evil.pdf', data: Buffer.from('<script>alert(1)</script>').toString('base64') },
    });
    assert.equal(r.status, 400);
  });

  test('submit → track → approve → enrol; never automatic', async () => {
    const pub = new Client(s.base);
    const r = await pub.post('/api/public/admissions', {
      student_name: 'Noor Fatima', guardian_name: 'Asad Ali', date_of_birth: '2018-06-15', gender: 'female', class_grade: 2,
      guardian_phone: '0300-9876543', email: 'asad@example.com', address: 'House 5, Street 3, Sample Town', document: { name: 'b-form.pdf', data: tinyPdfBase64() },
    });
    assert.equal(r.status, 200);
    const ref = r.data.reference_no;
    assert.match(ref, /^APS-\d{4}-[A-Z2-9]{6}$/);
    const before = get<{ c: number }>(s.db, `SELECT COUNT(*) c FROM users WHERE full_name = 'Noor Fatima'`)!.c;
    assert.equal(before, 0, 'no account created on submission');

    assert.equal((await pub.post('/api/public/admissions/track', { reference_no: ref, guardian_phone: '0300-0000000' })).status, 404);
    const t = await pub.post('/api/public/admissions/track', { reference_no: ref, guardian_phone: '03009876543' });
    assert.equal(t.data.status, 'pending');
    assert.equal(t.data.guardian_phone, undefined, 'tracking does not leak personal data');

    const admin = await as(s.base, 'admin');
    const app = (await admin.get('/api/admin/admissions?status=pending')).data.find((a: any) => a.reference_no === ref);
    assert.ok(app);
    const note = get(s.db, `SELECT 1 FROM notifications WHERE type = 'admission' AND dedupe_key = ?`, `adm-new:${app.id}`);
    assert.ok(note, 'admins notified');
    const doc = await fetch(`${s.base}/api/admin/admissions/${app.id}/document`, { headers: { cookie: admin.cookie } });
    assert.equal(doc.headers.get('content-type'), 'application/pdf');
    assert.equal((await pub.get(`/api/admin/admissions/${app.id}/document`)).status, 401);

    assert.equal((await admin.post(`/api/admin/admissions/${app.id}/enroll`, {})).status, 400, 'cannot enrol before approval');
    assert.equal((await admin.post(`/api/admin/admissions/${app.id}/decision`, { status: 'rejected', remarks: '' })).status, 400, 'reject needs reason');
    assert.equal((await admin.post(`/api/admin/admissions/${app.id}/decision`, { status: 'approved', remarks: 'Welcome' })).status, 200);
    const e = await admin.post(`/api/admin/admissions/${app.id}/enroll`, { create_parent: true });
    assert.equal(e.status, 200);
    assert.ok(e.data.student.username && e.data.student.password && e.data.parent.password);

    const newStudent = new Client(s.base);
    assert.equal((await newStudent.login(e.data.student.username, e.data.student.password)).status, 200);
    assert.equal((await newStudent.get('/api/student/profile')).data.class_name, 'Class 2');
    const newParent = await new Client(s.base);
    await newParent.login(e.data.parent.username, e.data.parent.password);
    assert.equal((await newParent.get('/api/parent/children')).data.length, 1);
    assert.equal((await pub.post('/api/public/admissions/track', { reference_no: ref, guardian_phone: '0300-9876543' })).data.status, 'enrolled');
  });
});

describe('attendance automation', () => {
  test('marking updates summaries and flags low attendance with notifications', async () => {
    const admin = await as(s.base, 'admin');
    const sess = currentSession(s.db);
    const c3 = get<{ id: number }>(s.db, 'SELECT id FROM classes WHERE grade = 3')!.id;
    const kids = all<{ id: number }>(s.db, `SELECT sp.id FROM student_profiles sp JOIN users u ON u.id = sp.user_id WHERE sp.class_id = ? AND u.is_active = 1 ORDER BY roll_no`, c3);
    const target = kids[0].id;
    const t = today(s.db);
    assert.equal((await admin.post('/api/staff/attendance', { class_id: c3, date: '2099-01-01', entries: [] })).status, 400, 'no future dates');
    // mark the target absent for the last 25 dates already in the register
    const dates = all<{ date: string }>(s.db, 'SELECT DISTINCT date FROM attendance_records WHERE class_id = ? ORDER BY date DESC LIMIT 25', c3).map((d) => d.date);
    let flagged = 0;
    for (const d of [t, ...dates]) {
      const r = await admin.post('/api/staff/attendance', { class_id: c3, date: d, entries: kids.map((k) => ({ student_id: k.id, status: k.id === target ? 'absent' : 'present' })) });
      assert.equal(r.status, 200);
      flagged += r.data.flagged;
    }
    const sum = get<any>(s.db, 'SELECT * FROM attendance_summaries WHERE student_id = ? AND session_id = ?', target, sess.id);
    assert.ok(sum.percentage < 75 && sum.below_threshold === 1);
    assert.ok(flagged >= 1);
    assert.ok(get(s.db, `SELECT 1 FROM notifications WHERE type = 'attendance' AND dedupe_key LIKE ?`, `att-low:${target}:%`));
    // a student from another class cannot be smuggled into this register
    assert.equal((await admin.post('/api/staff/attendance', { class_id: c3, date: t, entries: [{ student_id: otherStudentId(), status: 'present' }] })).status, 400);
  });
});

describe('examinations', () => {
  test('marks are validated, totals/grades computed, publishing notifies', async () => {
    const teacher = await as(s.base, 'teacher');
    const c5 = get<{ id: number }>(s.db, 'SELECT id FROM classes WHERE grade = 5')!.id;
    const english = get<{ id: number }>(s.db, `SELECT id FROM subjects WHERE name = 'English'`)!.id;
    const exam = get<{ id: number }>(s.db, `SELECT id FROM examinations WHERE class_id = ? AND status = 'scheduled'`, c5)!.id;
    const sid = demoStudentId();
    assert.equal((await teacher.post(`/api/staff/exams/${exam}/marks`, { subject_id: english, marks: [{ student_id: sid, marks_obtained: 101 }] })).status, 400);
    assert.equal((await teacher.post(`/api/staff/exams/${exam}/marks`, { subject_id: english, marks: [{ student_id: sid, marks_obtained: 87 }] })).status, 200);
    const card = (await teacher.get(`/api/report-card?exam_id=${exam}&student_id=${sid}`)).data;
    assert.equal(card.total_obtained, 87);
    assert.equal(card.grade, 'A');
    assert.equal(card.complete, false);

    assert.equal((await teacher.post(`/api/admin/exams/${exam}/publish`)).status, 403, 'teachers cannot publish');
    const admin = await as(s.base, 'admin');
    const pub = await admin.post(`/api/admin/exams/${exam}/publish`);
    assert.equal(pub.status, 200);
    assert.ok(pub.data.notified >= 2);
    const student = await as(s.base, 'student');
    const notes = (await student.get('/api/notifications')).data.items;
    assert.ok(notes.some((n: any) => n.type === 'result' && n.title.includes('Final Term')));
    const parent = await as(s.base, 'parent');
    assert.ok((await parent.get('/api/notifications')).data.items.some((n: any) => n.type === 'result'));
    assert.equal((await teacher.post(`/api/staff/exams/${exam}/marks`, { subject_id: english, marks: [{ student_id: sid, marks_obtained: 80 }] })).status, 403, 'locked after publishing');
  });
});

describe('homework', () => {
  test('teacher creates, student submits, teacher grades', async () => {
    const teacher = await as(s.base, 'teacher');
    const c5 = get<{ id: number }>(s.db, 'SELECT id FROM classes WHERE grade = 5')!.id;
    const english = get<{ id: number }>(s.db, `SELECT id FROM subjects WHERE name = 'English'`)!.id;
    const due = new Date(Date.now() + 3 * 86400000).toISOString().slice(0, 10);
    const r = await teacher.post('/api/staff/assignments', { class_id: c5, subject_id: english, title: 'Poem recitation notes', description: 'Write notes', due_date: due, max_marks: 10 });
    assert.equal(r.status, 200);
    const student = await as(s.base, 'student');
    assert.equal((await student.post(`/api/student/assignments/${r.data.id}/submit`, { content: 'My notes on the poem.' })).status, 200);
    const subs = (await teacher.get(`/api/staff/assignments/${r.data.id}/submissions`)).data.rows.find((x: any) => x.id);
    assert.equal((await teacher.post(`/api/staff/submissions/${subs.id}/grade`, { marks: 11 })).status, 400);
    assert.equal((await teacher.post(`/api/staff/submissions/${subs.id}/grade`, { marks: 9, feedback: 'Great' })).status, 200);
    const mine = (await student.get('/api/student/assignments')).data.find((a: any) => a.id === r.data.id);
    assert.equal(mine.state, 'graded');
    assert.equal((await student.post(`/api/student/assignments/${r.data.id}/submit`, { content: 'changing after grade' })).status, 400);
  });
});

describe('fees', () => {
  test('payments update balance/status and cannot exceed the balance', async () => {
    const admin = await as(s.base, 'admin');
    const fee = get<any>(s.db, `SELECT * FROM fee_records WHERE status IN ('unpaid','overdue') AND amount_paid = 0 LIMIT 1`)!;
    assert.equal((await admin.post(`/api/admin/fees/${fee.id}/payments`, { amount: fee.amount + 1, method: 'cash' })).status, 400);
    const p1 = await admin.post(`/api/admin/fees/${fee.id}/payments`, { amount: 1000, method: 'cash' });
    assert.equal(p1.status, 200);
    assert.match(p1.data.receipt_no, /^RCP-/);
    const p2 = await admin.post(`/api/admin/fees/${fee.id}/payments`, { amount: fee.amount - 1000, method: 'online' });
    assert.equal(p2.data.status, 'paid');
    assert.equal(p2.data.balance, 0);
    assert.equal((await admin.post(`/api/admin/fees/${fee.id}/payments`, { amount: 1, method: 'cash' })).status, 400);
  });

  test('bulk generation skips duplicates', async () => {
    const admin = await as(s.base, 'admin');
    const c1 = get<{ id: number }>(s.db, 'SELECT id FROM classes WHERE grade = 1')!.id;
    const body = { class_id: c1, title: 'Annual Function Fee', period: '2026-12', amount: 500, due_date: '2026-12-20' };
    const a = await admin.post('/api/admin/fees/generate', body);
    const b = await admin.post('/api/admin/fees/generate', body);
    assert.ok(a.data.created > 0);
    assert.equal(b.data.created, 0);
  });
});

describe('timetable', () => {
  test('teacher and room clashes are detected', async () => {
    const admin = await as(s.base, 'admin');
    const slot = get<any>(s.db, 'SELECT * FROM timetables WHERE teacher_id IS NOT NULL LIMIT 1')!;
    const otherClass = get<any>(s.db, `SELECT cs.class_id, cs.subject_id FROM class_subjects cs WHERE cs.class_id != ? LIMIT 1`, slot.class_id)!;
    const r = await admin.post('/api/admin/timetable', { ...otherClass, teacher_id: slot.teacher_id, day_of_week: slot.day_of_week, start_time: slot.start_time, end_time: slot.end_time, room: slot.room });
    assert.equal(r.status, 409);
    const kinds = r.data.details.conflicts.map((c: any) => c.kind);
    assert.ok(kinds.includes('teacher') && kinds.includes('room') && kinds.includes('class'));
    assert.equal((await admin.get('/api/admin/timetable/conflicts')).data.length, 0);
  });
});

describe('notices, notifications, exports, automation', () => {
  test('announcements notify the right audience', async () => {
    const admin = await as(s.base, 'admin');
    const r = await admin.post('/api/admin/announcements', { title: 'Parents only notice', body: 'Meeting details here', category: 'meeting', audience: 'parents', is_public: false });
    assert.equal(r.status, 200);
    const parent = await as(s.base, 'parent');
    const student = await as(s.base, 'student');
    assert.ok((await parent.get('/api/announcements')).data.some((a: any) => a.id === r.data.id));
    assert.ok(!(await student.get('/api/announcements')).data.some((a: any) => a.id === r.data.id));
    assert.ok(!(await new Client(s.base).get('/api/public/notices')).data.items.some((a: any) => a.id === r.data.id), 'not public');
    const n = (await parent.get('/api/notifications')).data;
    const mine = n.items.find((x: any) => x.title === 'Parents only notice');
    assert.ok(mine && !mine.read_at);
    await parent.post(`/api/notifications/${mine.id}/read`);
    assert.ok((await parent.get('/api/notifications')).data.items.find((x: any) => x.id === mine.id).read_at);
  });

  test('CSV export works for admins only', async () => {
    const admin = await as(s.base, 'admin');
    const r = await fetch(`${s.base}/api/admin/export/students`, { headers: { cookie: admin.cookie } });
    assert.match(r.headers.get('content-type') ?? '', /text\/csv/);
    assert.match(r.headers.get('content-disposition') ?? '', /attachment/);
    const text = await r.text();
    assert.ok(text.split('\n').length > 60);
    assert.equal((await (await as(s.base, 'teacher')).get('/api/admin/export/students')).status, 403);
  });

  test('automation jobs are idempotent (no duplicate notifications)', () => {
    runAllJobs(s.db);
    const n1 = get<{ c: number }>(s.db, 'SELECT COUNT(*) c FROM notifications')!.c;
    const out = runAllJobs(s.db);
    const n2 = get<{ c: number }>(s.db, 'SELECT COUNT(*) c FROM notifications')!.c;
    assert.ok(out.every((o) => o.status === 'ok'));
    assert.equal(n2, n1);
  });

  test('password change works and old password stops working', async () => {
    const c = await as(s.base, 'parent');
    assert.equal((await c.post('/api/auth/change-password', { current_password: 'nope', new_password: 'NewPass123' })).status, 400);
    assert.equal((await c.post('/api/auth/change-password', { current_password: 'Parent@2026', new_password: 'weak' })).status, 400);
    assert.equal((await c.post('/api/auth/change-password', { current_password: 'Parent@2026', new_password: 'NewPass123' })).status, 200);
    assert.equal((await new Client(s.base).login('parent', 'Parent@2026')).status, 401);
    assert.equal((await new Client(s.base).login('parent', 'NewPass123')).status, 200);
  });

  test('every state-changing admin action is audited', () => {
    const actions = new Set(all<{ action: string }>(s.db, 'SELECT DISTINCT action FROM activity_logs').map((r) => r.action));
    for (const a of ['login', 'enroll', 'publish', 'record_payment', 'mark', 'export', 'deactivate', 'change_password']) assert.ok(actions.has(a), `missing audit for ${a}`);
  });
});

describe('fee challans', () => {
  test('admin creates a challan with fee heads; only the right people can open it', async () => {
    const admin = await as(s.base, 'admin');
    const sid = demoStudentId();
    const bad = await admin.post('/api/admin/fees', { student_id: sid, title: 'Annual Charges', period: '2026-12', due_date: '2026-12-20', items: [{ label: 'Exam Fee', amount: -5 }] });
    assert.equal(bad.status, 400);
    const r = await admin.post('/api/admin/fees', { student_id: sid, title: 'Annual Charges', period: '2026-12', due_date: '2026-12-20',
      items: [{ label: 'Exam Fee', amount: 1500 }, { label: 'Sports Fund', amount: 500 }, { label: 'Library', amount: 250 }] });
    assert.equal(r.status, 200);
    assert.match(r.data.challan_no, /^APS-202612-\d{5}$/);
    assert.equal((await admin.post('/api/admin/fees', { student_id: sid, title: 'Annual Charges', period: '2026-12', due_date: '2026-12-20', amount: 100 })).status, 400, 'no duplicates');

    const student = await as(s.base, 'student');
    const ch = await student.get(`/api/challan/${r.data.id}`);
    assert.equal(ch.status, 200);
    assert.equal(ch.data.total, 2250);
    assert.equal(ch.data.items.length, 3);
    assert.equal(ch.data.amount_in_words, 'Rupees Two Thousand Two Hundred Fifty Only');
    assert.equal(ch.data.payable_after_due, 2250 + ch.data.late_fee);
    assert.equal(ch.data.student.father, 'Kashif Abbasi');

    const parent = new Client(s.base);
    assert.equal((await parent.login('parent', 'NewPass123')).status, 200, 'password was changed by an earlier test');
    assert.equal((await parent.get(`/api/challan/${r.data.id}`)).status, 200);
    const otherFee = get<{ id: number }>(s.db, 'SELECT id FROM fee_records WHERE student_id = ? LIMIT 1', otherStudentId())!.id;
    assert.equal((await student.get(`/api/challan/${otherFee}`)).status, 403);
    assert.equal((await parent.get(`/api/challan/${otherFee}`)).status, 403);
    assert.equal((await (await as(s.base, 'teacher')).get(`/api/challan/${r.data.id}`)).status, 403);
    assert.equal((await new Client(s.base).get(`/api/challan/${r.data.id}`)).status, 401);
  });

  test('bulk generation with fee heads and class challan printing', async () => {
    const admin = await as(s.base, 'admin');
    const c4 = get<{ id: number }>(s.db, 'SELECT id FROM classes WHERE grade = 4')!.id;
    const g = await admin.post('/api/admin/fees/generate', { class_id: c4, title: 'Tuition Fee — January 2027', period: '2027-01', due_date: '2027-01-10',
      items: [{ label: 'Tuition Fee', amount: 3700 }, { label: 'Computer Lab', amount: 300 }] });
    assert.equal(g.status, 200);
    assert.ok(g.data.created >= 5);
    const list = await admin.get(`/api/admin/challans?class_id=${c4}&period=2027-01`);
    assert.equal(list.data.length, g.data.created);
    assert.ok(list.data.every((c: any) => c.total === 4000 && c.items.length === 2 && c.student.class_name === 'Class 4'));
    assert.equal((await (await as(s.base, 'student')).get('/api/admin/challans')).status, 403);
  });

  test('bank details are editable in settings and appear on challans', async () => {
    const admin = await as(s.base, 'admin');
    const set = await admin.put('/api/admin/settings', { challan: { bank_name: 'HBL', account_title: 'Abbas Public School', account_no: 'PK00HABB0000000000000000', branch: 'Main Branch (0001)', late_fee: 300, validity_days: 7, instructions: 'Pay before the due date.' } });
    assert.equal(set.status, 200);
    const fee = get<{ id: number }>(s.db, `SELECT id FROM fee_records WHERE status != 'paid' LIMIT 1`)!.id;
    const ch = (await admin.get(`/api/challan/${fee}`)).data;
    assert.equal(ch.bank.name, 'HBL');
    assert.equal(ch.late_fee, 300);
    assert.equal((await admin.put('/api/admin/settings', { challan: { late_fee: -1, validity_days: 5 } })).status, 400);
  });
});

describe('to-do list and calendar', () => {
  test('each user has a private to-do list', async () => {
    const teacher = await as(s.base, 'teacher');
    assert.equal((await teacher.post('/api/todos', { title: '' })).status, 400);
    assert.equal((await teacher.post('/api/todos', { title: 'Check copies', due_date: '2026-13-40' })).status, 400);
    const t = await teacher.post('/api/todos', { title: 'Prepare Class 5 test', due_date: '2027-01-12', priority: 'high' });
    assert.equal(t.status, 200);
    assert.equal((await teacher.put(`/api/todos/${t.data.id}`, { is_done: true })).status, 200);
    const mine = await teacher.get('/api/todos');
    const row = mine.data.find((x: any) => x.id === t.data.id);
    assert.equal(row.is_done, 1);
    assert.ok(row.done_at);
    assert.equal(row.priority, 'high');

    const student = await as(s.base, 'student');
    assert.ok(!(await student.get('/api/todos')).data.some((x: any) => x.id === t.data.id), 'others cannot see it');
    assert.equal((await student.put(`/api/todos/${t.data.id}`, { title: 'hijack' })).status, 404);
    await student.del(`/api/todos/${t.data.id}`);
    assert.ok(get(s.db, 'SELECT 1 FROM todos WHERE id = ?', t.data.id), 'others cannot delete it');
    assert.equal((await new Client(s.base).get('/api/todos')).status, 401);
  });

  test('calendar shows events by audience and class, plus holidays and tasks', async () => {
    const admin = await as(s.base, 'admin');
    const c9 = get<{ id: number }>(s.db, 'SELECT id FROM classes WHERE grade = 9')!.id;
    assert.equal((await admin.post('/api/admin/calendar-events', { title: 'X', start_date: '2027-02-10' })).status, 400);
    assert.equal((await admin.post('/api/admin/calendar-events', { title: 'Sports Day', start_date: '2027-02-12', end_date: '2027-02-10' })).status, 400);
    const pub = await admin.post('/api/admin/calendar-events', { title: 'Spring Holidays', category: 'holiday', start_date: '2027-02-15', end_date: '2027-02-17', notify: true });
    assert.equal(pub.status, 200);
    assert.ok(pub.data.notified > 0);
    await admin.post('/api/admin/calendar-events', { title: 'Staff Meeting', category: 'meeting', audience: 'staff', start_date: '2027-02-10', all_day: false, start_time: '14:00', end_time: '15:00' });
    await admin.post('/api/admin/calendar-events', { title: 'Class 9 Trip', category: 'trip', start_date: '2027-02-11', class_id: c9 });

    const student = await as(s.base, 'student'); // demo student is not in Class 9
    await student.post('/api/todos', { title: 'Revise maths', due_date: '2027-02-09' });
    const cal = await student.get('/api/calendar?from=2027-02-01&to=2027-02-28');
    assert.equal(cal.status, 200);
    const titles = cal.data.items.map((i: any) => i.title);
    assert.ok(titles.includes('Spring Holidays'));
    assert.ok(titles.includes('Kashmir Solidarity Day'), 'public holidays are included');
    assert.ok(titles.includes('Revise maths'), 'own tasks are included');
    assert.ok(!titles.includes('Staff Meeting'), 'staff-only events are hidden from students');
    assert.ok(!titles.includes('Class 9 Trip'), 'other classes are hidden');
    assert.equal(cal.data.can_edit, false);
    assert.equal((await student.post('/api/admin/calendar-events', { title: 'Party', start_date: '2027-02-10' })).status, 403);

    const teacher = await as(s.base, 'teacher');
    const tcal = await teacher.get('/api/calendar?from=2027-02-01&to=2027-02-28');
    const meeting = tcal.data.items.find((i: any) => i.title === 'Staff Meeting');
    assert.equal(meeting.time, '14:00–15:00');
    assert.ok(!tcal.data.items.some((i: any) => i.title === 'Revise maths'), "a student's tasks stay private");
    assert.equal((await student.get('/api/calendar?from=2027-01-01&to=2028-01-01')).status, 400, 'range is capped');
  });
});

describe('website helper', () => {
  test('answers in English, Roman Urdu and Urdu from school data, without login', async () => {
    const c = new Client(s.base);
    const en = await c.post('/api/public/assistant', { message: 'How do I apply for admission?' });
    assert.equal(en.status, 200);
    assert.equal(en.data.lang, 'en');
    assert.match(en.data.reply, /reference number/i);
    assert.match(en.data.whatsapp, /^https:\/\/wa\.me\/923461989803/);
    const roman = await c.post('/api/public/assistant', { message: 'school ki timing kya hai' });
    assert.equal(roman.data.lang, 'roman');
    assert.match(roman.data.reply, /timing/i);
    const ur = await c.post('/api/public/assistant', { message: 'کون سے کھیل ہوتے ہیں؟' });
    assert.equal(ur.data.lang, 'ur');
    assert.match(ur.data.reply, /کرکٹ/);
    const sub = await c.post('/api/public/assistant', { message: 'Class 9 subjects' });
    assert.match(sub.data.reply, /Physics/);
    assert.equal((await c.post('/api/public/assistant', { message: '' })).status, 400);
  });
});

describe('email, password reset, backup and SEO', () => {
  test('forgot password emails a one-time link through the Gmail script', async () => {
    const http = await import('node:http');
    const mails: any[] = [];
    const mock = http.createServer((req, res) => { let b = ''; req.on('data', (c) => (b += c)); req.on('end', () => { mails.push(JSON.parse(b)); res.setHeader('content-type', 'application/json'); res.end('{"ok":true}'); }); });
    await new Promise<void>((r) => mock.listen(0, r));
    process.env.GMAIL_SCRIPT_URL = `http://127.0.0.1:${(mock.address() as any).port}/exec`;
    process.env.GMAIL_SCRIPT_SECRET = 'test-secret';
    try {
      const anon = new Client(s.base);
      assert.equal((await anon.get('/api/auth/reset-available')).data.email, true);
      const unknown = await anon.post('/api/auth/forgot', { identifier: 'nobody-here' });
      assert.equal(unknown.status, 200, 'same answer for unknown accounts');
      assert.equal(mails.length, 0);
      const teacherEmail = get<{ email: string }>(s.db, `SELECT email FROM users WHERE username = 'teacher'`)!.email;
      assert.ok(teacherEmail, 'demo teacher has an email');
      assert.equal((await anon.post('/api/auth/forgot', { identifier: 'teacher' })).status, 200);
      assert.equal(mails.length, 1);
      assert.equal(mails[0].to, teacherEmail);
      assert.equal(mails[0].secret, 'test-secret');
      const token = /token=([A-Za-z0-9_-]+)/.exec(mails[0].text)![1];
      assert.equal((await anon.post('/api/auth/reset', { token, password: 'short' })).status, 400);
      assert.equal((await anon.post('/api/auth/reset', { token, password: 'Fresh2027pass' })).status, 200);
      assert.equal((await anon.post('/api/auth/reset', { token, password: 'Again2027pass' })).status, 400, 'link works only once');
      assert.equal((await new Client(s.base).login('teacher', 'Fresh2027pass')).status, 200);
    } finally {
      delete process.env.GMAIL_SCRIPT_URL; delete process.env.GMAIL_SCRIPT_SECRET;
      mock.close();
    }
  });

  test('admin can download a database backup; others cannot', async () => {
    const admin = await as(s.base, 'admin');
    const res = await fetch(s.base + '/api/admin/backups/download', { headers: { cookie: admin.cookie } });
    assert.equal(res.status, 200);
    const buf = Buffer.from(await res.arrayBuffer());
    const zlib = await import('node:zlib');
    assert.equal(zlib.gunzipSync(buf).subarray(0, 15).toString(), 'SQLite format 3');
    assert.equal((await (await as(s.base, 'student')).get('/api/admin/backups')).status, 403);
    const list = await admin.get('/api/admin/backups');
    assert.equal(list.data.email.enabled, false);
  });

  test('robots.txt and sitemap.xml are served', async () => {
    const robots = await (await fetch(s.base + '/robots.txt')).text();
    assert.match(robots, /Disallow: \/admin/);
    assert.match(robots, /Sitemap: .*\/sitemap\.xml/);
    const map = await (await fetch(s.base + '/sitemap.xml')).text();
    assert.match(map, /<loc>.*\/admissions<\/loc>/);
  });
});

describe('leave, staff attendance, complaints, certificates', () => {
  test('parent applies for leave; class teacher approves; days are marked as leave', async () => {
    const parent = new Client(s.base);
    assert.equal((await parent.login('parent', 'NewPass123')).status, 200);
    const kids = await parent.get('/api/parent/children');
    const kid = kids.data[0].id;
    const t = today(s.db);
    const from = t;
    const to = new Date(Date.parse(t) + 2 * 86400000).toISOString().slice(0, 10);
    assert.equal((await parent.post('/api/leave', { student_id: kid, from_date: from, to_date: to, reason: 'x' })).status, 400, 'reason required');
    assert.equal((await parent.post('/api/leave', { student_id: otherStudentId(), from_date: from, reason: 'Family wedding in Lahore' })).status, 403);
    const ap = await parent.post('/api/leave', { student_id: kid, from_date: from, to_date: to, reason: 'Family wedding in Lahore' });
    assert.equal(ap.status, 200);
    assert.equal((await parent.post('/api/leave', { student_id: kid, from_date: from, reason: 'Again same dates' })).status, 400, 'no overlapping requests');
    const admin = await as(s.base, 'admin');
    assert.equal((await admin.post(`/api/leave/${ap.data.id}/decision`, { status: 'rejected' })).status, 400, 'reject needs a note');
    const ok = await admin.post(`/api/leave/${ap.data.id}/decision`, { status: 'approved' });
    assert.equal(ok.status, 200);
    assert.ok(ok.data.days_marked >= 2);
    assert.equal(get<{ status: string }>(s.db, 'SELECT status FROM attendance_records WHERE student_id = ? AND date = ?', kid, to)?.status ?? 'leave', 'leave');
    const mine = await parent.get('/api/leave');
    assert.equal(mine.data.find((x: any) => x.id === ap.data.id).status, 'approved');
    assert.equal((await (await as(s.base, 'student')).post(`/api/leave/${ap.data.id}/decision`, { status: 'approved' })).status, 403);
  });

  test('admin marks staff attendance and teachers see their own', async () => {
    const admin = await as(s.base, 'admin');
    const day = await admin.get('/api/admin/staff-attendance');
    assert.ok(day.data.teachers.length > 0);
    const records = day.data.teachers.map((t: any, i: number) => ({ teacher_id: t.id, status: i === 0 ? 'late' : 'present' }));
    assert.equal((await admin.post('/api/admin/staff-attendance', { date: day.data.date, records })).data.saved, records.length);
    const sum = await admin.get('/api/admin/staff-attendance/summary');
    assert.ok(sum.data.rows.some((r: any) => r.present >= 1));
    const uname = get<{ username: string }>(s.db, `SELECT username FROM users WHERE role = 'teacher' AND username NOT IN ('teacher','usman.raza') AND is_active = 1 LIMIT 1`)!.username;
    const teacher = await as(s.base, uname);
    assert.equal((await teacher.get('/api/teacher/my-attendance')).status, 200);
    assert.equal((await teacher.get('/api/admin/staff-attendance')).status, 403);
  });

  test('complaints reach the admin and get a reply', async () => {
    const student = await as(s.base, 'student');
    assert.equal((await student.post('/api/tickets', { subject: 'Hi', message: 'short' })).status, 400);
    const t = await student.post('/api/tickets', { category: 'suggestion', subject: 'More library time', message: 'Please open the library during the lunch break as well.' });
    assert.equal(t.status, 200);
    const admin = await as(s.base, 'admin');
    assert.ok((await admin.get('/api/tickets')).data.some((x: any) => x.id === t.data.id));
    assert.equal((await admin.post(`/api/tickets/${t.data.id}/reply`, { reply: 'Good idea — starting next week.', status: 'resolved' })).status, 200);
    const mine = await student.get('/api/tickets');
    assert.equal(mine.data[0].reply, 'Good idea — starting next week.');
    const parent = new Client(s.base); await parent.login('parent', 'NewPass123');
    assert.equal((await parent.get('/api/tickets')).data.some((x: any) => x.id === t.data.id), false, 'private to the sender');
  });

  test('ID cards and certificates', async () => {
    const admin = await as(s.base, 'admin');
    const c5 = get<{ id: number }>(s.db, 'SELECT id FROM classes WHERE grade = 5')!.id;
    const cards = await admin.get(`/api/admin/id-cards?class_id=${c5}`);
    assert.ok(cards.data.students.length > 0);
    assert.ok(cards.data.students.every((x: any) => x.class_name === 'Class 5'));
    const sid = cards.data.students[0].id;
    const cert = await admin.post('/api/admin/certificates', { student_id: sid, type: 'character', details: { conduct: 'Excellent' } });
    assert.match(cert.data.serial_no, /^APS\/CC\/\d{4}\/0001$/);
    const view = await admin.get(`/api/admin/certificates/${cert.data.id}`);
    assert.equal(view.data.details.conduct, 'Excellent');
    assert.equal((await (await as(s.base, 'student')).get(`/api/admin/certificates/${cert.data.id}`)).status, 403);
  });
});

describe('new session and promotion', () => {
  test('promotes every class, keeps back chosen students and passes out Class 10', async () => {
    const admin = await as(s.base, 'admin');
    const pre = await admin.get('/api/admin/promotion/preview');
    assert.equal(pre.status, 200);
    const c10 = get<{ id: number }>(s.db, 'SELECT id FROM classes WHERE grade = 10')!.id;
    const c4 = get<{ id: number }>(s.db, 'SELECT id FROM classes WHERE grade = 4')!.id;
    const in10 = pre.data.students.filter((x: any) => x.class_id === c10).length;
    const keep = pre.data.students.find((x: any) => x.class_id === c4);
    const total = pre.data.students.length;
    assert.equal((await admin.post('/api/admin/promotion', { ...pre.data.next, confirm: 'nope' })).status, 400);
    const res = await admin.post('/api/admin/promotion', { ...pre.data.next, keep_back: [keep.id], confirm: 'PROMOTE' });
    assert.equal(res.status, 200, JSON.stringify(res.data));
    assert.equal(res.data.passed_out, in10);
    assert.equal(res.data.kept_back, 1);
    assert.equal(res.data.promoted + res.data.kept_back + res.data.passed_out, total);
    const cur = currentSession(s.db);
    assert.equal(cur.name, pre.data.next.name);
    assert.equal(get<{ class_id: number }>(s.db, 'SELECT class_id FROM student_profiles WHERE id = ?', keep.id)!.class_id, c4);
    const dup = all<any>(s.db, 'SELECT class_id, roll_no, COUNT(*) n FROM student_profiles WHERE session_id = ? GROUP BY class_id, roll_no HAVING n > 1', cur.id);
    assert.equal(dup.length, 0, 'roll numbers stay unique');
    assert.ok(get<{ c: number }>(s.db, 'SELECT COUNT(*) c FROM teacher_assignments WHERE session_id = ?', cur.id)!.c > 0, 'teacher setup copied');
  });
});

describe('student photos', () => {
  test('admin uploads a photo; it appears on the ID card list and profile; only allowed people can see it', async () => {
    const admin = await as(s.base, 'admin');
    const sid = demoStudentId();
    const png = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
    assert.equal((await admin.post(`/api/admin/students/${sid}/photo`, { file: { name: 'x.pdf', data: tinyPdfBase64() } })).status, 400, 'only images');
    const up = await admin.post(`/api/admin/students/${sid}/photo`, { file: { name: 'me.png', data: png } });
    assert.equal(up.status, 200);
    assert.match(up.data.photo_url, new RegExp(`^/api/students/${sid}/photo\\?v=`));
    const student = await as(s.base, 'student');
    const me = await student.get('/api/student/profile');
    assert.equal(me.data.photo_url, up.data.photo_url);
    const img = await fetch(s.base + up.data.photo_url, { headers: { cookie: student.cookie } });
    assert.equal(img.status, 200);
    assert.equal(img.headers.get('content-type'), 'image/png');
    assert.equal((await fetch(s.base + `/api/students/${otherStudentId()}/photo`, { headers: { cookie: student.cookie } })).status, 403, 'not another child');
    assert.equal((await fetch(s.base + up.data.photo_url)).status, 401, 'not public');
    const cls = get<{ class_id: number }>(s.db, 'SELECT class_id FROM student_profiles WHERE id = ?', sid)!.class_id;
    const cards = await admin.get(`/api/admin/id-cards?class_id=${cls}`);
    assert.equal(cards.data.students.find((x: any) => x.id === sid)?.photo_url, up.data.photo_url);
    assert.equal((await student.post(`/api/admin/students/${sid}/photo`, { file: { name: 'me.png', data: png } })).status, 403);
  });
});

describe('bulk import and receipts', () => {
  test('imports students from Excel, previews errors first, links siblings to one parent', async () => {
    const admin = await as(s.base, 'admin');
    const fs = await import('node:fs');
    const file = { name: 'students.xlsx', data: fs.readFileSync(new URL('./fixtures/students.xlsx', import.meta.url)).toString('base64') };
    const pv = await admin.post('/api/admin/students/import', { file, dry_run: true });
    assert.equal(pv.status, 200, JSON.stringify(pv.data));
    assert.equal(pv.data.valid, 2);
    assert.equal(pv.data.invalid, 1);
    const ok = pv.data.rows.filter((r: any) => !r.errors.length);
    assert.equal(ok[0].data.date_of_birth, '2014-03-05', 'Excel dates are understood');
    assert.equal(ok[0].data.guardian_phone, '0300-1112233', 'lost leading zero restored');
    assert.equal(ok[1].data.class_name, 'Class 4', 'roman numerals');
    assert.ok(!get(s.db, `SELECT 1 FROM users WHERE full_name = 'Bilal Hussain'`), 'preview saves nothing');
    const res = await admin.post('/api/admin/students/import', { file, dry_run: false });
    assert.equal(res.status, 200);
    assert.equal(res.data.created.length, 2);
    assert.equal(res.data.parents.length, 1, 'siblings share one parent');
    assert.deepEqual(res.data.parents[0].children.sort(), ['Bilal Hussain', 'Sara Hussain']);
    const parent = new Client(s.base);
    assert.equal((await parent.login(res.data.parents[0].username, res.data.parents[0].password)).status, 200);
    assert.equal((await parent.get('/api/parent/children')).data.length, 2);
    const csv = { name: 'a.csv', data: Buffer.from('Name,Class,DOB,Gender,Guardian Name,Guardian Phone\nZain,2,01/02/2019,Male,Asif,03001234567\n').toString('base64') };
    assert.equal((await admin.post('/api/admin/students/import', { file: csv })).data.valid, 1);
    assert.equal((await (await as(s.base, 'student')).post('/api/admin/students/import', { file: csv })).status, 403);
  });

  test('fee receipts can be opened by admin and the family only', async () => {
    const admin = await as(s.base, 'admin');
    const sid = demoStudentId();
    const fee = get<{ id: number }>(s.db, `SELECT id FROM fee_records WHERE student_id = ? AND status <> 'paid' LIMIT 1`, sid);
    assert.ok(fee);
    const bal = get<{ b: number }>(s.db, 'SELECT amount - discount - amount_paid b FROM fee_records WHERE id = ?', fee!.id)!.b;
    const pay = await admin.post(`/api/admin/fees/${fee!.id}/payments`, { amount: Math.min(500, bal), paid_on: today(s.db), method: 'cash' });
    assert.equal(pay.status, 200, JSON.stringify(pay.data));
    const r = await admin.get(`/api/receipts/${pay.data.payment_id}`);
    assert.equal(r.status, 200);
    assert.equal(r.data.receipt_no, pay.data.receipt_no);
    assert.match(r.data.amount_in_words, /^Rupees /);
    const student = await as(s.base, 'student');
    assert.equal((await student.get(`/api/receipts/${pay.data.payment_id}`)).status, 200);
    const uname = get<{ username: string }>(s.db, `SELECT username FROM users WHERE role = 'teacher' AND username NOT IN ('teacher','usman.raza') AND is_active = 1 LIMIT 1 OFFSET 1`)!.username;
    assert.equal((await (await as(s.base, uname)).get(`/api/receipts/${pay.data.payment_id}`)).status, 403);
  });
});

describe('full backup and restore (moving to a new host)', () => {
  test('full backup holds the database and photos; restore brings data and files back', async () => {
    const admin = await as(s.base, 'admin');
    const zlib = await import('node:zlib');
    const { readTar } = await import('../server/lib/tar.ts');
    const sid = demoStudentId();
    const png = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
    await admin.post(`/api/admin/students/${sid}/photo`, { file: { name: 'p.png', data: png } });
    const res = await fetch(s.base + '/api/admin/backups/full', { headers: { cookie: admin.cookie } });
    assert.equal(res.status, 200);
    const entries = readTar(zlib.gunzipSync(Buffer.from(await res.arrayBuffer())));
    const names = entries.map((e) => e.name);
    assert.ok(names.includes('database.sqlite'));
    assert.ok(names.some((n) => n.startsWith('uploads/photos/')), 'photos included');
    const before = get<{ full_name: string }>(s.db, 'SELECT u.full_name FROM users u JOIN student_profiles sp ON sp.user_id = u.id WHERE sp.id = ?', sid)!.full_name;
    s.db.prepare('UPDATE users SET full_name = ? WHERE id = (SELECT user_id FROM student_profiles WHERE id = ?)').run('Changed By Mistake', sid);
    const dbFile = entries.find((e) => e.name === 'database.sqlite')!.data;
    assert.equal((await admin.post('/api/admin/backups/restore-db', { data: zlib.gzipSync(dbFile).toString('base64'), confirm: 'nope' })).status, 400);
    assert.equal((await admin.post('/api/admin/backups/restore-db', { data: Buffer.from('hello').toString('base64'), confirm: 'RESTORE' })).status, 400, 'rejects non-backups');
    const r = await admin.post('/api/admin/backups/restore-db', { data: zlib.gzipSync(dbFile).toString('base64'), confirm: 'RESTORE' });
    assert.equal(r.status, 200, JSON.stringify(r.data));
    assert.ok(r.data.rows > 100);
    assert.equal(get<{ full_name: string }>(s.db, 'SELECT u.full_name FROM users u JOIN student_profiles sp ON sp.user_id = u.id WHERE sp.id = ?', sid)!.full_name, before);
    const photo = entries.find((e) => e.name.startsWith('uploads/photos/'))!;
    const w = await admin.post('/api/admin/backups/restore-files', { files: [{ path: photo.name, data: photo.data.toString('base64') }, { path: '../../etc/passwd', data: 'eA==' }, { path: 'uploads/../x', data: 'eA==' }] });
    assert.equal(w.data.written, 1, 'only safe paths are written');
    assert.equal((await (await as(s.base, 'student')).post('/api/admin/backups/restore-db', { data: 'eA==', confirm: 'RESTORE' })).status, 403);
  });
});
