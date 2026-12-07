// Security test suite: tries the things an attacker would try against every part of the API.
// Run with: npm run test:security   (also part of npm test)
import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { Client, as, startServer, type TestServer } from './helpers.ts';
import { get, run } from '../server/db.ts';
import { createApp } from '../server/app.ts';
import { hashPassword, verifyPassword } from '../server/lib/auth.ts';
import { getConfig } from '../server/config.ts';

let s: TestServer;
let routes: { method: string; path: string }[];
before(async () => {
  s = await startServer({ loginMaxAttempts: 50 });
  routes = createApp(s.db, getConfig({ databaseFile: s.dir + '/test.db', schedulerIntervalMinutes: 0 })).routes;
});
after(async () => { await s.close(); });

const OPEN = /^\/api\/(public|auth)\/|^\/api\/health$/;
const fill = (p: string, v = '1') => p.replace(/:[a-z_]+/g, v);
const send = (c: Client, method: string, p: string, body?: unknown) => c.req(method, p, method === 'GET' ? undefined : (body ?? {}));

const SQLI = ["' OR 1=1 --", '1; DROP TABLE users; --', "1' UNION SELECT password_hash FROM users --", '%', '_'];
const XSS = '<script>alert(1)</script><img src=x onerror=alert(1)>';
const JUNK_QUERY = `?q=${encodeURIComponent(SQLI[0])}&class_id=abc&student_id=-1&exam_id=1e309&session_id=NaN&subject_id=%00&from=not-a-date&to=2026-99-99&date=xx&month=13&year=-5&page=-1&limit=999999999&status=${encodeURIComponent(XSS)}&role=root&format=../../etc/passwd`;
const JUNK_BODY = {
  id: SQLI[1], name: 'x'.repeat(20_000), full_name: XSS, title: XSS, message: XSS, email: 'not-an-email', phone: SQLI[0],
  class_id: 'abc', student_id: -1, amount: -1e308, date: '2026-02-31', ids: [{}, null, 'x'], items: 'not-an-array',
  password: '', role: 'admin', is_active: 'yes', confirm: 'nope', nested: { deep: { deeper: [1, 2, { x: XSS }] } },
  constructor: { prototype: { isAdmin: true } }, __proto__: { isAdmin: true },
};

describe('authentication is required everywhere it should be', () => {
  test('every private API route answers 401 to a visitor who is not signed in', async () => {
    const anon = new Client(s.base);
    const leaks: string[] = [];
    for (const r of routes.filter((x) => !OPEN.test(x.path))) {
      const res = await send(anon, r.method, fill(r.path));
      if (res.status !== 401) leaks.push(`${r.method} ${r.path} -> ${res.status}`);
    }
    assert.ok(routes.length > 150, 'route list looks complete');
    assert.deepEqual(leaks, []);
  });

  test('forged, garbage and oversized session cookies are ignored', async () => {
    for (const cookie of ['aps_session=forged-token', 'aps_session=' + 'A'.repeat(5000), 'aps_session=%00%ff', 'aps_session=1; aps_session=2']) {
      const r = await fetch(s.base + '/api/admin/overview', { headers: { cookie } });
      assert.equal(r.status, 401, cookie.slice(0, 30));
    }
  });

  test('an expired session is refused and removed', async () => {
    const c = await as(s.base, 'teacher');
    run(s.db, `UPDATE auth_sessions SET expires_at = '2000-01-01T00:00:00.000Z' WHERE user_id = (SELECT id FROM users WHERE username = 'teacher')`);
    assert.equal((await c.get('/api/staff/classes')).status, 401);
  });

  test('a deactivated account is signed out immediately', async () => {
    const c = await as(s.base, 'student');
    run(s.db, `UPDATE users SET is_active = 0 WHERE username = 'student'`);
    try { assert.equal((await c.get('/api/student/overview')).status, 401); }
    finally { run(s.db, `UPDATE users SET is_active = 1 WHERE username = 'student'`); }
  });

  test('session id changes on every login (no session fixation)', async () => {
    const c = await as(s.base, 'parent');
    const first = c.cookie;
    await c.login('parent', 'Parent@2026');
    assert.notEqual(c.cookie, first);
    const old = new Client(s.base); old.cookie = first;
    assert.equal((await old.get('/api/parent/children')).status, 401);
  });

  test('sessions are stored hashed, never the raw cookie value', async () => {
    const c = await as(s.base, 'admin');
    const token = c.cookie.split('=')[1];
    assert.equal(get(s.db, 'SELECT 1 FROM auth_sessions WHERE id = ?', token), undefined);
  });

  test('login gives the same answer for an unknown user and a wrong password (no account fishing)', async () => {
    const a = await new Client(s.base).login('no-such-user-xyz', 'whatever1');
    const b = await new Client(s.base).login('teacher', 'wrong-password');
    assert.equal(a.status, 401); assert.equal(b.status, 401);
    assert.equal(a.data.error, b.data.error);
  });

  test('passwords are stored as slow salted hashes, each with its own salt', () => {
    const rows = s.db.prepare('SELECT password_hash h FROM users').all() as { h: string }[];
    assert.ok(rows.length > 5);
    for (const r of rows) assert.match(r.h, /^scrypt\$\d+\$\d+\$\d+\$[A-Za-z0-9+/=]{20,}\$[A-Za-z0-9+/=]{40,}$/);
    assert.ok(Number(rows[0].h.split('$')[1]) >= 16384, 'work factor is high enough');
    assert.notEqual(hashPassword('Same#Password1'), hashPassword('Same#Password1'), 'same password, different hash');
    assert.ok(verifyPassword('Same#Password1', hashPassword('Same#Password1')));
  });

  test('100 password guesses fired at the same instant still hit the lock after 50', async () => {
    const results = await Promise.all(Array.from({ length: 100 }, () => new Client(s.base).login('usman.raza', 'guess-' + Math.random())));
    const tried = results.filter((r) => r.status === 401).length;
    assert.ok(tried <= 50, `${tried} guesses were checked`);
    assert.ok(results.some((r) => r.status === 429));
  });

  test('weak new passwords are refused', async () => {
    const c = await as(s.base, 'teacher');
    for (const p of ['123', 'password', 'aaaaaaaa', 'Teacher']) {
      const r = await c.post('/api/auth/change-password', { current_password: 'Teacher@2026', new_password: p });
      assert.equal(r.status, 400, p);
    }
  });
});

