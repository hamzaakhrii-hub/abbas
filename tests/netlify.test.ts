// Simulates the Netlify deployment: two function instances (separate /tmp folders) sharing one Blobs store.
import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { NetlifyRuntime, type BlobStore } from '../server/netlify.ts';
import { tinyPdfBase64 } from './helpers.ts';

class MemoryStore implements BlobStore {
  data = new Map<string, { value: ArrayBuffer | string; metadata?: Record<string, unknown> }>();
  async get(key: string) { const v = this.data.get(key)?.value; return v == null ? null : typeof v === 'string' ? new TextEncoder().encode(v).buffer as ArrayBuffer : v.slice(0); }
  async set(key: string, value: ArrayBuffer | string, opts: { metadata?: Record<string, unknown>; onlyIfNew?: boolean } = {}) {
    if (opts.onlyIfNew && this.data.has(key)) return { modified: false };
    this.data.set(key, { value: typeof value === 'string' ? value : value.slice(0), metadata: opts.metadata });
    return { modified: true };
  }
  async getMetadata(key: string) { const v = this.data.get(key); return v ? { metadata: v.metadata ?? {} } : null; }
  async list({ prefix }: { prefix: string }) { return { blobs: [...this.data.keys()].filter((k) => k.startsWith(prefix)).map((key) => ({ key })) }; }
}

const SITE = 'https://abbas-school.netlify.app';
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'aps-netlify-'));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

const store = new MemoryStore();
const a = new NetlifyRuntime(store, { tmpRoot: path.join(tmp, 'a'), siteUrl: SITE });
const b = new NetlifyRuntime(store, { tmpRoot: path.join(tmp, 'b'), siteUrl: SITE });

function call(rt: NetlifyRuntime, method: string, p: string, opts: { body?: unknown; cookie?: string; csrf?: string; origin?: string } = {}) {
  const headers: Record<string, string> = { 'sec-fetch-site': 'same-origin', origin: opts.origin ?? SITE };
  if (opts.body !== undefined) headers['content-type'] = 'application/json';
  if (opts.cookie) headers.cookie = opts.cookie;
  if (opts.csrf) headers['x-csrf-token'] = opts.csrf;
  return rt.handle(new Request(SITE + p, { method, headers, body: opts.body === undefined ? undefined : JSON.stringify(opts.body) }), '203.0.113.7');
}

test('first request seeds demo data and saves it to Blobs', async () => {
  const r = await call(a, 'GET', '/api/public/site');
  assert.equal(r.status, 200);
  const site = await r.json();
  assert.equal(site.classes.length, 10);
  assert.ok(store.data.has('db/abbas.sqlite'));
  assert.ok([...store.data.keys()].some((k) => k.startsWith('files/uploads/')), 'demo study materials uploaded');
});

test('login on one instance works on another; changes are shared', async () => {
  const login = await call(a, 'POST', '/api/auth/login', { body: { username: 'admin', password: 'Admin@2026' } });
  assert.equal(login.status, 200);
  const cookieHeader = login.headers.get('set-cookie')!;
  assert.match(cookieHeader, /HttpOnly/);
  assert.match(cookieHeader, /Secure/);
  const cookie = cookieHeader.split(';')[0];
  const { csrfToken } = await login.json();

  // Instance B has never seen this session; it must reload from Blobs and accept it.
  const me = await (await call(b, 'GET', '/api/auth/me', { cookie })).json();
  assert.equal(me.user?.username, 'admin');

  const ann = await call(b, 'POST', '/api/admin/announcements', { cookie, csrf: csrfToken, body: { title: 'Netlify notice', body: 'Saved through instance B', category: 'general', audience: 'all', is_public: true } });
  assert.equal(ann.status, 200);
  const list = await (await call(a, 'GET', '/api/public/notices')).json();
  assert.ok(list.items.some((n: any) => n.title === 'Netlify notice'), 'instance A sees B’s change');
});

test('cross-site requests are still blocked behind the function', async () => {
  const r = await call(a, 'POST', '/api/public/contact', { origin: 'https://evil.example', body: { name: 'X', email: 'x@y.co', subject: 'Hi there', message: 'Testing cross-site' } });
  assert.equal(r.status, 403);
});

test('uploads survive a cold start', async () => {
  const r = await call(a, 'POST', '/api/public/admissions', { body: { student_name: 'Cold Start', guardian_name: 'Test Parent', date_of_birth: '2017-01-01', gender: 'male', class_grade: 2, guardian_phone: '0300-1231231', address: 'House 1, Street 1, Town', document: { name: 'doc.pdf', data: tinyPdfBase64() } } });
  assert.equal(r.status, 200);
  const fresh = new NetlifyRuntime(store, { tmpRoot: path.join(tmp, 'c'), siteUrl: SITE });
  const login = await call(fresh, 'POST', '/api/auth/login', { body: { username: 'admin', password: 'Admin@2026' } });
  const cookie = login.headers.get('set-cookie')!.split(';')[0];
  const apps = await (await call(fresh, 'GET', '/api/admin/admissions', { cookie })).json();
  const app = apps.find((x: any) => x.student_name === 'Cold Start');
  const doc = await call(fresh, 'GET', `/api/admin/admissions/${app.id}/document`, { cookie });
  assert.equal(doc.status, 200);
  assert.equal(doc.headers.get('content-type'), 'application/pdf');
});

test('scheduled automation runs against the shared data', async () => {
  const jobs = new NetlifyRuntime(store, { tmpRoot: path.join(tmp, 'jobs'), siteUrl: SITE });
  const out = await jobs.runJobs();
  assert.ok(out.every((o) => o.status === 'ok'));
  const fresh = new NetlifyRuntime(store, { tmpRoot: path.join(tmp, 'd'), siteUrl: SITE });
  await fresh.sync();
  const runs = fresh.db!.prepare('SELECT COUNT(*) c FROM job_runs').get() as { c: number };
  assert.ok(runs.c >= 10, 'job runs from seed + schedule are persisted');
});

after(() => { for (const rt of [a, b]) rt.server?.close(); });
