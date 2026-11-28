// Frame-rate measurement (not a pass/fail test). Records the environment, then measures the Tashkent
// metro district (walking and driving) and the arena at Low and High graphics, at phone and laptop sizes.
// Numbers from a software renderer (llvmpipe / SwiftShader) say nothing about real phones or laptops: run this on the
// target device's browser, or use Settings → "Show frame rate" there.  Run: node build.mjs && node tests/e2e/perf.mjs
import os from 'node:os';
import { launch, owner, sleep, startServer, student } from './lib.mjs';

const CODE = 'perf-e2e-1234';
const srv = await startServer(4209, CODE);
const O = await owner(srv.base, CODE);
const cfg = (await O.call('/api/admin/mp')).json.config;
await O.call('/api/admin/mp/config', { config: { ...cfg, features: { ...cfg.features, rentals: true, arena: true } } });
const browser = await launch();
const env = { cpu: os.cpus()[0]?.model, cores: os.cpus().length, memGB: Math.round(os.totalmem() / 2 ** 30), browser: `Chromium ${browser.version()}`, gl: 'software WebGL (no GPU); exact renderer string per row' };
const rows = [];
const sample = async (s, label, seconds = 10) => {
  await s.page.bringToFront();
  await sleep(4000); // settle (shader compile, first textures)
  await s.page.evaluate(() => { globalThis.__ilmPerf.samples.length = 0; });
  await sleep(seconds * 1000);
  const p = await s.page.evaluate(() => ({ samples: [...globalThis.__ilmPerf.samples], quality: globalThis.__ilmPerf.quality, scene: globalThis.__ilmPerf.scene, gl: (() => { const c = document.querySelector('canvas'); const g = c?.getContext('webgl2'); const d = g?.getExtension('WEBGL_debug_renderer_info'); return d ? g.getParameter(d.UNMASKED_RENDERER_WEBGL) : 'n/a'; })(), dpr: devicePixelRatio, w: innerWidth, h: innerHeight }));
  const xs = p.samples.length ? p.samples : [0];
  const avg = xs.reduce((a, b) => a + b, 0) / xs.length;
  rows.push({ label, quality: p.quality, scene: p.scene, size: `${p.w}×${p.h}@${p.dpr}x`, avgFps: avg.toFixed(1), minFps: Math.min(...xs).toFixed(1), samples: xs.length, renderer: p.gl });
  console.log(JSON.stringify(rows.at(-1)));
};
const sizes = [['phone', { width: 390, height: 844 }, true], ['laptop', { width: 1366, height: 768 }, false]];
let n = 0;
try {
  for (const [dev, viewport, touch] of sizes) {
    for (const graphics of ['low', 'high']) {
      const s = await student(browser, srv.base, `Perf${++n}`, { viewport, touch, graphics });
      await O.call('/api/admin/mp/coins', { userId: s.id, delta: 60, reason: 'perf coins' });
      await s.api('/api/mp/groups', {}); // the arena belongs to a group
      await s.enter();
      await s.page.evaluate(() => { const w = globalThis.__ilmWorld; w.teleportTo(128, 12, Math.PI); w.resetCamera(); });
      await sample(s, `${dev} · walking by the rental point`);
      const r = await s.api('/api/mp/shop/rent', { carId: 'sedan', requestId: `req-perf-${n}-0001`, city: 'tashkent' });
      const inCar = r.status === 200 && await s.page.waitForFunction(() => !!globalThis.__ilmWorld?.drive, null, { timeout: 20000 }).then(() => true, () => false);
      if (inCar) {
        await s.page.evaluate(() => { const w = globalThis.__ilmWorld; w.placeCar(w.drive.id, 60, 5, Math.PI / 2); w.resetCamera(); });
        await s.page.keyboard.down('w');
        await sample(s, `${dev} · driving east on the avenue`, 8);
        await s.page.keyboard.up('w');
      }
      await s.api('/api/mp/shop/buy', { itemId: 'blaster-splash', requestId: `req-perf-${n}-0002` });
      const ret = await s.mp(async () => { const m = globalThis.__ilmMp; const c = m.allCars().find((x) => x.seats.some((y) => y?.id === m.you)); globalThis.__ilmWorld.leaveCar(); return c ? m.request({ t: 'car.return', rentalId: c.rentalId }) : 'no car'; });
      await sleep(1500);
      const join = await s.mp(async () => globalThis.__ilmMp.request({ t: 'arena.join' }));
      console.log('arena join', JSON.stringify(ret).slice(0, 120), JSON.stringify(join).slice(0, 160));
      const inArena = await s.page.waitForFunction(() => globalThis.__ilmPerf?.scene === 'arena', null, { timeout: 40000 }).then(() => true, () => false);
      if (inArena) await sample(s, `${dev} · arena warm-up`);
      await s.ctx.close();
    }
  }
} finally {
  console.log('\nENV', JSON.stringify(env));
  console.table(rows.map(({ renderer, ...r }) => r));
  await browser.close();
  srv.stop?.();
}