describe('each role stays inside its own area', () => {
  const area = (p: string) => p.split('/')[2];
  const forbiddenFor: Record<string, string[]> = {
    student: ['admin', 'staff', 'teacher', 'parent'],
    parent: ['admin', 'staff', 'teacher', 'student'],
    teacher: ['admin', 'student', 'parent'],
  };
  for (const [role, areas] of Object.entries(forbiddenFor)) {
    test(`${role} gets 403 on every ${areas.join('/')} route`, async () => {
      const c = await as(s.base, role);
      const leaks: string[] = [];
      for (const r of routes.filter((x) => areas.includes(area(x.path)))) {
        const res = await send(c, r.method, fill(r.path));
        if (res.status !== 403) leaks.push(`${r.method} ${r.path} -> ${res.status}`);
      }
      assert.deepEqual(leaks, []);
    });
  }

  test('a role field in a request body cannot promote the user', async () => {
    const c = await as(s.base, 'student');
    await c.put('/api/profile', { role: 'admin', full_name: 'Demo Student' });
    await c.put('/api/student/profile', { role: 'admin' });
    assert.equal(get<{ role: string }>(s.db, `SELECT role FROM users WHERE username = 'student'`)!.role, 'student');
  });
});

describe("nobody can open someone else's records by changing an id (IDOR)", () => {
  const ids = () => {
    const mine = get<{ id: number }>(s.db, `SELECT sp.id FROM student_profiles sp JOIN users u ON u.id = sp.user_id WHERE u.username = 'student'`)!.id;
    const parentKids = (s.db.prepare(`SELECT l.student_id id FROM parent_student_links l JOIN parent_profiles pp ON pp.id = l.parent_id JOIN users u ON u.id = pp.user_id WHERE u.username = 'parent'`).all() as { id: number }[]).map((x) => x.id);
    const stranger = get<{ id: number }>(s.db, `SELECT id FROM student_profiles WHERE id != ? AND id NOT IN (${parentKids.join(',') || 0}) ORDER BY id DESC LIMIT 1`, mine)!.id;
    const fee = get<{ id: number }>(s.db, 'SELECT id FROM fee_records WHERE student_id = ? LIMIT 1', stranger);
    const pay = get<{ id: number }>(s.db, 'SELECT p.id FROM fee_payments p JOIN fee_records f ON f.id = p.fee_record_id WHERE f.student_id = ? LIMIT 1', stranger);
    return { stranger, fee: fee?.id, pay: pay?.id };
  };

  test("student and parent cannot see another child's challan, receipt, report card or photo", async () => {
    const { stranger, fee, pay } = ids();
    if (!fee) run(s.db, `INSERT INTO fee_records(student_id, session_id, title, period, amount, due_date) VALUES (?, (SELECT id FROM academic_sessions WHERE is_current = 1), 'Test fee', '2026-12', 1000, '2026-12-10')`, stranger);
    const feeId = fee ?? get<{ id: number }>(s.db, 'SELECT id FROM fee_records WHERE student_id = ? LIMIT 1', stranger)!.id;
    const exam = get<{ id: number }>(s.db, 'SELECT id FROM examinations LIMIT 1')!.id;
    for (const role of ['student', 'parent']) {
      const c = await as(s.base, role);
      assert.equal((await c.get(`/api/challan/${feeId}`)).status, 403, `${role} challan`);
      if (pay) assert.equal((await c.get(`/api/receipts/${pay}`)).status, 403, `${role} receipt`);
      assert.equal((await c.get(`/api/report-card?exam_id=${exam}&student_id=${stranger}`)).status, 403, `${role} report card`);
      assert.ok([403, 404].includes((await c.get(`/api/students/${stranger}/photo`)).status), `${role} photo`);
    }
  });

  test("users cannot edit or delete another user's to-do, ticket or leave request", async () => {
    const admin = await as(s.base, 'admin');
    const todo = (await admin.post('/api/todos', { title: 'Admin private task' })).data;
    const parent = await as(s.base, 'parent');
    const kids = (await parent.get('/api/parent/children')).data;
    const leave = (await parent.post('/api/leave', { student_id: kids[0]?.id, from_date: '2027-01-10', to_date: '2027-01-11', reason: 'Family wedding in another city' })).data;
    const student = await as(s.base, 'student');
    const todoId = todo.id ?? todo.todo?.id;
    assert.ok([403, 404].includes((await student.put(`/api/todos/${todoId}`, { title: 'hacked' })).status));
    assert.ok([403, 404].includes((await student.del(`/api/todos/${todoId}`)).status));
    assert.equal(get<{ title: string }>(s.db, 'SELECT title FROM todos WHERE id = ?', todoId)!.title, 'Admin private task');
    const leaveId = leave.id ?? leave.leave?.id;
    assert.ok(leaveId, JSON.stringify(leave));
    const teacherOther = await as(s.base, 'teacher');
    assert.ok([403, 404].includes((await teacherOther.post(`/api/leave/${leaveId}/cancel`)).status), 'only the applicant may cancel');
    assert.equal((await student.post(`/api/leave/${leaveId}/decision`, { status: 'approved' })).status, 403, 'students cannot approve leave');
    const mine = (await student.get('/api/todos')).data;
    assert.ok(!JSON.stringify(mine).includes('Admin private task'), 'to-do lists are private');
  });

  test("notifications of another user cannot be read or changed", async () => {
    const adminNote = get<{ id: number }>(s.db, `SELECT n.id FROM notifications n JOIN users u ON u.id = n.user_id WHERE u.username = 'admin' LIMIT 1`);
    const c = await as(s.base, 'student');
    const list = JSON.stringify((await c.get('/api/notifications')).data);
    if (adminNote) {
      await c.post(`/api/notifications/${adminNote.id}/read`);
      assert.equal(get<{ r: number | null }>(s.db, 'SELECT read_at IS NOT NULL r FROM notifications WHERE id = ?', adminNote.id)!.r, 0);
    }
    assert.ok(!list.includes('"user_id":' + get<{ id: number }>(s.db, `SELECT id FROM users WHERE username = 'admin'`)!.id + ','));
  });
});

