// Database backups: a daily copy on the server's volume (last 14 kept) and, when email is set up,
// a weekly copy emailed to the school so a backup also exists away from the server.
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { DatabaseSync } from 'node:sqlite';
import { makeTar } from '../lib/tar.ts';
import { all as allRows, getSetting, migrate, setSetting, today, type DB } from '../db.ts';
import { mailEnabled, sendMail } from '../lib/mailer.ts';
import { schoolInfo } from '../routes/public.ts';

let backupDir = '';
export const setBackupDir = (dir: string) => { backupDir = dir; };
export const getBackupDir = () => backupDir;
const KEEP = 14;
const MAX_EMAIL_BYTES = 18 * 1024 * 1024;

/** Consistent snapshot of the live database, gzipped. */
export function snapshot(db: DB): Buffer {
  const tmp = path.join(backupDir || '/tmp', `.snap-${process.pid}-${Date.now()}.db`);
  fs.mkdirSync(path.dirname(tmp), { recursive: true });
  try {
    db.exec(`VACUUM INTO '${tmp.replace(/'/g, "''")}'`);
    return zlib.gzipSync(fs.readFileSync(tmp), { level: 9 });
  } finally { fs.rmSync(tmp, { force: true }); }
}

export const backupName = (date: string) => `abbas-school-${date}.db.gz`;

export function listBackups() {
  if (!backupDir || !fs.existsSync(backupDir)) return [];
  return fs.readdirSync(backupDir).filter((f) => /^abbas-school-\d{4}-\d{2}-\d{2}\.db\.gz$/.test(f)).sort().reverse()
    .map((name) => ({ name, size: fs.statSync(path.join(backupDir, name)).size, date: name.slice(13, 23) }));
}

export async function emailBackup(db: DB, data?: Buffer): Promise<{ ok: boolean; error?: string }> {
  if (!mailEnabled()) return { ok: false, error: 'Email is not set up yet.' };
  const buf = data ?? snapshot(db);
  if (buf.length > MAX_EMAIL_BYTES) return { ok: false, error: 'The backup is too large to email. Download it from Admin → Backup instead.' };
  const date = today(db);
  const r = await sendMail({
    to: schoolInfo(db).email, subject: `School database backup — ${date}`,
    text: `Attached is the backup of the Abbas Public School website database (${date}, ${(buf.length / 1024).toFixed(0)} KB).\n\nKeep this email. If the website ever loses its data, this file can be used to restore it.`,
    attachments: [{ name: backupName(date), type: 'application/gzip', base64: buf.toString('base64') }],
  });
  setSetting(db, 'backup_email', { date, ok: r.ok, error: r.error ?? null });
  return r;
}

/** Scheduled job: daily copy on the volume; weekly email copy. */
export function backupJob(db: DB): string {
  if (!backupDir) return 'backup folder not configured';
  const date = today(db);
  const file = path.join(backupDir, backupName(date));
  let made = false;
  let buf: Buffer | undefined;
  if (!fs.existsSync(file)) {
    fs.mkdirSync(backupDir, { recursive: true });
    buf = snapshot(db);
    fs.writeFileSync(file, buf);
    made = true;
  }
  const old = listBackups().slice(KEEP);
  for (const b of old) fs.rmSync(path.join(backupDir, b.name), { force: true });
  let mail = 'email off';
  if (mailEnabled()) {
    const last = getSetting<{ date?: string; ok?: boolean }>(db, 'backup_email', {});
    const due = !last.ok || !last.date || (Date.parse(date) - Date.parse(last.date)) / 86400000 >= 7;
    if (due) { mail = 'emailing weekly copy'; emailBackup(db, buf ?? fs.readFileSync(file)).then((r) => { if (!r.ok) console.warn('[backup] email failed', r.error); }); }
    else mail = `last emailed ${last.date}`;
  }
  return `${made ? 'saved' : 'already saved'} ${backupName(date)}; kept ${Math.min(listBackups().length, KEEP)}; removed ${old.length}; ${mail}`;
}

// ======================= Full backup (database + photos + documents) and restore =======================

function walk(dir: string, base = ''): { rel: string; abs: string }[] {
  if (!dir || !fs.existsSync(dir)) return [];
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((d) => {
    const abs = path.join(dir, d.name), rel = base ? `${base}/${d.name}` : d.name;
    return d.isDirectory() ? walk(abs, rel) : d.isFile() ? [{ rel, abs }] : [];
  });
}

