// End-to-end: the Ilm 1600 server with accounts, on laptop, tablet and phone layouts.
// Sign up → choose a character → walk the open world → take a taxi → interact → sign out → sign in again.
// Run: node build.mjs && node tests/e2e/accounts.e2e.mjs
import { chromium } from 'playwright';
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const PORT = 4180;
const BASE = `http://localhost:${PORT}/`;
const shots = process.env.SHOTS ?? '/tmp/e2e';
const results = [];
const check = (name, ok, detail = '') => { results.push({ name, ok, detail }); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ` — ${detail}` : ''}`); };

const dataDir = mkdtempSync(join(tmpdir(), 'ilm-e2e-'));
const server = spawn(process.execPath, ['dist/server.mjs'], { env: { ...process.env, PORT: String(PORT), DB_FILE: join(dataDir, 'ilm.db'), STATIC_DIR: 'dist/ilm1600' }, stdio: ['ignore', 'pipe', 'pipe'] });
for (let i = 0; i < 50; i++) { try { if ((await fetch(`${BASE}api/health`)).ok) break; } catch { /* starting */ } await new Promise((r) => setTimeout(r, 200)); }
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const pos = async (page) => (await page.locator('.world-view').getAttribute('data-pos') ?? '0,0').split(',').map(Number);

async function run(label, viewport, touch, who) {
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: 1, hasTouch: touch, isMobile: touch });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => { if (m.type() === 'error' && !/^Failed to load resource/.test(m.text())) errors.push(m.text()); });
  // Expected: 401 from /api/auth/me before signing in, 400 from the deliberate weak-password sign-up.
  page.on('response', (r) => { const u = new URL(r.url()).pathname; if (r.status() >= 400 && !(r.status() === 401 && u === '/api/auth/me') && !(r.status() === 400 && u === '/api/auth/signup')) errors.push(`${r.status()} ${u}`); });
  const username = `${label}_${Date.now() % 100000}`;

  // ---- Sign up
  await page.goto(BASE);
  await page.locator('.auth-card').waitFor({ timeout: 30000 });
  await page.screenshot({ path: `${shots}/acct-${label}-01-signup.png` });
  await page.locator('input[name=username]').fill(username);
  await page.locator('input[name=name]').fill(who);
  await page.locator('input[name=password]').fill('short');
  await page.locator('.auth-card .btn.primary').click();
  await page.locator('.auth-card .error, .auth-card [role=alert]').first().waitFor();
  check(`${label}: weak password rejected with a clear message`, /8/.test(await page.locator('.auth-card').textContent()));
  await page.locator('input[name=password]').fill('safe pass 2026');
  await page.locator('.auth-card .btn.primary').click();

  // ---- Character select
  await page.locator('.chooser').waitFor({ timeout: 30000 });
  await page.locator('.chooser .pick', { hasText: who }).click();
  await page.locator('.chooser .swatch').nth(3).click();
  await page.getByRole('button', { name: `Play as ${who}` }).click();
  await page.locator('.intro-card').waitFor({ timeout: 60000 });
  check(`${label}: intro greets the chosen student`, (await page.locator('.intro-card').textContent()).includes(who));
  const device = await page.locator('.game').getAttribute('data-device');
  check(`${label}: ${label} layout detected`, device === label, device);
  await page.getByRole('button', { name: 'Look around first' }).click();
  await page.waitForTimeout(1500);
  await page.screenshot({ path: `${shots}/acct-${label}-02-world.png` });

  // ---- Controls for this device
  if (label === 'laptop') {
    check('laptop: keyboard hint shown, no joystick', (await page.locator('.key-hint').isVisible()) && (await page.locator('.joystick').count()) === 0);
    const a = await pos(page);
    await page.keyboard.down('Shift'); await page.keyboard.down('w'); await page.waitForTimeout(2500); await page.keyboard.up('w'); await page.keyboard.up('Shift');
    await page.waitForTimeout(700);
    const b = await pos(page);
    check('laptop: W + Shift runs through the city', Math.hypot(b[0] - a[0], b[1] - a[1]) > 3, `${a} → ${b}`);
  } else {
    check(`${label}: joystick, Run and Jump buttons shown`, (await page.locator('.joystick').isVisible()) && (await page.locator('.act').count()) >= 2);
    const a = await pos(page);
    const j = await page.locator('.joystick').boundingBox();
    const cx = j.x + j.width / 2, cy = j.y + j.height / 2;
    await page.locator('.joystick').dispatchEvent('pointerdown', { clientX: cx, clientY: cy, pointerId: 7, isPrimary: true, pointerType: 'touch' });
    await page.locator('.joystick').dispatchEvent('pointermove', { clientX: cx, clientY: cy - 50, pointerId: 7, isPrimary: true, pointerType: 'touch' });
    await page.waitForTimeout(2500);
    await page.locator('.joystick').dispatchEvent('pointerup', { clientX: cx, clientY: cy - 50, pointerId: 7, isPrimary: true, pointerType: 'touch' });
    await page.waitForTimeout(700);
    const b = await pos(page);
    check(`${label}: joystick walks the student`, Math.hypot(b[0] - a[0], b[1] - a[1]) > 2, `${a} → ${b}`);
  }

  // ---- Taxi across the city via the map, then interact with E / the Interact button
  await page.getByRole('button', { name: /Map/ }).first().click();
  await page.locator('.sheet').waitFor();
  await page.locator('.sheet button', { hasText: 'Kukeldash Madrasa' }).first().click();
  await page.locator('.interact').waitFor({ timeout: 20000 });
  check(`${label}: taxi arrives at the madrasa with an Interact prompt`, (await page.locator('.interact').textContent()).includes('Kukeldash Madrasa'));
  if (label === 'laptop') await page.keyboard.press('e'); else await page.locator('.interact').click();
  await page.locator('.lm-card').waitFor();
  check(`${label}: landmark card lists its missions`, (await page.locator('.lm-card').textContent()).includes("Bilol's Shortcut"));
  await page.screenshot({ path: `${shots}/acct-${label}-03-madrasa.png` });
  await page.locator('.lm-card .mcard', { hasText: "Bilol's Shortcut" }).getByRole('button').click();
  await page.locator('.runner').waitFor();
  await page.screenshot({ path: `${shots}/acct-${label}-04-mission.png` });
  const rb = await page.locator('.runner').boundingBox();
  if (label === 'phone') check('phone: mission panel uses the full width', rb.width >= viewport.width - 2, String(rb.width));
  else check(`${label}: mission panel leaves the city visible`, rb.width < viewport.width * 0.7, String(rb.width));
  await page.getByRole('button', { name: /find the risky step/ }).click();
  await page.locator('.step-pick').nth(1).click();
  await page.getByRole('button', { name: 'Repair it' }).click();
  await page.locator('.repair .choice').first().click();
  await page.locator('.runner-foot .btn.primary').click();
  await page.locator('.qstep .choices .choice').first().waitFor();
  await page.locator('.runner-head .icon-btn[aria-label^="Close mission"]').click();

  // ---- Server state: character and progress saved to the account
  const st = await page.evaluate(async () => (await fetch('/api/journey/state', { credentials: 'same-origin' })).json());
  const state = st.state ?? st;
  check(`${label}: character saved on the server`, state.settings?.character === who.toLowerCase(), state.settings?.character);
  check(`${label}: mission progress saved on the server`, !!state.activeRunId);

  // ---- Sign out, then back in: progress and character are kept
  await page.getByRole('button', { name: /Progress/ }).last().click();
  await page.getByRole('tab', { name: 'Settings' }).click();
  await page.getByRole('button', { name: 'Sign out' }).click();
  await page.locator('.auth-card').waitFor();
  await page.getByRole('tab', { name: 'Sign in' }).click();
  await page.locator('input[name=username]').fill(username.toUpperCase());
  await page.locator('input[name=password]').fill('safe pass 2026');
  await page.locator('.auth-card .btn.primary').click();
  await page.locator('.hud-bottom .btn.hero').waitFor({ timeout: 60000 });
  check(`${label}: signing back in skips character choice and offers Continue`, (await page.locator('.chooser').count()) === 0 && /Continue/.test(await page.locator('.hud-bottom .btn.hero').textContent()));
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
  check(`${label}: no horizontal overflow`, !overflow);
  check(`${label}: no console errors`, errors.length === 0, errors.slice(0, 3).join(' | '));
  await ctx.close();
}

try {
  await run('laptop', { width: 1366, height: 860 }, false, 'Ruxshona');
  await run('tablet', { width: 1180, height: 820 }, true, 'Madina');
  await run('phone', { width: 390, height: 844 }, true, 'Sanjar');
} catch (e) {
  check('unexpected error', false, String(e).slice(0, 500));
} finally {
  await browser.close();
  server.kill();
  rmSync(dataDir, { recursive: true, force: true });
  const failed = results.filter((r) => !r.ok).length;
  console.log(`\n${results.length - failed}/${results.length} checks passed`);
  process.exit(failed ? 1 : 0);
}
