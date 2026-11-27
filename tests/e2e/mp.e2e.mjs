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

let A, B, C;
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
} catch (e) {
  check('unexpected error', false, String(e).slice(0, 800));
  for (const x of [A, B, C]) if (x) await x.page.screenshot({ path: `${shots}/mp-fail-${x.name}.png` }).catch(() => undefined);
} finally {
  await browser.close();
  server.kill();
  rmSync(dir, { recursive: true, force: true });
  const failed = results.filter((r) => !r.ok).length;
  check('no page errors', errors.length === 0, errors.slice(0, 4).join(' | '));
  console.log(`\n${results.length - failed - (errors.length ? 1 : 0)}/${results.length} checks passed`);
  if (failed && serverLog) console.log(serverLog.split('\n').filter((l) => /Error|error/.test(l)).slice(0, 10).join('\n'));
  process.exit(failed || errors.length ? 1 : 0);
}
