// End-to-end: "The Tashkent Braking Test" with two students. One drives the course car down the braking
// strip, the other records the game's measured speed and stopping distance; they swap; the table fills; the
// questions are generated from the recorded (displayed) values and graded with that key; credit stays
// individual.  Run: node build.mjs && node --import tsx tests/e2e/brake.e2e.mjs
import { brakingQuestions } from '../../src/content/drive.ts';
import { check, launch, owner, shots, sleep, startServer, student, summary, until } from './lib.mjs';

const CODE = 'brake-e2e-1234';
const srv = await startServer(4203, CODE);
const O = await owner(srv.base, CODE);
const cfg = (await O.call('/api/admin/mp')).json.config;
await O.call('/api/admin/mp/config', { config: { ...cfg, features: { ...cfg.features, course: true } } });
const browser = await launch();
let A, B;
const footNext = (p) => p.locator('.runner-foot .btn.primary');
async function skipDialogue(p) {
  for (let i = 0; i < 30; i++) {
    if (await footNext(p).isEnabled().catch(() => false)) return;
    const skip = p.getByRole('button', { name: 'Skip animation' });
    if (await skip.isVisible().catch(() => false)) await skip.click().catch(() => undefined);
    const nx = p.locator('.dialogue .row .btn', { hasText: 'Next' });
    if (await nx.isVisible().catch(() => false)) await nx.click().catch(() => undefined);
    await p.waitForTimeout(150);
  }
}
async function travelIfNeeded(p) { await p.waitForTimeout(300); if (await p.locator('.runner.travel').isVisible().catch(() => false)) { await p.getByRole('button', { name: 'Take a taxi' }).click(); await p.locator('.runner:not(.travel)').waitFor(); } }
const hud = (s) => s.mp(() => globalThis.__ilmWorld?.driveHud());
const brakeState = (s) => s.mp(() => globalThis.__ilmMp.brake?.state ?? null);
async function drive(s, kmh) {
  await s.page.bringToFront();
  await until(() => s.mp(() => !!globalThis.__ilmWorld.drive), 15000);
  await s.mp(() => { const w = globalThis.__ilmWorld; w.placeCar(w.drive.id, 176, -105, Math.PI / 2); w.resetCamera(); });
  await sleep(600);
  await s.page.keyboard.down('w');
  await until(async () => ((await hud(s))?.kmh ?? 0) >= kmh, 40000, 150);
  await s.page.keyboard.up('w');
  await s.page.keyboard.down('s');
  await until(async () => ((await hud(s))?.kmh ?? 1) < 0.3, 20000, 150);
  await sleep(300);
  await s.page.keyboard.up('s');
}

