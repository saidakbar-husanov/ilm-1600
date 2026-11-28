// Car physics: acceleration and stopping, the braking measurement, curb vs wall vs scrape, and car contact.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { VehicleSim, type Obstacle, type SimEnv, type SimEvent } from '../src/gfx/vehicle/sim';
import { brakingQuestions, plausibleRun, show1 } from '../src/content/drive';

const flat: SimEnv = { surfaceAt: () => 'asphalt', obstacles: () => [] };
const run = (sim: VehicleSim, secs: number, input: { gas: number; brake: number; steer: number }, env: SimEnv = flat) => {
  const ev: SimEvent[] = [];
  for (let t = 0; t < secs; t += 1 / 30) { sim.step(1 / 30, input, env); ev.push(...sim.events); }
  return ev;
};

test('accelerates smoothly, brakes to a reliable stop, and reverses only once stopped', () => {
  const car = new VehicleSim(0, 0, 0);
  run(car, 4, { gas: 1, brake: 0, steer: 0 });
  assert.ok(car.kmh > 35 && car.kmh < 61, `speed after 4 s: ${car.kmh}`);
  assert.ok(car.z > 15, 'moved forward (+z at heading 0)');
  const ev: SimEvent[] = [];
  for (let i = 0; i < 300 && car.speed !== 0; i++) { car.step(1 / 30, { gas: 0, brake: 1, steer: 0 }, flat); ev.push(...car.events); }
  run(car, 0.5, { gas: 0, brake: 1, steer: 0 });
  assert.equal(car.speed, 0, 'stops completely and stays stopped while the brake is held');
  assert.ok(car.braking > 0, 'brake lights stay on while the pedal is held');
  const brakeRun = ev.find((e) => e.type === 'brake-run');
  assert.ok(brakeRun && brakeRun.type === 'brake-run');
  // Measured from the first brake input: v²/(2d) is the braking deceleration (≈ 7.5 m/s² plus resistance).
  const v = brakeRun.speedKmh / 3.6, a = (v * v) / (2 * brakeRun.distanceM);
  assert.ok(a > 6.5 && a < 9.5, `deceleration ${a}`);
  assert.equal(plausibleRun(brakeRun.speedKmh, brakeRun.distanceM, brakeRun.durationS), null);
  run(car, 2, { gas: 0, brake: 1, steer: 0 });
  assert.equal(car.gear, 'R');
  assert.ok(car.speed < -0.5 && car.reversing, 'holding the brake once stopped reverses');
});

test('steering is speed-sensitive and the car leans out of the turn, then settles', () => {
  const slow = new VehicleSim(), fast = new VehicleSim();
  run(slow, 1.5, { gas: 0.4, brake: 0, steer: 0 });
  run(fast, 5, { gas: 1, brake: 0, steer: 0 });
  run(slow, 0.6, { gas: 0.2, brake: 0, steer: 1 });
  run(fast, 0.6, { gas: 0.2, brake: 0, steer: 1 });
  assert.ok(Math.abs(slow.steer) > Math.abs(fast.steer) * 1.3, `less lock at speed: ${slow.steer} vs ${fast.steer}`);
  assert.ok(Math.abs(fast.roll) > 0.01, 'body leans in the turn');
  run(fast, 4, { gas: 0, brake: 1, steer: 0 });
  assert.ok(Math.abs(fast.roll) < 0.01 && Math.abs(fast.pitch) < 0.02, 'settles when stopped');
});

const wall = (x: number, z: number, hw: number, hd: number, mat: Obstacle['mat'] = 'concrete'): Obstacle => ({ key: {}, kind: 'box', x, z, hw, hd, rot: 0, h: 0.9, mat });

