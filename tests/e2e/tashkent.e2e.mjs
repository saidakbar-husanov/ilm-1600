// End-to-end: the full Tashkent loop in a real browser, desktop and phone.
// Run: node build.mjs && node tests/e2e/tashkent.e2e.mjs
import { chromium } from 'playwright';
import { serve } from './serve.mjs';

const BASE = 'http://localhost:4173/demo/';
const shots = process.env.SHOTS ?? '/tmp/e2e';
const results = [];
const check = (name, ok, detail = '') => { results.push({ name, ok, detail }); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ` — ${detail}` : ''}`); };

const server = await serve();
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });

async function readState(page) {
  return page.evaluate(() => JSON.parse(localStorage.getItem('ilm1600.v1') || 'null'));
}

async function skipDialogue(page) {
  // advance every line of a dialogue step
  for (let i = 0; i < 6; i++) {
    const skip = page.getByRole('button', { name: 'Skip animation' });
    if (await skip.isVisible().catch(() => false)) await skip.click();
    const next = page.locator('.dialogue .row .btn', { hasText: 'Next' });
    if (await next.isVisible().catch(() => false)) { await next.click(); continue; }
    break;
  }
}
const footNext = (page) => page.locator('.runner-foot .btn.primary');
async function answerMC(page, id, { dbl = false } = {}) {
  await page.locator('.choices .choice', { has: page.locator('.cid', { hasText: new RegExp(`^${id}$`) }) }).first().click();
  const submit = page.getByRole('button', { name: 'Submit' });
  if (dbl) await submit.dblclick(); else await submit.click();
  await page.locator('.feedback').waitFor();
}
async function answerSPR(page, v) {
  await page.locator('.spr input').fill(v);
  await page.getByRole('button', { name: 'Submit' }).click();
  await page.locator('.feedback').waitFor();
}

async function run(viewport, label) {
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: 1, hasTouch: label === 'phone', isMobile: label === 'phone' });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await page.goto(BASE);
  // Choose who to play as
  await page.locator('.chooser').waitFor({ timeout: 30000 });
  check(`${label}: character choice offers four students`, (await page.locator('.chooser .pick').count()) === 4);
  await page.locator('.chooser .pick', { hasText: label === 'phone' ? 'Sanjar' : 'Ruxshona' }).click();
  await page.screenshot({ path: `${shots}/${label}-00-chooser.png` });
  await page.getByRole('button', { name: /Play as/ }).click();
  await page.locator('.intro-card').waitFor({ timeout: 60000 });
  let s0 = await readState(page);
  check(`${label}: chosen character saved`, s0.settings.character === (label === 'phone' ? 'sanjar' : 'ruxshona'));
  await page.waitForTimeout(1500);
  await page.screenshot({ path: `${shots}/${label}-01-intro.png` });
  check(`${label}: first-time player sees mentor and one-click start`, await page.getByRole('button', { name: /Start: Metro Fare Showdown/ }).isVisible());

  // language mode: English–Russian
  await page.getByRole('button', { name: 'English – Русский' }).click();
  await page.getByRole('button', { name: /Start: Metro Fare Showdown/ }).click();
  await page.locator('.runner').waitFor();
  await skipDialogue(page);
  await footNext(page).click();

  // Q1 (tk-m-01) — double-click Submit must not double-reward
  await answerMC(page, 'B', { dbl: true });
  let s = await readState(page);
  const q1Attempts = Object.values(s.attempts).filter((a) => a.qid === 'tk-m-01').length;
  check(`${label}: double-clicking Submit records one attempt`, q1Attempts === 1, `attempts=${q1Attempts}, xp=${s.xp}`);
  check(`${label}: first correct answer earns base XP`, s.xp === 10);
  check(`${label}: Russian key idea shown after submission`, (await page.locator('.bilingual p').textContent()).includes('Сбор'));
  await page.screenshot({ path: `${shots}/${label}-02-feedback.png` });
  await footNext(page).click();

  // Q2 (tk-m-02) SPR — equivalent form "60/2"
  await answerSPR(page, '60/2');
  s = await readState(page);
  check(`${label}: equivalent numeric answer accepted; streak multiplier applied`, s.xp === 10 + 23 && s.streak === 2, `xp=${s.xp} streak=${s.streak}`);
  await footNext(page).click();

  // Fare slider
  await page.locator('.fare input[type=range]').fill('45');
  await page.getByRole('button', { name: 'Plan B' }).click();
  await page.screenshot({ path: `${shots}/${label}-03-slider.png` });
  await footNext(page).click();

  // Catch the mentor's mistake
  await page.getByRole('button', { name: /find the risky step/ }).click();
  await page.locator('.step-pick').nth(2).click();
  await page.getByRole('button', { name: 'Repair it' }).click();
  await page.locator('.repair .choice').first().click();
  await page.screenshot({ path: `${shots}/${label}-04-mentor.png` });
  await footNext(page).click();

  // Q3 (tk-m-03): answer wrong on purpose → review needed, streak resets
  await answerMC(page, 'A');
  s = await readState(page);
  check(`${label}: a miss resets the streak and opens a review`, s.streak === 0 && Object.values(s.reviews).some((r) => r.skill === 'linear-inequalities'));
  await footNext(page).click();
  // The next scene is at the Herald, across the city: walk or take a taxi
  await page.locator('.runner.travel').waitFor();
  check(`${label}: next stop is across the city (walk or taxi)`, /Tashkent Herald/.test(await page.locator('.runner.travel h2').textContent()));
  await page.screenshot({ path: `${shots}/${label}-04b-travel.png` });
  if (label === 'phone') {
    await page.getByRole('button', { name: 'Take a taxi' }).click();
  } else {
    await page.getByRole('button', { name: 'Walk there' }).click();
    await page.locator('.objective').waitFor();
    check(`${label}: walking sets a waypoint on the map`, (await page.locator('.objective').textContent()).includes('Tashkent Herald'));
    await page.keyboard.down('w'); await page.waitForTimeout(1200); await page.keyboard.up('w');
    await page.screenshot({ path: `${shots}/${label}-04c-walking.png` });
    await page.locator('.taxi').click();
  }
  await page.locator('.dialogue').waitFor();

  // Refresh mid-mission → resume at the exact step
  s = await readState(page);
  const stepBefore = s.runs[s.activeRunId].stepIndex;
  await page.reload();
  await page.locator('.hud-bottom .btn.hero').waitFor({ timeout: 30000 });
  const heroText = await page.locator('.hud-bottom .btn.hero').textContent();
  check(`${label}: returning player sees “Continue journey”`, /Continue journey/.test(heroText), heroText.trim());
  await page.screenshot({ path: `${shots}/${label}-05-returning.png` });
  await page.locator('.hud-bottom .btn.hero').click();
  await page.locator('.runner').waitFor();
  s = await readState(page);
  check(`${label}: refresh resumes at the exact step`, s.runs[s.activeRunId].stepIndex === stepBefore && (await page.locator('.dialogue').isVisible()), `step ${stepBefore}`);
  await skipDialogue(page);
  await footNext(page).click();

  // Newsroom + transition
  await answerMC(page, 'B');
  await page.screenshot({ path: `${shots}/${label}-06-newsroom.png` });
  await footNext(page).click();
  await answerMC(page, 'B');
  await footNext(page).click();

  // Vocabulary encounter (2 words)
  for (let i = 0; i < 2; i++) {
    await page.locator('.vocab-card .choice').first().click();
    await page.locator('.vocab-reveal').waitFor();
    const nw = page.getByRole('button', { name: 'Next word' });
    if (await nw.isVisible().catch(() => false)) await nw.click();
  }
  await footNext(page).click();

  // Review mistakes, then finish
  const finishBlocked = await footNext(page).isDisabled();
  check(`${label}: cannot finish before reviewing mistakes`, finishBlocked);
  await page.getByRole('button', { name: 'I’ve reviewed this' }).click();
  await footNext(page).click();
  await page.locator('.unlock').waitFor();
  await page.screenshot({ path: `${shots}/${label}-07-unlock.png` });
  await page.getByRole('button', { name: 'Finish mission' }).click();
  await page.locator('.summary').waitFor();
  s = await readState(page);
  const day = new Intl.DateTimeFormat('en-CA', { timeZone: s.timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
  check(`${label}: mission counts one active day in the saved time zone`, s.activeDays.length === 1 && s.activeDays[0] === day, s.activeDays.join());
  check(`${label}: metro route unlocked`, s.unlocks.includes('tashkent-metro'));
  check(`${label}: 4 distinct correct answers credited`, Object.keys(s.credits).length === 4);
  await page.screenshot({ path: `${shots}/${label}-08-summary.png` });
  await page.getByRole('button', { name: 'Back to the city' }).click();
  await page.waitForTimeout(2500);
  await page.screenshot({ path: `${shots}/${label}-09-city-after.png` });
  // no horizontal overflow on the main screen
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
  check(`${label}: no horizontal overflow`, !overflow);
  check(`${label}: no console errors`, errors.length === 0, errors.slice(0, 3).join(' | '));
  await ctx.close();
}

try {
  await run({ width: 1366, height: 860 }, 'desktop');
  await run({ width: 390, height: 844 }, 'phone');
} catch (e) {
  check('unexpected error', false, String(e).slice(0, 400));
} finally {
  await browser.close();
  server.close();
  const failed = results.filter((r) => !r.ok).length;
  console.log(`\n${results.length - failed}/${results.length} checks passed`);
  process.exit(failed ? 1 : 0);
}
