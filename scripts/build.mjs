// Builds the React frontend into public/assets with esbuild, and compiles Tailwind CSS v4
// by scanning the source files for class candidates. Run: npm run build
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import * as esbuild from 'esbuild';
import { compile } from 'tailwindcss';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const src = path.join(root, 'frontend', 'src');
const out = path.join(root, 'public', 'assets');
const watch = process.argv.includes('--watch');
fs.mkdirSync(out, { recursive: true });

function walk(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((d) => (d.isDirectory() ? walk(path.join(dir, d.name)) : [path.join(dir, d.name)]));
}

async function buildCss() {
  const twDir = path.dirname(fileURLToPath(import.meta.resolve('tailwindcss/package.json')));
  const input = fs.readFileSync(path.join(src, 'styles.css'), 'utf8');
  const compiler = await compile(input, {
    base: src,
    loadStylesheet: async (id, base) => {
      const p = id === 'tailwindcss' ? path.join(twDir, 'index.css') : id.startsWith('tailwindcss/') ? path.join(twDir, id.slice(12)) : path.resolve(base, id);
      return { path: p, base: path.dirname(p), content: fs.readFileSync(p, 'utf8') };
    },
  });
  const files = [...walk(src), ...walk(path.join(root, 'shared'))].filter((f) => /\.(tsx?|css)$/.test(f));
  const candidates = new Set();
  for (const f of files) for (const m of fs.readFileSync(f, 'utf8').matchAll(/[^\s"'`{}<>\\;]+/g)) { candidates.add(m[0]); candidates.add(m[0].replace(/[),]+$/, '')); }
  const css = compiler.build([...candidates]);
  const min = await esbuild.transform(css, { loader: 'css', minify: true });
  fs.writeFileSync(path.join(out, 'app.css'), min.code);
  return min.code;
}

async function buildJs() {
  await esbuild.build({
    entryPoints: [path.join(src, 'main.tsx')],
    bundle: true,
    outfile: path.join(out, 'app.js'),
    format: 'esm',
    target: ['es2020', 'safari15'],
    minify: !watch,
    sourcemap: watch ? 'inline' : false,
    jsx: 'automatic',
    define: { 'process.env.NODE_ENV': watch ? '"development"' : '"production"' },
    legalComments: 'none',
    logLevel: 'warning',
  });
}

function writeHtml(css) {
  const js = fs.readFileSync(path.join(out, 'app.js'));
  const v = crypto.createHash('sha256').update(js).update(css).digest('hex').slice(0, 10);
  const tpl = fs.readFileSync(path.join(root, 'frontend', 'index.html'), 'utf8');
  fs.writeFileSync(path.join(root, 'public', 'index.html'), tpl.replaceAll('%VERSION%', v).replaceAll('%ORIGIN%', process.env.URL ? process.env.URL.replace(/\/$/, '') : '%ORIGIN%'));
}

async function buildAll() {
  const t = Date.now();
  const [css] = await Promise.all([buildCss(), buildJs()]);
  writeHtml(css);
  const kb = (f) => (fs.statSync(path.join(out, f)).size / 1024).toFixed(0);
  console.log(`Built in ${Date.now() - t}ms — app.js ${kb('app.js')} KB, app.css ${kb('app.css')} KB`);
}

await buildAll();
if (watch) {
  console.log('Watching frontend/src for changes…');
  let timer;
  fs.watch(src, { recursive: true }, () => { clearTimeout(timer); timer = setTimeout(() => buildAll().catch((e) => console.error(e.message)), 150); });
}
