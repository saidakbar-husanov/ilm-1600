// End-to-end: two (and three) signed-in students in separate browsers, playing together.
// Group + chat → join by invite → avatars and name tags → metro co-op mission with split roles and a
// solve-together question → separate credit → reconnect → car rental → blaster arena → removal and
// outsider checks → the core flow again on a phone. Run: node build.mjs && node tests/e2e/mp.e2e.mjs
import { chromium } from 'playwright';
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const PORT = 4192;
const BASE = `http://localhost:${PORT}`;
const shots = process.env.SHOTS ?? '/tmp/e2e';
const ONLY = process.env.ONLY ?? '';
const results = [];
const T0 = Date.now();
const check = (name, ok, detail = '') => { results.push({ name, ok, detail }); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ` — ${detail}` : ''}  [${Math.round((Date.now() - T0) / 1000)}s]`); };
const dir = mkdtempSync(join(tmpdir(), 'ilm-mp-e2e-'));
const server = spawn(process.execPath, ['dist/server.mjs'], { env: { ...process.env, PORT: String(PORT), DB_FILE: join(dir, 'ilm.db'), ILM_SETUP_CODE: 'mp-e2e-setup-1234', STATIC_DIR: 'dist/ilm1600' }, stdio: ['ignore', 'pipe', 'pipe'] });
let serverLog = '';
server.stdout.on('data', (d) => { serverLog += d; });
server.stderr.on('data', (d) => { serverLog += d; });
for (let i = 0; i < 60; i++) { try { if ((await fetch(`${BASE}/api/health`)).ok) break; } catch { /* starting */ } await new Promise((r) => setTimeout(r, 250)); }
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const errors = [];

async function student(name, viewport = { width: 1180, height: 760 }, opts = {}) {
  const ctx = await browser.newContext({ viewport, hasTouch: !!opts.touch, isMobile: !!opts.touch });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(`${name}: ${e}`));
  page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource|fonts\.googleapis/.test(m.text())) errors.push(`${name}: ${m.text()}`); });
  await page.goto(`${BASE}/`);
  const api = async (path, body) => page.evaluate(async ([p, b]) => { const r = await fetch(p, { method: b ? 'POST' : 'GET', headers: b ? { 'content-type': 'application/json', 'x-ilm': '1' } : {}, body: b ? JSON.stringify(b) : undefined }); return { status: r.status, json: await r.json().catch(() => null) }; }, [path, body]);
  const r = await api('/api/auth/signup', { username: name.toLowerCase(), password: 'Team-play-2026', displayName: name, language: 'uz' });
  if (r.status !== 201) throw new Error(`signup ${name}: ${JSON.stringify(r)}`);
  return { name, ctx, page, api, state: async () => (await api('/api/journey/state')).json };
}
async function enterCity(s, url = `${BASE}/`) {
  const p = s.page;
  await p.goto(url);
  await p.locator('.chooser').waitFor({ timeout: 30000 });
  await p.locator('.chooser .pick').first().click();
  await p.getByRole('button', { name: /Play as/ }).click();
  if (url.includes('join=')) return;
  await p.locator('.intro-card').waitFor({ timeout: 60000 });
  await p.getByRole('button', { name: 'Look around first' }).click();
  await p.locator('.hud-bottom').waitFor();
}
async function makeCharacter(s, pick) {
  const p = s.page;
  await p.locator('.creator').waitFor({ timeout: 15000 });
  await p.locator('.creator .chip', { hasText: pick.preset }).first().click();
  await p.locator('.creator fieldset', { hasText: 'Hair' }).first().locator('.chip', { hasText: pick.hair }).click();
  await p.locator('.creator fieldset', { hasText: 'Accessories' }).locator('.chip', { hasText: pick.accessory }).click();
  if (pick.username) await p.locator('.creator .chip', { hasText: 'Username:' }).click();
  await p.getByRole('button', { name: 'Save character' }).click();
}
const friendsBtn = (p) => p.locator('.hud-nav .nav-btn', { hasText: 'Friends' });
const chatSend = async (p, text, scope = '.lobby-chat') => { await p.bringToFront(); await p.locator(`${scope} .chat-input input`).fill(text); await p.locator(`${scope} .chat-input button`).click(); };
const lastMsgs = async (p, scope = '.lobby-chat') => p.locator(`${scope} .chat-list .msg .text`).allTextContents();


const footNext = (p) => p.locator('.runner-foot .btn.primary');
async function skipDialogue(p) {
  await p.bringToFront();
  // advance every line until the step lets the student move on
  for (let i = 0; i < 30; i++) {
    if (await footNext(p).isEnabled().catch(() => false)) return;
    const skip = p.getByRole('button', { name: 'Skip animation' });
    if (await skip.isVisible().catch(() => false)) await skip.click().catch(() => undefined);
    const nx = p.locator('.dialogue .row .btn', { hasText: 'Next' });
    if (await nx.isVisible().catch(() => false)) await nx.click().catch(() => undefined);
    await p.waitForTimeout(150);
  }
}
async function travelIfNeeded(p) {
  await p.bringToFront();
  await p.waitForTimeout(300);
  if (await p.locator('.runner.travel').isVisible().catch(() => false)) { await p.getByRole('button', { name: 'Take a taxi' }).click(); await p.locator('.runner:not(.travel)').waitFor(); }
}
async function next(p) { await travelIfNeeded(p); await footNext(p).click(); await p.waitForTimeout(250); await travelIfNeeded(p); }
async function answerMC(p, id) {
  await p.bringToFront();
  await p.locator('.choices .choice', { has: p.locator('.cid', { hasText: new RegExp(`^${id}$`) }) }).first().click();
  await p.getByRole('button', { name: 'Submit' }).click();
  await p.locator('.feedback').waitFor();
}
async function answerSPR(p, v) { await p.bringToFront(); await p.locator('.spr input').fill(v); await p.getByRole('button', { name: 'Submit' }).click(); await p.locator('.feedback').waitFor(); }
// Two software-rendered 3D cities in one test machine are slow; the mission part runs on the light map.
async function setLite(s, on) {
  const p = s.page;
  await p.bringToFront();
  await p.locator('.hud-nav .nav-btn', { hasText: 'Progress' }).click();
  await p.getByRole('tab', { name: 'Settings' }).click();
  await p.getByLabel('Light map mode (no 3D)').selectOption(on ? 'on' : 'off');
  await p.keyboard.press('Escape');
  await p.waitForTimeout(400);
}
const stepId = async (s) => { const st = await s.state(); const run = st.runs[st.activeRunId]; return run?.steps[run.stepIndex]?.id; };


// Staff (Owner) through the API: setup, feature switches, answer keys, report queue.
let ownerCookie = '';
async function owner(path, body, method) {
  const r = await fetch(`${BASE}${path}`, { method: method ?? (body ? 'POST' : 'GET'), headers: { 'content-type': 'application/json', 'x-ilm': '1', cookie: ownerCookie }, body: body ? JSON.stringify(body) : undefined });
  const sc = r.headers.get('set-cookie'); if (sc) ownerCookie = sc.split(';')[0];
  return { status: r.status, json: await r.json().catch(() => null) };
}
async function setupOwner() {
  await owner('/api/auth/signup', { username: 'owner1', password: 'Owner-pass-2026', displayName: 'Owner' });
  await owner('/api/admin/setup', { code: 'mp-e2e-setup-1234', username: 'owner1', password: 'Owner-pass-2026' });
}
async function keyOf(qid) { const r = await owner(`/api/admin/questions/${encodeURIComponent(qid)}`); const a = r.json.draft.answer; return a.kind === 'choice' ? a.correct : a.accepted[0]; }
const mpOf = (p) => p.evaluate(() => { const m = globalThis.__ilmMp; return { you: m.you, arena: m.arena, group: m.group && { id: m.group.id, members: m.group.members.map((x) => x.id) } }; });
const posOf = async (p) => (await p.locator('.world-view').getAttribute('data-pos')).split(',').map(Number);

let A, B, C, D;
try {
  // ---------------------------------------------------------------- 1. group, chat, join by code
  A = await student('Aziza');
  B = await student('Bekzod');
  await enterCity(A);
  await friendsBtn(A.page).click();
  await A.page.getByRole('button', { name: 'Create my character' }).click();
  await makeCharacter(A, { preset: 'Madina', hair: 'Ponytail', accessory: 'Headphones' });
  await A.page.getByRole('button', { name: 'Create a private group' }).click();
  await A.page.locator('.invite .code').waitFor();
  const code = (await A.page.locator('.invite .code').textContent()).trim();
  check('1 · Student A creates a private group with a short invite code', /^[A-Z0-9]{6}$/.test(code), code);
  check('1 · the lobby shows the host, a copyable invite link and a chat', (await A.page.locator('.members li').count()) === 1 && (await A.page.getByRole('button', { name: 'Copy invite link' }).isVisible()) && (await A.page.locator('.lobby-chat .chat-input input').isVisible()));
  await chatSend(A.page, 'Salom! Kim tayyor? Привет 👋');
  await A.page.locator('.lobby-chat .msg.mine').waitFor();
  // B follows the invite link
  await enterCity(B, `${BASE}/?join=${code}`);
  await B.page.locator('.sheet', { hasText: 'Play with friends' }).waitFor();
  await B.page.getByRole('button', { name: 'Create my character' }).click();
  await makeCharacter(B, { preset: 'Sanjar', hair: 'Curls', accessory: 'Glasses', username: true });
  await B.page.locator('.lobby').waitFor({ timeout: 15000 });
  await B.page.locator('.lobby-chat .msg', { hasText: 'Salom! Kim tayyor?' }).waitFor();
  check('1 · Student B joins by the invite link and sees the lobby conversation (Uzbek, Russian, emoji)', (await lastMsgs(B.page)).some((t) => t.includes('Salom! Kim tayyor? Привет 👋')));
  await chatSend(B.page, 'Men shu yerdaman! Здравствуй');
  await A.page.locator('.lobby-chat .msg', { hasText: 'Men shu yerdaman!' }).waitFor();
  check('1 · A receives B’s reply live', true);
  check('1 · B’s name tag uses the chosen username; A’s uses the display name', (await A.page.locator('.members li', { hasText: '@bekzod' }).count()) === 1 && (await B.page.locator('.members li', { hasText: 'Aziza' }).count()) === 1);
  await A.page.screenshot({ path: `${shots}/mp-01-lobby-A.png` });
  // Both close the lobby and see each other in Tashkent
  await A.page.keyboard.press('Escape');
  await B.page.keyboard.press('Escape');
  await A.page.locator('.nameplate[data-mate]').waitFor({ state: 'attached', timeout: 15000 });
  await B.page.locator('.nameplate[data-mate]').waitFor({ state: 'attached', timeout: 15000 });
  check('1 · each sees the other’s customised avatar with a name tag in the city', (await A.page.locator('.nameplate').textContent()) === '@bekzod' && (await B.page.locator('.nameplate').textContent()) === 'Aziza');
  await A.page.waitForTimeout(1200);
  await A.page.screenshot({ path: `${shots}/mp-02-city-A.png` });

  // ---------------------------------------------------------------- 2. metro mission together: split roles + solve together
  await setLite(A, true); await setLite(B, true);
  await friendsBtn(A.page).click();
  await A.page.locator('.pick-row', { hasText: 'Metro Fare Showdown' }).click();
  await friendsBtn(B.page).click();
  await B.page.getByRole('button', { name: 'I’m ready to play' }).click();
  await A.page.locator('.members li', { hasText: '@bekzod' }).filter({ hasText: 'ready' }).filter({ hasNotText: 'not ready' }).waitFor();
  check('2 · the lobby shows each member as ready and eligible', (await A.page.locator('.members .fine.ok').count()) === 2);
  await A.page.getByRole('button', { name: 'Start team mission' }).click();
  await A.page.locator('.runner').waitFor({ timeout: 20000 });
  await B.page.locator('.runner').waitFor({ timeout: 20000 });
  let sa = await A.state(), sb = await B.state();
  const runA = sa.runs[sa.activeRunId], runB = sb.runs[sb.activeRunId];
  check('2 · both students get the same team mission with complementary roles', runA.coop?.session === runB.coop?.session && runA.coop.role === 'modeller' && runB.coop.role === 'checker', `${runA.coop?.role} / ${runB.coop?.role}`);
  // A: intro → role → fare model
  await travelIfNeeded(A.page); await skipDialogue(A.page); await next(A.page);
  check('2 · each student sees their own role card', /Fare modeller/.test(await A.page.locator('.role-card').textContent()));
  await next(A.page);
  await answerMC(A.page, 'B'); await next(A.page);
  await answerSPR(A.page, '30'); await next(A.page);
  await A.page.locator('.fare input[type=range]').fill('45'); await A.page.getByRole('button', { name: 'Plan B' }).click(); await next(A.page);
  await A.page.getByRole('button', { name: /find the risky step/ }).click();
  await A.page.locator('.step-pick').nth(2).click();
  await A.page.getByRole('button', { name: 'Repair it' }).click();
  await A.page.locator('.repair .choice').first().click();
  await next(A.page);
  await A.page.locator('.role-card', { hasText: 'Meeting point' }).waitFor();
  check('2 · the modeller waits at the meeting point until the fact check is done', await footNext(A.page).isDisabled() && /Waiting for @bekzod/.test(await A.page.locator('.role-card').textContent()));
  await chatSend(A.page, 'Break-even is 30 passengers', '.chat-dock').catch(async () => { await A.page.locator('.chat-fab').click(); await chatSend(A.page, 'Break-even is 30 passengers', '.chat-dock'); });
  // B: intro → role → newsroom checks
  await travelIfNeeded(B.page); await skipDialogue(B.page); await next(B.page);
  check('2 · the fact checker gets the other role', /Fact checker/.test(await B.page.locator('.role-card').textContent()));
  await next(B.page);
  await skipDialogue(B.page); await next(B.page);
  await answerMC(B.page, 'C'); await next(B.page);
  await answerMC(B.page, 'B'); await next(B.page);
  for (let i = 0; i < 2; i++) { await B.page.locator('.vocab-card .choice:not([disabled])').first().click(); await B.page.locator('.vocab-reveal').waitFor(); if (i === 0) await B.page.getByRole('button', { name: 'Next word' }).click(); }
  await next(B.page);
  await B.page.locator('.role-card', { hasText: 'Meeting point' }).waitFor();
  await B.page.locator('.ok-note', { hasText: 'All results are in' }).waitFor({ timeout: 15000 });
  await A.page.locator('.ok-note', { hasText: 'All results are in' }).waitFor({ timeout: 15000 });
  check('2 · both results together open the next stop', true);
  await next(A.page); await next(B.page);
  // Solve together: private answers first. A keeps a draft while chatting.
  await A.page.locator('.choices .choice', { has: A.page.locator('.cid', { hasText: /^B$/ }) }).first().click();
  const before = await stepId(A);
  if (!(await A.page.locator('.chat-dock').isVisible().catch(() => false))) await A.page.locator('.chat-fab').click();
  await chatSend(A.page, 'I think B — the pass only helps above 30', '.chat-dock');
  await A.page.locator('.chat-dock .icon-btn[aria-label="Close chat"]').click();
  const draftKept = await A.page.locator('.choices .choice[aria-checked="true"] .cid').textContent();
  check('2 · opening and closing chat keeps the draft answer and the mission step', draftKept === 'B' && (await stepId(A)) === before);
  await A.page.getByRole('button', { name: 'Lock in my answer' }).click();
  await A.page.locator('.team-panel', { hasText: 'locked in' }).waitFor();
  check('2 · a locked-in answer stays private while the team is still answering', /Waiting for: @bekzod/.test(await A.page.locator('.team-panel').textContent()) && !(await B.page.locator('.team-reveal').isVisible().catch(() => false)));
  await B.page.locator('.choices .choice', { has: B.page.locator('.cid', { hasText: /^A$/ }) }).first().click();
  await B.page.getByRole('button', { name: 'Lock in my answer' }).click();
  await A.page.locator('.team-reveal').waitFor();
  await B.page.locator('.team-reveal').waitFor();
  check('2 · once everyone has answered, the team sees each first answer', /Aziza.*B/.test(await B.page.locator('.team-reveal').textContent()) && /@bekzod.*A/.test(await A.page.locator('.team-reveal').textContent()));
  await A.page.locator('.vote-row .choice', { hasText: 'B' }).click();
  await B.page.locator('.vote-row .choice', { hasText: 'B' }).click();
  await A.page.locator('.feedback').waitFor({ timeout: 15000 });
  await B.page.locator('.feedback').waitFor({ timeout: 15000 });
  check('2 · after the team agrees, each student sees the key and their own result', /practice/.test(await B.page.locator('.team-reveal').textContent()) && /counted/.test(await A.page.locator('.team-reveal').textContent()));
  await A.page.screenshot({ path: `${shots}/mp-03-together-A.png` });
  // ---------------------------------------------------------------- 3. B drops out and comes back mid-mission
  sb = await B.state();
  const creditsB1 = Object.keys(sb.credits).sort().join();
  await B.page.reload();
  await B.page.locator('.runner').waitFor({ timeout: 30000 });
  await B.page.locator('.team-strip').waitFor();
  check('3 · after a reconnect B is back in the same group, mission step and chat', (await stepId(B)) === 'q-tk-r-01' && (await B.page.locator('.team-reveal').isVisible()) && Object.keys((await B.state()).credits).sort().join() === creditsB1);
  // finish: review + unlock
  await next(A.page); await next(A.page);
  await next(B.page);
  await B.page.getByRole('button', { name: 'I’ve reviewed this' }).click();
  await next(B.page);
  await A.page.locator('.unlock').waitFor(); await A.page.getByRole('button', { name: 'Finish mission' }).click();
  await B.page.locator('.unlock').waitFor(); await B.page.getByRole('button', { name: 'Finish mission' }).click();
  await A.page.locator('.summary').waitFor(); await B.page.locator('.summary').waitFor();
  sa = await A.state(); sb = await B.state();
  const credA = Object.keys(sa.credits).sort(), credB = Object.keys(sb.credits).sort();
  check('2 · one shared outcome: the metro route is unlocked for both', sa.unlocks.includes('tashkent-metro') && sb.unlocks.includes('tashkent-metro'));
  check('2 · credit is separate: A has only A’s correct answers', credA.join() === ['tk-m-01', 'tk-m-02', 'tk-r-01'].sort().join(), credA.join());
  check('2 · credit is separate: B has B’s answers, and the team’s fix of B’s miss is practice', credB.join() === ['tk-m-03', 'tk-r-02'].sort().join() && Object.values(sb.attempts).some((x) => x.qid === 'tk-r-01' && x.correct && x.mode === 'practice'), credB.join());
  const coinsA = (await A.api('/api/mp/ledger')).json, coinsB = (await B.api('/api/mp/ledger')).json;
  check('2 · each student earns their own Ilm Coins, with a breakdown on the results screen', coinsA.coins > 0 && coinsB.coins > 0 && (await A.page.locator('.coin-award').isVisible()), `${coinsA.coins} / ${coinsB.coins}`);
  await A.page.screenshot({ path: `${shots}/mp-04-results-A.png` });
  // repeat the results screen: no second reward
  const again = await A.api('/api/journey/action', { action: { type: 'completeMission', runId: sa.activeRunId ?? Object.values(sa.runs).find((r) => r.coop)?.id } });
  const coinsA2 = (await A.api('/api/mp/ledger')).json;
  check('3 · repeating the results never duplicates coins or credit', coinsA2.coins === coinsA.coins && coinsA2.entries.filter((e) => e.kind === 'reward.coop').length === 1 && Object.keys((await A.state()).credits).length === credA.length, JSON.stringify(again.json?.result?.complete?.coins?.repeated));
  await A.page.getByRole('button', { name: 'Back to the city' }).click();
  await B.page.getByRole('button', { name: 'Back to the city' }).click();

  // ---------------------------------------------------------------- staff switch on the optional activities (they start off)
  await setupOwner();
  const cfg = (await owner('/api/admin/mp')).json.config;
  check('7 · optional activities start switched off; team missions and chat start on', cfg.features.coop && cfg.features.chat && !cfg.features.rentals && !cfg.features.arena && !cfg.features.police);
  check('7 · switched-off features are refused by the server', (await A.api('/api/mp/shop/rent', { carId: 'sedan', requestId: 'req-test-0001', city: 'tashkent' })).status === 403);
  const on = await owner('/api/admin/mp/config', { config: { ...cfg, features: { ...cfg.features, rentals: true, police: true, arena: true } } });
  check('7 · the Owner switches on cars, police and the arena', on.status === 200 && on.json.config.features.arena, JSON.stringify(on.json).slice(0, 120));
  await setLite(A, false); await setLite(B, false);
  // ---------------------------------------------------------------- 4. A rents a car with earned coins; B rides along
  const coinsA0 = (await A.api('/api/mp/ledger')).json.coins, coinsB0 = (await B.api('/api/mp/ledger')).json.coins;
  await A.page.bringToFront();
  await A.page.locator('.hud-nav .nav-btn', { hasText: 'Shop' }).click();
  await A.page.locator('.shop-item', { hasText: 'Rental sedan' }).getByRole('button').click();
  check('4 · the rental shows price, seats and duration before confirming', /15 Ilm Coins/.test(await A.page.locator('.confirm-dlg').textContent()) && /4 seats for 10 minutes/.test(await A.page.locator('.confirm-dlg').textContent()));
  await A.page.locator('.confirm-dlg').getByRole('button', { name: 'Rent it' }).dblclick();
  await A.page.locator('.car-panel').waitFor({ timeout: 15000 });
  await B.page.bringToFront();
  await friendsBtn(B.page).click();
  await B.page.getByRole('button', { name: 'Ride along' }).click();
  await B.page.locator('.car-panel').waitFor({ timeout: 15000 });
  check('4 · B rides as a passenger; only the driver steers', /Seat 2: You/.test(await B.page.locator('.car-panel').textContent()) && /Driver: Aziza/.test(await B.page.locator('.car-panel').textContent()));
  await A.page.bringToFront();
  // The car waits in a bay at the rental point; the test puts it on the open avenue (heading east) to drive.
  await A.page.evaluate(() => { const w = globalThis.__ilmWorld; w.placeCar(w.drive.id, 100, 5, Math.PI / 2); w.resetCamera(); });
  await A.page.waitForTimeout(1500);
  const pa0 = await posOf(A.page);
  // The software renderer runs at a few frames a second, so hold the throttle until the car has gone some way.
  await A.page.keyboard.down('w');
  for (let i = 0; i < 60; i++) { await A.page.waitForTimeout(500); const q = await posOf(A.page); if (Math.hypot(q[0] - pa0[0], q[1] - pa0[1]) > 12) break; }
  await A.page.keyboard.up('w');
  await A.page.waitForTimeout(1200);
  const pa1 = await posOf(A.page);
  await B.page.bringToFront(); await B.page.waitForTimeout(1500);
  const pb1 = await posOf(B.page);
  check('4 · the driver moves the car and the passenger travels with it', Math.hypot(pa1[0] - pa0[0], pa1[1] - pa0[1]) > 8 && Math.hypot(pb1[0] - pa1[0], pb1[1] - pa1[1]) < 4, `A ${pa0}→${pa1}, B ${pb1}`);
  const coinsA1 = (await A.api('/api/mp/ledger')).json, coinsB1 = (await B.api('/api/mp/ledger')).json;
  check('4 · only the renter is charged, once — even after a double-click', coinsA1.coins === coinsA0 - 15 && coinsA1.entries.filter((e) => e.kind === 'shop.rent').length === 1 && coinsB1.coins === coinsB0, `${coinsA0}→${coinsA1.coins}, B ${coinsB0}→${coinsB1.coins}`);
  await A.page.screenshot({ path: `${shots}/mp-05-car-A.png` });
  // A returns the car with B still aboard: everyone steps out at the same safe spot by the nearest landmark
  await A.page.locator('.car-panel').getByRole('button', { name: 'Return car' }).click();
  await A.page.locator('.car-panel').waitFor({ state: 'detached' });
  await B.page.bringToFront();
  await B.page.locator('.car-panel').waitFor({ state: 'detached', timeout: 10000 });
  await B.page.waitForTimeout(800);
  const pa2 = await posOf(A.page), pb2 = await posOf(B.page);
  check('4 · returning the car brings driver and passenger to the same safe spot', Math.hypot(pa2[0] - pb2[0], pa2[1] - pb2[1]) < 3, `${pa2} / ${pb2}`);
  // ---------------------------------------------------------------- 5. blaster tag: both opt in; C stays outside
  C = await student('Charos');
  const cBefore = await C.state();
  for (const s2 of [A, B]) {
    await s2.page.bringToFront();
    await s2.page.locator('.hud-nav .nav-btn', { hasText: 'Shop' }).click();
    await s2.page.locator('.shop-item', { hasText: 'Splash blaster' }).getByRole('button').click();
    await s2.page.locator('.confirm-dlg').getByRole('button', { name: 'Buy it' }).click();
    await s2.page.getByRole('button', { name: 'Go to the blaster arena' }).click();
    await s2.page.locator('.arena-board').waitFor({ timeout: 20000 });
  }
  await A.page.locator('.arena-board', { hasText: 'left' }).waitFor({ timeout: 15000 });
  check('5 · both students explicitly join the arena and a round starts', (await A.page.locator('.arena-board li').count()) === 2);
  // Students aim by turning; the test stands them in a clear lane facing each other and presses F (fire).
  const put = (s2, x, z, aim) => s2.page.evaluate(([x2, z2, a]) => { const w = globalThis.__ilmWorld; w.teleportTo(x2, z2, a); w.cam.yaw = a - Math.PI; w.cam.lastLook = 1e12; }, [x, z, aim]);
  const aimReady = (s2) => s2.page.waitForFunction(() => !!globalThis.__ilmWorld?.aimMode, null, { timeout: 30000 });
  await aimReady(A); await aimReady(B);
  await put(B, -12, -6, -Math.PI / 2); await B.page.bringToFront(); await B.page.waitForTimeout(900);
  await put(A, -28, -6, Math.PI / 2); await A.page.bringToFront(); await A.page.waitForTimeout(900);
  await A.page.keyboard.press('f');
  await A.page.locator('.arena-board li.me b', { hasText: '1' }).waitFor({ timeout: 10000 });
  check('5 · A tags B with a visible coloured shot; the scoreboard updates', true);
  await B.page.bringToFront(); await B.page.waitForTimeout(3500); // B respawns
  await put(A, -28, -6, Math.PI / 2); await A.page.bringToFront(); await A.page.waitForTimeout(900);
  await put(B, -12, -6, -Math.PI / 2); await B.page.bringToFront(); await B.page.waitForTimeout(900);
  await B.page.keyboard.press('f');
  await B.page.locator('.arena-board li.me b', { hasText: '1' }).waitFor({ timeout: 10000 });
  check('5 · B tags A back after respawning', true);
  await A.page.screenshot({ path: `${shots}/mp-06-arena-A.png` });
  const cAfter = await C.state();
  check('5 · a student outside the arena is unaffected', JSON.stringify(cAfter.credits) === JSON.stringify(cBefore.credits) && (await C.api('/api/mp/shop')).json.owned.length === 0);
  const sbArena = await B.state();
  check('5 · arena results never touch SAT credit', Object.keys(sbArena.credits).sort().join() === ['tk-m-03', 'tk-r-02'].sort().join());
  await B.page.getByRole('button', { name: 'Leave the arena' }).click();
  await B.page.locator('.arena-board').waitFor({ state: 'detached' });
  check('5 · leaving returns the student to the city at once', await B.page.locator('.hud-bottom').isVisible());
  await A.page.bringToFront(); await A.page.getByRole('button', { name: 'Leave the arena' }).click();
  // ---------------------------------------------------------------- 6. report, removal, outsiders
  await setLite(A, true); await setLite(B, true);
  const gid = (await mpOf(A.page)).group.id;
  const msgs = (await B.api(`/api/mp/groups/${gid}/messages`)).json.messages;
  const target = msgs.find((m) => m.text.startsWith('Break-even'));
  const rep = await B.page.evaluate(async (id) => globalThis.__ilmMp.request({ t: 'report', messageId: id, reason: 'unkind' }), target.id);
  const queue = (await owner('/api/admin/mp')).json.reports;
  check('6 · a chat report reaches staff with the reported message and the messages around it', rep.ok && queue.length === 1 && queue[0].context.message.text.startsWith('Break-even') && queue[0].context.around.length >= 3);
  // the Owner works the Multiplayer section of /admin
  const octx = await browser.newContext({ viewport: { width: 1360, height: 900 } });
  const [cname, ...cval] = ownerCookie.split('=');
  await octx.addCookies([{ name: cname, value: cval.join('='), url: BASE }]);
  const op = await octx.newPage();
  op.on('pageerror', (e) => errors.push(`owner: ${e}`));
  await op.goto(`${BASE}/admin#/multiplayer`);
  await op.getByRole('heading', { name: 'Multiplayer', level: 1 }).waitFor({ timeout: 30000 });
  await op.locator('.feature-list').waitFor({ timeout: 30000 });
  check('admin · the Multiplayer section shows all six feature switches, the open report and its context', (await op.locator('.feature-list input[type=checkbox]').count()) === 6 && (await op.locator('.chat-report').count()) === 1 && /Break-even/.test(await op.locator('.chat-report .ctx li.hl').textContent()));
  await op.screenshot({ path: `${shots}/mp-08-admin.png`, fullPage: true });
  await op.locator('.feature-list li', { hasText: 'Traffic police' }).locator('input').uncheck();
  await op.getByLabel('Chat messages a student may send per minute').fill('10');
  await op.getByRole('button', { name: 'Save multiplayer settings' }).click();
  await op.getByText('Multiplayer settings saved').waitFor();
  const cfg2 = (await owner('/api/admin/mp')).json.config;
  check('admin · the Owner switches traffic police off and changes the chat limit from the page', !cfg2.features.police && cfg2.chatPerMinute === 10 && cfg2.features.rentals);
  await op.locator('.chat-report').getByLabel('Note (kept in the audit history)').fill('Checked with both students');
  await op.locator('.chat-report').getByRole('button', { name: 'Hide the message' }).click();
  await op.getByText('No open chat reports.').waitFor();
  const afterHide = (await B.api(`/api/mp/groups/${gid}/messages`)).json.messages;
  const audit = (await owner(`/api/admin/audit?q=mp.`)).json;
  check('admin · hiding a reported message removes it for the group, and the action is audited', !afterHide.some((m) => m.id === target.id) && JSON.stringify(audit).includes('Checked with both students'));
  await op.getByLabel('Find a student').fill('aziza');
  await op.getByRole('button', { name: 'Search' }).click();
  await op.getByRole('button', { name: /Aziza \(@aziza\)/ }).click();
  await op.getByLabel('Correction (+ or −)').fill('5');
  await op.getByLabel('Reason (required, audited)').fill('Class quiz prize');
  await op.getByRole('button', { name: 'Apply correction' }).click();
  await op.getByText(/Balance is now/).waitFor();
  const aLed = (await A.api('/api/mp/ledger')).json;
  check('admin · a staff balance correction shows in the student’s history with its reason', aLed.entries[0].kind === 'correction' && aLed.entries[0].delta === 5);
  await octx.close();
  check('6 · an unrelated student can’t read the group chat or join with a wrong code', (await C.api(`/api/mp/groups/${gid}/messages`)).status === 403 && (await C.api('/api/mp/join', { code: 'XXXXXX' })).status === 404);
  // C opens its own live connection (signed in as C) and tries to post and to read the group's messages
  const cSend = await C.page.evaluate((groupId) => new Promise((resolve) => {
    const ws = new WebSocket(`${location.origin.replace('http', 'ws')}/api/mp/ws`);
    const seen = [];
    ws.onmessage = (e) => { const m = JSON.parse(e.data); seen.push(m.t); if (m.t === 'welcome') ws.send(JSON.stringify({ t: 'chat', text: 'let me in', groupId, rid: 'c1' })); if (m.t === 'ack' && m.rid === 'c1') { ws.close(); resolve({ ok: !m.error, error: m.error, sawHistory: seen.includes('history') || seen.includes('chat') }); } };
    ws.onerror = () => resolve({ ok: false, error: 'socket error' });
    setTimeout(() => resolve({ ok: false, error: 'timeout', seen }), 8000);
  }), gid);
  const aMsgs = (await A.api(`/api/mp/groups/${gid}/messages`)).json.messages;
  check('6 · and can’t post into it or receive its messages over a live connection', !cSend.ok && !cSend.sawHistory && !aMsgs.some((m) => m.text === 'let me in'), JSON.stringify(cSend));
  await A.page.bringToFront();
  await friendsBtn(A.page).click();
  await A.page.locator('.members li', { hasText: '@bekzod' }).getByRole('button', { name: 'Remove' }).click();
  await A.page.locator('.sheet[aria-label="Remove member"]').getByRole('button', { name: 'Remove' }).click();
  await B.page.bringToFront();
  await B.page.locator('.chat-fab').waitFor({ state: 'detached', timeout: 10000 });
  const bHist = await B.api(`/api/mp/groups/${gid}/messages`);
  const bSend = await B.page.evaluate(async () => globalThis.__ilmMp.request({ t: 'chat', text: 'still here?' }));
  check('6 · a removed student loses the live chat and its history at once', bHist.status === 403 && !bSend.ok && (await mpOf(B.page)).group === null, `${bHist.status} ${bSend.error}`);
  await A.page.keyboard.press('Escape');
  // ---------------------------------------------------------------- 7. the core flow on a phone
  D = await student('Dilnoza', { width: 390, height: 844 }, { touch: true });
  const code2 = (await A.page.evaluate(() => globalThis.__ilmMp.group.code));
  await enterCity(D, `${BASE}/?join=${code2}`);
  await D.page.getByRole('button', { name: 'Create my character' }).click();
  await makeCharacter(D, { preset: 'Ruxshona', hair: 'Bun', accessory: 'Backpack' });
  await D.page.locator('.lobby').waitFor({ timeout: 15000 });
  await chatSend(D.page, 'Telefondan salom!');
  await A.page.bringToFront();
  await A.page.locator('.chat-fab .badge-dot').waitFor({ timeout: 10000 });
  check('7 · phone: joins by link, chats from the lobby; the desktop friend gets an unread badge', true);
  await D.page.bringToFront(); await D.page.keyboard.press('Escape');
  await D.page.locator('.chat-fab.touch').click();
  await D.page.locator('.chat-dock.drawer').waitFor();
  await chatSend(D.page, 'Drawer works 📱', '.chat-dock');
  await D.page.locator('.chat-dock .icon-btn[aria-label="Close chat"]').click();
  check('7 · phone: the chat opens as a drawer and closes again', await D.page.locator('.chat-fab.touch').isVisible());
  await A.page.bringToFront();
  await friendsBtn(A.page).click();
  await A.page.locator('.pick-row', { hasText: 'Math skill quest' }).click();
  await D.page.bringToFront(); await friendsBtn(D.page).click();
  await D.page.getByRole('button', { name: 'I’m ready to play' }).click();
  await A.page.bringToFront();
  await A.page.locator('.members li', { hasText: 'Dilnoza' }).filter({ hasText: 'ready' }).filter({ hasNotText: 'not ready' }).waitFor();
  await A.page.getByRole('button', { name: 'Start team mission' }).click();
  await D.page.locator('.runner').waitFor({ timeout: 20000 });
  await A.page.locator('.runner').waitFor({ timeout: 20000 });
  const sd = await D.state();
  const runD = sd.runs[sd.activeRunId];
  const first = runD.steps.find((x) => x.kind === 'question');
  const key = await keyOf(first.qid);
  await D.page.bringToFront();
  await travelIfNeeded(D.page);
  while ((await stepId(D)) !== first.id) await next(D.page);
  if (await D.page.locator('.spr input').isVisible().catch(() => false)) await D.page.locator('.spr input').fill(key); else await D.page.locator('.choices .choice', { has: D.page.locator('.cid', { hasText: new RegExp(`^${key}$`) }) }).first().click();
  await D.page.getByRole('button', { name: 'Lock in my answer' }).click();
  await D.page.locator('.team-panel', { hasText: 'locked in' }).waitFor();
  // phone drops out and comes back while waiting for A
  await D.page.reload();
  await D.page.locator('.runner').waitFor({ timeout: 30000 });
  await D.page.locator('.team-panel', { hasText: 'locked in' }).waitFor({ timeout: 15000 });
  check('7 · phone: after a reload the locked-in answer, the step and the team are all still there', (await stepId(D)) === first.id);
  await A.page.bringToFront();
  while ((await stepId(A)) !== first.id) await next(A.page);
  if (await A.page.locator('.spr input').isVisible().catch(() => false)) await A.page.locator('.spr input').fill(key); else await A.page.locator('.choices .choice', { has: A.page.locator('.cid', { hasText: new RegExp(`^${key}$`) }) }).first().click();
  await A.page.getByRole('button', { name: 'Lock in my answer' }).click();
  await A.page.locator('.team-reveal').waitFor();
  const voteA = A.page.locator('.vote-row .choice', { hasText: key });
  if (await voteA.count()) await voteA.click(); else { await A.page.locator('.vote-row input').fill(key); await A.page.locator('.vote-row').getByRole('button', { name: 'Vote' }).click(); }
  await D.page.bringToFront();
  const voteD = D.page.locator('.vote-row .choice', { hasText: key });
  if (await voteD.count()) await voteD.click(); else { await D.page.locator('.vote-row input').fill(key); await D.page.locator('.vote-row').getByRole('button', { name: 'Vote' }).click(); }
  await D.page.locator('.feedback').waitFor({ timeout: 15000 });
  const sd2 = await D.state();
  check('7 · phone: solved together — D is credited for D’s own correct answer, once', !!sd2.credits[first.qid] && Object.values(sd2.attempts).filter((x) => x.qid === first.qid).length === 1);
  await D.page.screenshot({ path: `${shots}/mp-07-phone.png` });
} catch (e) {
  check('unexpected error', false, String(e).slice(0, 800));
  for (const x of [A, B, C, D]) if (x) await x.page.screenshot({ path: `${shots}/mp-fail-${x.name}.png` }).catch(() => undefined);
} finally {
  await browser.close();
  server.kill();
  rmSync(dir, { recursive: true, force: true });
  const failed = results.filter((r) => !r.ok).length;
  check('no page errors', errors.length === 0, errors.slice(0, 4).join(' | '));
  check('the server logged no errors', !/Error|Exception|at \S+\.(ts|mjs):\d+/.test(serverLog.replace(/ExperimentalWarning[^\n]*/g, '')), (serverLog.match(/.*(Error|Exception).*/) ?? [''])[0].slice(0, 200));
  console.log(`\n${results.length - failed - (errors.length ? 1 : 0)}/${results.length} checks passed`);
  if (failed && serverLog) console.log(serverLog.split('\n').filter((l) => /Error|error/.test(l)).slice(0, 10).join('\n'));
  process.exit(failed || errors.length ? 1 : 0);
}
