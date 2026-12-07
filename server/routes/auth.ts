import crypto from 'node:crypto';
import { get, run } from '../db.ts';
import { mailEnabled, sendMail } from '../lib/mailer.ts';
import type { Ctx } from '../lib/http.ts';
import { Router, HttpError, bad } from '../lib/http.ts';
import { RateLimiter } from '../lib/security.ts';
import { burnTime, burnTimeAsync, createSession, destroySession, hashPassword, requireAuth, verifyPasswordAsync } from '../lib/auth.ts';
import { audit } from '../lib/util.ts';
import { passwordProblem, str } from '../../shared/validation.ts';

const sha = (s: string) => crypto.createHash('sha256').update(s).digest('hex');
/** Public address of the site, used in emailed links. */
export function siteOrigin(ctx: Ctx): string {
  if (ctx.cfg.appOrigin) return ctx.cfg.appOrigin.replace(/\/$/, '');
  const host = String(ctx.req.headers['x-forwarded-host'] ?? ctx.req.headers.host ?? 'localhost').split(',')[0].trim();
  const proto = String(ctx.req.headers['x-forwarded-proto'] ?? (host.startsWith('localhost') ? 'http' : 'https')).split(',')[0].trim();
  return `${proto}://${host}`;
}

export function authRoutes(perAccount: RateLimiter, perIp: RateLimiter, resetLimiter?: RateLimiter) {
  const r = new Router('/api/auth');

  r.post('/login', async (ctx) => {
    const username = str(ctx.body?.username).toLowerCase().slice(0, 80);
    const password = String(ctx.body?.password ?? '').slice(0, 200);
    if (!username || !password) throw bad('Enter your username and password.');
    const keyA = `acct:${username}:${ctx.ip}`;
    const keyB = `ip:${ctx.ip}`;
    const wait = Math.max(perAccount.check(keyA), perIp.check(keyB));
    if (wait) throw new HttpError(429, `Too many sign-in attempts. Try again in ${Math.ceil(wait / 60)} minute(s).`);

    const u = get<any>(ctx.db, 'SELECT id, role, username, full_name, email, phone, password_hash, is_active FROM users WHERE username = ? OR email = ?', username, username);
    // Count the attempt before the (slow, background) password check, so a burst of parallel guesses
    // cannot slip past the limit while the checks are running.
    perAccount.hit(keyA);
    perIp.hit(keyB);
    const ok = u ? await verifyPasswordAsync(password, u.password_hash) : (await burnTimeAsync(password), false);
    if (!ok || !u.is_active) {
      run(ctx.db, 'INSERT INTO activity_logs(user_id, action, entity, details, ip) VALUES (?,?,?,?,?)', u?.id ?? null, 'login_failed', 'auth', username, ctx.ip);
      throw new HttpError(401, u && !u.is_active && ok ? 'This account has been deactivated. Please contact the school office.' : 'Incorrect username or password.');
    }
    perAccount.clear(keyA);
    perIp.undo(keyB);
    // Rotate: drop any session presented with this request before issuing a new one.
    if (ctx.sessionId) run(ctx.db, 'DELETE FROM auth_sessions WHERE id = ?', ctx.sessionId);
    const { csrf } = createSession(ctx, u.id);
    run(ctx.db, `UPDATE users SET last_login_at = datetime('now') WHERE id = ?`, u.id);
    ctx.user = { id: u.id, role: u.role, username: u.username, full_name: u.full_name, email: u.email, phone: u.phone };
    audit(ctx, 'login', 'auth', u.id);
    return { user: ctx.user, csrfToken: csrf };
  });

  r.post('/logout', (ctx) => {
    if (ctx.user) audit(ctx, 'logout', 'auth', ctx.user.id);
    destroySession(ctx);
    return { ok: true };
  });

  r.get('/me', (ctx) => ({ user: ctx.user, csrfToken: ctx.user ? ctx.csrfToken : null }));

  r.post('/change-password', requireAuth, async (ctx) => {
    const current = String(ctx.body?.current_password ?? '');
    const next = String(ctx.body?.new_password ?? '');
    const u = get<any>(ctx.db, 'SELECT password_hash FROM users WHERE id = ?', ctx.user!.id);
    if (!(await verifyPasswordAsync(current, u.password_hash))) throw bad('Your current password is incorrect.', { current_password: 'Incorrect password.' });
    const problem = passwordProblem(next);
    if (problem) throw bad(problem, { new_password: problem });
    if (next === current) throw bad('Choose a password different from the current one.', { new_password: 'Must differ from current password.' });
    run(ctx.db, `UPDATE users SET password_hash = ?, updated_at = datetime('now') WHERE id = ?`, hashPassword(next), ctx.user!.id);
    run(ctx.db, 'DELETE FROM auth_sessions WHERE user_id = ? AND id != ?', ctx.user!.id, ctx.sessionId);
    audit(ctx, 'change_password', 'user', ctx.user!.id);
    return { ok: true };
  });

  // ---------------- forgotten password (by email) ----------------
  r.get('/reset-available', () => ({ email: mailEnabled() }));

  r.post('/forgot', async (ctx) => {
    resetLimiter?.consume(`reset:${ctx.ip}`, 'Too many requests. Please try again later or contact the school office.');
    const id = str(ctx.body?.identifier).toLowerCase().slice(0, 120);
    if (!id) throw bad('Enter your username or email.', { identifier: 'Required.' });
    if (!mailEnabled()) throw bad('Password reset by email is not switched on yet. Please ask the school office to reset your password.');
    const u = get<any>(ctx.db, 'SELECT id, full_name, username, email, is_active FROM users WHERE username = ? OR email = ?', id, id);
    // Same answer whether or not the account exists, so nobody can probe for usernames.
    const generic = { ok: true, message: 'If this account has an email address, a reset link has been sent to it. The link works for 30 minutes.' };
    if (!u || !u.is_active || !u.email) { burnTime(id); return generic; }
    const recent = get<{ c: number }>(ctx.db, `SELECT COUNT(*) c FROM password_resets WHERE user_id = ? AND created_at > datetime('now','-1 hour')`, u.id)!.c;
    if (recent >= 3) return generic;
    const token = crypto.randomBytes(32).toString('base64url');
    run(ctx.db, `INSERT INTO password_resets(user_id, token_hash, expires_at) VALUES (?, ?, datetime('now','+30 minutes'))`, u.id, sha(token));
    const link = `${siteOrigin(ctx)}/reset-password?token=${token}`;
    const sent = await sendMail({ to: u.email, subject: 'Reset your Abbas Public School password',
      text: `Assalam-o-Alaikum ${u.full_name},\n\nSomeone (hopefully you) asked to reset the password for the account "${u.username}".\n\nOpen this link to choose a new password (valid for 30 minutes):\n${link}\n\nIf you did not ask for this, you can ignore this email — your password will not change.` });
    if (!sent.ok) console.warn('[auth] reset email failed', sent.error);
    run(ctx.db, 'INSERT INTO activity_logs(user_id, action, entity, details, ip) VALUES (?,?,?,?,?)', u.id, 'password_reset_requested', 'auth', sent.ok ? 'email sent' : 'email failed', ctx.ip);
    return generic;
  });

  r.post('/reset', (ctx) => {
    resetLimiter?.consume(`reset:${ctx.ip}`, 'Too many requests. Please try again later.');
    const token = str(ctx.body?.token);
    const next = String(ctx.body?.password ?? '');
    const row = token ? get<any>(ctx.db, `SELECT id, user_id FROM password_resets WHERE token_hash = ? AND used_at IS NULL AND expires_at > datetime('now')`, sha(token)) : undefined;
    if (!row) throw bad('This reset link is invalid or has expired. Please ask for a new one.');
    const problem = passwordProblem(next);
    if (problem) throw bad(problem, { password: problem });
    run(ctx.db, `UPDATE users SET password_hash = ?, updated_at = datetime('now') WHERE id = ?`, hashPassword(next), row.user_id);
    run(ctx.db, `UPDATE password_resets SET used_at = datetime('now') WHERE user_id = ? AND used_at IS NULL`, row.user_id);
    run(ctx.db, 'DELETE FROM auth_sessions WHERE user_id = ?', row.user_id);
    run(ctx.db, 'INSERT INTO activity_logs(user_id, action, entity, details, ip) VALUES (?,?,?,?,?)', row.user_id, 'password_reset', 'auth', 'by email link', ctx.ip);
    return { ok: true };
  });

  return r;
}
