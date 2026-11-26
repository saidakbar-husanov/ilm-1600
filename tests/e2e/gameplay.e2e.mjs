// End-to-end: grammar encounters, mentor debates, vocabulary drills and spaced review
// with a comeback bonus, in light map mode (fast on any machine).
// Run: node build.mjs && node --import tsx tests/e2e/gameplay.e2e.mjs
import { chromium } from 'playwright';
import { serve } from './serve.mjs';
import { buildBank } from '../../src/content/bank.ts';

const bank = buildBank();
const key = (q) => (q.answer.kind === 'choice' ? q.answer.correct : q.answer.accepted[0]);
const results = [];
const check = (name, ok, detail = '') => { results.push({ name, ok, detail }); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ` — ${detail}` : ''}`); };
const server = await serve();
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const errors = [];
const page = await browser.newPage({ viewport: { width: 1280, height: 820 } });
page.on('pageerror', (e) => errors.push(String(e)));
const footNext = () => page.locator('.runner-foot .btn.primary');
const norm = (t) => (t ?? '').replace(/\[\[|\]\]/g, '').replace(/\s+/g, '');
async function currentQuestion() {
  const stem = await page.locator('.qstep .stem').textContent().catch(() => null);
  const pl = page.locator('.qstep .passage-text');
  const passage = (await pl.count()) ? await pl.first().textContent() : '';
  return bank.all.find((q) => q.pool === 'practice' && (stem === null || norm(q.stem) === norm(stem)) && (!passage || norm(passage).includes(norm(q.passage).slice(0, 30))));
}
async function startAny(missionId, domain) {
  await page.locator('.dev-panel select[aria-label="Mission"]').selectOption(missionId);
  if (domain) await page.locator('.dev-panel select[aria-label="Domain"]').selectOption(domain);
  await page.locator('.dev-panel .btn', { hasText: 'Start' }).click();
  await page.locator('.runner').waitFor();
}
async function hideDev(v) { await page.locator('.dev-panel').evaluate((el, show) => { el.style.display = show ? '' : 'none'; }, v); }

try {
  await page.goto('http://localhost:4173/demo/#dev');
  await page.locator('.dev-panel').waitFor();
  await page.locator('.dev-panel select').first().selectOption('tashkent-mid');
  await page.waitForTimeout(800);
  // light map mode inside the sandbox
  await hideDev(false);
  await page.getByRole('button', { name: /Progress/ }).last().click();
  await page.getByRole('tab', { name: 'Settings' }).click();
  await page.locator('label', { hasText: 'Light map mode' }).locator('select').selectOption('on');
  await page.keyboard.press('Escape');
  await page.locator('.lite-city').waitFor();
  await hideDev(true);

  // ---- Grammar encounters (Conventions quest)
  await startAny('tk-quest-rw', 'conventions');
  await hideDev(false);
  let grammarSeen = 0, grammarOk = 0;
  for (let i = 0; i < 5; i++) {
    const clauses = page.locator('.grammar .clause p');
    if (await clauses.count()) {
      grammarSeen++;
      const left = await clauses.nth(0).textContent();
      const q = bank.all.find((x) => x.presentation?.kind === 'grammar' && x.presentation.left === left);
      const P = q.presentation;
      await page.locator('.grammar .clause').nth(0).getByRole('button', { name: P.leftIndependent ? 'Stands alone' : 'Can’t stand alone' }).click();
      await page.locator('.grammar .clause').nth(1).getByRole('button', { name: P.rightIndependent ? 'Stands alone' : 'Can’t stand alone' }).click();
      await page.getByRole('button', { name: 'Test both sides' }).click();
      await page.getByRole('button', { name: 'Now choose the punctuation' }).click();
      await page.locator('.qstep .choices .choice', { has: page.locator('.cid', { hasText: new RegExp(`^${key(q)}$`) }) }).first().click();
      await page.getByRole('button', { name: 'Submit' }).click();
      await page.locator('.feedback').waitFor();
      if (await page.locator('.feedback.ok').count()) grammarOk++;
    } else {
      const q = await currentQuestion();
      if (q.type === 'spr') await page.locator('.spr input').fill(key(q));
      else await page.locator('.qstep .choices .choice', { has: page.locator('.cid', { hasText: new RegExp(`^${key(q)}$`) }) }).first().click();
      await page.getByRole('button', { name: 'Submit' }).click();
      await page.locator('.feedback').waitFor();
    }
    await footNext().click();
  }
  check('grammar encounter: test each clause, then punctuate', grammarSeen >= 1 && grammarOk === grammarSeen, `${grammarOk}/${grammarSeen}`);
  await page.screenshot({ path: '/tmp/e2e/grammar.png' });
  await footNext().click(); // finish (no mistakes)
  await page.locator('.summary').waitFor();
  await page.getByRole('button', { name: 'Back to the city' }).click();
  await hideDev(true);

  // ---- Mentor debate (Two Histories)
  await startAny('tk-debate');
  await hideDev(false);
  await page.getByRole('button', { name: 'Skip animation' }).click().catch(() => {});
  await footNext().click();
  await page.locator('.debate .bubble').first().waitFor();
  check('mentor debate: two mentors defend competing readings', (await page.locator('.debate .bubble').count()) === 2);
  await page.getByRole('button', { name: 'Read and answer' }).click();
  await page.locator('.qstep .choices .choice', { has: page.locator('.cid', { hasText: /^B$/ }) }).click();
  await page.getByRole('button', { name: 'Submit' }).click();
  await page.locator('.debate h3', { hasText: 'Challenge the weaker claim' }).waitFor();
  const toks = page.locator('.passage-text.pick .tok');
  const texts = await toks.allTextContents();
  const phrase = 'allowed planners to carry out designs that already existed'.split(' ');
  const start = texts.findIndex((t, i) => phrase.every((w, j) => (texts[i + j] ?? '').replace(/[^\w]/g, '') === w));
  for (let j = 0; j < phrase.length; j++) await toks.nth(start + j).click();
  await page.getByRole('button', { name: 'Challenge' }).click();
  const verdict = await page.locator('.debate .bubble').last().textContent();
  await page.screenshot({ path: '/tmp/e2e/debate.png' });
  check('mentor debate: the text decides who was right (Muxlisa), Bilol over-claims', verdict.includes('Muxlisa was right') && verdict.includes('Bilol'), verdict.slice(0, 120));
  await footNext().click();
  await footNext().click();
  await page.locator('.summary').waitFor();
  await page.getByRole('button', { name: 'Back to the city' }).click();

  // ---- Vocabulary drill: own progress, never SAT totals
  await page.locator('.hud-nav .nav-btn', { hasText: 'Words' }).click();
  const before = await page.locator('.sheet .stat-row strong').first().textContent();
  await page.locator('.sheet .btn.primary').first().click();
  await page.locator('.vocab-card .choice').first().waitFor();
  // pick the right translation for a match card
  const prompt = await page.locator('.vocab-prompt').textContent();
  const opts = await page.locator('.vocab-card .choice').allTextContents();
  const { VOCAB } = await import('../../src/content/vocab.ts');
  const item = VOCAB.find((v) => v.term === prompt);
  const right = opts.find((o) => o === item?.uz) ?? opts[0];
  await page.locator('.vocab-card .choice', { hasText: right }).first().click();
  await page.locator('.vocab-reveal').waitFor();
  const after = await page.locator('.sheet .stat-row strong').first().textContent();
  check('vocabulary drill earns word points separately', Number(after) > Number(before), `${before} → ${after}`);
  await page.keyboard.press('Escape');

  check('no page errors', errors.length === 0, errors.slice(0, 2).join(' | '));
} catch (e) {
  check('unexpected error', false, String(e).slice(0, 400));
} finally {
  await browser.close();
  server.close();
  const failed = results.filter((r) => !r.ok).length;
  console.log(`\n${results.length - failed}/${results.length} checks passed`);
  process.exit(failed ? 1 : 0);
}
