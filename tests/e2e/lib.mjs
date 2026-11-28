// Shared helpers for the multiplayer driving / arena / braking browser tests.
import { chromium } from 'playwright';
import { spawn } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

export const shots = process.env.SHOTS ?? '/tmp/e2e';
const T0 = Date.now();
export const results = [];
export const errors = [];
export const check = (name, ok, detail = '') => { results.push({ name, ok: !!ok }); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ` — ${detail}` : ''}  [${Math.round((Date.now() - T0) / 1000)}s]`); };
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export async function until(fn, ms = 20000, step = 200) { const t = Date.now(); let v; while (Date.now() - t < ms) { v = await fn(); if (v) return v; await sleep(step); } return v; }

export async function startServer(port, setupCode) {
  const dir = mkdtempSync(join(tmpdir(), 'ilm-e2e-'));
  const env = { ...process.env, PORT: String(port), DB_FILE: join(dir, 'ilm.db'), ILM_SETUP_CODE: setupCode, STATIC_DIR: 'dist/ilm1600' };
  let proc, log = '';
  const start = async () => {
    proc = spawn(process.execPath, ['dist/server.mjs'], { env, stdio: ['ignore', 'pipe', 'pipe'] });
    proc.stdout.on('data', (d) => { log += d; }); proc.stderr.on('data', (d) => { log += d; });
    for (let i = 0; i < 80; i++) { try { if ((await fetch(`http://localhost:${port}/api/health`)).ok) return; } catch { /* starting */ } await sleep(250); }
    throw new Error('server did not start');
  };
  await start();
  return { base: `http://localhost:${port}`, get log() { return log; }, stop: () => new Promise((r) => { proc.once('exit', r); proc.kill(); }), restart: async () => { await new Promise((r) => { proc.once('exit', r); proc.kill(); }); await start(); } };
}

export async function owner(base, setupCode) {
  let cookie = '';
  const call = async (path, body) => {
    const r = await fetch(base + path, { method: body ? 'POST' : 'GET', headers: { 'content-type': 'application/json', 'x-ilm': '1', cookie }, body: body ? JSON.stringify(body) : undefined });
    const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0];
    return { status: r.status, json: await r.json().catch(() => null) };
  };
  await call('/api/auth/signup', { username: 'owner1', password: 'Owner-pass-2026', displayName: 'Owner' });
  await call('/api/admin/setup', { code: setupCode, username: 'owner1', password: 'Owner-pass-2026' });
  return { call, get cookie() { return cookie; } };
}

export async function launch() {
  return chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--mute-audio'] });
}

/** A signed-up student with a saved character; `lite` skips 3D (for passengers and outsiders). */
export async function student(browser, base, name, o = {}) {
  const ctx = await browser.newContext({ viewport: o.viewport ?? { width: 960, height: 600 }, hasTouch: !!o.touch, isMobile: !!o.touch });
  const watch = (pg) => { pg.on('pageerror', (e) => errors.push(`${name}: ${e}`)); pg.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource|fonts\.googleapis/.test(m.text())) errors.push(`${name}: ${m.text()}`); }); return pg; };
  const page = watch(await ctx.newPage());
  await page.goto(`${base}/`);
  const api = (path, body) => s.page.evaluate(async ([p, b]) => { const r = await fetch(p, { method: b ? 'POST' : 'GET', headers: b ? { 'content-type': 'application/json', 'x-ilm': '1' } : {}, body: b ? JSON.stringify(b) : undefined }); return { status: r.status, json: await r.json().catch(() => null) }; }, [path, body]);
  const s = {
    name, id: '', ctx, page, api,
    state: async () => (await api('/api/journey/state')).json,
    mp: (fn, arg) => s.page.evaluate(fn, arg),
    /** A fresh tab with the same sign-in (a reconnect). */
    async newPage() { s.page = watch(await ctx.newPage()); return s.page; },
    async enter() {
      const page = s.page;
      await page.goto(`${base}/`);
      const chooser = page.locator('.chooser');
      const inGame = page.locator('.hud-bottom, .arena-board');
      await Promise.race([chooser.waitFor({ timeout: 40000 }), inGame.first().waitFor({ timeout: 40000 })]);
      if (await chooser.isVisible().catch(() => false)) {
        await page.locator('.chooser .pick').first().click();
        await page.getByRole('button', { name: /Play as/ }).click();
      }
      const intro = page.locator('.intro-card');
      await Promise.race([intro.waitFor({ timeout: 60000 }), inGame.first().waitFor({ timeout: 60000 })]);
      if (await intro.isVisible().catch(() => false)) await page.getByRole('button', { name: 'Look around first' }).click();
      await inGame.first().waitFor();
      if (!o.lite) await page.waitForFunction(() => !!globalThis.__ilmWorld, null, { timeout: 60000 });
      await page.waitForFunction(() => !!globalThis.__ilmMp?.you, null, { timeout: 20000 });
    },
  };
  const r = await api('/api/auth/signup', { username: name.toLowerCase(), password: 'Team-play-2026', displayName: name });
  if (r.status !== 201) throw new Error(`signup ${name}: ${JSON.stringify(r)}`);
  s.id = (await api('/api/auth/me')).json.user.id;
  const pr = await api('/api/mp/profile', { appearance: { preset: 'custom', body: 'neutral', face: 'calm', skin: '#d8a682', hairStyle: 'short', hair: '#2a1a12', outfit: '#2a6f8f', top: 'tee', bottom: '#2b2f36', accessories: [] }, nameplate: 'display' });
  if (pr.status !== 200) throw new Error(`profile ${name}: ${JSON.stringify(pr)}`);
  await api('/api/journey/action', { action: { type: 'setSettings', patch: { graphics: o.graphics ?? 'low', liteMode: o.lite ? 'on' : 'off', ...(o.settings ?? {}) } } });
  return s;
}

export function summary(extra = []) {
  const failed = results.filter((r) => !r.ok);
  console.log(`\n${results.length - failed.length}/${results.length} checks passed`);
  if (errors.length) console.log('page errors:', errors.slice(0, 6).join(' | '));
  return failed.length === 0 && errors.length === 0 && extra.every(Boolean);
}
