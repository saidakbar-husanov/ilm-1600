// Driving: handling presets, the Tashkent metro district layout, traffic signals and the braking-test maths.
// Shared by the game (physics, scene, HUD) and the server (rental bays, course cars, recovery points,
// measurement checks and generated questions), so both always agree on where things are.

export type HandlingPreset = 'gentle' | 'standard' | 'sporty';
export interface Handling {
  /** Top speed forward / in reverse, m/s. */
  maxSpeed: number; maxReverse: number;
  /** Engine acceleration at low speed, service-brake and engine-brake deceleration, m/s². */
  accel: number; brake: number; engineBrake: number;
  /** Steering lock at walking pace (rad), how fast the wheel turns (rad/s), and the speed (m/s) at which lock halves. */
  steerMax: number; steerRate: number; steerHalfAt: number;
  /** Tyre grip as a fraction of g on dry asphalt. */
  grip: number;
  /** Suspension stiffness and damping (per wheel, normalised). */
  spring: number; damping: number;
}
export const HANDLING: Record<HandlingPreset, Handling> = {
  gentle: { maxSpeed: 13.9, maxReverse: 3.5, accel: 2.6, brake: 6.5, engineBrake: 0.9, steerMax: 0.6, steerRate: 2.4, steerHalfAt: 11, grip: 0.85, spring: 70, damping: 11 },
  standard: { maxSpeed: 16.7, maxReverse: 4.2, accel: 3.3, brake: 7.5, engineBrake: 1.0, steerMax: 0.58, steerRate: 2.8, steerHalfAt: 12, grip: 0.9, spring: 80, damping: 12 },
  sporty: { maxSpeed: 22.2, maxReverse: 5, accel: 4.4, brake: 8.6, engineBrake: 1.2, steerMax: 0.55, steerRate: 3.2, steerHalfAt: 14, grip: 0.95, spring: 95, damping: 13 },
};
/** The rental sedan: 4.6 m long, 1.84 m wide, 2.7 m wheelbase. */
export const SEDAN = { halfL: 2.3, halfW: 0.92, wheelBase: 2.7, track: 1.56, wheelR: 0.33, rideH: 0.36 };

export type Surface = 'asphalt' | 'sidewalk' | 'lot' | 'course' | 'paving' | 'grass';
/** Grip multiplier and rolling resistance (m/s²) per surface. Sidewalks are raised by a 16 cm curb. */
export const SURFACE: Record<Surface, { grip: number; roll: number; height: number; rough: number }> = {
  asphalt: { grip: 1, roll: 0.12, height: 0, rough: 0.2 },
  lot: { grip: 1, roll: 0.14, height: 0, rough: 0.25 },
  course: { grip: 1, roll: 0.12, height: 0, rough: 0.15 },
  sidewalk: { grip: 0.82, roll: 0.3, height: 0.16, rough: 0.7 },
  paving: { grip: 0.8, roll: 0.3, height: 0, rough: 0.8 },
  grass: { grip: 0.55, roll: 0.9, height: 0, rough: 1 },
};

export interface Box2 { x: number; z: number; hw: number; hd: number; rot?: number }
export interface Spot { x: number; z: number; h: number }
export type BarrierMat = 'concrete' | 'metal' | 'shield' | 'car' | 'stone';
export interface Barrier extends Box2 { h: number; mat: BarrierMat }
export interface Signal { id: string; x: number; z: number; /** Which traffic direction this junction serves first. */ axis: 'x' | 'z'; offset: number; /** Pedestrian crossing (cars stop, people cross). */ ped?: boolean }

const H_EAST = Math.PI / 2, H_WEST = -Math.PI / 2, H_NORTH = 0, H_SOUTH = Math.PI;