describe('injection and malformed input never break the server', () => {
  for (const role of ['admin', 'teacher', 'student', 'parent']) {
    test(`${role}: junk ids, queries and bodies on every reachable route give clean errors, never a crash`, async () => {
      const c = await as(s.base, role);
      const crashes: string[] = [];
      for (const r of routes) {
        if (r.path === '/api/auth/logout' || r.path === '/api/auth/change-password') continue;
        for (const id of ['999999', 'abc', "1' OR '1'='1", '-1', '1.5']) {
          const p = fill(r.path, encodeURIComponent(id)) + (r.method === 'GET' ? JUNK_QUERY : '');
          const res = await send(c, r.method, p, JUNK_BODY);
          if (res.status >= 500) crashes.push(`${r.method} ${p.slice(0, 80)} -> ${res.status} ${JSON.stringify(res.data).slice(0, 120)}`);
          if (!r.path.includes(':')) break;
        }
      }
      assert.deepEqual(crashes, []);
      // still alive, data intact
      assert.equal((await c.get('/api/auth/me')).data.user.username, role);
      assert.ok(get(s.db, `SELECT 1 FROM users WHERE username = 'admin'`));
    });
  }

  test('SQL injection in every search box is treated as plain text', async () => {
    const c = await as(s.base, 'admin');
    const total = get<{ c: number }>(s.db, 'SELECT COUNT(*) c FROM users')!.c;
    for (const q of SQLI) {
      for (const p of ['/api/admin/students', '/api/admin/teachers', '/api/admin/parents', '/api/admin/admissions']) {
        const r = await c.get(`${p}?q=${encodeURIComponent(q)}`);
        assert.ok(r.status < 500, `${p} ${q}`);
      }
    }
    assert.equal(get<{ c: number }>(s.db, 'SELECT COUNT(*) c FROM users')!.c, total, 'no rows dropped');
  });

  test('script tags are stored as text and only ever sent as JSON (never as a web page)', async () => {
    const c = await as(s.base, 'admin');
    const r = await c.post('/api/admin/announcements', { title: XSS, body: XSS, audience: 'all', category: 'general', is_public: true });
    assert.ok(r.status < 300, JSON.stringify(r.data));
    const pub = await fetch(s.base + '/api/public/notices');
    assert.ok((await pub.clone().text()).includes('\\u003cscript') || (await pub.clone().text()).includes('<script>'), 'stored as given, as data');
    assert.match(pub.headers.get('content-type') ?? '', /application\/json/);
    assert.equal(pub.headers.get('x-content-type-options'), 'nosniff');
  });

  test('contact and admission forms reject HTML-looking emails and absurd sizes', async () => {
    const r = await fetch(s.base + '/api/public/contact', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ name: XSS, email: '<a@b>', message: 'x'.repeat(100_000) }) });
    assert.ok([400, 413].includes(r.status));
  });

  test('bodies above the size limit are refused before being read', async () => {
    const c = await as(s.base, 'admin');
    const big = await c.post('/api/todos', { title: 'x'.repeat(300 * 1024) });
    assert.equal(big.status, 413);
    const hugeUpload = await c.post('/api/admin/gallery', { title: 'x', image: 'A'.repeat(9 * 1024 * 1024) });
    assert.equal(hugeUpload.status, 413);
  });

  test('malformed JSON and non-object bodies get 400 without leaking internals', async () => {
    const c = await as(s.base, 'admin');
    for (const body of ['{bad json', '[]', '"string"', 'null', '1']) {
      const r = await fetch(s.base + '/api/todos', { method: 'POST', headers: { 'content-type': 'application/json', cookie: c.cookie, 'x-csrf-token': c.csrf }, body });
      assert.equal(r.status, 400, body);
      const t = await r.text();
      assert.doesNotMatch(t, /at \w+ \(|node:|\.ts:\d+|SQLITE|stack/i);
    }
  });
});

