import zlib from 'node:zlib';
import fs from 'node:fs';
import { extrasRoutes } from './routes/extras.ts';
import { setBackupDir } from './services/backup.ts';
import path from 'node:path';
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { DB } from './db.ts';
import { mediaDirOf, type Config } from './config.ts';
import { HttpError, RawResponse, Router, parseCookies, readBody, sendJson, type Ctx } from './lib/http.ts';
import { COOKIE, loadSession, safeEqual } from './lib/auth.ts';
import { RateLimiter, checkSameOrigin, securityHeaders } from './lib/security.ts';
import { publicRoutes } from './routes/public.ts';
import { authRoutes } from './routes/auth.ts';
import { commonRoutes } from './routes/common.ts';
import { staffRoutes } from './routes/staff.ts';
import { adminRoutes } from './routes/admin.ts';
import { portalRoutes } from './routes/portal.ts';

const MUTATING = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);
const CSRF_EXEMPT = new Set(['/api/auth/login']);
const UPLOAD_PATHS = [/^\/api\/public\/admissions$/, /^\/api\/staff\/materials$/, /^\/api\/admin\/gallery$/, /^\/api\/admin\/students\/import$/, /^\/api\/admin\/students\/\d+\/photo$/, /^\/api\/student\/assignments\/\d+\/submit$/, /^\/api\/admin\/backups\/restore-(db|files)$/];

const STATIC_TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp',
  '.ico': 'image/x-icon', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.txt': 'text/plain; charset=utf-8', '.woff2': 'font/woff2',
};

