// End-to-end: the admin panel through its real interface, with the real game.
// Owner setup → mixed JSON import (new / unchanged / conflict / invalid) with shared metadata → reimport
// → create a mission → isolated preview → publish → a student plays it in the game → the Owner sees the progress
// → roles (Editor can't publish, student can't open admin) → restart a stuck mission → audit log.
// Run: node build.mjs && node tests/e2e/admin.e2e.mjs
import { chromium } from 'playwright';
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const PORT = 4190;
const BASE = `http://localhost:${PORT}`;
const CODE = 'e2e-setup-code-123';
const shots = process.env.SHOTS ?? '/tmp/e2e';
const results = [];
const check = (name, ok, detail = '') => { results.push({ name, ok, detail }); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ` — ${detail}` : ''}`); };

const dir = mkdtempSync(join(tmpdir(), 'ilm-admin-e2e-'));
const server = spawn(process.execPath, ['dist/server.mjs'], { env: { ...process.env, PORT: String(PORT), DB_FILE: join(dir, 'ilm.db'), ILM_SETUP_CODE: CODE, STATIC_DIR: 'dist/ilm1600' }, stdio: ['ignore', 'pipe', 'pipe'] });
let serverLog = '';
server.stdout.on('data', (d) => { serverLog += d; });
server.stderr.on('data', (d) => { serverLog += d; });
for (let i = 0; i < 60; i++) { try { if ((await fetch(`${BASE}/api/health`)).ok) break; } catch { /* starting */ } await new Promise((r) => setTimeout(r, 250)); }
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const errors = [];
const watch = (page, who) => { page.on('pageerror', (e) => errors.push(`${who}: ${e}`)); page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push(`${who}: ${m.text()}`); }); };
const apiOf = (page) => async (path, body) => page.evaluate(async ([p, b]) => { const r = await fetch(p, { method: b ? 'POST' : 'GET', headers: b ? { 'content-type': 'application/json', 'x-ilm': '1' } : {}, body: b ? JSON.stringify(b) : undefined }); return { status: r.status, json: await r.json().catch(() => null) }; }, [path, body]);

const q = (id, over = {}) => ({ id, section: 'math', domain: 'Algebra', skill: 'Linear equations in one variable', difficulty: 'medium', type: 'mc', stem: `If 3x + ${id.length} = ${id.length + 12}, what is x?`, choices: ['2', '4', '6', '8'], answer: 'B', explanation: { en: 'Subtract from both sides and divide by 3, so x = 4. Check by substituting back.', uz: 'Ikkala tomondan ayirib, 3 ga boʻling: x = 4.', ru: 'Вычтите и разделите на 3: x = 4.' }, ...over });

try {
  // ---------------------------------------------------------------- Owner setup
  const octx = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
  const op = await octx.newPage();
  watch(op, 'owner');
  await op.goto(`${BASE}/admin`);
  await op.getByRole('heading', { name: 'Set up the first Owner' }).waitFor({ timeout: 30000 });
  check('a fresh install asks for the first Owner with the setup code', true);
  await op.getByLabel('Setup code from the server log').fill('wrong');
  await op.getByLabel('Username').fill('owner1');
  await op.getByLabel('Your name').fill('Nodira Owner');
  await op.getByLabel(/^Password/).fill('owner pass 2026');
  await op.getByRole('button', { name: 'Become the Owner' }).click();
  await op.getByRole('alert').waitFor();
  check('a wrong setup code is refused', /not correct/.test(await op.getByRole('alert').textContent()));
  await op.getByLabel('Setup code from the server log').fill(CODE);
  await op.getByRole('button', { name: 'Become the Owner' }).click();
  await op.getByRole('heading', { name: 'Overview', level: 1 }).waitFor({ timeout: 30000 });
  check('Owner lands on the overview with three quick actions', (await op.getByRole('button', { name: 'Import questions' }).isVisible()) && (await op.getByRole('button', { name: 'Create mission' }).isVisible()) && (await op.getByRole('button', { name: 'Find player' }).isVisible()));
  check('visible name is Ilm 1600', (await op.locator('.brand').first().textContent()).includes('1600') && /Ilm 1600/.test(await op.title()));
  await op.screenshot({ path: `${shots}/admin-01-overview.png` });
  const oapi = apiOf(op);

  // ---------------------------------------------------------------- mixed import
  const starter = (await oapi('/api/admin/questions?section=math&size=10&status=published')).json.items.slice(0, 2);
  const s1 = (await oapi(`/api/admin/questions/${encodeURIComponent(starter[0].id)}`)).json.draft;
  const s2 = (await oapi(`/api/admin/questions/${encodeURIComponent(starter[1].id)}`)).json.draft;
  const file = { format: 'ilm1600-question-import@1', questions: [
    q('E2E-NEW-1'), q('E2E-NEW-2', { section: 'rw', domain: 'Craft and Structure', skill: 'Words in context', stem: 'Which choice completes the text with the most logical word?', passage: 'The early results were ______, so the team kept testing.', choices: ['tentative', 'certain', 'loud', 'green'], answer: 'A' }),
    s1, { ...s2, stem: `${s2.stem} (edited in the source system)` },
    q('E2E-BAD-1', { answer: undefined }), q('E2E-BAD-2', { domain: 'Astrology' }),
  ] };
  const filePath = join(dir, 'Geometry_Mixed_6.json');
  writeFileSync(filePath, JSON.stringify(file));
  await op.getByRole('button', { name: 'Import questions' }).click();
  await op.locator('input[type=file]').setInputFiles(filePath);
  await op.getByRole('button', { name: /Check file/ }).click();
  await op.locator('table.import').waitFor();
  const chips = await op.locator('.chips').textContent();
  check('import check classifies new, unchanged, conflict and invalid rows', /New 2/.test(chips) && /Unchanged 1/.test(chips) && /Conflict 1/.test(chips) && /Invalid 2/.test(chips), chips.replace(/\s+/g, ' '));
  const badRow = await op.locator('tr.o-invalid').first().textContent();
  check('invalid rows show row, id, field and a plain explanation', /E2E-BAD-1/.test(badRow) && /answer/.test(badRow), badRow.slice(0, 120));
  await op.locator('tr', { hasText: 'E2E-NEW-1' }).locator('input[type=checkbox]').first().check();
  await op.locator('.meta-bar select').nth(1).selectOption('hard');
  await op.getByRole('button', { name: /Apply to 1 selected/ }).click();
  await op.locator('tr', { hasText: 'E2E-NEW-1' }).locator('td', { hasText: 'hard' }).waitFor();
  check('shared metadata shows the resulting value before import', true);
  await op.screenshot({ path: `${shots}/admin-02-import-review.png` });
  const dl = op.waitForEvent('download');
  await op.getByRole('button', { name: /Download rejected rows/ }).first().click();
  check('rejected rows download as a file', /rejected\.json$/.test((await dl).suggestedFilename()));
  const before = (await oapi('/api/admin/questions?status=all&size=10')).json.total;
  await op.getByRole('button', { name: /Import 2 as drafts/ }).click();
  await op.getByRole('heading', { name: /Batch #\d+ saved/ }).waitFor();
  const after = (await oapi('/api/admin/questions?status=all&size=10')).json.total;
  check('valid rows import as drafts; the conflict is skipped', after === before + 2, `${before} → ${after}`);
  const newQ = (await oapi('/api/admin/questions/E2E-NEW-1')).json;
  check('imported question is a draft with the shared difficulty', newQ.row.status === 'draft' && newQ.draft.difficulty === 'hard');
  // Reimport the same file: nothing duplicates.
  await op.getByRole('button', { name: 'Import another file' }).click();
  await op.locator('input[type=file]').setInputFiles(filePath);
  await op.getByRole('button', { name: /Check file/ }).click();
  await op.locator('table.import').waitFor();
  const chips2 = await op.locator('.chips').textContent();
  await op.getByRole('button', { name: /Import \d+ as drafts/ }).click().catch(() => undefined);
  await op.getByRole('heading', { name: /Batch #\d+ saved/ }).waitFor().catch(() => undefined);
  const after2 = (await oapi('/api/admin/questions?status=all&size=10')).json.total;
  check('reimporting the same file creates no duplicate questions', after2 === after && /New 0/.test(chips2), `${chips2.replace(/\s+/g, ' ')} · total ${after2}`);
  await op.goto(`${BASE}/admin#/batches`);
  // Two batches share the file name (the import and the reimport); open the one that created the questions.
  await op.locator('table.grid a', { hasText: 'Geometry_Mixed_6.json' }).last().click();
  await op.getByRole('heading', { name: /Batch #\d+ · Geometry_Mixed_6\.json/ }).waitFor();
  await op.locator('table.grid', { hasText: 'E2E-NEW-1' }).waitFor({ timeout: 10000 }).catch(() => undefined);
  check('the batch is a searchable record with its questions', (await op.locator('.page').textContent()).includes('E2E-NEW-1'));
  await op.goto(`${BASE}/admin#/batches?q=E2E-NEW-2`);
  await op.locator('table.grid').waitFor();
  check('batches can be found by a question ID months later', (await op.locator('table.grid tbody tr').count()) >= 1);

  // ---------------------------------------------------------------- mission: create, preview, publish
  await op.goto(`${BASE}/admin#/missions/new`);
  await op.getByLabel('Title').fill('Chorsu algebra sprint');
  await op.getByLabel('Landmark').selectOption('chorsu');
  await op.getByRole('button', { name: 'Scripted steps' }).click();
  const addStep = async (kind) => { await op.locator('.panel', { hasText: 'Content' }).locator('.row select').last().selectOption(kind); await op.getByRole('button', { name: 'Add step' }).click(); };
  await addStep('dialogue');
  await op.getByLabel('Line 1').fill('Welcome to Chorsu! Solve this before the stalls close.');
  await addStep('question');
  await op.getByPlaceholder('Search questions by ID or text').fill('E2E-NEW-1');
  await op.locator('.hits button', { hasText: 'E2E-NEW-1' }).click();
  await addStep('review');
  await op.getByRole('button', { name: 'Create draft' }).click();
  await op.getByRole('button', { name: 'Preview as a student' }).waitFor({ timeout: 15000 });
  const missionId = decodeURIComponent(op.url().split('#/missions/')[1]);
  const evBefore = (await oapi('/api/admin/overview?days=7')).json;
  await op.getByRole('button', { name: 'Preview as a student' }).click();
  const frame = op.locator('[data-testid=preview-frame]');
  await frame.locator('.runner').waitFor({ timeout: 30000 });
  for (let i = 0; i < 4; i++) { const next = frame.locator('.dialogue .row .btn', { hasText: 'Next' }); if (await next.isVisible().catch(() => false)) await next.click(); else break; }
  await frame.locator('.runner-foot .btn.primary').click();
  await frame.locator('.choices .choice', { has: op.locator('.cid', { hasText: /^B$/ }) }).first().click();
  await frame.getByRole('button', { name: 'Submit' }).click();
  await frame.locator('.feedback').waitFor();
  check('mission preview runs the real student screen on a test player', /right|correct|Correct/i.test(await frame.locator('.feedback').textContent()));
  await op.screenshot({ path: `${shots}/admin-03-mission-preview.png` });
  await op.keyboard.press('Escape');
  const evAfter = (await oapi('/api/admin/overview?days=7')).json;
  const players = (await oapi('/api/admin/players')).json;
  check('preview creates no progress or analytics', evAfter.completions === evBefore.completions && players.total === 0);
  const pub = await oapi('/api/admin/releases/plan', { missions: [missionId] });
  check('a mission using unpublished questions can’t go live alone', pub.json.ok === false && pub.json.problems.some((p) => /not published/.test(p.message)));
  await op.getByRole('button', { name: 'Publish' }).click();
  await op.locator('.adm-toast', { hasText: /Published in release #\d+/ }).waitFor({ timeout: 15000 });
  check('publishing the mission takes its draft questions with it', (await oapi('/api/admin/questions/E2E-NEW-1')).json.row.status === 'published');

  // ---------------------------------------------------------------- a student plays it
  const sctx = await browser.newContext({ viewport: { width: 1280, height: 860 } });
  const sp = await sctx.newPage();
  watch(sp, 'student');
  await sp.goto(BASE);
  await sp.locator('.auth-card').waitFor({ timeout: 30000 });
  await sp.locator('input[name=username]').fill('aziza');
  await sp.locator('input[name=name]').fill('Aziza');
  await sp.locator('input[name=password]').fill('student pass 1');
  await sp.locator('.auth-card .btn.primary').click();
  await sp.locator('.chooser').waitFor({ timeout: 30000 });
  await sp.getByRole('button', { name: /Play as/ }).click();
  await sp.locator('.intro-card').waitFor({ timeout: 60000 });
  await sp.getByRole('button', { name: 'Look around first' }).click();
  await sp.getByRole('button', { name: /Progress/ }).last().click();
  await sp.getByRole('tab', { name: 'Settings' }).click();
  await sp.locator('label', { hasText: 'Light map mode' }).locator('select').selectOption('on');
  await sp.keyboard.press('Escape');
  await sp.locator('.lite-lm', { hasText: 'Chorsu Bazaar' }).click();
  await sp.locator('.lm-card .mcard', { hasText: 'Chorsu algebra sprint' }).getByRole('button').click();
  await sp.locator('.runner').waitFor();
  check('students see “Report an issue” inside missions', await sp.getByRole('button', { name: 'Report an issue with this step' }).isVisible());
  for (let i = 0; i < 4; i++) { const next = sp.locator('.dialogue .row .btn', { hasText: 'Next' }); if (await next.isVisible().catch(() => false)) await next.click(); else break; }
  await sp.locator('.runner-foot .btn.primary').click();
  await sp.locator('.choices .choice', { has: sp.locator('.cid', { hasText: /^B$/ }) }).first().click();
  await sp.getByRole('button', { name: 'Submit' }).click();
  await sp.locator('.feedback').waitFor();
  for (let i = 0; i < 4 && !(await sp.locator('.summary').isVisible().catch(() => false)); i++) { await sp.locator('.runner-foot .btn.primary').click(); await sp.waitForTimeout(400); }
  await sp.locator('.summary').waitFor({ timeout: 15000 });
  check('the student completes the published mission in the game', true);
  const sapi = apiOf(sp);
  check('a student cannot open admin data or actions', (await sapi('/api/admin/players')).status === 403 && (await sapi('/api/admin/releases/publish', { questions: ['E2E-NEW-2'] })).status === 403);

  // ---------------------------------------------------------------- the Owner sees the progress
  await op.goto(`${BASE}/admin#/players`);
  await op.locator('table.grid a', { hasText: 'Aziza' }).click();
  await op.getByRole('heading', { name: /Aziza/ }).waitFor();
  const detail = await op.locator('.page').textContent();
  check('the Owner sees the student’s progress and the completed mission', /Chorsu algebra sprint/.test(detail) && /Completed/.test(detail));
  await op.screenshot({ path: `${shots}/admin-04-player.png` });
  const ov = (await oapi('/api/admin/overview?days=7')).json;
  check('dashboard counts come from persisted records', ov.completions >= 1 && ov.players.active >= 1, JSON.stringify({ completions: ov.completions, active: ov.players.active }));
  await op.getByRole('button', { name: 'Check' }).click();
  await op.locator('.why').waitFor();
  check('“Why is this locked?” states the exact unmet trial conditions', /needs 60 more/.test(await op.locator('.why').textContent()) && /2,000 distinct correct Math answers/.test(await op.locator('.why').textContent()));

  // ---------------------------------------------------------------- restart a stuck mission
  await sp.locator('.lm-card .mcard', { hasText: 'Chorsu algebra sprint' }).waitFor({ timeout: 5000 }).catch(() => undefined);
  const sState = (await sapi('/api/journey/state')).json;
  const replay = await sapi('/api/journey/action', { action: { type: 'startMission', missionId: 'tk-sig', runId: 'stuck-run' } });
  const xpBefore = replay.json.state.xp;
  await op.reload();
  await op.getByRole('button', { name: 'Restart this mission…' }).click();
  await op.getByLabel('Reason (kept in the audit log)').fill('Student stuck on the first step after a crash');
  await op.getByRole('button', { name: 'Restart mission' }).click();
  await op.locator('.adm-toast', { hasText: 'Restarted' }).waitFor();
  const st2 = (await sapi('/api/journey/state')).json;
  check('restarting a mission keeps unrelated progress', st2.activeRunId === null && st2.xp === xpBefore && Object.keys(st2.credits).length === Object.keys(sState.credits).length && st2.completedMissions.length === sState.completedMissions.length);
  await op.goto(`${BASE}/admin#/audit`);
  await op.locator('table.grid').waitFor();
  const audit = await op.locator('table.grid').textContent();
  check('audit history records imports, publishing and the restart', /import\.apply/.test(audit) && /release\.publish/.test(audit) && /player\.restart-mission/.test(audit) && /staff\.first-owner/.test(audit));

  // ---------------------------------------------------------------- roles: an Editor drafts, can't publish
  const ectx = await browser.newContext({ viewport: { width: 1280, height: 860 } });
  const ep = await ectx.newPage();
  watch(ep, 'editor');
  const eapi = apiOf(ep);
  await ep.goto(BASE);
  await eapi('/api/auth/signup', { username: 'editor1', password: 'editor pass 1', displayName: 'Ed' });
  await oapi('/api/admin/staff/role', { username: 'editor1', role: 'editor' });
  await ep.goto(`${BASE}/admin#/questions/E2E-NEW-2`);
  await ep.getByRole('button', { name: 'Save draft' }).waitFor({ timeout: 20000 });
  check('an Editor can open and edit drafts but sees no Publish button', !(await ep.getByRole('button', { name: 'Publish', exact: true }).isVisible().catch(() => false)));
  check('an Editor is refused publishing and player data by the server', (await eapi('/api/admin/releases/publish', { questions: ['E2E-NEW-2'] })).status === 403 && (await eapi('/api/admin/players')).status === 403);
  check('the nav hides what an Editor can’t use', !(await ep.locator('.nav a', { hasText: 'Players' }).isVisible().catch(() => false)));
  await ep.screenshot({ path: `${shots}/admin-05-editor.png` });
  await ectx.close(); await sctx.close();

  // ---------------------------------------------------------------- game rules (Owner)
  await op.goto(`${BASE}/admin#/rules`);
  await op.getByRole('heading', { name: 'Game rules', level: 1 }).waitFor();
  await op.getByLabel('Passing score (0–1)').fill('0.85');
  await op.getByRole('button', { name: 'Simulate these rules' }).click();
  await op.getByText(/existing players/).first().waitFor();
  check('the rules simulator reports affected players and representative learners', await op.locator('.plan.ok table.grid tbody tr').count() === 3);
  await op.getByLabel('Why (required, kept in the history)').fill('E2E: pass mark 85%');
  await op.getByRole('button', { name: 'Save rules version' }).click();
  await op.locator('.adm-toast', { hasText: 'Rules version' }).waitFor();
  const live = await oapi('/api/journey/content');
  check('a saved rules version goes live for the game', live.json?.rules?.trialPass === 0.85);
  check('rules history lists the new version', await op.locator('table.grid tbody tr', { hasText: 'E2E: pass mark 85%' }).count() === 1);

  // ---------------------------------------------------------------- vocabulary
  await op.goto(`${BASE}/admin#/vocab`);
  await op.getByRole('heading', { name: 'Vocabulary', level: 1 }).waitFor();
  await op.locator('table.grid tbody tr').first().waitFor();
  check('vocabulary lists every word sense with EN, UZ and RU', await op.locator('table.grid tbody tr').count() >= 30);
  await op.locator('table.grid tbody tr a').first().click();
  await op.getByRole('button', { name: 'Save draft' }).waitFor();
  const uz = op.getByLabel('Translation').first();
  const uzBefore = await uz.inputValue();
  await uz.fill(`${uzBefore} (e2e)`);
  await op.getByRole('button', { name: 'Save draft' }).click();
  await op.locator('.adm-toast', { hasText: 'Saved as a draft' }).waitFor();
  check('editing a translation sends it back to review', await op.locator('.panel', { hasText: 'Uzbek (Latin)' }).getByText('not reviewed').count() >= 1);
  await op.getByRole('button', { name: 'Preview as a student' }).click();
  await op.getByTestId('preview-frame').waitFor();
  await op.waitForTimeout(800);
  await op.screenshot({ path: `${shots}/admin-07-vocab-preview.png` });
  check('a word previews in the real student renderer', await op.getByTestId('preview-frame').locator('.runner, .mission-runner, [class*=runner]').count() >= 1 || (await op.getByTestId('preview-frame').textContent()).includes(uzBefore.split(' ')[0]));
  await op.keyboard.press('Escape');
  await op.goto(`${BASE}/admin#/releases`);
  await op.getByRole('heading', { name: /Vocabulary \(/ }).waitFor();
  await op.getByRole('button', { name: 'Check this release' }).click();
  await op.getByRole('button', { name: 'Publish release' }).click();
  await op.locator('.adm-toast', { hasText: 'is live' }).waitFor();
  const words = (await oapi('/api/journey/content')).json?.vocab ?? [];
  check('a published translation reaches the game', words.some((w) => w.uz === `${uzBefore} (e2e)`));

  // ---------------------------------------------------------------- the other modules open and load
  for (const [hash, heading] of [['reports', 'Student reports'], ['review', 'Teacher review queue'], ['analytics', 'Journey analytics'], ['world', 'Cities & mentors'], ['trials', 'Final trials']]) {
    await op.goto(`${BASE}/admin#/${hash}`);
    const ok = await op.getByRole('heading', { name: heading, level: 1 }).waitFor({ timeout: 10000 }).then(() => true, () => false);
    check(`${heading} opens`, ok && !(await op.locator('.err[role=alert]').isVisible().catch(() => false)));
  }

  // ---------------------------------------------------------------- tablet layout
  await op.setViewportSize({ width: 1024, height: 1366 });
  await op.goto(`${BASE}/admin#/questions`);
  await op.locator('table.grid').waitFor();
  const overflow = await op.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
  check('the panel works at tablet width without sideways scrolling', !overflow);
  await op.screenshot({ path: `${shots}/admin-06-tablet.png` });
  await octx.close();
  check('no console errors in admin or game', errors.length === 0, errors.slice(0, 3).join(' | '));
} catch (e) {
  check('unexpected error', false, String(e).slice(0, 600));
} finally {
  await browser.close();
  server.kill();
  rmSync(dir, { recursive: true, force: true });
  const failed = results.filter((r) => !r.ok).length;
  console.log(`\n${results.length - failed}/${results.length} checks passed`);
  if (failed && serverLog) console.log(serverLog.split('\n').filter((l) => /Error|error/.test(l)).slice(0, 10).join('\n'));
  process.exit(failed ? 1 : 0);
}
