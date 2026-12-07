// Performance / load test.
// Builds a BIG school (1,500+ students, a full year of attendance, fees, results, notifications),
// then measures (1) every page's API on its own and (2) many people using the site at the same time.
// Run: npm run test:perf        Options: PERF_USERS=60 PERF_SECONDS=20 PERF_STUDENTS_PER_CLASS=150
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import type { AddressInfo } from 'node:net';
import { openDb, migrate, get, all, currentSession, today } from '../server/db.ts';
import { getConfig } from '../server/config.ts';
import { createApp } from '../server/app.ts';
import { seed } from '../server/seed.ts';

const USERS = Number(process.env.PERF_USERS ?? 60);
const SECONDS = Number(process.env.PERF_SECONDS ?? 20);
const PER_CLASS = Number(process.env.PERF_STUDENTS_PER_CLASS ?? 150);
const LIMITS = { singleMs: 400, p95Ms: 600, errorRate: 0 };

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'aps-perf-'));
const dbFile = path.join(dir, 'perf.db');
const db = openDb(dbFile);
migrate(db);
const t0 = performance.now();
seed(db, { uploadDir: path.join(dir, 'uploads') });

// ---------- 1. make the school big ----------
const sess = currentSession(db);
const classes = all<{ id: number; grade: number }>(db, 'SELECT id, grade FROM classes ORDER BY grade');
const hash = get<{ h: string }>(db, `SELECT password_hash h FROM users WHERE username = 'student'`)!.h;
const insUser = db.prepare(`INSERT INTO users(role, username, email, password_hash, full_name, phone) VALUES (?,?,?,?,?,?)`);
const insStudent = db.prepare(`INSERT INTO student_profiles(user_id, admission_no, class_id, session_id, roll_no, date_of_birth, gender, guardian_name, guardian_phone, address) VALUES (?,?,?,?,?,?,?,?,?,?)`);
const insParent = db.prepare(`INSERT INTO parent_profiles(user_id) VALUES (?)`);
const insLink = db.prepare(`INSERT INTO parent_student_links(parent_id, student_id, relationship) VALUES (?,?, 'father')`);
const insAtt = db.prepare(`INSERT OR IGNORE INTO attendance_records(student_id, class_id, session_id, date, status) VALUES (?,?,?,?,?)`);
const insFee = db.prepare(`INSERT OR IGNORE INTO fee_records(student_id, session_id, title, period, amount, amount_paid, due_date, status) VALUES (?,?,?,?,?,?,?,?)`);
const insNote = db.prepare(`INSERT INTO notifications(user_id, type, title, body, link) VALUES (?, 'system', ?, 'Perf test', '/')`);
const insLog = db.prepare(`INSERT INTO activity_logs(user_id, action, entity, details, ip) VALUES (?, 'view', 'perf', 'load test', '127.0.0.1')`);

const end = today(db);
const days: string[] = [];
for (let d = new Date(sess.start_date + 'T00:00:00Z'); d.toISOString().slice(0, 10) <= end; d.setUTCDate(d.getUTCDate() + 1)) {
  if (d.getUTCDay() !== 0) days.push(d.toISOString().slice(0, 10));
}
const months = [...new Set(days.map((d) => d.slice(0, 7)))];
let made = 0;
db.exec('BEGIN');
for (const c of classes) {
  const maxRoll = get<{ m: number }>(db, 'SELECT COALESCE(MAX(roll_no),0) m FROM student_profiles WHERE class_id = ? AND session_id = ?', c.id, sess.id)!.m;
  for (let i = 1; i <= PER_CLASS; i++) {
    const n = `${c.grade}-${i}`;
    const uid = Number(insUser.run('student', `perf.s${n}`, null, hash, `Perf Student ${n}`, '03001234567').lastInsertRowid);
    const sid = Number(insStudent.run(uid, `PERF-${n}`, c.id, sess.id, maxRoll + i, '2015-05-05', i % 2 ? 'male' : 'female', `Perf Parent ${n}`, '03001234567', 'Perf Street').lastInsertRowid);
    const pu = Number(insUser.run('parent', `perf.p${n}`, null, hash, `Perf Parent ${n}`, '03001234567').lastInsertRowid);
    insLink.run(Number(insParent.run(pu).lastInsertRowid), sid);
    for (const d of days) insAtt.run(sid, c.id, sess.id, d, Math.random() < 0.9 ? 'present' : 'absent');
    for (const m of months) { const paid = Math.random() < 0.7; insFee.run(sid, sess.id, 'Monthly Tuition Fee', m, 3000, paid ? 3000 : 0, `${m}-10`, paid ? 'paid' : 'overdue'); }
    for (let k = 0; k < 15; k++) insNote.run(uid, `Notice ${k}`);
    made++;
  }
}
for (let k = 0; k < 50_000; k++) insLog.run(1);
db.exec('COMMIT');
db.exec('ANALYZE');
const count = (t: string) => get<{ c: number }>(db, `SELECT COUNT(*) c FROM ${t}`)!.c;
console.log(`\nBig school ready in ${((performance.now() - t0) / 1000).toFixed(1)}s: ${count('student_profiles')} students, ${count('attendance_records').toLocaleString()} attendance rows, ${count('fee_records').toLocaleString()} fee records, ${count('notifications').toLocaleString()} notifications, ${count('activity_logs').toLocaleString()} log rows, DB ${(fs.statSync(dbFile).size / 1e6).toFixed(0)} MB\n`);

