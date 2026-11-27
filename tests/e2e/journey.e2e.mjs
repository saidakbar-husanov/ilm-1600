// End-to-end: city chapters, gameplay presentations, explainers, final-trial gates,
// language modes and light map mode. Uses the isolated developer preview (#dev).
// Run: node build.mjs && node --import tsx tests/e2e/journey.e2e.mjs
import { chromium } from 'playwright';
import { serve } from './serve.mjs';
import { buildBank } from '../../src/content/bank.ts';

const bank = buildBank();
const key = (qid) => { const q = bank.get(qid); return q.answer.kind === 'choice' ? q.answer.correct : q.answer.accepted[0]; };
const BASE = 'http://localhost:4173/demo/';
const shots = process.env.SHOTS ?? '/tmp/e2e';
const results = [];
const check = (name, ok, detail = '') => { results.push({ name, ok, detail }); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ` — ${detail}` : ''}`); };

const server = await serve();
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const errors = [];

async function newPage(viewport = { width: 1366, height: 860 }) {
  const ctx = await browser.newContext({ viewport });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => { if (m.type() === 'error' && !/favicon|fonts\.g/.test(m.text())) errors.push(m.text()); });
  return { ctx, page };
}
const footNext = (page) => page.locator('.runner-foot .btn.primary');
/** Steps set elsewhere in the city: take the taxi (walking is covered in tashkent.e2e). */
async function travel(page) {
  const taxi = page.locator('.runner.travel').getByRole('button', { name: 'Take a taxi' });
  if (await taxi.isVisible().catch(() => false)) { await taxi.click(); await page.waitForTimeout(300); }
}
/** Hero button: starts the next mission, or sets a waypoint first when it is far away. */
async function hero(page) {
  await page.locator('.hud-bottom .btn.hero').click();
  await page.locator('.runner, .taxi').first().waitFor();
  if (await page.locator('.taxi').isVisible().catch(() => false)) await page.locator('.taxi').click();
  await page.locator('.runner').waitFor();
  await travel(page);
}
async function skipDialogue(page) {
  await travel(page);
  for (let i = 0; i < 6; i++) {
    const skip = page.getByRole('button', { name: 'Skip animation' });
    if (await skip.isVisible().catch(() => false)) await skip.click();
    const next = page.locator('.dialogue .row .btn', { hasText: 'Next' });
    if (await next.isVisible().catch(() => false)) { await next.click(); continue; }
    break;
  }
}
const norm = (t) => (t ?? '').replace(/\[\[|\]\]/g, '').replace(/\s+/g, '');
async function trialQuestion(page, section) {
  const stem = await page.locator('.runner.trial .stem').textContent();
  const pl = page.locator('.runner.trial .passage-text');
  const passage = (await pl.count()) ? await pl.first().textContent() : '';
  return bank.all.find((x) => x.pool === 'trial' && x.section === section && norm(x.stem) === norm(stem) && norm(x.passage) === norm(passage));
}
async function answer(page, qid, response) {
  await travel(page);
  const q = bank.get(qid);
  if (q.type === 'spr') await page.locator('.spr input').fill(response);
  else await page.locator('.qstep .choices .choice', { has: page.locator('.cid', { hasText: new RegExp(`^${response}$`) }) }).first().click();
  await page.getByRole('button', { name: 'Submit' }).click();
  await page.locator('.feedback').waitFor();
}
async function preset(page, id) {
  await page.locator('.dev-panel select').first().selectOption(id);
  await page.waitForTimeout(400);
  await page.locator('.loading').waitFor({ state: 'detached', timeout: 60000 }).catch(() => {});
  await page.waitForTimeout(1200);
}
async function hud(page) {
  const t = async (c) => Number((await page.locator(`.hud-levels .lv.${c} b`).textContent()).replace(/,/g, ''));
  return { math: await t('math'), rw: await t('rw'), total: await t('total') };
}
async function pickWords(page, phrase) {
  // select every token of `phrase` inside the pickable passage
  const words = phrase.split(/\s+/);
  const toks = page.locator('.passage-text.pick .tok');
  const n = await toks.count();
  const texts = await toks.allTextContents();
  for (let i = 0; i <= n - words.length; i++) {
    const bare = (x) => (x ?? '').replace(/[^\w]/g, '');
    if (words.every((w, j) => bare(texts[i + j]) === bare(w))) { for (let j = 0; j < words.length; j++) await toks.nth(i + j).click(); return true; }
  }
  return false;
}

try {
  // ---------------------------------------------------------------- cities
  const { page } = await newPage();
  await page.goto(`${BASE}#dev`);
  await page.locator('.dev-panel').waitFor({ timeout: 30000 });
  check('developer preview opens on an isolated sandbox', (await page.locator('.dev-banner').textContent()).includes('nothing is saved') && (await page.evaluate(() => localStorage.getItem('ilm1600.v1'))) === null);

  for (const [id, city, total] of [['astana', 'Astana', 410], ['dubai', 'Dubai', 810], ['london', 'London', 1210], ['newyork', 'New York', 1410]]) {
    await preset(page, id);
    const name = await page.locator('.hud-city .city-name').textContent();
    const lv = await hud(page);
    const labels = await page.locator('.world-tag').count();
    await page.locator('.dev-panel').evaluate((el) => { el.style.display = 'none'; });
    await page.screenshot({ path: `${shots}/city-${id}.png` });
    await page.locator('.dev-panel').evaluate((el) => { el.style.display = ''; });
    check(`city transition to ${city} at Journey ${total}`, name === city && lv.total >= total && lv.total < total + 20 && labels >= 5, `${name}, Journey ${lv.total}, ${labels} landmarks`);
  }

  // ---------------------------------------------------------------- Astana signature: mentor mistake, 3D tower explainer, evidence duel, escaping word
  await preset(page, 'astana');
  await page.locator('.dev-panel').evaluate((el) => { el.style.display = 'none'; });
  await hero(page);
  await skipDialogue(page);
  await footNext(page).click();
  await page.getByRole('button', { name: /find the risky step/ }).click();
  await page.locator('.step-pick').nth(2).click();
  await page.getByRole('button', { name: 'Repair it' }).click();
  await page.locator('.repair .choice').first().click();
  await footNext(page).click();
  await answer(page, 'as-m-02', key('as-m-02'));
  await footNext(page).click();
  // tower explainer
  await page.locator('.mini-stage canvas').waitFor();
  await page.locator('.explainer input[type=range]').fill('40');
  await page.locator('.explainer input[type=checkbox]').check();
  await page.waitForTimeout(1500);
  const theta = await page.locator('.equation').textContent();
  await page.screenshot({ path: `${shots}/explainer-tower-3d.png` });
  check('tower explainer: moving the observer updates tan θ', theta.includes('105 ÷ 40'), theta.slice(0, 120));
  check('tower explainer: labeled triangle shown in 3D', (await page.locator('.mini-label').allTextContents()).some((t) => t.includes('opposite')));
  await page.getByRole('button', { name: 'Flat view' }).click();
  check('tower explainer: precise flat view available', await page.locator('svg.flat-fig').isVisible());
  await footNext(page).click();
  await answer(page, 'as-m-01', '105');
  await footNext(page).click();
  await answer(page, 'as-m-03', '105');
  await footNext(page).click();
  await skipDialogue(page);
  await footNext(page).click();
  // evidence duel (as-r-01)
  await answer(page, 'as-r-01', key('as-r-01'));
  check('evidence duel: winner must wait for highlighted evidence', await footNext(page).isDisabled());
  await pickWords(page, 'put the viewing floor at 97 meters above the plaza');
  await page.getByRole('button', { name: 'Check evidence' }).click();
  await page.locator('.duel-result').waitFor();
  await page.screenshot({ path: `${shots}/duel.png` });
  check('evidence duel: correct choice wins and explains itself after evidence', await page.locator('.duel-card.winner').isVisible() && !(await footNext(page).isDisabled()));
  await footNext(page).click();
  // escaping word (as-r-02): answer wrong on purpose
  await answer(page, 'as-r-02', 'B');
  await page.locator('.escaped').waitFor();
  await page.screenshot({ path: `${shots}/escaping-1.png` });
  for (const w of ['listed', 'the', 'number', 'as', 'unverified.']) await page.locator('.sentence .tok', { hasText: new RegExp(`^${w.replace('.', '\\.')}$`) }).last().click();
  await page.getByRole('button', { name: 'Check clue' }).click();
  await page.locator('.try-better').waitFor();
  await page.locator('.try-better .choice', { has: page.locator('.cid', { hasText: /^A$/ }) }).click();
  await page.getByRole('button', { name: 'Put it in the sentence' }).click();
  await page.locator('.slot.snap').waitFor();
  await page.screenshot({ path: `${shots}/escaping-2.png` });
  check('escaping word: wrong word slips out, clue found, better word snaps in', (await page.locator('.slot.snap').textContent()) === 'substantiate');
  await footNext(page).click();
  for (let i = 0; i < 3; i++) { await page.locator('.vocab-card .choice, .vocab-card input').first().waitFor(); if (await page.locator('.vocab-card input').isVisible().catch(() => false)) { await page.locator('.vocab-card input').fill('x'); await page.getByRole('button', { name: 'Check' }).click(); } else await page.locator('.vocab-card .choice').first().click(); const nw = page.getByRole('button', { name: 'Next word' }); if (await nw.isVisible().catch(() => false)) await nw.click(); }
  await footNext(page).click();
  for (const b of await page.getByRole('button', { name: 'I’ve reviewed this' }).all()) await b.click().catch(() => {});
  for (let i = 0; i < 3; i++) { const items = page.locator('.review-item:not(.done) summary'); if (!(await items.count())) break; await items.first().click(); await page.getByRole('button', { name: 'I’ve reviewed this' }).first().click(); }
  await footNext(page).click();
  await page.getByRole('button', { name: 'Finish mission' }).click();
  await page.locator('.summary').waitFor();
  check('Astana signature mission completes and counts an active day', (await page.locator('.summary').textContent()).includes('Active day counted'));
  await page.getByRole('button', { name: 'Back to the city' }).click();
  await page.waitForTimeout(2500);
  await page.screenshot({ path: `${shots}/astana-after.png` });
  await page.locator('.dev-panel').evaluate((el) => { el.style.display = ''; });

  // ---------------------------------------------------------------- Dubai cylinder explainer and London parabola explainer
  for (const [pr, widget, steps] of [['dubai', 'cylinder', ['db-m-01', 'mm', 'interactive']], ['london', 'bridge', ['mm', 'adv-03', 'interactive']]]) {
    await preset(page, pr);
    await page.locator('.dev-panel').evaluate((el) => { el.style.display = 'none'; });
    await hero(page);
    await skipDialogue(page);
    await footNext(page).click();
    for (const s of steps) {
      if (s === 'mm') { await page.getByRole('button', { name: /find the risky step/ }).click(); await page.locator('.step-pick').nth(2).click(); await page.getByRole('button', { name: 'Repair it' }).click(); await page.locator('.repair .choice').first().click(); await footNext(page).click(); }
      else if (s === 'interactive') break;
      else { await answer(page, s, key(s)); await footNext(page).click(); }
    }
    await page.locator('.mini-stage canvas').waitFor();
    if (widget === 'cylinder') {
      check('cylinder explainer: must predict before animating', !(await page.getByRole('button', { name: 'Double the height' }).isVisible().catch(() => false)));
      await page.getByRole('button', { name: '2 times' }).click();
      await page.getByRole('button', { name: 'Double the height' }).click();
      await page.getByRole('button', { name: '4 times' }).click();
      await page.getByRole('button', { name: 'Double the radius' }).click();
      await page.waitForTimeout(2000);
      const eq = await page.locator('.equation').textContent();
      check('cylinder explainer: doubling the radius quadruples the volume', eq.includes('2400π') && eq.includes('4×'), eq.trim());
    } else {
      await page.locator('.explainer input[type=range]').fill('40');
      await page.waitForTimeout(1500);
      const sl = await page.locator('.slider span').first().textContent();
      check('bridge explainer: the highest point is the vertex (40, 32)', sl.includes('32.00 m'), sl);
    }
    await page.screenshot({ path: `${shots}/explainer-${widget}.png` });
    await page.locator('.runner-head .icon-btn[aria-label^="Close mission"]').click();
    await page.locator('.dev-panel').evaluate((el) => { el.style.display = ''; });
  }

  // ---------------------------------------------------------------- final trial gates
  const openTrials = async () => { await page.locator('.dev-panel').evaluate((el) => { el.style.display = 'none'; }); await page.getByRole('button', { name: /Progress/ }).last().click(); await page.locator('.gates').first().waitFor(); };
  await preset(page, 'days-59'); await openTrials();
  let gates = await page.locator('.sheet .gate .btn').allTextContents();
  check('59 active days cannot unlock a trial', gates.every((t) => t.includes('Locked: 1 more active study day')), gates.join(' | '));
  await page.keyboard.press('Escape'); await page.locator('.dev-panel').evaluate((el) => { el.style.display = ''; });
  await preset(page, 'correct-1999'); await openTrials();
  gates = await page.locator('.sheet .gate .btn').allTextContents();
  check('1,999 correct answers cannot count as 2,000', gates[0].includes('1 more distinct correct answer') && gates[1] === 'Start trial', gates.join(' | '));
  await page.keyboard.press('Escape'); await page.locator('.dev-panel').evaluate((el) => { el.style.display = ''; });
  await preset(page, 'trial-ready'); await openTrials();
  await page.locator('.sheet .gate').first().getByRole('button', { name: 'Start trial' }).click();
  await page.locator('.runner.trial').waitFor();
  for (let i = 0; i < 20; i++) {
    const q = await trialQuestion(page, 'math');
    if (q.type === 'spr') await page.locator('#trial-spr').fill(key(q.id));
    else await page.locator('.runner.trial .choice', { has: page.locator('.cid', { hasText: new RegExp(`^${key(q.id)}$`) }) }).click();
    await page.getByRole('button', { name: 'Save answer and continue' }).click();
  }
  await page.getByRole('button', { name: 'Submit trial' }).click();
  await page.locator('.runner.trial h2', { hasText: 'Passed' }).waitFor();
  await page.screenshot({ path: `${shots}/trial-pass.png` });
  await page.getByRole('button', { name: 'Back to New York' }).click();
  const lv = await hud(page);
  check('passing Math alone awards only Math 800', lv.math === 800 && lv.rw === 790 && lv.total === 1590, JSON.stringify(lv));
  // R&W trial: fail at 15/20, then remediation gate
  await page.getByRole('button', { name: /Progress/ }).last().click();
  await page.locator('.sheet .gate').nth(1).getByRole('button', { name: 'Start trial' }).click();
  await page.locator('.runner.trial').waitFor();
  for (let i = 0; i < 20; i++) {
    const q = await trialQuestion(page, 'rw');
    const right = key(q.id);
    const pick = i < 15 ? right : ['A', 'B', 'C', 'D'].find((c) => c !== right);
    await page.locator('.runner.trial .choice', { has: page.locator('.cid', { hasText: new RegExp(`^${pick}$`) }) }).click();
    await page.getByRole('button', { name: 'Save answer and continue' }).click();
  }
  await page.getByRole('button', { name: 'Submit trial' }).click();
  await page.locator('.runner.trial h2', { hasText: 'Not this time' }).waitFor();
  const body = await page.locator('.runner.trial').textContent();
  check('failed trial (75%) assigns targeted practice', body.includes('Targeted practice is assigned'));
  await page.getByRole('button', { name: 'Back to New York' }).click();
  await page.getByRole('button', { name: /Progress/ }).last().click();
  gates = await page.locator('.sheet .gate .btn').allTextContents();
  check('a fresh attempt waits for targeted practice', gates.some((t) => t.includes('targeted practice')), gates.join(' | '));
  await page.keyboard.press('Escape');

  // ---------------------------------------------------------------- light map mode and Uzbek mode on a phone
  const phone = await newPage({ width: 360, height: 760 });
  const p2 = phone.page;
  await p2.goto(BASE);
  await p2.locator('.chooser').waitFor({ timeout: 30000 });
  await p2.locator('.chooser .pick', { hasText: 'Muhammadamin' }).click();
  await p2.getByRole('button', { name: /Play as/ }).click();
  await p2.locator('.intro-card').waitFor();
  await p2.getByRole('button', { name: 'Look around first' }).click();
  await p2.getByRole('button', { name: /Progress/ }).click();
  await p2.getByRole('tab', { name: 'Settings' }).click();
  await p2.locator('label', { hasText: 'Light map mode' }).locator('select').selectOption('on');
  await p2.keyboard.press('Escape');
  await p2.locator('.lite-city').waitFor();
  check('light map mode replaces the 3D canvas', (await p2.locator('canvas.city-canvas').count()) === 0);
  await p2.screenshot({ path: `${shots}/lite-phone.png` });
  await p2.locator('.lite-lm', { hasText: 'Kukeldash Madrasa' }).click();
  await p2.locator('.lm-card .mcard', { hasText: "Bilol's Shortcut" }).getByRole('button').click();
  await p2.locator('.runner').waitFor();
  await p2.getByRole('button', { name: /find the risky step/ }).click();
  await p2.locator('.step-pick').nth(1).click();
  await p2.getByRole('button', { name: 'Repair it' }).click();
  await p2.locator('.repair .choice').first().click();
  await footNext(p2).click();
  await answer(p2, 'adv-01', 'C');
  check('light mode: Uzbek explanation shown after submission', (await p2.locator('.bilingual summary').textContent()).includes('oʻzbekcha'));
  await p2.locator('.calc-btn').click();
  await p2.locator('.calc-input').fill('75*tan(54.46)');
  await p2.locator('.calc-input').press('Enter');
  const calcOut = Number(await p2.locator('.calc-out').textContent());
  check('calculator usable on a narrow screen', Math.abs(calcOut - 105) < 0.2, String(calcOut));
  await p2.screenshot({ path: `${shots}/lite-phone-question.png` });
  const overflow = await p2.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
  check('no horizontal overflow at 360 px', !overflow);
  await phone.ctx.close();

  check('no console errors across the run', errors.length === 0, errors.slice(0, 3).join(' | '));
} catch (e) {
  check('unexpected error', false, String(e).slice(0, 500));
} finally {
  await browser.close();
  server.close();
  const failed = results.filter((r) => !r.ok).length;
  console.log(`\n${results.length - failed}/${results.length} checks passed`);
  process.exit(failed ? 1 : 0);
}
