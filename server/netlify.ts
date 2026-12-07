// Runs the normal Node app inside a Netlify Function.
//
// Netlify Functions have no permanent disk, so the SQLite database and uploaded files live in
// Netlify Blobs. Each function instance keeps a working copy in /tmp:
//   • before handling a request it checks the database version in Blobs and reloads if another
//     instance has written since (so all instances see the same data and sessions);
//   • after any successful change (POST/PUT/DELETE) it saves the database and new uploads back.
// Writes inside one instance are serialised. This is ideal for a school site with modest traffic.
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import crypto from 'node:crypto';
import type { AddressInfo } from 'node:net';
import { getConfig, mediaDirOf, type Config } from './config.ts';
import { get, migrate, openDb, type DB } from './db.ts';
import { createApp } from './app.ts';
import { seed, setupSchool } from './seed.ts';
import { runAllJobs } from './services/automation.ts';

/** The subset of the @netlify/blobs store API we use (lets tests pass an in-memory store). */
export interface BlobStore {
  get(key: string, opts: { type: 'arrayBuffer' }): Promise<ArrayBuffer | null>;
  set(key: string, value: ArrayBuffer | string, opts?: { metadata?: Record<string, unknown>; onlyIfNew?: boolean }): Promise<{ modified: boolean } | void>;
  getMetadata(key: string): Promise<{ metadata?: Record<string, unknown> } | null>;
  list(opts: { prefix: string }): Promise<{ blobs: { key: string }[] }>;
}

const DB_KEY = 'db/abbas.sqlite';
const FILE_PREFIX = 'files/';

/** Files under a folder (one level of sub-folders, e.g. uploads/photos/x.jpg), as relative paths. */
function listFiles(dir: string): string[] {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((d) => d.isFile() ? [d.name]
    : d.isDirectory() && !d.name.startsWith('.') ? fs.readdirSync(path.join(dir, d.name), { withFileTypes: true }).filter((f) => f.isFile()).map((f) => `${d.name}/${f.name}`) : []);
}

export class NetlifyRuntime {
  store: BlobStore;
  root: string;
  siteUrl: string;
  cfg: Config;
  db: DB | null = null;
  version: string | null = null;
  server: http.Server | null = null;
  port = 0;
  handler: ReturnType<typeof createApp> | null = null;
  known = new Set<string>();
  queue: Promise<unknown> = Promise.resolve();

  constructor(store: BlobStore, opts: { tmpRoot?: string; siteUrl?: string } = {}) {
    this.store = store;
    this.root = opts.tmpRoot ?? path.join('/tmp', 'abbas-school');
    this.siteUrl = (opts.siteUrl ?? process.env.URL ?? '').replace(/\/$/, '');
    this.cfg = getConfig({
      databaseFile: path.join(this.root, 'abbas.sqlite'),
      uploadDir: path.join(this.root, 'uploads'),
      publicDir: path.join(this.root, 'public'),
      mediaDir: path.join(this.root, 'public', 'media'),
      cookieSecure: process.env.COOKIE_SECURE ? process.env.COOKIE_SECURE === 'true' : this.siteUrl.startsWith('https://'),
      appOrigin: this.siteUrl || 'https://localhost',
      schedulerIntervalMinutes: 0,
    });
  }

  private dirs() { return { uploads: this.cfg.uploadDir, media: mediaDirOf(this.cfg) }; }

  private async startServer() {
    if (this.server) return;
    this.server = http.createServer((req, res) => this.handler!(req, res));
    await new Promise<void>((r) => this.server!.listen(0, '127.0.0.1', r));
    this.port = (this.server.address() as AddressInfo).port;
  }

  /** Loads (or reloads) the database from Blobs when its version differs from ours. */
  private syncing: Promise<void> | null = null;
  /** Ensures this instance has the latest data (one reload at a time). */
  sync(): Promise<void> {
    if (!this.syncing) this.syncing = this.doSync().finally(() => { this.syncing = null; });
    return this.syncing;
  }

