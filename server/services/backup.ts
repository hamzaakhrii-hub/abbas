// Database backups: a daily copy on the server's volume (last 14 kept) and, when email is set up,
// a weekly copy emailed to the school so a backup also exists away from the server.
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { getSetting, setSetting, today, type DB } from '../db.ts';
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