/** Tashkent metro district: rental point, signals, protected plazas, the Herald arrival and the closed course. */
export const TASHKENT = {
  /** The area the district builder owns (random city blocks stay out). */
  area: { minX: 40, maxX: 310, minZ: -212, maxZ: 152 },
  streets: [
    { x0: 160, z0: 10, x1: 160, z1: 150, w: 12 }, // Gazeta ko'chasi, north to the Herald
    { x0: 160, z0: -10, x1: 160, z1: -80, w: 12 }, // Avtodrom ko'chasi, south to the course gate
  ],
  rentalLot: { x: 130, z: 26, hw: 18, hd: 9 } as Box2,
  rentalDriveway: { x: 130, z: 15.5, hw: 6, hd: 2.2 } as Box2,
  rentalBays: Array.from({ length: 9 }, (_, i) => ({ x: 115.4 + i * 3.4, z: 31, h: H_SOUTH })) as Spot[],
  kiosk: { x: 146.5, z: 20.5 },
  heraldLot: { x: 190, z: 42, hw: 18, hd: 16 } as Box2,
  heraldDriveway: { x: 168.5, z: 42, hw: 2.8, hd: 6 } as Box2,
  heraldBays: Array.from({ length: 9 }, (_, i) => ({ x: 176 + i * 3.4, z: 53.5, h: H_NORTH })) as Spot[],
  heraldEntrance: { x: 190, z: 72 },
  /** People gather here: cars are kept out by bollards, and cars ghost through each other everywhere in the city. */
  plazas: [
    { x: 92, z: 28, hw: 18, hd: 11 }, // metro plaza
    { x: 190, z: 71, hw: 18, hd: 10 }, // Herald forecourt
    { x: 215, z: -22, hw: 16, hd: 7 }, // arena gate
  ] as Box2[],
  bollards: [
    ...line(74, 16.5, 110, 16.5, 2.4),
    ...line(172, 61, 208, 61, 2.4), ...line(170.5, 62, 170.5, 81, 2.4),
    ...line(199, -15.8, 231, -15.8, 2.4),
  ],
  signals: [
    { id: 'j-gazeta', x: 160, z: 0, axis: 'x', offset: 0 },
    { id: 'p-metro', x: 95, z: 0, axis: 'x', offset: 9, ped: true },
  ] as Signal[],
  officers: [{ x: 171, z: -15.5, h: -2.4 }, { x: 150, z: -83, h: 2.6 }],
  arenaGate: { x: 215, z: -24 },
  course: {
    bounds: { x: 215, z: -141, hw: 75, hd: 60 } as Box2, // x 140..290, z -81..-201
    gate: { x: 160, z: -81, w: 12 },
    spawns: [{ x: 152, z: -150, h: H_EAST }, { x: 152, z: -160, h: H_EAST }, { x: 152, z: -170, h: H_EAST }, { x: 152, z: -180, h: H_EAST }] as Spot[],
    brake: { z: -105, x0: 172, startX: 182, cueX: 212, endX: 284, w: 9 },
    slalom: Array.from({ length: 7 }, (_, i) => ({ x: 188 + i * 13, z: -140 + (i % 2 ? 2.2 : -2.2) })),
    parking: { x: 266, z: -182, hw: 1.45, hd: 2.75, h: H_NORTH },
    curbIsland: { x: 214, z: -176, hw: 11, hd: 4 } as Box2,
    barriers: [
      // perimeter: jersey barriers (concrete)
      { x: 147, z: -81, hw: 7, hd: 0.35, h: 0.9, mat: 'concrete' }, { x: 229, z: -81, hw: 57, hd: 0.35, h: 0.9, mat: 'concrete' },
      { x: 215, z: -201, hw: 75, hd: 0.35, h: 0.9, mat: 'concrete' },
      { x: 140, z: -141, hw: 0.35, hd: 60, h: 0.9, mat: 'concrete' }, { x: 290, z: -141, hw: 0.35, hd: 60, h: 0.9, mat: 'concrete' },
      // run-off wall at the end of the braking strip
      { x: 288.6, z: -105, hw: 0.4, hd: 6, h: 0.9, mat: 'concrete' },
      // metal guard rail between the braking strip and the slalom: the sideswipe example
      { x: 228, z: -121, hw: 50, hd: 0.15, h: 0.75, mat: 'metal' },
      // the parking box: walls on three sides
      { x: 266, z: -185.5, hw: 2.2, hd: 0.3, h: 0.9, mat: 'concrete' },
      { x: 262.6, z: -182.5, hw: 0.3, hd: 3.2, h: 0.9, mat: 'concrete' }, { x: 269.4, z: -182.5, hw: 0.3, hd: 3.2, h: 0.9, mat: 'concrete' },
    ] as Barrier[],
  },
  /** Clear places to put a stuck car back on the road, with the way it should face. */
  recovery: [
    { x: 100, z: 5, h: H_EAST }, { x: 140, z: 5, h: H_EAST }, { x: 200, z: 5, h: H_EAST }, { x: 250, z: 5, h: H_EAST },
    { x: 110, z: -5, h: H_WEST }, { x: 190, z: -5, h: H_WEST }, { x: 240, z: -5, h: H_WEST },
    { x: 157, z: 40, h: H_NORTH }, { x: 157, z: 100, h: H_NORTH }, { x: 163, z: 60, h: H_SOUTH },
    { x: 163, z: -40, h: H_SOUTH }, { x: 157, z: -50, h: H_NORTH },
    { x: 130, z: 22, h: H_EAST }, { x: 190, z: 40, h: H_EAST },
  ] as Spot[],
};