/** One .tar.gz with the database and every uploaded file — used to move the school to another host. */
export function fullBackup(db: DB, dirs: { uploads: string; media: string }): Buffer {
  const tmp = path.join(backupDir || '/tmp', `.full-${process.pid}-${Date.now()}.db`);
  fs.mkdirSync(path.dirname(tmp), { recursive: true });
  try {
    db.exec(`VACUUM INTO '${tmp.replace(/'/g, "''")}'`);
    const entries = [
      { name: 'backup.json', data: Buffer.from(JSON.stringify({ app: 'abbas-public-school', format: 1, created: new Date().toISOString(), date: today(db) })) },
      { name: 'database.sqlite', data: fs.readFileSync(tmp) },
      ...walk(dirs.uploads).filter((f) => !f.rel.startsWith('.')).map((f) => ({ name: `uploads/${f.rel}`, data: fs.readFileSync(f.abs) })),
      ...walk(dirs.media).map((f) => ({ name: `media/${f.rel}`, data: fs.readFileSync(f.abs) })),
    ];
    return zlib.gzipSync(makeTar(entries), { level: 6 });
  } finally { fs.rmSync(tmp, { force: true }); }
}

/** Replaces all school data with the data in a backup database (plain or gzipped SQLite file). */
export function restoreDatabase(db: DB, input: Buffer): { tables: number; rows: number } {
  let buf = input;
  if (buf[0] === 0x1f && buf[1] === 0x8b) buf = zlib.gunzipSync(buf, { maxOutputLength: 500 * 1024 * 1024 });
  if (buf.subarray(0, 16).toString('latin1') !== 'SQLite format 3\0') throw new Error('This is not a school backup file.');
  const tmp = path.join(backupDir || '/tmp', `.restore-${process.pid}-${Date.now()}.db`);
  fs.mkdirSync(path.dirname(tmp), { recursive: true });
  fs.writeFileSync(tmp, buf);
  try {
    const check = new DatabaseSync(tmp);
    try {
      const ok = (check.prepare('PRAGMA integrity_check').get() as any)?.integrity_check;
      if (ok !== 'ok') throw new Error('The backup file is damaged.');
      const names = new Set((check.prepare(`SELECT name FROM sqlite_master WHERE type = 'table'`).all() as any[]).map((r) => r.name));
      if (!names.has('users') || !names.has('student_profiles') || !names.has('schema_migrations')) throw new Error('This file is not an Abbas Public School backup.');
      migrate(check); // bring an older backup up to today's structure
    } finally { check.close(); }
    const tables = allRows<{ name: string }>(db, `SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name <> 'schema_migrations'`).map((t) => t.name);
    db.exec('PRAGMA foreign_keys = OFF');
    db.exec(`ATTACH DATABASE '${tmp.replace(/'/g, "''")}' AS bk`);
    let rows = 0;
    try {
      const bkTables = new Set(allRows<{ name: string }>(db, `SELECT name FROM bk.sqlite_master WHERE type = 'table'`).map((t) => t.name));
      db.exec('BEGIN IMMEDIATE');
      try {
        for (const t of tables) {
          db.exec(`DELETE FROM main."${t}"`);
          if (!bkTables.has(t)) continue;
          const mainCols = allRows<{ name: string }>(db, `PRAGMA main.table_info("${t}")`).map((c) => c.name);
          const bkCols = new Set(allRows<{ name: string }>(db, `PRAGMA bk.table_info("${t}")`).map((c) => c.name));
          const cols = mainCols.filter((c) => bkCols.has(c)).map((c) => `"${c}"`).join(', ');
          rows += Number(db.prepare(`INSERT INTO main."${t}" (${cols}) SELECT ${cols} FROM bk."${t}"`).run().changes);
        }
        if (bkTables.has('sqlite_sequence')) { db.exec('DELETE FROM main.sqlite_sequence'); db.exec('INSERT INTO main.sqlite_sequence SELECT * FROM bk.sqlite_sequence'); }
        db.exec('COMMIT');
      } catch (e) { db.exec('ROLLBACK'); throw e; }
    } finally {
      db.exec('DETACH DATABASE bk');
      db.exec('PRAGMA foreign_keys = ON');
    }
    return { tables: tables.length, rows };
  } finally { fs.rmSync(tmp, { force: true }); }
}

/** Writes restored photo/document files. Only plain file names inside uploads/ or media/ are accepted. */
export function restoreFiles(files: { path: string; data: string }[], dirs: { uploads: string; media: string }): number {
  let n = 0;
  for (const f of files.slice(0, 500)) {
    const parts = String(f.path ?? '').split('/');
    const root = parts.shift();
    const base = root === 'uploads' ? dirs.uploads : root === 'media' ? dirs.media : null;
    if (!base || !parts.length || parts.length > 2 || parts.some((x) => !/^[\w.-]{1,120}$/.test(x) || x.startsWith('.'))) continue;
    const target = path.join(base, ...parts);
    if (!target.startsWith(path.resolve(base) + path.sep) && !target.startsWith(base + path.sep)) continue;
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, Buffer.from(String(f.data ?? ''), 'base64'), { mode: 0o600 });
    n++;
  }
  return n;
}
