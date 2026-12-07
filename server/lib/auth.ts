import crypto from 'node:crypto';
import { all, get, run, type DB } from '../db.ts';
import { HttpError, type Ctx, type Handler, type SessionUser } from './http.ts';

const SCRYPT = { N: 16384, r: 8, p: 1, keylen: 64 };

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16);
  const hash = crypto.scryptSync(password, salt, SCRYPT.keylen, { N: SCRYPT.N, r: SCRYPT.r, p: SCRYPT.p });
  return `scrypt$${SCRYPT.N}$${SCRYPT.r}$${SCRYPT.p}$${salt.toString('base64')}$${hash.toString('base64')}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  const parts = stored.split('$');
  if (parts.length !== 6 || parts[0] !== 'scrypt') return false;
  const [, N, r, p, saltB64, hashB64] = parts;
  const expected = Buffer.from(hashB64, 'base64');
  const actual = crypto.scryptSync(password, Buffer.from(saltB64, 'base64'), expected.length, { N: +N, r: +r, p: +p });
  return crypto.timingSafeEqual(expected, actual);
}

/** Same check as verifyPassword, but runs on a background thread so the server keeps answering others meanwhile. */
export async function verifyPasswordAsync(password: string, stored: string): Promise<boolean> {
  const parts = stored.split('$');
  if (parts.length !== 6 || parts[0] !== 'scrypt') return false;
  const [, N, r, p, saltB64, hashB64] = parts;
  const expected = Buffer.from(hashB64, 'base64');
  const actual = await new Promise<Buffer>((resolve, reject) =>
    crypto.scrypt(password, Buffer.from(saltB64, 'base64'), expected.length, { N: +N, r: +r, p: +p, maxmem: 64 * 1024 * 1024 }, (err, key) => (err ? reject(err) : resolve(key))));
  return crypto.timingSafeEqual(expected, actual);
}

// A real hash of a random string; used to keep timing similar when the username does not exist.
const DUMMY_HASH = hashPassword(crypto.randomBytes(12).toString('hex'));
export function burnTime(password: string): void { verifyPassword(password, DUMMY_HASH); }
export async function burnTimeAsync(password: string): Promise<void> { await verifyPasswordAsync(password, DUMMY_HASH); }

export const sha256 = (s: string) => crypto.createHash('sha256').update(s).digest('hex');
export const randomToken = (bytes = 32) => crypto.randomBytes(bytes).toString('base64url');

export function safeEqual(a: string, b: string): boolean {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}

/** Temporary password for newly created accounts: readable, mixed letters+digits. */
export function tempPassword(): string {
  const words = ['Sky', 'Blue', 'Star', 'Lead', 'Learn', 'Bright', 'Hope', 'Rise'];
  const w = words[crypto.randomInt(words.length)];
  return `${w}${crypto.randomInt(1000, 9999)}${'abcdefghjkmnpqrstuvwxyz'[crypto.randomInt(23)]}`;
}

export const COOKIE = 'aps_sid';

export function createSession(ctx: Ctx, userId: number): { csrf: string } {
  const token = randomToken();
  const csrf = randomToken(24);
  const ttlMs = ctx.cfg.sessionTtlHours * 3600_000;
  const expires = new Date(Date.now() + ttlMs).toISOString();
  run(ctx.db, 'INSERT INTO auth_sessions(id, user_id, csrf_token, ip, user_agent, expires_at) VALUES (?,?,?,?,?,?)',
    sha256(token), userId, csrf, ctx.ip, String(ctx.req.headers['user-agent'] ?? '').slice(0, 200), expires);
  ctx.setCookie(`${COOKIE}=${token}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${Math.floor(ttlMs / 1000)}${ctx.cfg.cookieSecure ? '; Secure' : ''}`);
  return { csrf };
}

export function destroySession(ctx: Ctx): void {
  if (ctx.sessionId) run(ctx.db, 'DELETE FROM auth_sessions WHERE id = ?', ctx.sessionId);
  ctx.setCookie(`${COOKIE}=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0${ctx.cfg.cookieSecure ? '; Secure' : ''}`);
}

export function loadSession(db: DB, token: string | undefined): { user: SessionUser; sessionId: string; csrf: string } | null {
  if (!token || token.length > 100) return null;
  const id = sha256(token);
  const row = get<any>(db, `SELECT s.id AS sid, s.csrf_token, s.expires_at, u.id, u.role, u.username, u.full_name, u.email, u.phone, u.is_active
                            FROM auth_sessions s JOIN users u ON u.id = s.user_id WHERE s.id = ?`, id);
  if (!row) return null;
  if (row.expires_at < new Date().toISOString() || !row.is_active) {
    run(db, 'DELETE FROM auth_sessions WHERE id = ?', id);
    return null;
  }
  return {
    sessionId: row.sid,
    csrf: row.csrf_token,
    user: { id: row.id, role: row.role, username: row.username, full_name: row.full_name, email: row.email, phone: row.phone },
  };
}

// ---- guards ----
export const requireAuth: Handler = (ctx) => {
  if (!ctx.user) throw new HttpError(401, 'Please sign in to continue.');
};
export function requireRole(...roles: SessionUser['role'][]): Handler {
  return (ctx) => {
    if (!ctx.user) throw new HttpError(401, 'Please sign in to continue.');
    if (!roles.includes(ctx.user.role)) throw new HttpError(403, 'You do not have permission to access this area.');
  };
}

// ---- profile lookups & record-level access control ----
export function teacherOf(db: DB, userId: number) {
  return get<{ id: number; can_manage_all_classes: number }>(db, 'SELECT id, can_manage_all_classes FROM teacher_profiles WHERE user_id = ?', userId);
}
export function studentOf(db: DB, userId: number) {
  return get<{ id: number; class_id: number; session_id: number }>(db, 'SELECT id, class_id, session_id FROM student_profiles WHERE user_id = ?', userId);
}
export function parentOf(db: DB, userId: number) {
  return get<{ id: number }>(db, 'SELECT id FROM parent_profiles WHERE user_id = ?', userId);
}

/** Class ids a teacher may manage in the given session (null = all classes). */
export function teacherClassIds(db: DB, userId: number, sessionId: number): number[] | null {
  const t = teacherOf(db, userId);
  if (!t) return [];
  if (t.can_manage_all_classes) return null;
  return all<{ class_id: number }>(db, 'SELECT DISTINCT class_id FROM teacher_assignments WHERE teacher_id = ? AND session_id = ?', t.id, sessionId).map((r) => r.class_id);
}

export function assertClassAccess(ctx: Ctx, classId: number, sessionId: number): void {
  if (ctx.user?.role === 'admin') return;
  if (ctx.user?.role !== 'teacher') throw new HttpError(403, 'Staff access required.');
  const ids = teacherClassIds(ctx.db, ctx.user.id, sessionId);
  if (ids !== null && !ids.includes(classId)) throw new HttpError(403, 'You are not assigned to this class.');
}

export function assertSubjectAccess(ctx: Ctx, classId: number, subjectId: number, sessionId: number): void {
  if (ctx.user?.role === 'admin') return;
  if (ctx.user?.role !== 'teacher') throw new HttpError(403, 'Staff access required.');
  const t = teacherOf(ctx.db, ctx.user.id);
  if (!t) throw new HttpError(403, 'Teacher profile not found.');
  if (t.can_manage_all_classes) return;
  const ok = get(ctx.db, 'SELECT 1 FROM teacher_assignments WHERE teacher_id = ? AND class_id = ? AND subject_id = ? AND session_id = ?', t.id, classId, subjectId, sessionId);
  if (!ok) throw new HttpError(403, 'You are not assigned to teach this subject in this class.');
}

/** Returns true if the signed-in user may view the given student's records. */
export function canViewStudent(ctx: Ctx, studentId: number): boolean {
  const u = ctx.user;
  if (!u) return false;
  if (u.role === 'admin') return true;
  if (u.role === 'student') return studentOf(ctx.db, u.id)?.id === studentId;
  if (u.role === 'parent') {
    const p = parentOf(ctx.db, u.id);
    return !!p && !!get(ctx.db, 'SELECT 1 FROM parent_student_links WHERE parent_id = ? AND student_id = ?', p.id, studentId);
  }
  if (u.role === 'teacher') {
    const s = get<{ class_id: number; session_id: number }>(ctx.db, 'SELECT class_id, session_id FROM student_profiles WHERE id = ?', studentId);
    if (!s) return false;
    const ids = teacherClassIds(ctx.db, u.id, s.session_id);
    return ids === null || ids.includes(s.class_id);
  }
  return false;
}
