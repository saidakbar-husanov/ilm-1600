// node tools/scene-shot/shoot.mjs shots.json outDir   — shots: [{ name, city, pose:{target,distance,azimuth,elevation}, completed?, fov?, w?, h? }]
import { build } from 'esbuild';
import { chromium } from 'playwright';
import { readFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
const [, , list, out = '/tmp/scene-shots'] = process.argv;
const shots = JSON.parse(readFileSync(list, 'utf8'));
mkdirSync(out, { recursive: true });
const r = await build({ entryPoints: ['tools/scene-shot/harness.ts'], bundle: true, format: 'esm', write: false, define: { __ILM_MODE__: '"demo"' }, logLevel: 'error' });
const js = r.outputFiles[0].text;
const html = '<!doctype html><html><body style="margin:0;background:#000"><canvas style="width:100vw;height:100vh;display:block"></canvas><script type="module" src="/h.js"></script></body></html>';
const server = createServer((req, res) => { if (req.url === '/h.js') { res.writeHead(200, { 'content-type': 'text/javascript' }); res.end(js); } else { res.writeHead(200, { 'content-type': 'text/html' }); res.end(html); } });
await new Promise((ok) => server.listen(4199, ok));
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 960, height: 640 } });
page.on('pageerror', (e) => console.log('pageerror', String(e)));
page.on('console', (m) => { if (m.type() === 'error') console.log('console', m.text()); });
await page.goto('http://localhost:4199/');
await page.waitForFunction(() => document.title === 'ready', null, { timeout: 60000 });
for (const s of shots) {
  await page.setViewportSize({ width: s.w ?? 960, height: s.h ?? 640 });
  await page.evaluate(([c, p, o]) => window.shoot(c, p, o), [s.city, s.pose, { completed: s.completed, fov: s.fov, t: s.t }]);
  await page.screenshot({ path: `${out}/${s.name}.png` });
  console.log('shot', s.name);
}
await browser.close(); server.close();
