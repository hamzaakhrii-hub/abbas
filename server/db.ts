import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { MIGRATIONS } from './migrations/index.ts';

export type DB = DatabaseSync;
type Param = string | number | bigint | null | Uint8Array;


export function openDb(file: string): DB {
  if (file !== ':memory:') fs.mkdirSync(path.dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  db.exec('PRAGMA foreign_keys = ON; PRAGMA journal_mode = WAL; PRAGMA busy_timeout = 5000;');
  return db;
}

/** Applies any migration files not yet recorded in schema_migrations. */
export function migrate(db: DB): string[] {
  db.exec(`CREATE TABLE IF NOT EXISTS schema_migrations (name TEXT PRIMARY KEY, applied_at TEXT NOT NULL DEFAULT (datetime('now')))`);
  const done = new Set(all<{ name: string }>(db, 'SELECT name FROM schema_migrations').map((r) => r.name));
  const applied: string[] = [];
  for (const m of MIGRATIONS) {
    if (done.has(m.name)) continue;
    tx(db, () => {
      db.exec(m.sql);
      run(db, 'INSERT INTO schema_migrations(name) VALUES (?)', m.name);
    });
    applied.push(m.name);
  }
  return applied;
}

// ---- thin, prepared-statement-only query helpers (all values are bound, never interpolated) ----
const cache = new WeakMap<DB, Map<string, ReturnType<DB['prepare']>>>();
function stmt(db: DB, sql: string) {
  let m = cache.get(db);
  if (!m) cache.set(db, (m = new Map()));
  let s = m.get(sql);
  if (!s) m.set(sql, (s = db.prepare(sql)));
  return s;
}

function norm(params: unknown[]): Param[] {
  return params.map((p) => (p === undefined ? null : typeof p === 'boolean' ? (p ? 1 : 0) : (p as Param)));
}

export function all<T = Record<string, any>>(db: DB, sql: string, ...params: unknown[]): T[] {
  return stmt(db, sql).all(...norm(params)) as T[];
}
export function get<T = Record<string, any>>(db: DB, sql: string, ...params: unknown[]): T | undefined {
  return stmt(db, sql).get(...norm(params)) as T | undefined;
}
export function run(db: DB, sql: string, ...params: unknown[]): { changes: number; id: number } {
  const r = stmt(db, sql).run(...norm(params));
  return { changes: Number(r.changes), id: Number(r.lastInsertRowid) };
}

let depth = 0;
/** Runs fn inside a transaction (nested calls use savepoints). */
export function tx<T>(db: DB, fn: () => T): T {
  const sp = `sp_${depth}`;
  db.exec(depth === 0 ? 'BEGIN IMMEDIATE' : `SAVEPOINT ${sp}`);
  depth++;
  try {
    const out = fn();
    depth--;
    db.exec(depth === 0 ? 'COMMIT' : `RELEASE ${sp}`);
    return out;
  } catch (err) {
    depth--;
    db.exec(depth === 0 ? 'ROLLBACK' : `ROLLBACK TO ${sp}; RELEASE ${sp}`);
    throw err;
  }
}

export function getSetting<T>(db: DB, key: string, fallback: T): T {
  const row = get<{ value: string }>(db, 'SELECT value FROM settings WHERE key = ?', key);
  if (!row) return fallback;
  try { return JSON.parse(row.value) as T; } catch { return fallback; }
}
export function setSetting(db: DB, key: string, value: unknown): void {
  run(db, `INSERT INTO settings(key, value, updated_at) VALUES (?, ?, datetime('now'))
           ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`, key, JSON.stringify(value));
}

export function currentSession(db: DB): { id: number; name: string; start_date: string; end_date: string } {
  const s = get<any>(db, 'SELECT id, name, start_date, end_date FROM academic_sessions WHERE is_current = 1');
  if (!s) throw new Error('No current academic session configured');
  return s;
}

/** "Today" in the school's time zone, as YYYY-MM-DD. */
export function today(db?: DB, d: Date = new Date()): string {
  const tz = db ? getSetting(db, 'timezone', 'Asia/Karachi') : 'Asia/Karachi';
  return new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
}