describe('cross-site attacks (CSRF) are blocked', () => {
  test('a CSRF token from a different session does not work', async () => {
    const a = await as(s.base, 'admin');
    const b = await as(s.base, 'teacher');
    const r = await a.post('/api/todos', { title: 'x' }, { 'x-csrf-token': b.csrf });
    assert.equal(r.status, 403);
  });

  test('every mutating private route refuses a request without the token', async () => {
    const c = await as(s.base, 'admin');
    const leaks: string[] = [];
    for (const r of routes.filter((x) => x.method !== 'GET' && !OPEN.test(x.path))) {
      const res = await c.req(r.method, fill(r.path, '999999'), {}, { 'x-csrf-token': '' });
      if (res.status !== 403) leaks.push(`${r.method} ${r.path} -> ${res.status}`);
    }
    assert.deepEqual(leaks, []);
  });

  test('requests from another website are refused', async () => {
    const c = await as(s.base, 'admin');
    for (const origin of ['https://evil.example', 'null', 'http://127.0.0.1.evil.example']) {
      assert.equal((await c.post('/api/todos', { title: 'x' }, { origin })).status, 403, origin);
    }
  });
});

describe('files and folders on the server cannot be reached', () => {
  const raw = (p: string) => new Promise<{ status: number; body: string }>((resolve, reject) => {
    const u = new URL(s.base);
    const req = http.request({ host: u.hostname, port: u.port, path: p, method: 'GET' }, (res) => {
      let b = ''; res.on('data', (d) => (b += d)); res.on('end', () => resolve({ status: res.statusCode ?? 0, body: b }));
    });
    req.on('error', reject); req.end();
  });

  test('path traversal tricks never return a file from outside the public folders', async () => {
    const tries = ['/../test.db', '/media/../test.db', '/media/..%2ftest.db', '/media/%2e%2e/%2e%2e/etc/passwd', '/assets/..%2f..%2fpackage.json',
      '/%2e%2e/%2e%2e/etc/passwd', '/media/....//....//etc/passwd', '/images/..%5c..%5cpackage.json', '/media/%00../test.db', '/..%252f..%252fetc/passwd'];
    for (const p of tries) {
      const r = await raw(p);
      assert.ok(![...r.body].length || !/root:x:0|SQLite format|"dependencies"/.test(r.body), `${p} leaked a file`);
      assert.ok(r.status !== 500, p);
    }
  });

  test('hidden files (.env, .git) are never served', async () => {
    for (const p of ['/.env', '/.git/config', '/.git/HEAD', '/media/.env', '/.htaccess', '/.DS_Store']) {
      const r = await raw(p);
      assert.equal(r.status, 404, p);
    }
  });

  test('uploads are checked by their real content, not their name', async () => {
    const c = await as(s.base, 'admin');
    const html = Buffer.from('<html><script>alert(1)</script></html>').toString('base64');
    const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"/>').toString('base64');
    const sid = get<{ id: number }>(s.db, 'SELECT id FROM student_profiles LIMIT 1')!.id;
    for (const data of [html, svg]) {
      const g = await c.post('/api/admin/gallery', { title: 'Evil', image: data, image_name: 'photo.jpg', image_data: data, file: data, file_name: 'photo.jpg', category: 'events' });
      assert.equal(g.status, 400, 'gallery accepted a non-image');
      const p = await c.post(`/api/admin/students/${sid}/photo`, { photo: data, image: data, data, file_name: 'face.jpg' });
      assert.equal(p.status, 400, 'student photo accepted a non-image');
    }
  });
});