// ---------- 2. start the real server ----------
const cfg = getConfig({ databaseFile: dbFile, uploadDir: path.join(dir, 'uploads'), loginMaxAttempts: 100_000, schedulerIntervalMinutes: 0 });
const app = createApp(db, cfg);
const server = http.createServer(app);
await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
const BASE = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
const agent = new http.Agent({ keepAlive: true, maxSockets: USERS * 2 });

function request(method: string, p: string, opts: { cookie?: string; csrf?: string; body?: unknown; headers?: Record<string, string> } = {}) {
  return new Promise<{ status: number; ms: number; bytes: number; headers: http.IncomingHttpHeaders; text: string; setCookie: string[] }>((resolve, reject) => {
    const start = performance.now();
    const body = opts.body === undefined ? undefined : JSON.stringify(opts.body);
    const headers: Record<string, string> = { ...opts.headers };
    if (opts.cookie) headers.cookie = opts.cookie;
    if (body) { headers['content-type'] = 'application/json'; headers['content-length'] = String(Buffer.byteLength(body)); }
    if (opts.csrf) headers['x-csrf-token'] = opts.csrf;
    const req = http.request(BASE + p, { method, headers, agent }, (res) => {
      const chunks: Buffer[] = [];
      res.on('data', (d) => chunks.push(d));
      res.on('end', () => {
        const buf = Buffer.concat(chunks);
        resolve({ status: res.statusCode ?? 0, ms: performance.now() - start, bytes: buf.length, headers: res.headers, text: res.headers['content-encoding'] ? '' : buf.toString('utf8'), setCookie: res.headers['set-cookie'] ?? [] });
      });
    });
    req.on('error', reject);
    if (body) req.write(body);
    req.end();
  });
}
async function login(username: string, password: string) {
  const r = await request('POST', '/api/auth/login', { body: { username, password } });
  if (r.status !== 200) throw new Error(`login ${username}: ${r.status} ${r.text}`);
  return { cookie: r.setCookie[0].split(';')[0], csrf: JSON.parse(r.text).csrfToken as string };
}

// ---------- 3. every GET endpoint on its own, with the big data ----------
const sample = {
  student: get<{ id: number }>(db, 'SELECT id FROM student_profiles ORDER BY id LIMIT 1 OFFSET 700')!.id,
  exam: get<{ id: number }>(db, 'SELECT id FROM examinations ORDER BY id LIMIT 1')!.id,
  cls: classes[5].id,
  fee: get<{ id: number }>(db, 'SELECT id FROM fee_records ORDER BY id DESC LIMIT 1')!.id,
};
const sessions: Record<string, { cookie: string; csrf: string }> = {};
for (const [role, pass] of [['admin', 'Admin@2026'], ['teacher', 'Teacher@2026'], ['student', 'Student@2026'], ['parent', 'Parent@2026']]) sessions[role] = await login(role, pass);

