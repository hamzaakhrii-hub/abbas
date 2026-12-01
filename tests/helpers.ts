import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { AddressInfo } from 'node:net';
import { openDb, migrate, type DB } from '../server/db.ts';
import { getConfig } from '../server/config.ts';
import { createApp } from '../server/app.ts';
import { seed } from '../server/seed.ts';

export interface TestServer { base: string; db: DB; dir: string; close: () => Promise<void> }

export async function startServer(opts: { loginMaxAttempts?: number } = {}): Promise<TestServer> {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'aps-test-'));
  const db = openDb(path.join(dir, 'test.db'));
  migrate(db);
  seed(db, { uploadDir: path.join(dir, 'uploads') });
  const cfg = getConfig({ databaseFile: path.join(dir, 'test.db'), uploadDir: path.join(dir, 'uploads'), publicDir: path.join(dir, 'public'), loginMaxAttempts: opts.loginMaxAttempts ?? 50, schedulerIntervalMinutes: 0 });
  fs.mkdirSync(cfg.publicDir, { recursive: true });
  fs.writeFileSync(path.join(cfg.publicDir, 'index.html'), '<!doctype html><title>test</title>');
  const server = http.createServer(createApp(db, cfg));
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  return { base, db, dir, close: () => new Promise((r) => server.close(() => { db.close(); fs.rmSync(dir, { recursive: true, force: true }); r(); })) };
}

/** Minimal cookie-aware API client that mimics the browser app (JSON + CSRF header). */
export class Client {
  base: string;
  cookie = '';
  csrf = '';
  constructor(base: string) { this.base = base; }

  async req(method: string, p: string, body?: unknown, headers: Record<string, string> = {}) {
    const h: Record<string, string> = { ...headers };
    if (this.cookie) h.cookie = this.cookie;
    if (body !== undefined) h['content-type'] = 'application/json';
    if (method !== 'GET' && this.csrf && !('x-csrf-token' in headers)) h['x-csrf-token'] = this.csrf;
    const res = await fetch(this.base + p, { method, headers: h, body: body === undefined ? undefined : JSON.stringify(body) });
    const set = res.headers.getSetCookie?.() ?? [];
    for (const c of set) { const v = c.split(';')[0]; this.cookie = v.endsWith('=') ? '' : v; }
    const type = res.headers.get('content-type') ?? '';
    const data = type.includes('json') ? await res.json() : await res.text();
    return { status: res.status, data: data as any, headers: res.headers };
  }
  get(p: string) { return this.req('GET', p); }
  post(p: string, b: unknown = {}, h?: Record<string, string>) { return this.req('POST', p, b, h); }
  put(p: string, b: unknown = {}) { return this.req('PUT', p, b); }
  del(p: string) { return this.req('DELETE', p); }

  async login(username: string, password: string) {
    const r = await this.post('/api/auth/login', { username, password });
    if (r.status === 200) this.csrf = r.data.csrfToken;
    return r;
  }
}

export const PASSWORDS: Record<string, string> = { admin: 'Admin@2026', teacher: 'Teacher@2026', student: 'Student@2026', parent: 'Parent@2026' };
export async function as(base: string, role: string) {
  const c = new Client(base);
  const r = await c.login(role, PASSWORDS[role] ?? 'Demo@2026');
  if (r.status !== 200) throw new Error(`login failed for ${role}: ${JSON.stringify(r.data)}`);
  return c;
}

export const tinyPdfBase64 = () => Buffer.from('%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF').toString('base64');
