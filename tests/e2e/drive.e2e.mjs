// End-to-end: two signed-in students drive in Tashkent. Rental at the metro (price, seats and time shown
// first), a passenger, brake lights seen by the passenger before the car stops, chat that never drives
// the car, a curb bump vs a metal scrape, a car-to-car hit on the course with one shared outcome, Return
// to road, a driver who drops out, two students reaching for the wheel at once, and touch pedals that let
// go when the phone keyboard opens.  Run: node build.mjs && node tests/e2e/drive.e2e.mjs
import { check, launch, owner, shots, sleep, startServer, student, summary, until } from './lib.mjs';

const CODE = 'drive-e2e-1234';
const srv = await startServer(4201, CODE);
const O = await owner(srv.base, CODE);
const cfg = (await O.call('/api/admin/mp')).json.config;
await O.call('/api/admin/mp/config', { config: { ...cfg, features: { ...cfg.features, rentals: true, course: true, police: true, arena: true } } });
const browser = await launch();
let A, B, D, P;
const fail = async (e) => { check('unexpected error', false, String(e?.message ?? e).split('\n')[0]); for (const s of [A, B, D, P]) if (s) await s.page.screenshot({ path: `${shots}/drive-fail-${s.name}.png` }).catch(() => {}); };
const hud = (s) => s.mp(() => globalThis.__ilmWorld?.driveHud());
const myCar = (s) => s.mp(() => { const m = globalThis.__ilmMp; return m.allCars().find((c) => c.seats.some((x) => x?.id === m.you)) ?? null; });
const place = (s, x, z, h) => s.mp(([x2, z2, h2]) => { const w = globalThis.__ilmWorld; w.placeCar(w.drive.id, x2, z2, h2); w.resetCamera(); }, [x, z, h]);
const soundLog = (s) => s.mp(() => globalThis.__ilmSound.log.map((e) => `${e.type}:${e.detail}`));
const simPose = (s) => s.mp(() => { const m = globalThis.__ilmWorld.sim; return m ? { x: m.x, z: m.z, h: m.h, kmh: m.kmh } : null; });
async function holdUntil(s, key, pred, ms = 40000) { await s.page.bringToFront(); await s.page.keyboard.down(key); const ok = await until(pred, ms, 250); await s.page.keyboard.up(key); return ok; }
async function stop(s) { await holdUntil(s, 's', async () => ((await hud(s))?.kmh ?? 0) < 0.5, 20000); }

