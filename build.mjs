// Ilm 1600 build
//   node build.mjs            → dist/ilm1600 (game + /admin panel for the server: no answer keys) + dist/server.mjs
//   node build.mjs --demo     → dist/demo (standalone demo, saves on the device)
//   node build.mjs --single   → dist/single/index.html (one self-contained demo file)
//   node build.mjs --serve    → dev server for the demo at http://localhost:5173/
import * as esbuild from 'esbuild';
import { copyFileSync, cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';

const arg = (f) => process.argv.includes(f);
const single = arg('--single'), serve = arg('--serve'), demo = arg('--demo') || single || serve;
const out = single ? 'dist/single' : demo ? 'dist/demo' : 'dist/ilm1600';
rmSync(out, { recursive: true, force: true });
mkdirSync(`${out}/assets`, { recursive: true });

const common = {
  entryPoints: { main: 'src/main.tsx' },
  bundle: true,
  minify: !serve,
  sourcemap: serve ? 'inline' : false,
  target: ['es2020', 'chrome90', 'safari15', 'firefox90'],
  jsx: 'automatic',
  loader: { '.json': 'json' },
  define: { 'process.env.NODE_ENV': serve ? '"development"' : '"production"', __ILM_MODE__: demo ? '"demo"' : '"server"' },
  logLevel: 'info',
  legalComments: 'none',
  // Server builds ship no answer keys: questions come from the API, scoring happens on the server.
  plugins: demo ? [] : [{ name: 'public-bank', setup(b) { b.onResolve({ filter: /content\/bank$/ }, () => ({ path: new URL('./src/content/bank-public.ts', import.meta.url).pathname })); } }],
};

const copyPublic = () => { if (existsSync('public')) cpSync('public', out, { recursive: true }); };

if (single) {
  const r = await esbuild.build({ ...common, format: 'iife', write: false, outdir: `${out}/assets` });
  const js = r.outputFiles.find((f) => f.path.endsWith('.js')).text;
  const css = r.outputFiles.find((f) => f.path.endsWith('.css'))?.text ?? '';
  const html = readFileSync('index.html', 'utf8')
    .replace('<link rel="stylesheet" href="./assets/main.css" />', `<style>${css}</style>`)
    .replace(/<link rel="manifest"[^>]*>\s*/, '').replace(/<link rel="icon"[^>]*>\s*/, '')
    .replace('<script type="module" src="./assets/main.js"></script>', () => `<script>${js.replace(/<\/script/g, '<\\/script')}</script>`);
  rmSync(`${out}/assets`, { recursive: true, force: true });
  writeFileSync(`${out}/index.html`, html);
  console.log(`wrote ${out}/index.html (${(html.length / 1024).toFixed(0)} KB)`);
} else if (serve) {
  copyFileSync('index.html', `${out}/index.html`);
  copyPublic();
  const ctx = await esbuild.context({ ...common, format: 'esm', splitting: true, outdir: `${out}/assets`, chunkNames: 'chunks/[name]-[hash]' });
  await ctx.watch();
  const { port } = await ctx.serve({ servedir: out, port: 5173 });
  console.log(`Demo at http://localhost:${port}/`);
} else {
  await esbuild.build({ ...common, format: 'esm', splitting: true, outdir: `${out}/assets`, chunkNames: 'chunks/[name]-[hash]' });
  copyFileSync('index.html', `${out}/index.html`);
  copyPublic();
  if (!demo) {
    // Admin panel (/admin). Like the game, it ships no answer keys: staff data comes from the admin API after sign-in.
    mkdirSync(`${out}/admin/assets`, { recursive: true });
    await esbuild.build({ ...common, entryPoints: { admin: 'src/admin/main.tsx' }, format: 'esm', splitting: true, outdir: `${out}/admin/assets`, chunkNames: 'chunks/[name]-[hash]' });
    copyFileSync('admin.html', `${out}/admin/index.html`);
    await esbuild.build({ entryPoints: ['server/server.ts'], bundle: true, platform: 'node', format: 'esm', target: 'node22', outfile: 'dist/server.mjs', loader: { '.json': 'json' }, logLevel: 'info', legalComments: 'none', banner: { js: '// Ilm 1600 server — run: node dist/server.mjs' } });
  }
  console.log(`built ${out}/`);
}