export function createApp(db: DB, cfg: Config) {
  setBackupDir(path.join(path.dirname(cfg.databaseFile), 'backups'));
  const m = cfg.loginWindowMinutes * 60_000;
  const limiters = {
    loginAccount: new RateLimiter(cfg.loginMaxAttempts, m),
    loginIp: new RateLimiter(cfg.loginMaxAttempts * 4, m),
    admissions: new RateLimiter(8, 3600_000),
    contact: new RateLimiter(6, 3600_000),
    track: new RateLimiter(30, 900_000),
    assistant: new RateLimiter(40, 600_000),
    reset: new RateLimiter(10, 3600_000),
  };

  const router = new Router()
    .use(publicRoutes(limiters.admissions, limiters.contact, limiters.track, limiters.assistant))
    .use(authRoutes(limiters.loginAccount, limiters.loginIp, limiters.reset))
    .use(commonRoutes())
    .use(staffRoutes())
    .use(adminRoutes())
    .use(portalRoutes())
    .use(extrasRoutes());

  router.get('/api/health', () => ({ ok: true, time: new Date().toISOString() }));

  async function handleApi(req: IncomingMessage, res: ServerResponse, url: URL) {
    const cookies: string[] = [];
    const ip = (cfg.appOrigin && typeof req.headers['x-forwarded-for'] === 'string' ? req.headers['x-forwarded-for'].split(',')[0].trim() : req.socket.remoteAddress) || 'unknown';
    const sess = loadSession(db, parseCookies(req.headers.cookie)[COOKIE]);
    const ctx: Ctx = {
      req, res, db, cfg, url, method: req.method ?? 'GET', params: {}, query: url.searchParams, body: undefined, ip,
      user: sess?.user ?? null, sessionId: sess?.sessionId ?? null, csrfToken: sess?.csrf ?? null,
      setCookie: (c) => cookies.push(c),
    };
    try {
      const match = router.match(ctx.method, url.pathname);
      if (!match) throw new HttpError(404, 'API endpoint not found.');
      if ('allowed' in match) { res.setHeader('Allow', match.allowed.join(', ')); throw new HttpError(405, 'Method not allowed.'); }
      ctx.params = match.params;

      if (MUTATING.has(ctx.method)) {
        checkSameOrigin(req, cfg.appOrigin);
        if (ctx.user && !CSRF_EXEMPT.has(url.pathname)) {
          const token = String(req.headers['x-csrf-token'] ?? '');
          if (!token || !ctx.csrfToken || !safeEqual(token, ctx.csrfToken)) throw new HttpError(403, 'Your session security token is missing or expired. Please refresh the page.');
        }
        const raw = await readBody(req, UPLOAD_PATHS.some((p) => p.test(url.pathname)) ? 8 * 1024 * 1024 : 256 * 1024);
        if (raw.length) {
          if (!String(req.headers['content-type'] ?? '').startsWith('application/json')) throw new HttpError(415, 'Requests must be sent as JSON.');
          try { ctx.body = JSON.parse(raw.toString('utf8')); } catch { throw new HttpError(400, 'Malformed JSON body.'); }
          if (typeof ctx.body !== 'object' || ctx.body === null || Array.isArray(ctx.body)) throw new HttpError(400, 'Request body must be a JSON object.');
        } else ctx.body = {};
      }

      let result: unknown;
      for (const h of match.route.handlers) result = await h(ctx);
      if (cookies.length) res.setHeader('Set-Cookie', cookies);
      if (result instanceof RawResponse) {
        res.writeHead(result.status, { 'Cache-Control': 'no-store', ...result.headers });
        res.end(result.body);
      } else sendJson(res, 200, result);
    } catch (err: any) {
      if (cookies.length) res.setHeader('Set-Cookie', cookies);
      if (err instanceof HttpError) return sendJson(res, err.status, { error: err.message, details: err.details });
      const msg = String(err?.message ?? '');
      if (/UNIQUE constraint failed/.test(msg)) return sendJson(res, 409, { error: 'That record already exists.' });
      if (/FOREIGN KEY constraint failed/.test(msg)) return sendJson(res, 409, { error: 'This record is linked to other data and cannot be changed that way.' });
      if (/CHECK constraint failed/.test(msg)) return sendJson(res, 400, { error: 'Some values are outside the allowed range.' });
      console.error(`[${new Date().toISOString()}] ${ctx.method} ${url.pathname}`, err);
      sendJson(res, 500, { error: 'Something went wrong on the server. Please try again.' });
    }
  }

  // robots.txt and sitemap.xml, built for whatever address the site is served from.
  function originOf(req: IncomingMessage) {
    const host = String(req.headers['x-forwarded-host'] ?? req.headers.host ?? 'localhost').split(',')[0].trim().replace(/[^A-Za-z0-9.:-]/g, '');
    const proto = String(req.headers['x-forwarded-proto'] ?? (host.startsWith('localhost') ? 'http' : 'https')).split(',')[0].trim() === 'http' ? 'http' : 'https';
    return (cfg.appOrigin || `${proto}://${host}`).replace(/\/$/, '');
  }
  function seoFile(req: IncomingMessage, res: ServerResponse, name: string) {
    const origin = originOf(req);
    if (name === '/robots.txt') {
      res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'public, max-age=3600' });
      return res.end(['User-agent: *', 'Allow: /', ...['/admin', '/teacher', '/student', '/parent', '/challan', '/api/', '/login', '/forgot-password', '/reset-password'].map((p) => `Disallow: ${p}`), '', `Sitemap: ${origin}/sitemap.xml`, ''].join('\n'));
    }
    const pages = ['/', '/about', '/academics', '/classes', ...Array.from({ length: 10 }, (_, i) => `/classes/${i + 1}`), '/admissions', '/notices', '/gallery', '/contact', '/privacy'];
    const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${pages.map((p) => `  <url><loc>${origin}${p}</loc><changefreq>${p === '/' || p === '/notices' ? 'daily' : 'monthly'}</changefreq><priority>${p === '/' ? '1.0' : p === '/admissions' ? '0.9' : '0.6'}</priority></url>`).join('\n')}\n</urlset>\n`;
    res.writeHead(200, { 'Content-Type': 'application/xml; charset=utf-8', 'Cache-Control': 'public, max-age=3600' });
    return res.end(xml);
  }

  function serveStatic(req: IncomingMessage, res: ServerResponse, url: URL) {
    if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405); return res.end(); }
    let rel: string;
    try { rel = decodeURIComponent(url.pathname); } catch { res.writeHead(400); return res.end(); }
    // Hidden files and folders (.env, .git, …) are never served; only /.well-known is allowed.
    if (rel.split('/').some((seg) => seg.startsWith('.') && seg !== '.well-known')) { res.writeHead(404, { 'Content-Type': 'text/plain' }); return res.end('Not found'); }
    const media = rel.startsWith('/media/');
    const base = media ? mediaDirOf(cfg) : cfg.publicDir;
    const file = path.normalize(path.join(base, media ? rel.slice('/media'.length) : rel));
    const inside = file.startsWith(base + path.sep);
    const target = inside && fs.existsSync(file) && fs.statSync(file).isFile() ? file : null;
    if (!target && path.extname(rel)) { res.writeHead(404, { 'Content-Type': 'text/plain' }); return res.end('Not found'); }
    const send = target ?? path.join(cfg.publicDir, 'index.html'); // SPA fallback for client-side routes
    const ext = path.extname(send).toLowerCase();
    const isAsset = rel.startsWith('/assets/') || rel.startsWith('/images/') || rel.startsWith('/media/');
    const headers: Record<string, string> = {
      'Content-Type': STATIC_TYPES[ext] ?? 'application/octet-stream',
      'Cache-Control': ext === '.html' || rel === '/sw.js' || ext === '.webmanifest' ? 'no-cache' : isAsset ? 'public, max-age=86400' : 'public, max-age=3600',
    };
    // Text files (the app's JS/CSS/HTML/SVG) are sent compressed: app.js goes from ~620 KB to ~150 KB.
    if (COMPRESSIBLE.has(ext) && !media) {
      const enc = pickEncoding(req);
      const c = compressed(send, ext === '.html' ? originOf(req) : '', enc);
      headers.Vary = 'Accept-Encoding';
      if (enc) headers['Content-Encoding'] = enc;
      headers['Content-Length'] = String(c.length);
      res.writeHead(200, headers);
      return res.end(req.method === 'HEAD' ? undefined : c);
    }
    res.writeHead(200, headers);
    if (req.method === 'HEAD') return res.end();
    fs.createReadStream(send).pipe(res);
  }

  // Compressed copies are made once per file version and kept in memory.
  const COMPRESSIBLE = new Set(['.js', '.css', '.html', '.svg', '.json', '.webmanifest', '.txt']);
  const cache = new Map<string, { mtime: number; body: Buffer }>();
  function pickEncoding(req: IncomingMessage): 'br' | 'gzip' | '' {
    const a = String(req.headers['accept-encoding'] ?? '');
    return /\bbr\b/.test(a) ? 'br' : /\bgzip\b/.test(a) ? 'gzip' : '';
  }
  function compressed(file: string, origin: string, enc: 'br' | 'gzip' | ''): Buffer {
    const mtime = fs.statSync(file).mtimeMs;
    const key = `${file}|${origin}|${enc}`;
    const hit = cache.get(key);
    if (hit && hit.mtime === mtime) return hit.body;
    // index.html carries absolute links for link previews (WhatsApp/Facebook need a full address)
    const raw = origin ? Buffer.from(fs.readFileSync(file, 'utf8').replaceAll('%ORIGIN%', origin)) : fs.readFileSync(file);
    const body = enc === 'br' ? zlib.brotliCompressSync(raw, { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 9, [zlib.constants.BROTLI_PARAM_SIZE_HINT]: raw.length } })
      : enc === 'gzip' ? zlib.gzipSync(raw, { level: 9 }) : raw;
    if (cache.size > 200) cache.clear();
    cache.set(key, { mtime, body });
    return body;
  }

  const handler = async function handler(req: IncomingMessage, res: ServerResponse) {
    securityHeaders(res, cfg.cookieSecure);
    let url: URL;
    try { url = new URL(req.url ?? '/', 'http://localhost'); } catch { res.writeHead(400); return res.end(); }
    if (url.pathname.startsWith('/api/')) return handleApi(req, res, url);
    if (url.pathname === '/robots.txt' || url.pathname === '/sitemap.xml') return seoFile(req, res, url.pathname);
    return serveStatic(req, res, url);
  };
  // Exposed so the security tests can walk every API route.
  return Object.assign(handler, { routes: router.routes.map((r) => ({ method: r.method, path: '/' + r.parts.join('/') })) });
}