try {
  A = await student(browser, srv.base, 'Aziza', { viewport: { width: 820, height: 520 } });
  B = await student(browser, srv.base, 'Bekzod', { viewport: { width: 820, height: 520 } });
  D = await student(browser, srv.base, 'Dilnoza', { lite: true });
  await O.call('/api/admin/mp/coins', { userId: A.id, delta: 100, reason: 'test coins' });
  const g = (await A.api('/api/mp/groups', {})).json;
  await B.api('/api/mp/join', { code: g.code }); await D.api('/api/mp/join', { code: g.code });
  await A.enter(); await B.enter(); await D.enter();

  // ---------------------------------------------------------------- 1. rent at the kiosk by the metro
  await A.page.bringToFront();
  await A.mp(() => globalThis.__ilmWorld.teleportTo(146.5, 17.2, 0));
  await A.page.locator('.interact', { hasText: 'Rent a car' }).waitFor({ timeout: 20000 });
  await A.page.keyboard.press('e');
  const item = A.page.locator('.shop-item', { hasText: 'Rental sedan' });
  await item.waitFor({ timeout: 15000 });
  const itemText = await item.textContent();
  await item.getByRole('button').click();
  const dlg = await A.page.locator('.confirm-dlg').textContent();
  check('1 · the kiosk shows the sedan’s price, seats and rental time before paying', /15/.test(itemText) && /4 seats/.test(dlg) && /10 minutes/.test(dlg) && /15 Ilm Coins/.test(dlg), dlg.slice(0, 120));
  await A.page.locator('.confirm-dlg').getByRole('button', { name: 'Rent it' }).click();
  await A.page.locator('.drive-dash').waitFor({ timeout: 20000 });
  const car = await myCar(A);
  check('1 · the car waits in a bay at the rental point, and the renter is in the driver’s seat', car.x > 112 && car.x < 148 && car.z > 17 && car.z < 35 && car.seats[0]?.id === A.id, `${car.x},${car.z}`);
  // ---------------------------------------------------------------- 2. a passenger in a separate seat
  await B.page.bringToFront();
  await B.page.locator('.hud-nav .nav-btn', { hasText: 'Friends' }).click();
  await B.page.getByRole('button', { name: 'Ride along' }).click();
  await B.page.locator('.car-panel').waitFor({ timeout: 15000 });
  if (await B.page.locator('.car-panel.mini').count()) await B.page.locator('.car-panel.mini').click();
  await B.page.locator('.car-panel', { hasText: 'Seat 2: You' }).waitFor({ timeout: 15000 });
  const seatsA = (await myCar(A)).seats.map((x) => x?.id ?? null), seatsB = (await myCar(B)).seats.map((x) => x?.id ?? null);
  check('2 · both students see the same car and seats (driver and seat 2)', JSON.stringify(seatsA) === JSON.stringify(seatsB) && seatsB[1] === B.id);
  // ---------------------------------------------------------------- 3. brake lights before the car stops
  await place(A, 100, 5, Math.PI / 2); // on the avenue, heading east
  await A.page.keyboard.press('r');
  const fast = await holdUntil(A, 'w', async () => ((await hud(A))?.kmh ?? 0) >= 15);
  await A.page.keyboard.down('s');
  const seen = await until(() => B.mp((id) => { const c = globalThis.__ilmWorld.carObjs.get(id); const em = c?.model['brakeMesh'].material.emissive; return c && (c.flags & 1) && em[0] > 1 ? { s: c.ts } : null; }, car.rentalId), 4000, 50);
  check('3 · the passenger sees the brake lights come on while the car is still moving', !!fast && !!seen && seen.s > 0.5, JSON.stringify(seen));
  await until(async () => ((await hud(A))?.kmh ?? 1) < 0.5, 20000);
  await A.page.keyboard.up('s');
  await sleep(1500);
  const pa = await simPose(A);
  const pb = await B.mp((id) => { const c = globalThis.__ilmWorld.carObjs.get(id); return { x: c.x, z: c.z }; }, car.rentalId);
  check('3 · driver and passenger see the car in the same place', Math.hypot(pa.x - pb.x, pa.z - pb.z) < 1.5, `${pa.x.toFixed(1)},${pa.z.toFixed(1)} / ${pb.x.toFixed(1)},${pb.z.toFixed(1)}`);
  await A.page.screenshot({ path: `${shots}/drive-01-driver.png` });
  await B.page.bringToFront(); await B.page.screenshot({ path: `${shots}/drive-02-passenger.png` });
  // ---------------------------------------------------------------- 4. chat never drives the car
  await A.page.bringToFront();
  await A.page.keyboard.down('w');
  await sleep(400);
  await A.page.locator('.chat-fab').click();
  const box = A.page.locator('.chat-dock input[aria-label="Message your group"]');
  await box.waitFor();
  const focused = await box.evaluate((el) => el === document.activeElement);
  const pedals = await A.mp(() => ({ ...globalThis.__ilmWorld.pedals }));
  const before = await simPose(A);
  await A.page.keyboard.type('wwww aaaa ssss dddd go!');
  await A.page.keyboard.press('Enter');
  await A.page.keyboard.up('w');
  await sleep(1000);
  const after = await simPose(A);
  const dh = Math.abs(after.h - before.h);
  check('4 · opening chat focuses the message box and releases the held gas at once', focused && pedals.gas === 0 && pedals.brake === 0 && pedals.steer === 0, JSON.stringify(pedals));
  check('4 · typing W A S D in chat never accelerates or steers the car (it only coasts)', after.kmh <= before.kmh + 0.5 && dh < 0.03, `${before.kmh.toFixed(1)} → ${after.kmh.toFixed(1)} km/h, heading change ${dh.toFixed(3)}`);
  await A.page.locator('.chat-dock .icon-btn[aria-label="Close chat"]').click().catch(() => A.page.keyboard.press('Escape'));
  await stop(A);
  // ---------------------------------------------------------------- 5. curb bump vs metal scrape (course car)
  await B.mp(async (id) => globalThis.__ilmMp.request({ t: 'car.exit', rentalId: id }), car.rentalId);
  await A.page.bringToFront();
  await A.page.keyboard.press('e'); // get out of the rental
  await until(() => A.mp(() => !globalThis.__ilmWorld.drive), 8000);
  await sleep(800);
  let cc = await A.mp(async () => globalThis.__ilmMp.request({ t: 'car.course' }));
  if (!cc.ok) { await sleep(1500); cc = await A.mp(async () => globalThis.__ilmMp.request({ t: 'car.course' })); }
  await until(() => A.mp(() => !!globalThis.__ilmWorld.drive), 15000);
  const courseA = await myCar(A);
  check('5 · a free course car (no coins) waits at the course start bays', cc.ok && courseA?.kind === 'course' && courseA.x > 140 && courseA.x < 170);
  const n0 = (await soundLog(A)).length;
  await place(A, 196, -176, Math.PI / 2);
  await holdUntil(A, 'w', async () => (await soundLog(A)).slice(n0).filter((e) => e.startsWith('curb')).length >= 2, 30000);
  await stop(A);
  const curbLog = (await soundLog(A)).slice(n0);
  check('5 · driving onto the low curb island gives tyre thumps, not a crash', curbLog.filter((e) => e.startsWith('curb')).length >= 2 && !curbLog.some((e) => e.startsWith('impact')), curbLog.slice(0, 6).join(' '));
  const n1 = (await soundLog(A)).length;
  await place(A, 182, -118.4, Math.PI / 2 + 0.14);
  await A.page.keyboard.down('w');
  const started = await until(async () => (await soundLog(A)).slice(n1).find((e) => e.startsWith('scrape-start')), 30000, 200);
  await A.page.keyboard.down('d');
  const stopped = await until(async () => (await soundLog(A)).slice(n1).find((e) => e.startsWith('scrape-stop')), 15000, 200);
  await A.page.keyboard.up('d'); await A.page.keyboard.up('w');
  await stop(A);
  check('5 · a sideswipe on the metal guard rail scrapes (a different sound) and stops when contact ends', !!started && /metal/.test(started) && !!stopped, `${started} → ${stopped}`);
  // ---------------------------------------------------------------- 6. car-to-car contact with one shared outcome
  await D.mp(async (id) => globalThis.__ilmMp.request({ t: 'car.enter', rentalId: id }), courseA.rentalId);
  await B.page.bringToFront();
  await B.mp(async () => globalThis.__ilmMp.request({ t: 'car.course' }));
  await until(() => B.mp(() => !!globalThis.__ilmWorld.drive), 15000);
  const courseB = await myCar(B);
  // B waits on the course; A drives into B (only the front tab runs at full speed in this test browser).
  await place(B, 240, -154, -Math.PI / 2);
  await sleep(1200);
  await A.page.bringToFront();
  await place(A, 220, -154, Math.PI / 2);
  await sleep(800);
  await A.page.keyboard.down('w');
  const hitA = await until(() => A.mp(() => globalThis.__ilmMp.impacts.length > 0), 40000, 300);
  await A.page.keyboard.up('w');
  await sleep(2500);
  const view = (s) => s.mp(([a, b]) => { const m = globalThis.__ilmMp; const cs = m.allCars(); return { ids: m.impacts.map((e) => e.id).sort(), a: cs.find((c) => c.rentalId === a)?.damage, b: cs.find((c) => c.rentalId === b)?.damage }; }, [courseA.rentalId, courseB.rentalId]);
  const vA = await view(A), vB = await view(B), vD = await view(D);
  const same = JSON.stringify(vA) === JSON.stringify(vB) && JSON.stringify(vA) === JSON.stringify(vD);
  check('6 · two course cars collide: both drivers and the passenger get the same confirmed hit and damage', !!hitA && vA.ids.length >= 1 && same, JSON.stringify(vA).slice(0, 160));
  const dmg = (x) => (x ? x.front + x.rear + x.left + x.right : 0);
  check('6 · a strong hit leaves temporary cosmetic damage on both cars', dmg(vA.a) > 0 && dmg(vA.b) > 0, JSON.stringify(vA.a) + JSON.stringify(vA.b));
  const shownDamage = await A.mp((id) => { const c = globalThis.__ilmWorld.carObjs.get(id); return Object.values(c.model['scuffs']).some((n) => n.visible); }, courseA.rentalId);
  check('6 · the dents and scuffs show on the car model', shownDamage);
  await A.page.bringToFront(); await A.page.screenshot({ path: `${shots}/drive-03-collision.png` });
  // ---------------------------------------------------------------- 7. Return to road keeps time and passengers
  const beforeRec = await myCar(A);
  const moreBtn = A.page.locator('.drive-dash [aria-label="More car controls"]');
  if (await moreBtn.count()) await moreBtn.click();
  await A.page.locator('.drive-dash').getByRole('button', { name: 'Return to road' }).first().click();
  const rec = await until(async () => { const p = await simPose(A); return p && p.x > 148 && p.x < 156 ? p : null; }, 10000);
  const afterRec = await myCar(D);
  check('7 · “Return to road” puts the car on a clear recovery spot, with the same passengers and rental time', !!rec && afterRec.endsAt === beforeRec.endsAt && JSON.stringify(afterRec.seats.map((x) => x?.id ?? null)) === JSON.stringify(beforeRec.seats.map((x) => x?.id ?? null)), JSON.stringify(rec));
  // ---------------------------------------------------------------- 8. the driver drops out: passengers can carry on
  await A.page.close();
  const parked = await until(() => D.mp((id) => { const c = globalThis.__ilmMp.allCars().find((x) => x.rentalId === id); return c && !c.seats[0]; }, courseA.rentalId), 20000, 300);
  const take = await D.mp(async (id) => globalThis.__ilmMp.request({ t: 'car.drive', rentalId: id }), courseA.rentalId);
  const back = await D.mp(async (id) => { await new Promise((r) => setTimeout(r, 4200)); return globalThis.__ilmMp.request({ t: 'car.recover', rentalId: id }); }, courseA.rentalId);
  check('8 · when the driver drops out the car stops, and the passenger can take the wheel and return to the road', !!parked && take.ok && back.ok, `${JSON.stringify(take)} ${JSON.stringify(back)}`);
  await A.newPage();
  await A.enter();
  // ---------------------------------------------------------------- 9. two students reach for the wheel at once
  await B.mp(async (id) => globalThis.__ilmMp.request({ t: 'car.exit', rentalId: id }), courseB.rentalId);
  await D.mp(async (id) => globalThis.__ilmMp.request({ t: 'car.exit', rentalId: id }), courseA.rentalId);
  await A.mp(async (id) => globalThis.__ilmMp.request({ t: 'car.enter', rentalId: id }), courseB.rentalId);
  await D.mp(async (id) => globalThis.__ilmMp.request({ t: 'car.enter', rentalId: id }), courseB.rentalId);
  const [ra, rd] = await Promise.all([A.mp(async (id) => globalThis.__ilmMp.request({ t: 'car.drive', rentalId: id }), courseB.rentalId), D.mp(async (id) => globalThis.__ilmMp.request({ t: 'car.drive', rentalId: id }), courseB.rentalId)]);
  const driver = await until(() => B.mp((id) => globalThis.__ilmMp.allCars().find((c) => c.rentalId === id)?.seats[0]?.id, courseB.rentalId), 5000);
  check('9 · two students tap “Drive” at the same moment: exactly one gets the wheel, the other is told who is driving', [ra.ok, rd.ok].filter(Boolean).length === 1 && (driver === A.id || driver === D.id) && /driving/.test((ra.ok ? rd : ra).error ?? ''), `${JSON.stringify(ra)} ${JSON.stringify(rd)}`);
  // ---------------------------------------------------------------- 10. phone: touch pedals let go when the keyboard opens
  P = await student(browser, srv.base, 'Parvina', { viewport: { width: 390, height: 844 }, touch: true });
  await P.api('/api/mp/join', { code: g.code });
  await P.enter();
  await P.page.bringToFront();
  await P.mp(async () => globalThis.__ilmMp.request({ t: 'car.course' }));
  await P.page.locator('.pedal.gas').waitFor({ timeout: 20000 });
  check('10 · phone: large steering pad and brake/gas pedals replace the joystick while driving', await P.page.locator('.steer-pad').isVisible() && await P.page.locator('.pedal.brake').isVisible());
  const gb = await P.page.locator('.pedal.gas').boundingBox();
  await P.page.locator('.pedal.gas').dispatchEvent('pointerdown', { pointerId: 7, clientX: gb.x + 20, clientY: gb.y + 20, isPrimary: true, bubbles: true });
  const pressed = await until(() => P.mp(() => globalThis.__ilmWorld.pedals.gas === 1), 3000, 100);
  await P.page.locator('.chat-fab.touch').click();
  await P.page.locator('.chat-dock input[aria-label="Message your group"]').first().focus();
  const released = await until(() => P.mp(() => globalThis.__ilmWorld.pedals.gas === 0), 3000, 100);
  check('10 · phone: holding the gas, then opening the chat keyboard, never leaves the accelerator pressed', !!pressed && !!released);
  await P.page.screenshot({ path: `${shots}/drive-04-phone-chat.png` });
  await P.page.locator('.chat-dock .icon-btn[aria-label="Close chat"]').click().catch(() => {});
  await P.page.waitForTimeout(800);
  await P.page.screenshot({ path: `${shots}/drive-05-phone-driving.png` });
  // ---------------------------------------------------------------- no errors
  check('the server logged no errors', !/Error|Exception/.test(srv.log.replace(/ExperimentalWarning[^\n]*/g, '')), (srv.log.match(/.*(Error|Exception).*/) ?? [''])[0].slice(0, 160));
} catch (e) { await fail(e); }
const ok = summary();
await browser.close().catch(() => {});
await srv.stop();
process.exit(ok ? 0 : 1);
