import { get, run } from '../db.ts';
import { Router, HttpError, bad } from '../lib/http.ts';
import { RateLimiter } from '../lib/security.ts';
import { burnTime, createSession, destroySession, hashPassword, requireAuth, verifyPassword } from '../lib/auth.ts';
import { audit } from '../lib/util.ts';
import { passwordProblem, str } from '../../shared/validation.ts';

export function authRoutes(perAccount: RateLimiter, perIp: RateLimiter) {
  const r = new Router('/api/auth');

  r.post('/login', (ctx) => {
    const username = str(ctx.body?.username).toLowerCase().slice(0, 80);
    const password = String(ctx.body?.password ?? '').slice(0, 200);
    if (!username || !password) throw bad('Enter your username and password.');
    const keyA = `acct:${username}:${ctx.ip}`;
    const keyB = `ip:${ctx.ip}`;
    const wait = Math.max(perAccount.check(keyA), perIp.check(keyB));
    if (wait) throw new HttpError(429, `Too many sign-in attempts. Try again in ${Math.ceil(wait / 60)} minute(s).`);

    const u = get<any>(ctx.db, 'SELECT id, role, username, full_name, email, phone, password_hash, is_active FROM users WHERE username = ? OR email = ?', username, username);
    const ok = u ? verifyPassword(password, u.password_hash) : (burnTime(password), false);
    if (!ok || !u.is_active) {
      perAccount.hit(keyA);
      perIp.hit(keyB);
      run(ctx.db, 'INSERT INTO activity_logs(user_id, action, entity, details, ip) VALUES (?,?,?,?,?)', u?.id ?? null, 'login_failed', 'auth', username, ctx.ip);
      throw new HttpError(401, u && !u.is_active && ok ? 'This account has been deactivated. Please contact the school office.' : 'Incorrect username or password.');
    }
    perAccount.clear(keyA);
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

  r.post('/change-password', requireAuth, (ctx) => {
    const current = String(ctx.body?.current_password ?? '');
    const next = String(ctx.body?.new_password ?? '');
    const u = get<any>(ctx.db, 'SELECT password_hash FROM users WHERE id = ?', ctx.user!.id);
    if (!verifyPassword(current, u.password_hash)) throw bad('Your current password is incorrect.', { current_password: 'Incorrect password.' });
    const problem = passwordProblem(next);
    if (problem) throw bad(problem, { new_password: problem });
    if (next === current) throw bad('Choose a password different from the current one.', { new_password: 'Must differ from current password.' });
    run(ctx.db, `UPDATE users SET password_hash = ?, updated_at = datetime('now') WHERE id = ?`, hashPassword(next), ctx.user!.id);
    run(ctx.db, 'DELETE FROM auth_sessions WHERE user_id = ? AND id != ?', ctx.user!.id, ctx.sessionId);
    audit(ctx, 'change_password', 'user', ctx.user!.id);
    return { ok: true };
  });

  return r;
}
