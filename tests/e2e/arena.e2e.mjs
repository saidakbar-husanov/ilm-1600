// End-to-end: blaster tag with two students and an outsider. Warm-up target, teams and score limit,
// a wall that blocks a shot, a tag the server confirms exactly once (even when the same pulse is resent),
// distinct feedback for wall / target / tag, a student outside the arena unaffected, a reconnect mid-round,
// and leaving back to the city.  Run: node build.mjs && node tests/e2e/arena.e2e.mjs
import { check, launch, owner, shots, sleep, startServer, student, summary, until } from './lib.mjs';

const CODE = 'arena-e2e-1234';
const srv = await startServer(4202, CODE);
const O = await owner(srv.base, CODE);
const cfg = (await O.call('/api/admin/mp')).json.config;
await O.call('/api/admin/mp/config', { config: { ...cfg, features: { ...cfg.features, arena: true } } });
const browser = await launch();
let A, B, C;
const put = (s, x, z, aim) => s.mp(([x2, z2, a]) => { const w = globalThis.__ilmWorld; w.teleportTo(x2, z2, a); w.cam.yaw = a - Math.PI; w.cam.lastLook = 1e12; }, [x, z, aim]);
const logOf = (s) => s.mp(() => globalThis.__ilmSound.log.map((e) => e.type));
const arena = (s) => s.mp(() => { const a = globalThis.__ilmMp.arena; return a && { state: a.state, score: a.score, scoreLimit: a.scoreLimit, players: a.players.map((p) => ({ id: p.id, team: p.team, tags: p.tags, tagged: p.tagged, alive: p.alive })) }; });
const lastOwnShot = (s) => s.mp(() => { const m = globalThis.__ilmMp; return [...m.shots].reverse().find((x) => x.from === m.you) ?? null; });
async function fire(s) { await s.page.bringToFront(); await s.page.keyboard.press('f'); }

