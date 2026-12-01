// Local imitation of the Netlify deployment: static files from public/ (with the SPA fallback)
// plus /api/* and /media/* handled by the same NetlifyRuntime the Netlify Function uses.
// Blobs are stored as files in .netlify-preview/blobs. Run: npm run preview:netlify
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { NetlifyRuntime, type BlobStore } from '../server/netlify.ts';

const root = path.resolve(import.meta.dirname, '..');
const blobDir = path.join(root, '.netlify-preview', 'blobs');
fs.mkdirSync(blobDir, { recursive: true });
const file = (k: string) => path.join(blobDir, encodeURIComponent(k));

const store: BlobStore = {
  async get(k) { return fs.existsSync(file(k)) ? new Uint8Array(fs.readFileSync(file(k))).buffer : null; },
  async set(k, v, o = {}) {
    if (o.onlyIfNew && fs.existsSync(file(k))) return { modified: false };
    fs.writeFileSync(file(k), typeof v === 'string' ? v : Buffer.from(v));
    fs.writeFileSync(file(k) + '.meta', JSON.stringify(o.metadata ?? {}));
    return { modified: true };
  },
  async getMetadata(k) { return fs.existsSync(file(k)) ? { metadata: JSON.parse(fs.readFileSync(file(k) + '.meta', 'utf8')) } : null; },
  async list({ prefix }) { return { blobs: fs.readdirSync(blobDir).filter((n) => !n.endsWith('.meta')).map(decodeURIComponent).filter((k) => k.startsWith(prefix)).map((key) => ({ key })) }; },
};

const port = Number(process.env.PORT ?? 8888);
const site = `http://localhost:${port}`;
const runtime = new NetlifyRuntime(store, { tmpRoot: path.join(root, '.netlify-preview', 'tmp'), siteUrl: site });
const types: Record<string, string> = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg' };

http.createServer(async (req, res) => {
  const url = new URL(req.url ?? '/', site);
  if (url.pathname.startsWith('/api/') || url.pathname.startsWith('/media/')) {
    const chunks: Buffer[] = [];
    for await (const c of req) chunks.push(c as Buffer);
    const headers = new Headers();
    for (const [k, v] of Object.entries(req.headers)) if (typeof v === 'string') headers.set(k, v);
    const r = await runtime.handle(new Request(site + url.pathname + url.search, { method: req.method, headers, body: chunks.length ? Buffer.concat(chunks) : undefined }), '127.0.0.1');
    const out: Record<string, string | string[]> = {};
    r.headers.forEach((v, k) => { if (k !== 'set-cookie') out[k] = v; });
    const cookies = r.headers.getSetCookie();
    if (cookies.length) out['set-cookie'] = cookies;
    res.writeHead(r.status, out);
    return res.end(Buffer.from(await r.arrayBuffer()));
  }
  const f = path.join(root, 'public', path.normalize(decodeURIComponent(url.pathname)));
  const target = f.startsWith(path.join(root, 'public')) && fs.existsSync(f) && fs.statSync(f).isFile() ? f : path.join(root, 'public', 'index.html');
  res.writeHead(200, { 'content-type': types[path.extname(target)] ?? 'application/octet-stream' });
  fs.createReadStream(target).pipe(res);
}).listen(port, () => console.log(`Netlify preview running at ${site}`));