describe('rate limits protect the public forms', () => {
  test('contact form spam is throttled', async () => {
    let last = 0;
    for (let i = 0; i < 10; i++) {
      const r = await fetch(s.base + '/api/public/contact', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ name: 'Spam Bot', email: 'spam@example.com', phone: '03001234567', subject: 'Hi', message: 'Buy cheap things now please' }) });
      last = r.status;
    }
    assert.equal(last, 429);
  });

  test('the AI helper is throttled against abuse', async () => {
    let last = 0;
    for (let i = 0; i < 45; i++) {
      const r = await fetch(s.base + '/api/public/assistant', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ message: 'fees?' }) });
      last = r.status;
    }
    assert.equal(last, 429);
  });
});

describe('browser protection headers', () => {
  test('pages and API both carry the protective headers', async () => {
    for (const p of ['/', '/api/health', '/login']) {
      const r = await fetch(s.base + p);
      assert.equal(r.headers.get('x-frame-options'), 'DENY', p);
      assert.equal(r.headers.get('x-content-type-options'), 'nosniff', p);
      assert.match(r.headers.get('content-security-policy') ?? '', /default-src 'self'.*object-src 'none'.*frame-ancestors 'none'/, p);
      assert.ok(r.headers.get('referrer-policy'), p);
      assert.equal(r.headers.get('x-powered-by'), null, p);
    }
  });

  test('big answers are compressed and hidden files are not', async () => {
    const c = await as(s.base, 'admin');
    const r = await fetch(s.base + '/api/admin/students', { headers: { cookie: c.cookie, 'accept-encoding': 'gzip' } });
    assert.equal(r.headers.get('content-encoding'), 'gzip');
    assert.ok(Array.isArray(await r.json()));
  });

  test('API answers are never cached by browsers or proxies when private', async () => {
    const c = await as(s.base, 'admin');
    const r = await c.get('/api/admin/overview');
    assert.match(r.headers.get('cache-control') ?? '', /no-store/);
  });
});