try {
  A = await student(browser, srv.base, 'Aziza', { viewport: { width: 900, height: 600 } });
  B = await student(browser, srv.base, 'Bekzod', { viewport: { width: 900, height: 600 } });
  const g = (await A.api('/api/mp/groups', {})).json;
  await B.api('/api/mp/join', { code: g.code });
  await A.enter(); await B.enter();
  // ---------------------------------------------------------------- start the team mission
  await A.mp(async () => globalThis.__ilmMp.request({ t: 'select', missionId: 'tk-brake', pattern: 'together' }));
  await B.mp(async () => globalThis.__ilmMp.request({ t: 'ready', ready: true }));
  const started = await until(async () => { const r = await A.mp(async () => globalThis.__ilmMp.request({ t: 'start' })); return r.ok ? r : null; }, 15000, 800);
  check('1 · the group starts “The Tashkent Braking Test” together', !!started);
  for (const s of [A, B]) {
    await s.page.bringToFront();
    await s.page.locator('.runner').waitFor({ timeout: 30000 });
    await travelIfNeeded(s.page);
    await skipDialogue(s.page);
    await footNext(s.page).click();
    await travelIfNeeded(s.page);
    await s.page.locator('.braking').waitFor({ timeout: 15000 });
  }
  const st0 = await brakeState(A);
  check('2 · the measurement table is labelled as game-simulation data, and Aziza drives run 1 while Bekzod records', /Measurements from the game simulation/.test(await A.page.locator('.braking caption').textContent()) && st0?.drivers[0] === A.id && st0?.drivers[1] === B.id);
  check('2 · the next step stays locked until both runs are recorded', !(await footNext(A.page).isEnabled()));
  // ---------------------------------------------------------------- run 1: A drives, B records
  await A.page.bringToFront();
  await A.page.getByRole('button', { name: 'Get a course car' }).click();
  await drive(A, 30);
  const pending1 = await until(async () => (await brakeState(B))?.pending, 15000);
  check('3 · the game measures from the first brake input until the car stops; the recorder sees the reading', !!pending1 && Number(pending1.speed) >= 28 && Number(pending1.distance) > 2, JSON.stringify(pending1));
  const denied = await A.mp(async (id) => globalThis.__ilmMp.request({ t: 'brake.record', runId: id }), (await A.state()).activeRunId);
  check('3 · only the recorder can record the driver’s run', !denied.ok && /records/.test(denied.error ?? ''), denied.error);
  await B.page.bringToFront();
  await B.page.locator('.braking, .brake-chip').getByRole('button', { name: 'Record this run' }).first().click();
  await until(async () => (await brakeState(A))?.runs.length === 1, 10000);
  // ---------------------------------------------------------------- run 2: roles swap
  await A.page.bringToFront();
  await A.page.keyboard.press('e'); // out of the course car, and hand it back so the strip is clear
  await sleep(800);
  const aCar = await A.mp(() => globalThis.__ilmMp.allCars().find((c) => c.kind === 'course' && c.ownerId === globalThis.__ilmMp.you)?.rentalId);
  if (aCar) await A.mp(async (id) => globalThis.__ilmMp.request({ t: 'car.return', rentalId: id }), aCar);
  await B.page.bringToFront();
  const st1 = await brakeState(B);
  check('4 · the roles swap: Bekzod drives run 2 and Aziza records', st1.runs.length === 1 && st1.drivers[1] === B.id);
  await B.page.locator('.braking').getByRole('button', { name: 'Get a course car' }).click();
  await drive(B, 42);
  const pending2 = await until(async () => (await brakeState(A))?.pending, 15000);
  await A.page.bringToFront();
  if (!(await A.page.locator('.braking, .brake-chip').getByRole('button', { name: 'Record this run' }).first().isVisible().catch(() => false))) await A.page.locator('.brake-chip').getByRole('button', { name: 'Open the mission' }).click().catch(() => {});
  await A.page.locator('.braking, .brake-chip').getByRole('button', { name: 'Record this run' }).first().click();
  const done = await until(async () => { const s = await brakeState(A); return s?.done ? s : null; }, 10000);
  check('5 · both runs fill the table (different speeds) and the step unlocks', !!done && done.runs.length === 2 && Number(done.runs[1].speed) > Number(done.runs[0].speed), JSON.stringify(done?.runs.map((r) => [r.speed, r.distance])));
  await A.page.screenshot({ path: `${shots}/brake-01-table.png` });
  // ---------------------------------------------------------------- generated questions from the recorded values
  const runs = done.runs.map((r) => ({ speedKmh: Number(r.speed), distanceM: Number(r.distance), driver: r.driverName }));
  const expected = brakingQuestions(runs[0], runs[1]);
  const answered = {};
  for (const [s, answers] of [[A, [expected[0].answer, expected[1].answer]], [B, [expected[0].answer, '1']]]) {
    await s.page.bringToFront();
    if (!(await s.page.locator('.runner:not(.travel)').isVisible().catch(() => false))) await s.page.locator('.brake-chip').getByRole('button', { name: 'Open the mission' }).click().catch(() => {});
    await travelIfNeeded(s.page);
    await s.page.locator('.runner .braking').waitFor({ timeout: 15000 });
    await until(() => footNext(s.page).isEnabled(), 10000);
    await footNext(s.page).click();
    for (let i = 0; i < 2; i++) {
      const stem = s.page.locator('.runner p.stem').first();
      await until(async () => /km\/h/.test((await stem.textContent().catch(() => '')) ?? ''), 15000);
      const text = await stem.textContent();
      answered[`${s.name}${i}`] = text;
      await s.page.locator('.runner .spr input').fill(answers[i]);
      await s.page.getByRole('button', { name: 'Submit' }).click();
      await s.page.locator('.runner .feedback').waitFor({ timeout: 15000 });
      if (i === 0) { await footNext(s.page).click(); await travelIfNeeded(s.page); }
    }
  }
  const stemOk = [0, 1].every((i) => answered[`Aziza${i}`]?.includes(`${done.runs[0].speed} km/h`) && answered[`Aziza${i}`]?.includes('Measurements from the game simulation'));
  check('6 · each question is built from the recorded numbers exactly as shown in the table', stemOk && answered.Aziza0.includes(`${done.runs[0].distance} meters`) && answered.Aziza1.includes(`${done.runs[1].speed} km/h`), answered.Aziza0?.slice(0, 140));
  check('6 · questions name the drivers (Aziza, Bekzod), never an account id', answered.Aziza0.includes('Aziza') && answered.Aziza1.includes('Bekzod') && !Object.values(answered).some((t) => /u_[0-9a-f]{6}/.test(t)));
  const sa = await A.state(), sb = await B.state();
  check('7 · the key matches the displayed values: Aziza’s worked answers are marked correct and credited', !!sa.credits['tk-brake-01'] && !!sa.credits['tk-brake-02'], `expected ${expected[0].answer}, ${expected[1].answer}`);
  check('7 · credit stays individual: Bekzod’s wrong second answer is not credited, his correct first one is', !!sb.credits['tk-brake-01'] && !sb.credits['tk-brake-02']);
  const stemB = await B.api(`/api/mp/generated?runId=${encodeURIComponent(sb.activeRunId ?? Object.keys(sb.runs).pop())}&stepId=q-tk-brake-01`);
  check('7 · the browser only ever receives the question, never the answer key', stemB.status === 200 && !('answer' in stemB.json) && !('accepted' in stemB.json));
  await A.page.screenshot({ path: `${shots}/brake-02-question.png` });
  check('the server logged no errors', !/Error|Exception/.test(srv.log.replace(/ExperimentalWarning[^\n]*/g, '')), (srv.log.match(/.*(Error|Exception).*/) ?? [''])[0].slice(0, 160));
} catch (e) { check('unexpected error', false, String(e?.message ?? e).split('\n')[0]); for (const s of [A, B]) if (s) await s.page.screenshot({ path: `${shots}/brake-fail-${s.name}.png` }).catch(() => {}); }
const ok = summary();
await browser.close().catch(() => {});
await srv.stop();
process.exit(ok ? 0 : 1);