const fillParams = (p: string) => p.replace(':id', String(sample.student)).replace(/:[a-z_]+/g, '1');
const extraQuery = (p: string) => (p.includes('report-card') ? `?exam_id=${sample.exam}&student_id=${sample.student}` : p.includes('attendance') || p.includes('marks') || p.includes('timetable') ? `?class_id=${sample.cls}` : '');
const areaOf: Record<string, string[]> = { admin: ['admin', 'staff', ''], teacher: ['staff', 'teacher', ''], student: ['student', ''], parent: ['parent', ''] };
const shared = new Set(['todos', 'calendar', 'notifications', 'announcements', 'timetable', 'leave', 'tickets', 'auth', 'public', 'health']);
const single: { role: string; path: string; ms: number; status: number; kb: number }[] = [];
for (const role of Object.keys(sessions)) {
  for (const r of app.routes.filter((x) => x.method === 'GET')) {
    const area = r.path.split('/')[2];
    const mine = areaOf[role].includes(area) || (areaOf[role].includes('') && shared.has(area));
    if (!mine || /download|backups\/full|backups\/download|import-template|export/.test(r.path)) continue;
    const p = fillParams(r.path) + extraQuery(r.path);
    await request('GET', p, sessions[role]); // warm-up
    const runs = [];
    for (let k = 0; k < 3; k++) runs.push(await request('GET', p, sessions[role]));
    const best = runs.sort((a, b) => a.ms - b.ms)[1];
    single.push({ role, path: p, ms: best.ms, status: best.status, kb: best.bytes / 1024 });
  }
}
single.sort((a, b) => b.ms - a.ms);
console.log('Slowest API calls with a big school (one request at a time):');
for (const s of single.slice(0, 12)) console.log(`  ${s.ms.toFixed(1).padStart(7)} ms  ${s.kb.toFixed(0).padStart(5)} KB  ${String(s.status).padStart(3)}  ${s.role.padEnd(7)} ${s.path}`);
const crashed = single.filter((s) => s.status >= 500);
const tooSlow = single.filter((s) => s.ms > LIMITS.singleMs);

// ---------- 4. many people at once ----------
const students = all<{ username: string }>(db, `SELECT username FROM users WHERE username LIKE 'perf.s%' ORDER BY random() LIMIT ?`, Math.ceil(USERS / 2));
const parents = all<{ username: string }>(db, `SELECT username FROM users WHERE username LIKE 'perf.p%' ORDER BY random() LIMIT ?`, Math.ceil(USERS / 4));
console.log(`\nSigning in ${students.length + parents.length + 3} people at the same moment…`);
const loginStart = performance.now();
const people = await Promise.all([
  ...students.map(async (u) => ({ role: 'student', ...(await login(u.username, 'Student@2026')) })),
  ...parents.map(async (u) => ({ role: 'parent', ...(await login(u.username, 'Student@2026')) })),
  { role: 'admin', ...sessions.admin }, { role: 'teacher', ...sessions.teacher }, { role: 'admin', ...(await login('admin', 'Admin@2026')) },
]);
const loginBurst = performance.now() - loginStart;
console.log(`  all signed in after ${(loginBurst / 1000).toFixed(2)}s`);

const journeys: Record<string, string[]> = {
  student: ['/api/auth/me', '/api/student/overview', '/api/notifications', '/api/student/attendance', '/api/student/fees', '/api/student/results', '/api/calendar', '/api/timetable/me', '/api/announcements'],
  parent: ['/api/auth/me', '/api/parent/children', '/api/notifications', '/api/announcements', '/api/calendar'],
  admin: ['/api/admin/overview', '/api/admin/students?q=Perf', '/api/admin/fees', '/api/admin/reports/summary', '/api/admin/attendance?class_id=' + sample.cls, '/api/notifications', '/api/admin/activity'],
  teacher: ['/api/staff/classes', '/api/staff/attendance?class_id=' + sample.cls, '/api/notifications', '/api/calendar'],
  visitor: ['/', '/api/public/home', '/api/public/notices', '/api/public/gallery', '/assets/app.js'],
};
const valid = new Set(app.routes.map((r) => r.path));
for (const k of Object.keys(journeys)) journeys[k] = journeys[k].filter((p) => !p.startsWith('/api/') || valid.has(p.split('?')[0]));