test('a curb thumps, a head-on wall is one impact (not one per frame), and the car never passes through', () => {
  const curbEnv: SimEnv = { surfaceAt: (x, z) => (z > 8 ? 'sidewalk' : 'asphalt'), obstacles: () => [] };
  const car = new VehicleSim(0, 0, 0);
  const ev = run(car, 4, { gas: 0.6, brake: 0, steer: 0 }, curbEnv);
  const curbs = ev.filter((e) => e.type === 'curb');
  assert.ok(curbs.length >= 2 && curbs.every((e) => e.type === 'curb' && e.up), 'front then rear wheels climb the curb');
  assert.equal(ev.filter((e) => e.type === 'impact').length, 0, 'a curb is not a crash');
  assert.ok(car.z > 10, 'climbs a small curb rather than stopping or launching');
  const w = wall(0, 30, 6, 0.4);
  const env: SimEnv = { surfaceAt: () => 'asphalt', obstacles: () => [w] };
  const c2 = new VehicleSim(0, 0, 0);
  const ev2 = run(c2, 6, { gas: 1, brake: 0, steer: 0 }, env);
  assert.ok(ev2.filter((e) => e.type === 'impact').length >= 1, 'hits the wall');
  const resting = run(c2, 5, { gas: 1, brake: 0, steer: 0 }, env);
  assert.equal(resting.filter((e) => e.type === 'impact').length, 0, 'resting against the wall with the gas held adds no fresh impacts');
  assert.ok(c2.z + 2.3 <= 29.6 + 0.05, `stays on its side of the wall (front at ${c2.z + 2.3})`);
  assert.ok(c2.stuckFor > 1, 'pushing against a wall shows the stuck hint');
});

test('a sideswipe glances off, scrapes along the contact side and stops scraping when contact ends', () => {
  const rail = wall(1.4, 24, 0.15, 10, 'metal'); // runs along z (14..34), just right of the car's path
  const env: SimEnv = { surfaceAt: () => 'asphalt', obstacles: () => [rail] };
  const car = new VehicleSim(-2, 0, 0.12); // aimed slightly right, into the rail
  const ev = run(car, 9, { gas: 0.7, brake: 0, steer: 0 }, env);
  const scr = ev.filter((e) => e.type === 'scrape');
  assert.ok(scr.some((e) => e.type === 'scrape' && e.state === 'start' && e.side === 'right' && e.mat === 'metal'), JSON.stringify(scr.slice(0, 3)));
  assert.ok(scr.some((e) => e.type === 'scrape' && e.state === 'stop'), 'scrape ends');
  assert.ok(car.x < 1.4 - 0.15 - 0.8, 'never crosses the rail');
});

test('two cars that collide on the course both respond', () => {
  const a = new VehicleSim(0, 0, Math.PI / 2), b = new VehicleSim(14, 0, -Math.PI / 2);
  const evA: SimEvent[] = [], evB: SimEvent[] = [];
  for (let t = 0; t < 4; t += 1 / 30) {
    const ea: SimEnv = { ...flat, others: [{ id: 'b', x: b.x, z: b.z, h: b.h, vx: b.vx, vz: b.vz }] };
    const eb: SimEnv = { ...flat, others: [{ id: 'a', x: a.x, z: a.z, h: a.h, vx: a.vx, vz: a.vz }] };
    a.step(1 / 30, { gas: 1, brake: 0, steer: 0 }, ea); b.step(1 / 30, { gas: 1, brake: 0, steer: 0 }, eb);
    evA.push(...a.events); evB.push(...b.events);
  }
  const ia = evA.filter((e) => e.type === 'impact'), ib = evB.filter((e) => e.type === 'impact');
  assert.ok(ia.length >= 1 && ib.length >= 1, 'both feel the hit');
  assert.ok(ia[0].type === 'impact' && ia[0].other === 'b' && ia[0].side === 'front');
  assert.ok(b.x - a.x > 4.4, 'they do not pass through each other');
});

test('braking questions are built from the displayed (rounded) numbers', () => {
  const [q1, q2] = brakingQuestions({ speedKmh: 36.04, distanceM: 6.666, driver: 'Aziza' }, { speedKmh: 45.96, distanceM: 10.94, driver: 'Bekzod' });
  assert.ok(q1.stem.includes('36.0 km/h') && q1.stem.includes('6.7 meters'), q1.stem);
  // From 36.0 km/h = 10 m/s and 6.7 m: a = 100 / 13.4 = 7.46… → 7.5
  assert.equal(q1.answer, '7.5');
  assert.ok(q1.accepted.includes('7.5'));
  // d2 = 6.7 × (46.0 / 36.0)² = 10.939… → 10.9
  assert.equal(q2.answer, '10.9');
  assert.equal(show1(9.95), '10.0');
  assert.ok(brakingQuestions({ speedKmh: 36, distanceM: 8, driver: 'A' }, { speedKmh: 36, distanceM: 8, driver: 'B' })[1].accepted.includes('8'), 'a trailing zero may be dropped');
});
