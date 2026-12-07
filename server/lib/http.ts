import zlib from 'node:zlib';
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { DB } from '../db.ts';
import type { Config } from '../config.ts';

export interface SessionUser {
  id: number;
  role: 'admin' | 'teacher' | 'student' | 'parent';
  username: string;
  full_name: string;
  email: string | null;
  phone: string | null;
}

export interface Ctx {
  req: IncomingMessage;
  res: ServerResponse;
  db: DB;
  cfg: Config;
  url: URL;
  method: string;
  params: Record<string, string>;
  query: URLSearchParams;
  body: any;
  ip: string;
  user: SessionUser | null;
  sessionId: string | null;
  csrfToken: string | null;
  setCookie: (c: string) => void;
}

export class HttpError extends Error {
  status: number;
  details?: unknown;
  constructor(status: number, message: string, details?: unknown) {
    super(message);
    this.status = status;
    this.details = details;
  }
}

export const bad = (msg: string, details?: unknown) => new HttpError(400, msg, details);
export const forbidden = (msg = 'You do not have permission to do that.') => new HttpError(403, msg);
export const notFound = (msg = 'Not found.') => new HttpError(404, msg);

/** Special return value for non-JSON responses (files, CSV). */
export class RawResponse {
  status: number;
  headers: Record<string, string>;
  body: Buffer | string;
  constructor(body: Buffer | string, headers: Record<string, string>, status = 200) {
    this.body = body;
    this.headers = headers;
    this.status = status;
  }
}

export type Handler = (ctx: Ctx) => unknown | Promise<unknown>;

interface Route { method: string; parts: string[]; handlers: Handler[] }

export class Router {
  routes: Route[] = [];
  prefix: string;
  constructor(prefix = '') { this.prefix = prefix; }

  add(method: string, pattern: string, ...handlers: Handler[]): this {
    const full = (this.prefix + pattern).replace(/\/+$/, '') || '/';
    this.routes.push({ method, parts: full.split('/').filter(Boolean), handlers });
    return this;
  }
  get(p: string, ...h: Handler[]) { return this.add('GET', p, ...h); }
  post(p: string, ...h: Handler[]) { return this.add('POST', p, ...h); }
  put(p: string, ...h: Handler[]) { return this.add('PUT', p, ...h); }
  delete(p: string, ...h: Handler[]) { return this.add('DELETE', p, ...h); }

  use(other: Router): this { this.routes.push(...other.routes); return this; }

  match(method: string, pathname: string): { route: Route; params: Record<string, string> } | { allowed: string[] } | null {
    const segs = pathname.split('/').filter(Boolean).map((s) => { try { return decodeURIComponent(s); } catch { return s; } });
    const allowed: string[] = [];
    for (const r of this.routes) {
      if (r.parts.length !== segs.length) continue;
      const params: Record<string, string> = {};
      let ok = true;
      for (let i = 0; i < r.parts.length; i++) {
        const p = r.parts[i];
        if (p.startsWith(':')) params[p.slice(1)] = segs[i];
        else if (p !== segs[i]) { ok = false; break; }
      }
      if (!ok) continue;
      if (r.method === method) return { route: r, params };
      allowed.push(r.method);
    }
    return allowed.length ? { allowed } : null;
  }
}

export async function readBody(req: IncomingMessage, limit: number): Promise<Buffer> {
  const declared = Number(req.headers['content-length'] ?? 0);
  if (declared > limit) throw new HttpError(413, 'Request body is too large.');
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const c of req) {
    size += (c as Buffer).length;
    if (size > limit) throw new HttpError(413, 'Request body is too large.');
    chunks.push(c as Buffer);
  }
  return Buffer.concat(chunks);
}

export function sendJson(res: ServerResponse, status: number, data: unknown): void {
  const body = JSON.stringify(data ?? { ok: true });
  const headers: Record<string, string> = { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', Vary: 'Accept-Encoding' };
  // Big answers (student lists, fee tables) are gzipped: ~10x smaller on slow phone connections.
  if (body.length > 1400 && /\bgzip\b/.test(String(res.req?.headers['accept-encoding'] ?? ''))) {
    res.writeHead(status, { ...headers, 'Content-Encoding': 'gzip' });
    return void res.end(zlib.gzipSync(body, { level: 5 }));
  }
  res.writeHead(status, headers);
  res.end(body);
}

export function parseCookies(header: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!header) return out;
  for (const part of header.split(';')) {
    const i = part.indexOf('=');
    if (i < 0) continue;
    const k = part.slice(0, i).trim();
    try { out[k] = decodeURIComponent(part.slice(i + 1).trim()); } catch { /* ignore malformed */ }
  }
  return out;
}

// ---- tiny param helpers used by route handlers ----
export function int(v: unknown, name = 'id'): number {
  const n = Number(v);
  if (!Number.isInteger(n) || n <= 0) throw bad(`Invalid ${name}.`);
  return n;
}
export function optInt(v: unknown): number | null {
  if (v === undefined || v === null || v === '') return null;
  const n = Number(v);
  return Number.isInteger(n) && n > 0 ? n : null;
}
export function requireFields(errors: Record<string, string>): void {
  if (Object.keys(errors).length) throw bad('Please correct the highlighted fields.', errors);
}