const lat: number[] = [];
const perPath = new Map<string, number[]>();
let errors = 0, done = 0;
const errorSamples: string[] = [];
const stopAt = performance.now() + SECONDS * 1000;
const visitors = Math.max(5, Math.floor(USERS / 6));
console.log(`Running ${people.length} signed-in users + ${visitors} website visitors for ${SECONDS}s…`);
async function worker(role: string, auth?: { cookie: string; csrf: string }) {
  let i = Math.floor(Math.random() * 10);
  while (performance.now() < stopAt) {
    const list = journeys[role];
    const p = list[i++ % list.length];
    try {
      const r = await request('GET', p, { ...auth, headers: { 'accept-encoding': 'gzip, br' } });
      lat.push(r.ms);
      const key = p.split('?')[0];
      if (!perPath.has(key)) perPath.set(key, []);
      perPath.get(key)!.push(r.ms);
      if (r.status >= 400) { errors++; if (errorSamples.length < 5) errorSamples.push(`${r.status} ${role} ${p}`); }
    } catch (e: any) { errors++; if (errorSamples.length < 5) errorSamples.push(`ERR ${p} ${e.message}`); }
    done++;
  }
}
const loadStart = performance.now();
await Promise.all([...people.map((u) => worker(u.role, u)), ...Array.from({ length: visitors }, () => worker('visitor'))]);
const elapsed = (performance.now() - loadStart) / 1000;
const pct = (a: number[], q: number) => { const s = [...a].sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor(q * s.length))] ?? 0; };
const p50 = pct(lat, 0.5), p95 = pct(lat, 0.95), p99 = pct(lat, 0.99);
console.log(`\nResults: ${done.toLocaleString()} requests in ${elapsed.toFixed(1)}s = ${(done / elapsed).toFixed(0)} requests/second`);
console.log(`  response time  p50 ${p50.toFixed(0)} ms · p95 ${p95.toFixed(0)} ms · p99 ${p99.toFixed(0)} ms · errors ${errors}`);
const worst = [...perPath].map(([k, v]) => [k, pct(v, 0.95)] as const).sort((a, b) => b[1] - a[1]).slice(0, 5);
console.log('  slowest under load (p95): ' + worst.map(([k, v]) => `${k} ${v.toFixed(0)}ms`).join(' · '));
if (errorSamples.length) console.log('  errors:', errorSamples.join(' | '));

// ---------- 5. page weight (what a phone downloads) ----------
const page = await request('GET', '/', { headers: { 'accept-encoding': 'gzip, br' } });
const js = await request('GET', '/assets/app.js', { headers: { 'accept-encoding': 'gzip, br' } });
const css = await request('GET', '/assets/app.css', { headers: { 'accept-encoding': 'gzip, br' } });
const rawJs = fs.existsSync(path.join(cfg.publicDir, 'assets/app.js')) ? fs.statSync(path.join(cfg.publicDir, 'assets/app.js')).size : 0;
const firstLoadKb = (page.bytes + js.bytes + css.bytes) / 1024;
console.log(`\nFirst visit download: ${firstLoadKb.toFixed(0)} KB (app.js ${(js.bytes / 1024).toFixed(0)} KB sent, ${(rawJs / 1024).toFixed(0)} KB on disk, encoding: ${js.headers['content-encoding'] ?? 'none'})`);
const compressed = !!js.headers['content-encoding'];
void zlib;

// ---------- verdict ----------
const problems: string[] = [];
if (crashed.length) problems.push(`server errors: ${crashed.map((c) => c.path).join(', ')}`);
if (tooSlow.length) problems.push(`slower than ${LIMITS.singleMs} ms alone: ${tooSlow.map((s) => `${s.path} ${s.ms.toFixed(0)}ms`).join(', ')}`);
if (p95 > LIMITS.p95Ms) problems.push(`p95 under load ${p95.toFixed(0)} ms > ${LIMITS.p95Ms} ms`);
if (errors > LIMITS.errorRate) problems.push(`${errors} failed requests under load`);
if (!compressed) problems.push('app.js is sent without compression');
server.close(); agent.destroy(); db.close(); fs.rmSync(dir, { recursive: true, force: true });
if (problems.length) { console.log('\n✗ PERFORMANCE CHECK FAILED\n  - ' + problems.join('\n  - ')); process.exit(1); }
console.log(`\n✓ Performance check passed (limits: single < ${LIMITS.singleMs} ms, p95 under load < ${LIMITS.p95Ms} ms, 0 errors, compressed assets)`);
process.exit(0);