function line(x0: number, z0: number, x1: number, z1: number, step: number): { x: number; z: number }[] {
  const n = Math.max(1, Math.round(Math.hypot(x1 - x0, z1 - z0) / step));
  return Array.from({ length: n + 1 }, (_, i) => ({ x: x0 + ((x1 - x0) * i) / n, z: z0 + ((z1 - z0) * i) / n }));
}

export const inBox = (b: Box2, x: number, z: number, pad = 0) => {
  const c = Math.cos(b.rot ?? 0), s = Math.sin(b.rot ?? 0), dx = x - b.x, dz = z - b.z;
  const lx = dx * c - dz * s, lz = dx * s + dz * c;
  return Math.abs(lx) <= b.hw + pad && Math.abs(lz) <= b.hd + pad;
};
export const inCourse = (x: number, z: number) => inBox(TASHKENT.course.bounds, x, z, -0.4);
export const inPlaza = (x: number, z: number) => TASHKENT.plazas.some((p) => inBox(p, x, z));

/** Traffic-light cycle (34 s, shared by every player because it runs on the clock). */
export const SIGNAL_CYCLE = 34;
export type Light = 'green' | 'yellow' | 'red';
/** The light shown to traffic moving along `dir` at a signal. Pedestrian crossings give cars a long green. */
export function signalLight(sig: Signal, dir: 'x' | 'z', nowSec: number): Light {
  const t = (((nowSec + sig.offset) % SIGNAL_CYCLE) + SIGNAL_CYCLE) % SIGNAL_CYCLE;
  const first = dir === sig.axis;
  if (sig.ped) return t < 22 ? 'green' : t < 25 ? 'yellow' : 'red';
  if (first) return t < 14 ? 'green' : t < 17 ? 'yellow' : 'red';
  return t >= 18 && t < 30 ? 'green' : t >= 30 && t < 33 ? 'yellow' : 'red';
}
/** What the walk signal shows at a pedestrian crossing. */
export const walkSignal = (sig: Signal, nowSec: number) => signalLight(sig, sig.axis, nowSec) === 'red';

// ---------------------------------------------------------------- the braking test

