import type { IncomingMessage, ServerResponse } from 'node:http';
import { HttpError } from './http.ts';

export function securityHeaders(res: ServerResponse, secure: boolean): void {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
  res.setHeader('Content-Security-Policy', [
    "default-src 'self'",
    "script-src 'self'",
    "style-src 'self' https://fonts.googleapis.com",
    "font-src 'self' https://fonts.gstatic.com",
    "img-src 'self' data: blob: https://images.unsplash.com",
    "connect-src 'self'",
    'frame-src https://www.google.com https://maps.google.com',
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join('; '));
  if (secure) res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
}

/**
 * Cross-site request protection for state-changing requests:
 *  - bodies must be JSON (cross-site HTML forms cannot send application/json without a CORS preflight, which we never allow);
 *  - if the browser sends Origin / Sec-Fetch-Site, it must be same-origin.
 * Authenticated requests additionally need the per-session CSRF token header (checked in app.ts).
 */
export function checkSameOrigin(req: IncomingMessage, appOrigin: string): void {
  const site = req.headers['sec-fetch-site'];
  if (site && site !== 'same-origin' && site !== 'none') throw new HttpError(403, 'Cross-site request blocked.');
  const origin = req.headers.origin;
  if (origin) {
    const host = req.headers.host;
    const allowed = new Set([`http://${host}`, `https://${host}`]);
    if (appOrigin) allowed.add(appOrigin.replace(/\/$/, ''));
    if (!allowed.has(origin)) throw new HttpError(403, 'Cross-origin request blocked.');
  }
}

/** Fixed-window in-memory rate limiter. Suitable for a single server process. */
export class RateLimiter {
  private hits = new Map<string, { count: number; reset: number }>();
  max: number;
  windowMs: number;
  constructor(max: number, windowMs: number) { this.max = max; this.windowMs = windowMs; }

  /** Returns seconds until retry if blocked, else 0. Does not count the hit. */
  check(key: string): number {
    const e = this.hits.get(key);
    if (!e || e.reset < Date.now()) return 0;
    return e.count >= this.max ? Math.ceil((e.reset - Date.now()) / 1000) : 0;
  }
  hit(key: string): void {
    const now = Date.now();
    const e = this.hits.get(key);
    if (!e || e.reset < now) this.hits.set(key, { count: 1, reset: now + this.windowMs });
    else e.count++;
    if (this.hits.size > 10_000) for (const [k, v] of this.hits) if (v.reset < now) this.hits.delete(k);
  }
  clear(key: string): void { this.hits.delete(key); }
  /** Take back one counted hit (used when a pre-counted login attempt turns out to be correct). */
  undo(key: string): void { const e = this.hits.get(key); if (e && e.count > 0) e.count--; }

  /** check + hit in one step; throws 429 when blocked. */
  consume(key: string, message = 'Too many requests. Please try again later.'): void {
    const wait = this.check(key);
    if (wait) throw new HttpError(429, `${message} Try again in ${Math.ceil(wait / 60)} minute(s).`);
    this.hit(key);
  }
}
