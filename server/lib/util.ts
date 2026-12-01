import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { all, run, type DB } from '../db.ts';
import { bad, type Ctx } from './http.ts';

// ---------------- audit log ----------------
export function audit(ctx: Ctx, action: string, entity: string, entityId: number | null, details: unknown = ''): void {
  run(ctx.db, 'INSERT INTO activity_logs(user_id, action, entity, entity_id, details, ip) VALUES (?,?,?,?,?,?)',
    ctx.user?.id ?? null, action, entity, entityId, typeof details === 'string' ? details : JSON.stringify(details), ctx.ip);
}

// ---------------- notifications ----------------
export interface NoteInput {
  type: 'announcement' | 'attendance' | 'result' | 'fee' | 'homework' | 'admission' | 'system';
  title: string;
  body?: string;
  link?: string;
  dedupeKey?: string;
}

/** Sends an in-app notification to each user. With a dedupeKey, a user receives it at most once. Returns count inserted. */
export function notify(db: DB, userIds: Iterable<number>, n: NoteInput): number {
  let count = 0;
  for (const uid of new Set(userIds)) {
    const r = run(db, `INSERT OR IGNORE INTO notifications(user_id, type, title, body, link, dedupe_key) VALUES (?,?,?,?,?,?)`,
      uid, n.type, n.title.slice(0, 160), (n.body ?? '').slice(0, 600), n.link ?? null, n.dedupeKey ?? null);
    count += r.changes;
  }
  return count;
}

export const adminIds = (db: DB) => all<{ id: number }>(db, `SELECT id FROM users WHERE role='admin' AND is_active=1`).map((r) => r.id);

export function studentUserIds(db: DB, studentId: number): { student: number[]; parents: number[] } {
  const s = all<{ user_id: number }>(db, 'SELECT user_id FROM student_profiles WHERE id = ?', studentId).map((r) => r.user_id);
  const p = all<{ user_id: number }>(db, `SELECT pp.user_id FROM parent_student_links l JOIN parent_profiles pp ON pp.id = l.parent_id
                                          JOIN users u ON u.id = pp.user_id WHERE l.student_id = ? AND u.is_active = 1`, studentId).map((r) => r.user_id);
  return { student: s, parents: p };
}

export function classTeacherUserIds(db: DB, classId: number, sessionId: number): number[] {
  return all<{ user_id: number }>(db, `SELECT DISTINCT tp.user_id FROM teacher_assignments ta JOIN teacher_profiles tp ON tp.id = ta.teacher_id
                                       WHERE ta.class_id = ? AND ta.session_id = ? AND ta.is_class_teacher = 1`, classId, sessionId).map((r) => r.user_id);
}

export function audienceUserIds(db: DB, audience: string): number[] {
  const roles: Record<string, string[]> = {
    all: ['admin', 'teacher', 'student', 'parent'],
    students: ['student'],
    teachers: ['teacher', 'admin'],
    parents: ['parent'],
    staff: ['teacher', 'admin'],
  };
  const list = roles[audience] ?? roles.all;
  return all<{ id: number }>(db, `SELECT id FROM users WHERE is_active = 1 AND role IN (${list.map(() => '?').join(',')})`, ...list).map((r) => r.id);
}

// ---------------- CSV ----------------
/** RFC 4180 CSV with spreadsheet formula-injection protection. */
export function toCsv(rows: Record<string, unknown>[], columns?: string[]): string {
  const cols = columns ?? (rows[0] ? Object.keys(rows[0]) : []);
  const cell = (v: unknown) => {
    let s = v == null ? '' : String(v);
    if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
    return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return '﻿' + [cols.join(','), ...rows.map((r) => cols.map((c) => cell(r[c])).join(','))].join('\r\n') + '\r\n';
}

// ---------------- uploads ----------------
const SIGNATURES: { mime: string; ext: string; test: (b: Buffer) => boolean }[] = [
  { mime: 'application/pdf', ext: 'pdf', test: (b) => b.subarray(0, 5).toString('latin1') === '%PDF-' },
  { mime: 'image/png', ext: 'png', test: (b) => b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) },
  { mime: 'image/jpeg', ext: 'jpg', test: (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff },
  { mime: 'image/webp', ext: 'webp', test: (b) => b.subarray(0, 4).toString('latin1') === 'RIFF' && b.subarray(8, 12).toString('latin1') === 'WEBP' },
];

export interface UploadInput { name?: string; data?: string }

/**
 * Validates a base64 upload by size, allowed type list and magic bytes (the client-declared type is ignored),
 * then stores it under a random file name. Returns null when no file was supplied.
 */
export function saveUpload(dir: string, file: UploadInput | undefined | null, opts: { allowed: string[]; maxBytes: number }):
  { storedName: string; originalName: string; mime: string } | null {
  if (!file || !file.data) return null;
  const b64 = String(file.data).replace(/^data:[^;]+;base64,/, '');
  if (!/^[A-Za-z0-9+/=\s]+$/.test(b64)) throw bad('The uploaded file is not valid.');
  const buf = Buffer.from(b64, 'base64');
  if (buf.length === 0) throw bad('The uploaded file is empty.');
  if (buf.length > opts.maxBytes) throw bad(`File is too large. Maximum size is ${Math.round(opts.maxBytes / 1024 / 1024)} MB.`);
  const sig = SIGNATURES.find((s) => opts.allowed.includes(s.mime) && s.test(buf));
  if (!sig) throw bad(`Unsupported file type. Allowed: ${opts.allowed.map((m) => m.split('/')[1].toUpperCase()).join(', ')}.`);
  fs.mkdirSync(dir, { recursive: true });
  const storedName = `${Date.now()}-${crypto.randomBytes(12).toString('hex')}.${sig.ext}`;
  fs.writeFileSync(path.join(dir, storedName), buf, { mode: 0o600 });
  const originalName = String(file.name ?? `file.${sig.ext}`).replace(/[^\w.\- ]+/g, '_').slice(0, 100) || `file.${sig.ext}`;
  return { storedName, originalName, mime: sig.mime };
}

export function mimeFor(file: string): string {
  const ext = path.extname(file).toLowerCase();
  return ({ '.pdf': 'application/pdf', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp' } as Record<string, string>)[ext] ?? 'application/octet-stream';
}

export function isoWeek(dateStr: string): string {
  const d = new Date(dateStr + 'T00:00:00Z');
  const day = (d.getUTCDay() + 6) % 7;
  d.setUTCDate(d.getUTCDate() - day + 3);
  const firstThursday = new Date(Date.UTC(d.getUTCFullYear(), 0, 4));
  const week = 1 + Math.round(((d.getTime() - firstThursday.getTime()) / 86400000 - 3 + ((firstThursday.getUTCDay() + 6) % 7)) / 7);
  return `${d.getUTCFullYear()}-W${String(week).padStart(2, '0')}`;
}

export function addDays(dateStr: string, n: number): string {
  const d = new Date(dateStr + 'T00:00:00Z');
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

export function round2(n: number): number { return Math.round(n * 100) / 100; }