try {
  A = await student(browser, srv.base, 'Aziza', { viewport: { width: 900, height: 620 } });
  B = await student(browser, srv.base, 'Bekzod', { viewport: { width: 900, height: 620 } });
  C = await student(browser, srv.base, 'Charos', { lite: true });
  for (const s of [A, B]) await O.call('/api/admin/mp/coins', { userId: s.id, delta: 40, reason: 'test coins' });
  const g = (await A.api('/api/mp/groups', {})).json;
  await B.api('/api/mp/join', { code: g.code });
  await A.enter(); await B.enter(); await C.enter();
  const cBefore = { state: await C.state(), coins: (await C.api('/api/mp/ledger')).json.coins };
  // ---------------------------------------------------------------- A joins alone: the warm-up target
  await A.api('/api/mp/shop/buy', { itemId: 'blaster-splash', requestId: 'req-arena-a-001' });
  await A.page.bringToFront();
  await A.page.locator('.hud-nav .nav-btn', { hasText: 'Shop' }).click();
  await A.page.getByRole('button', { name: 'Go to the blaster arena' }).click();
  await A.page.locator('.arena-board').waitFor({ timeout: 30000 });
  await until(() => A.mp(() => !!globalThis.__ilmWorld && globalThis.__ilmWorld.aimMode), 30000);
  check('1 · a first-timer gets the warm-up card with training targets before any match', await A.page.locator('.warmup', { hasText: 'Warm-up' }).isVisible());
  await put(A, -42, -30, -Math.PI / 2); // facing the west wall, target t2 at (-50, -30)
  await sleep(1200);
  const l0 = (await logOf(A)).length;
  await fire(A);
  const practice = await until(() => A.mp(() => globalThis.__ilmMp.practice), 8000);
  await sleep(800);
  const tLog = (await logOf(A)).slice(l0);
  check('1 · hitting the training target counts (server) and rings once (no double sound)', practice === 1 && tLog.filter((t) => t === 'hit-target').length === 1 && tLog.includes('fire'), tLog.join(' '));
  // ---------------------------------------------------------------- B joins: teams, score limit
  await B.api('/api/mp/shop/buy', { itemId: 'blaster-comet', requestId: 'req-arena-b-001' });
  await B.mp(async () => globalThis.__ilmMp.request({ t: 'arena.join' }));
  const st = await until(async () => { const a = await arena(A); return a?.state === 'playing' ? a : null; }, 15000);
  const teams = st?.players.map((p) => p.team).sort().join('');
  check('2 · a second player starts a round: one per team, first to the score limit', !!st && teams === 'AB' && st.scoreLimit === 10, JSON.stringify(st));
  await until(() => B.mp(() => !!globalThis.__ilmWorld && globalThis.__ilmWorld.aimMode), 30000);
  // ---------------------------------------------------------------- a wall blocks a shot
  await put(B, -12, -18, Math.PI / 2); await B.page.bringToFront(); await sleep(900);
  await put(A, -28, -18, Math.PI / 2); await A.page.bringToFront(); await sleep(900);
  const l1 = (await logOf(A)).length;
  await fire(A);
  const blocked = await until(async () => { const s = await lastOwnShot(A); return s && s.impact.kind !== 'target' ? s : null; }, 8000);
  await sleep(500);
  const afterWall = await arena(A);
  check('3 · a concrete block between the players stops the pulse: no tag', blocked?.impact.kind === 'concrete' && !blocked.hit && afterWall.score.A + afterWall.score.B === 0, JSON.stringify(blocked?.impact));
  check('3 · the wall hit has its own sound (and square dust chips)', (await logOf(A)).slice(l1).includes('hit-concrete'));
  await A.page.screenshot({ path: `${shots}/arena-01-wall.png` });
  // ---------------------------------------------------------------- a clear shot: one confirmed tag
  await sleep(600); // energy refills
  await put(B, -12, -6, Math.PI / 2); await B.page.bringToFront(); await sleep(900);
  await put(A, -28, -6, Math.PI / 2); await A.page.bringToFront(); await sleep(900);
  const l2 = (await logOf(A)).length;
  await fire(A);
  const tagShot = await until(async () => { const s = await lastOwnShot(A); return s?.hit ? s : null; }, 8000);
  await sleep(700);
  const afterTag = await arena(A);
  const meA = afterTag.players.find((p) => p.id === A.id), meB = afterTag.players.find((p) => p.id === B.id);
  check('4 · a clear shot tags the other player once the server confirms it', tagShot?.hit === B.id && meA.tags === 1 && meB.tagged === 1 && afterTag.score[meA.team] === 1, JSON.stringify(afterTag.score));
  const tLog2 = (await logOf(A)).slice(l2);
  check('4 · the confirmed tag has its own chime (and star burst), distinct from wall and target hits', tLog2.filter((t) => t === 'tag-confirmed').length === 1 && !tLog2.includes('hit-target'));
  check('4 · the tagged player hears they were tagged', (await logOf(B)).includes('tagged'));
  await A.page.screenshot({ path: `${shots}/arena-02-tag.png` });
  // the same pulse sent again (a resend after a network hiccup) never counts twice
  await sleep(2500); // B respawns
  await A.mp((sh) => globalThis.__ilmMp.send({ t: 'arena.fire', sid: sh.sid, h: sh.h }), tagShot);
  await sleep(1200);
  const again = await arena(A);
  check('5 · resending the same pulse id does not add a second tag', again.score[meA.team] === 1 && again.players.find((p) => p.id === A.id).tags === 1 && again.players.find((p) => p.id === B.id).tagged === 1, JSON.stringify(again.score));
  // ---------------------------------------------------------------- the outsider is unaffected
  const cAfter = { state: await C.state(), coins: (await C.api('/api/mp/ledger')).json.coins };
  const cMp = await C.mp(() => ({ shots: globalThis.__ilmMp.shots.length, arena: globalThis.__ilmMp.arena, joined: globalThis.__ilmMp.arenaJoined }));
  check('6 · a student outside the arena gets no arena traffic, and their progress and coins are untouched', cMp.shots === 0 && !cMp.arena && !cMp.joined && cAfter.coins === cBefore.coins && JSON.stringify(cAfter.state.credits) === JSON.stringify(cBefore.state.credits));
  const bState = await B.state();
  check('6 · being tagged never changes SAT progress', Object.keys(bState.credits).length === 0 && bState.xp === 0);
  // ---------------------------------------------------------------- reconnect during the round
  await B.page.close();
  await sleep(1500);
  await B.newPage();
  await B.enter();
  const back = await until(() => B.mp(() => { const m = globalThis.__ilmMp; return m.arenaJoined && m.arena ? { team: m.arenaTeam, score: m.arena.score } : null; }), 20000);
  check('7 · reconnecting mid-round puts the student back in the same match, team and score', !!back && back.team === meB.team && back.score[meA.team] === 1, JSON.stringify(back));
  // ---------------------------------------------------------------- leave back to the group
  await A.page.bringToFront();
  await A.page.getByRole('button', { name: 'Leave the arena' }).click();
  await A.page.locator('.arena-board').waitFor({ state: 'detached', timeout: 15000 });
  check('8 · “Leave the arena” returns the student to the city and the group at once', await A.page.locator('.hud-bottom').isVisible() && !(await A.mp(() => globalThis.__ilmMp.arenaJoined)));
  check('the server logged no errors', !/Error|Exception/.test(srv.log.replace(/ExperimentalWarning[^\n]*/g, '')), (srv.log.match(/.*(Error|Exception).*/) ?? [''])[0].slice(0, 160));
} catch (e) { check('unexpected error', false, String(e?.message ?? e).split('\n')[0]); for (const s of [A, B, C]) if (s) await s.page.screenshot({ path: `${shots}/arena-fail-${s.name}.png` }).catch(() => {}); }
const ok = summary();
await browser.close().catch(() => {});
await srv.stop();
process.exit(ok ? 0 : 1);