/** Displayed values: speed to the nearest 0.1 km/h, distance to the nearest 0.1 m. */
export const show1 = (n: number) => (Math.round(n * 10) / 10).toFixed(1);
export interface BrakeRun { speedKmh: number; distanceM: number; driver: string }
/** A run counts if braking began at 15–90 km/h and the implied deceleration is physically possible (1.5–11 m/s²). */
export function plausibleRun(speedKmh: number, distanceM: number, durationS: number): string | null {
  if (!(speedKmh >= 15 && speedKmh <= 90)) return 'Start braking between 15 and 90 km/h.';
  if (!(distanceM > 0.5 && distanceM < 80)) return 'That stopping distance is out of range.';
  const v = speedKmh / 3.6, a = (v * v) / (2 * distanceM);
  if (a < 1.5 || a > 11) return 'That run doesn’t match the car’s braking.';
  const tExpected = v / a;
  if (!(durationS > tExpected * 0.6 && durationS < tExpected * 1.6 + 0.5)) return 'That run doesn’t match the car’s braking.';
  return null;
}

/** Rounds to `dp` places and lists every answer a student could defensibly give from the displayed numbers. */
function accepted(exact: number, dp: number): string[] {
  const f = 10 ** dp;
  const r = Math.round(exact * f) / f;
  const out = new Set([r.toFixed(dp)]);
  // Right on a rounding boundary (within floating-point noise): accept both neighbours.
  const frac = Math.abs(exact * f - Math.floor(exact * f) - 0.5);
  if (frac < 1e-6) { out.add((Math.floor(exact * f) / f).toFixed(dp)); out.add((Math.ceil(exact * f) / f).toFixed(dp)); }
  // Students may drop a trailing zero (e.g. 4 for 4.0).
  for (const v of [...out]) if (dp > 0 && v.endsWith('0')) out.add(String(Number(v)));
  return [...out];
}

export interface GeneratedQuestion { qid: string; stem: string; answer: string; accepted: string[]; work: string }
/**
 * Builds the two braking-test questions from the recorded runs. Everything is computed from the numbers
 * as they were shown to the students (already rounded), so the key always matches what they could calculate.
 */
export function brakingQuestions(r1: BrakeRun, r2: BrakeRun): GeneratedQuestion[] {
  const v1 = Number(show1(r1.speedKmh)), d1 = Number(show1(r1.distanceM));
  const v2 = Number(show1(r2.speedKmh)), d2 = Number(show1(r2.distanceM));
  const ms1 = v1 / 3.6;
  const decel = (ms1 * ms1) / (2 * d1);
  const pred = d1 * (v2 / v1) ** 2;
  return [
    {
      qid: 'tk-brake-01',
      stem: `Measurements from the game simulation: in Run 1, ${r1.driver} began braking at ${show1(v1)} km/h and the car stopped ${show1(d1)} meters later. Assuming constant deceleration, the deceleration a satisfies v² = 2ad, where v is the starting speed in meters per second and d is the stopping distance in meters. What was the car's deceleration in Run 1, in meters per second squared? Round to the nearest tenth.`,
      answer: decel.toFixed(1), accepted: accepted(decel, 1),
      work: `v = ${show1(v1)} ÷ 3.6 = ${ms1.toFixed(3)} m/s. a = v² ÷ (2d) = ${(ms1 * ms1).toFixed(2)} ÷ ${(2 * d1).toFixed(1)} = ${decel.toFixed(3)} ≈ ${decel.toFixed(1)} m/s².`,
    },
    {
      qid: 'tk-brake-02',
      stem: `Measurements from the game simulation: Run 1 began braking at ${show1(v1)} km/h and stopped in ${show1(d1)} m. Run 2, with ${r2.driver} driving, began braking at ${show1(v2)} km/h. If stopping distance is proportional to the square of the starting speed, what stopping distance does Run 1 predict for Run 2, in meters? Round to the nearest tenth. (The game measured ${show1(d2)} m.)`,
      answer: pred.toFixed(1), accepted: accepted(pred, 1),
      work: `d₂ = d₁ × (v₂ ÷ v₁)² = ${show1(d1)} × (${show1(v2)} ÷ ${show1(v1)})² = ${show1(d1)} × ${((v2 / v1) ** 2).toFixed(4)} = ${pred.toFixed(3)} ≈ ${pred.toFixed(1)} m.`,
    },
  ];
}