  private async doSync(): Promise<void> {
    const meta = await this.store.getMetadata(DB_KEY);
    const remote = (meta?.metadata?.version as string | undefined) ?? null;
    if (this.db && remote === this.version) return;
    this.db?.close();
    this.db = null;
    fs.mkdirSync(this.root, { recursive: true });
    for (const ext of ['', '-wal', '-shm']) fs.rmSync(this.cfg.databaseFile + ext, { force: true });
    for (const d of Object.values(this.dirs())) fs.mkdirSync(d, { recursive: true });

    if (meta) {
      const buf = await this.store.get(DB_KEY, { type: 'arrayBuffer' });
      if (buf) fs.writeFileSync(this.cfg.databaseFile, Buffer.from(buf));
    }
    this.db = openDb(this.cfg.databaseFile);
    migrate(this.db);
    this.version = remote;
    await this.restoreFiles();

    if (!get(this.db, 'SELECT 1 FROM users LIMIT 1')) {
      if (process.env.SEED_DEMO_DATA === 'false' && process.env.ADMIN_PASSWORD) setupSchool(this.db, { username: process.env.ADMIN_USERNAME || 'admin', email: process.env.ADMIN_EMAIL || '', password: process.env.ADMIN_PASSWORD, fullName: process.env.ADMIN_NAME });
      else seed(this.db, { uploadDir: this.cfg.uploadDir });
      const won = await this.persist({ onlyIfNew: true });
      if (!won) { this.version = null; return this.doSync(); } // another instance seeded first — use theirs
    }
    this.handler = createApp(this.db, this.cfg);
    await this.startServer();
  }

  private async restoreFiles() {
    const { blobs } = await this.store.list({ prefix: FILE_PREFIX });
    const d = this.dirs();
    for (const b of blobs) {
      const [, kind, ...rest] = b.key.split('/');
      const dir = kind === 'media' ? d.media : d.uploads;
      const safe = rest.filter((x) => x && x !== '..' && !x.startsWith('.')).slice(-2);
      if (!safe.length) continue;
      const target = path.join(dir, ...safe);
      fs.mkdirSync(path.dirname(target), { recursive: true });
      this.known.add(b.key);
      if (fs.existsSync(target)) continue;
      const data = await this.store.get(b.key, { type: 'arrayBuffer' });
      if (data) fs.writeFileSync(target, Buffer.from(data));
    }
  }

  /** Saves the database (and any new uploaded files) to Blobs. Returns false if onlyIfNew lost the race. */
  async persist(opts: { onlyIfNew?: boolean } = {}): Promise<boolean> {
    const d = this.dirs();
    for (const [kind, dir] of [['uploads', d.uploads], ['media', d.media]] as const) {
      for (const name of listFiles(dir)) {
        const key = `${FILE_PREFIX}${kind}/${name}`;
        if (this.known.has(key)) continue;
        const buf = fs.readFileSync(path.join(dir, name));
        await this.store.set(key, buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) as ArrayBuffer);
        this.known.add(key);
      }
    }
    this.db!.exec('PRAGMA wal_checkpoint(TRUNCATE)');
    const buf = fs.readFileSync(this.cfg.databaseFile);
    const version = `${Date.now()}-${crypto.randomBytes(4).toString('hex')}`;
    const r = await this.store.set(DB_KEY, buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) as ArrayBuffer, { metadata: { version }, onlyIfNew: opts.onlyIfNew });
    if (opts.onlyIfNew && r && r.modified === false) return false;
    this.version = version;
    return true;
  }

  /** Handles one HTTP request from Netlify by forwarding it to the in-process Node server. */
  handle(req: Request, clientIp?: string): Promise<Response> {
    const mutating = !['GET', 'HEAD', 'OPTIONS'].includes(req.method);
    const work = async () => {
      await this.sync();
      const url = new URL(req.url);
      const headers = new Headers(req.headers);
      headers.delete('host');
      headers.delete('content-length');
      headers.delete('accept-encoding'); // Netlify's CDN compresses for us
      // The browser's Origin is the public site; inside the function the app sees 127.0.0.1.
      const origin = headers.get('origin');
      if (origin && origin === url.origin) headers.set('origin', `http://127.0.0.1:${this.port}`);
      headers.set('x-forwarded-for', clientIp ?? headers.get('x-nf-client-connection-ip') ?? '0.0.0.0');
      const body = mutating ? await req.arrayBuffer() : undefined;
      const res = await fetch(`http://127.0.0.1:${this.port}${url.pathname}${url.search}`, { method: req.method, headers, body, redirect: 'manual' });
      const out = new Headers();
      res.headers.forEach((v, k) => { if (k !== 'set-cookie' && k !== 'content-encoding' && k !== 'transfer-encoding' && k !== 'connection') out.set(k, v); });
      for (const c of res.headers.getSetCookie()) out.append('set-cookie', c);
      const data = await res.arrayBuffer();
      if (mutating && res.status < 400) await this.persist();
      return new Response(req.method === 'HEAD' ? null : data, { status: res.status, headers: out });
    };
    // Serialise changes within this instance so a save never captures a half-finished write.
    const p = mutating ? (this.queue = this.queue.then(work, work)) : work();
    return p as Promise<Response>;
  }

  /** Scheduled automation: load latest data, run all jobs, save. */
  async runJobs() {
    await this.sync();
    const out = runAllJobs(this.db!);
    await this.persist();
    return out;
  }
}
