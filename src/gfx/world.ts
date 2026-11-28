// Open-world runtime: the player walks, runs and jumps through a city,
// meets characters, finds mission markers, and dodges traffic.
import type { MentorLook } from '../content/mentors';
import { Mesher } from './geometry';
import { hexLin, lookAt, mul, perspective, type V3 } from './math3d';
import { buildMentor, type MentorRig } from './mentor3d';
import { Node, Renderer, type CameraMats } from './renderer';
import type { CityScene, Collider, Quality, Rect, RoadSeg } from './kit';
import { VehicleSim, type DriveInput, type Obstacle, type OtherCar, type SimEvent } from './vehicle/sim';
import { SedanModel, type Damage } from './vehicle/model';
import { Surfaces } from './vehicle/surface';
import { HANDLING, SEDAN, SURFACE, TASHKENT, inBox, inCourse, signalLight, type HandlingPreset } from '../content/drive';
import { sound } from '../audio/sound';
import { ArenaFx, buildBlaster } from './arenaFx';

export interface WorldNpc { id: string; name: string; landmark: string; role: 'mentor' | 'classmate'; look: MentorLook }
export interface WorldOptions {
  quality: Quality;
  crowd: number;
  cars: number;
  reduced: boolean;
  playerLook: MentorLook;
  npcs: WorldNpc[];
  spawn?: { x: number; z: number; heading: number };
  spawnLandmark: string;
  /** Friendly traffic police at crossings (an optional activity the Owner can switch off). */
  police?: boolean;
  /** Car handling preset and collision intensity (admin settings). */
  handling?: HandlingPreset;
  intensity?: number;
  /** Car-to-car contact on the closed course (admin switch). */
  courseContact?: boolean;
  /** Steadier camera: no shake, no speed zoom, quicker re-centring. */
  reducedCamera?: boolean;
}
/** A car as the network describes it: pose, speed, steering and light flags (1 brake, 2 reverse, 4 headlights). */
export interface CarNetPose { x: number; z: number; h: number; s?: number; st?: number; f?: number }
export type DriveEvent =
  | { type: 'impact'; strength: number; side: string; mat: string; x: number; z: number; other?: string }
  | { type: 'brake-run'; speedKmh: number; distanceM: number; durationS: number; onStrip: boolean }
  | { type: 'course'; task: 'slalom' | 'parking' | 'braking'; ok: boolean; text: string; value?: number };
export interface DriveHud { kmh: number; gear: 'D' | 'R' | 'N'; reversing: boolean; braking: boolean; head: boolean; cam: 'chase' | 'hood'; stuck: boolean; surface: string; inCourse: boolean; signal: 'green' | 'yellow' | 'red' | null }
export interface Interactable { kind: 'landmark' | 'npc' | 'car' | 'kiosk' | 'arena-gate'; id: string; landmark: string; dist: number; name?: string }
/** A rented car in the group (drawn for everyone; driven by one student). */
interface CarObj {
  model: SedanModel; x: number; z: number; h: number; s: number; tx: number; tz: number; th: number; ts: number; seen: number;
  vx: number; vz: number; steer: number; steerT: number; flags: number; spin: number; lastS: number; lastH: number;
  heave: number; pitch: number; roll: number; hv: number; pv: number; rv: number; ground: number[]; dmg: string;
}
interface Cone { node: Node; x: number; z: number; x0: number; z0: number; vx: number; vz: number; down: number; downAt: number }
interface Officer { rig: MentorRig; x: number; z: number; facing: number; wave: number; fixed?: number }
export type PoliceEvent = { kind: 'warn' | 'reset' | 'stop' | 'stuck'; text: string };
/** Another student in the same group and city. */
interface Remote { rig: MentorRig; key: string; x: number; z: number; h: number; s: number; tx: number; tz: number; th: number; ts: number; seen: number; hidden: boolean }

const RUN = 9, WALK = 4.5, SPRINT = 16, PLAYER_R = 0.45, CELL = 32;

class Grid {
  private cells = new Map<string, Collider[]>();
  constructor(list: Collider[]) {
    for (const c of list) {
      const r = c.kind === 'circle' ? c.r : Math.hypot(c.hw, c.hd);
      for (let gx = Math.floor((c.x - r) / CELL); gx <= Math.floor((c.x + r) / CELL); gx++)
        for (let gz = Math.floor((c.z - r) / CELL); gz <= Math.floor((c.z + r) / CELL); gz++) {
          const k = `${gx},${gz}`;
          let a = this.cells.get(k);
          if (!a) this.cells.set(k, (a = []));
          a.push(c);
        }
    }
  }
  near(x: number, z: number): Collider[] { return this.cells.get(`${Math.floor(x / CELL)},${Math.floor(z / CELL)}`) ?? []; }
  add(c: Collider) { const r = c.kind === 'circle' ? c.r : Math.hypot(c.hw, c.hd); for (let gx = Math.floor((c.x - r) / CELL); gx <= Math.floor((c.x + r) / CELL); gx++) for (let gz = Math.floor((c.z - r) / CELL); gz <= Math.floor((c.z + r) / CELL); gz++) { const k = `${gx},${gz}`; let a = this.cells.get(k); if (!a) this.cells.set(k, (a = [])); a.push(c); } }
}

function inRect(r: Rect, x: number, z: number, pad = 0) {
  const dx = x - r.x, dz = z - r.z, c = Math.cos(r.rot), s = Math.sin(r.rot);
  const lx = c * dx - s * dz, lz = s * dx + c * dz;
  return Math.abs(lx) <= r.hw + pad && Math.abs(lz) <= r.hd + pad;
}

/** Pushes a circle (x, z, rad) out of a collider. Returns the corrected point. */
function pushOut(c: Collider, x: number, z: number, rad: number): [number, number] | null {
  if (c.kind === 'circle') {
    const dx = x - c.x, dz = z - c.z, d = Math.hypot(dx, dz), m = c.r + rad;
    if (d >= m) return null;
    if (d < 1e-6) return [c.x + m, z];
    return [c.x + (dx / d) * m, c.z + (dz / d) * m];
  }
  const dx = x - c.x, dz = z - c.z, co = Math.cos(c.rot), si = Math.sin(c.rot);
  let lx = co * dx - si * dz, lz = si * dx + co * dz;
  const ex = c.hw + rad, ez = c.hd + rad;
  if (Math.abs(lx) >= ex || Math.abs(lz) >= ez) return null;
  if (ex - Math.abs(lx) < ez - Math.abs(lz)) lx = Math.sign(lx || 1) * ex; else lz = Math.sign(lz || 1) * ez;
  return [c.x + co * lx + si * lz, c.z - si * lx + co * lz];
}

function randLook(rand: () => number): MentorLook {
  const pick = <T,>(a: T[]) => a[Math.floor(rand() * a.length)];
  const fem = rand() < 0.5;
  return {
    skin: pick(['#e6bf9c', '#d8a682', '#c99872', '#b8845e', '#9a6a48']),
    hair: pick(['#1b1410', '#2a1a12', '#3a2418', '#6b4a2a', '#8c8c8c']),
    hairStyle: fem ? pick(['long', 'bun', 'scarf'] as const) : pick(['short', 'curls', 'cap'] as const),
    outfit: pick(['#2f5d8a', '#c2413a', '#2d8a57', '#d99a1e', '#5a4fa3', '#e6e2d8', '#3b3f46', '#13a39a']),
    accent: pick(['#f4e6d2', '#ffffff', '#202428']),
    bottom: pick(['#2b2f36', '#3d3553', '#4a4a4a', '#26324a']),
    scarf: pick(['#7a4b8c', '#2a6f8f', '#b8452f', '#e8d9b5']),
    height: fem ? 1.58 + rand() * 0.1 : 1.7 + rand() * 0.12,
    backpack: rand() < 0.4,
  };
}

function mulberry(seed: number) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

interface Walker { rig: MentorRig; seg: RoadSeg; side: number; t: number; dir: number; speed: number }
interface Car { node: Node; seg: RoadSeg; lane: number; t: number; speed: number; len: number }

export class World {
  player = { x: 0, z: 0, y: 0, vy: 0, heading: 0, speed: 0 };
  input = { x: 0, y: 0, sprint: false, jump: false };
  cam = { yaw: 0, pitch: 0.3, dist: 8, lastLook: -10 };
  markers: { id: string; pos: V3 }[] = [];
  objective: string | null = null;
  frozen = false;
  private grid: Grid;
  private rig: MentorRig;
  private playerNode = new Node();
  private named: { npc: WorldNpc; rig: MentorRig; pos: V3; facing: number }[] = [];
  private walkers: Walker[] = [];
  private cars: Car[] = [];
  private beacon: Node;
  private ringNodes = new Map<string, Node>();
  private t = 0;
  remotes = new Map<string, Remote>();
  private remoteRoot = new Node();
  /** Rented cars, the one this student drives, or the one they ride in. */
  carObjs = new Map<string, CarObj>();
  drive: { id: string } | null = null;
  ride: string | null = null;
  /** The driven car's physics (the driver's own device is authoritative for its pose). */
  sim: VehicleSim | null = null;
  pedals: DriveInput = { gas: 0, brake: 0, steer: 0 };
  camMode: 'chase' | 'hood' = 'chase';
  headlights = false;
  onDrive?: (e: DriveEvent) => void;
  private surfaces: Surfaces;
  private obstacleCache = new WeakMap<Collider, Obstacle>();
  private cones: Cone[] = [];
  private shake = 0;
  private signalState = new Map<string, { near: boolean; warned: number }>();
  private slalom: { t0: number; knocks: number } | null = null;
  private parkedFor = 0; private parkReported = false;
  private lastStop = -20; private lastStuck = -20;
  private carRoot = new Node();
  fx = new Node();
  private afx: ArenaFx | null = null;
  private blasters = new Map<string, { node: Node; team: 'A' | 'B' }>();
  officers: Officer[] = [];
  onPolice?: (e: PoliceEvent) => void;
  private warnings: number[] = [];
  private lastWarn = -10;
  minimapImage: HTMLCanvasElement | null = null;
  private mapScale = 1;

  constructor(private r: Renderer, public scene: CityScene, private opts: WorldOptions) {
    const w = scene.world;
    this.grid = new Grid(w.colliders);
    this.surfaces = new Surfaces(w.roads, scene.drive?.areas ?? []);
    const root = new Node();
    scene.root.add(root);
    // Player
    this.rig = buildMentor(r, opts.playerLook);
    this.playerNode.add(this.rig.root);
    root.add(this.playerNode);
    // Mission markers in front of each landmark
    for (const [id, spot] of Object.entries(scene.landmarks)) {
      let pos: V3 = spot.marker ? [...spot.marker] as V3 : [spot.anchor[0] + Math.sin(spot.pose.azimuth) * spot.radius * 0.9, 0, spot.anchor[2] + Math.cos(spot.pose.azimuth) * spot.radius * 0.9];
      for (let k = 0; k < 4; k++) for (const c of this.grid.near(pos[0], pos[2])) { const p = pushOut(c, pos[0], pos[2], 2.5); if (p) pos = [p[0], 0, p[1]]; }
      this.markers.push({ id, pos });
      const ring = this.makeRing('#f2a516');
      ring.position = [pos[0], 0.12, pos[2]];
      this.ringNodes.set(id, ring);
      root.add(ring);
    }
    // Objective beacon: a tall column of light over the target marker
    this.beacon = this.node((m) => { m.setColor('#ffffff'); m.cyl(0, 0, 0, 1.6, 1.6, 140, 16, { caps: false }); }, { kind: 'unlit', color: hexLin('#ffd36a'), opacity: 0.35, castShadow: false });
    this.beacon.visible = false;
    root.add(this.beacon);
    // Named characters stand beside their landmark's marker
    opts.npcs.forEach((npc, i) => {
      const m = this.markers.find((x) => x.id === npc.landmark);
      if (!m) return;
      const sameSpot = opts.npcs.filter((n) => n.landmark === npc.landmark);
      const k = sameSpot.indexOf(npc);
      const a = (k - (sameSpot.length - 1) / 2) * 0.9 + i * 0.01;
      const off = 3.2;
      let pos: V3 = [m.pos[0] + Math.cos(a) * off, 0, m.pos[2] + Math.sin(a) * off];
      for (const c of this.grid.near(pos[0], pos[2])) { const p = pushOut(c, pos[0], pos[2], 0.6); if (p) pos = [p[0], 0, p[1]]; }
      const rig = buildMentor(r, npc.look);
      rig.root.position = pos;
      root.add(rig.root);
      this.named.push({ npc, rig, pos, facing: 0 });
    });
    // Street life
    const rand = mulberry(17);
    const roads = w.roads.filter((s) => Math.hypot(s.x1 - s.x0, s.z1 - s.z0) > 40);
    const spawnM = this.markers.find((m) => m.id === opts.spawnLandmark) ?? this.markers[0];
    const nearRoads = roads.slice().sort((a, b) => dist2(a, spawnM.pos) - dist2(b, spawnM.pos)).slice(0, Math.max(6, Math.floor(roads.length * 0.5)));
    for (let i = 0; i < opts.crowd && nearRoads.length; i++) {
      const seg = nearRoads[Math.floor(rand() * nearRoads.length)];
      const rig = buildMentor(r, randLook(rand));
      root.add(rig.root);
      this.walkers.push({ rig, seg, side: rand() < 0.5 ? -1 : 1, t: rand(), dir: rand() < 0.5 ? -1 : 1, speed: 1.1 + rand() * 0.6 });
    }
    for (let i = 0; i < opts.cars && nearRoads.length; i++) {
      const seg = nearRoads[Math.floor(rand() * nearRoads.length)];
      const color = ['#d7263d', '#f2f2f2', '#1f5fe0', '#2b2b2b', '#f2a516', '#8a949b', '#13a39a'][i % 7];
      const node = this.node((m) => {
        m.setColor(color); m.box(0, 0.35, 0, 1.9, 0.75, 4.4); m.box(0, 1.1, -0.2, 1.7, 0.6, 2.4);
        m.setColor('#9fb7c7'); m.box(0, 1.12, 0.98, 1.6, 0.5, 0.05);
        m.setColor('#1b1b1b'); for (const [wx, wz] of [[-0.9, 1.4], [0.9, 1.4], [-0.9, -1.4], [0.9, -1.4]]) m.cyl(wx, 0.36, wz, 0.36, 0.36, 0.1, 10);
        m.setColor('#fff2c0'); m.box(-0.6, 0.55, 2.21, 0.35, 0.18, 0.02); m.box(0.6, 0.55, 2.21, 0.35, 0.18, 0.02);
      }, { spec: 0.9, shine: 70 });
      root.add(node);
      this.cars.push({ node, seg, lane: rand() < 0.5 ? -1 : 1, t: rand(), speed: 8 + rand() * 5, len: Math.hypot(seg.x1 - seg.x0, seg.z1 - seg.z0) });
    }
    root.add(this.remoteRoot, this.carRoot, this.fx);
    // Course cones: knocked over by any car, they slide and lie down until the course resets.
    for (const c0 of scene.drive?.course?.cones ?? []) {
      const node = this.node((m) => { m.setColor('#ff6a1a'); m.cyl(0, 0.03, 0, 0.26, 0.04, 0.72, 10); m.setColor('#f6f3ec'); m.cyl(0, 0.34, 0, 0.15, 0.11, 0.12, 10); m.setColor('#1d1f22'); m.box(0, 0, 0, 0.6, 0.04, 0.6); }, { spec: 0.4, shine: 30 });
      node.position = [c0.x, 0, c0.z];
      root.add(node);
      this.cones.push({ node, x: c0.x, z: c0.z, x0: c0.x, z0: c0.z, vx: 0, vz: 0, down: 0, downAt: -100 });
    }
    if (opts.police) this.placeOfficers(root);
    // Spawn
    const sp = opts.spawn ?? { x: spawnM.pos[0], z: spawnM.pos[2] + 3, heading: Math.PI };
    this.teleportTo(sp.x, sp.z, sp.heading);
    this.buildMinimap();
  }

  private node(build: (m: Mesher) => void, mat: Parameters<Renderer['createMesh']>[1]) {
    const m = new Mesher();
    build(m);
    const n = new Node();
    n.meshes.push(this.r.createMesh(m.build(), mat));
    return n;
  }
  private makeRing(color: string) {
    return this.node((m) => { m.setColor('#ffffff'); m.cyl(0, 0, 0, 2.4, 2.4, 1.6, 32, { caps: false }); m.torus(0, 0.02, 0, 2.4, 0.12, 32, 4); }, { kind: 'unlit', color: hexLin(color), opacity: 0.45, castShadow: false });
  }

  /** Adds, updates or re-dresses a groupmate; positions are smoothed between network updates. */
  syncRemote(id: string, look: MentorLook, key: string, pos: { x: number; z: number; h: number; s: number } | null, hidden = false) {
    let r = this.remotes.get(id);
    if (r && r.key !== key) { this.remoteRoot.children = this.remoteRoot.children.filter((c) => c !== r!.rig.root); this.remotes.delete(id); r = undefined; }
    if (!r) {
      if (!pos) return;
      const rig = buildMentor(this.r, look, this.opts.quality === 'low' ? 'low' : 'high');
      this.remoteRoot.add(rig.root);
      r = { rig, key, x: pos.x, z: pos.z, h: pos.h, s: 0, tx: pos.x, tz: pos.z, th: pos.h, ts: 0, seen: this.t, hidden };
      this.remotes.set(id, r);
    }
    if (pos) { r.tx = pos.x; r.tz = pos.z; r.th = pos.h; r.ts = pos.s; r.seen = this.t; }
    r.hidden = hidden;
  }
  removeRemote(id: string) {
    const r = this.remotes.get(id);
    if (!r) return;
    this.remoteRoot.children = this.remoteRoot.children.filter((c) => c !== r.rig.root);
    this.remotes.delete(id);
  }
  // ---------------------------------------------------------------- arena effects
  /** A visible coloured projectile; it bursts where it tags someone. */
  /** Arena effects (pulses, impacts, tags), created on first use. */
  arenaFx(reducedFlash: boolean): ArenaFx {
    if (!this.afx) this.afx = new ArenaFx(this.r, this.fx, this.opts.quality === 'high' ? 30 : 12, reducedFlash, this.opts.reduced);
    this.afx.reducedFlash = reducedFlash;
    return this.afx;
  }
  /** In the arena: an over-the-shoulder camera, and the player faces where they aim. */
  aimMode = false;
  aimHeading() { return this.cam.yaw + Math.PI; }
  /** Puts a team-coloured blaster in the hands of the player (or a groupmate); null takes it away. */
  setBlaster(id: string | 'me', team: 'A' | 'B' | null) {
    const rig = id === 'me' ? this.rig : this.remotes.get(id)?.rig;
    if (!rig) return;
    const key = `${id}`;
    const old = this.blasters.get(key);
    if (old && old.team === team) return;
    if (old) { rig.root.children = rig.root.children.filter((n) => n !== old.node); this.blasters.delete(key); }
    if (!team) return;
    const node = buildBlaster(this.r, team);
    node.position = [-0.26, 1.18, 0.32];
    rig.root.add(node);
    this.blasters.set(key, { node, team });
  }

  // ---------------------------------------------------------------- cars
  syncCar(id: string, color: string, pose: CarNetPose | null, damage?: Damage) {
    let c = this.carObjs.get(id);
    if (!c) {
      if (!pose) return;
      const model = new SedanModel(this.r, color, this.opts.quality === 'low' ? 'low' : 'high');
      this.carRoot.add(model.root);
      c = { model, x: pose.x, z: pose.z, h: pose.h, s: 0, tx: pose.x, tz: pose.z, th: pose.h, ts: 0, seen: this.t, vx: 0, vz: 0, steer: 0, steerT: 0, flags: 0, spin: 0, lastS: 0, lastH: pose.h, heave: 0, pitch: 0, roll: 0, hv: 0, pv: 0, rv: 0, ground: [0, 0, 0, 0], dmg: '' };
      this.carObjs.set(id, c);
    }
    // The driver's own car is moved by local physics; everyone else's follows the network.
    if (pose && this.drive?.id !== id) {
      const gap = Math.max(0.05, this.t - c.seen);
      c.vx = (pose.x - c.tx) / gap; c.vz = (pose.z - c.tz) / gap;
      c.tx = pose.x; c.tz = pose.z; c.th = pose.h; c.ts = pose.s ?? 0; c.steerT = pose.st ?? 0; c.flags = pose.f ?? 0; c.seen = this.t;
    }
    if (damage) { const sig = `${damage.front}${damage.rear}${damage.left}${damage.right}`; if (sig !== c.dmg) { c.dmg = sig; c.model.setDamage(damage); } }
  }
  removeCar(id: string) {
    const c = this.carObjs.get(id);
    if (!c) return;
    this.carRoot.children = this.carRoot.children.filter((n) => n !== c.model.root);
    this.carObjs.delete(id);
    sound.engine(id, null);
    if (this.drive?.id === id) this.stopDriving();
    if (this.ride === id) this.ride = null;
  }
  /** Pose to send for the car this student drives. */
  carPose(id: string): CarNetPose & { s: number } | null {
    if (this.drive?.id === id && this.sim) {
      const m = this.sim;
      return { x: m.x, z: m.z, h: m.h, s: m.speed, st: m.steer, f: (m.braking > 0.05 ? 1 : 0) | (m.reversing ? 2 : 0) | (this.headlights ? 4 : 0) };
    }
    const c = this.carObjs.get(id);
    return c ? { x: c.x, z: c.z, h: c.h, s: c.s, st: c.steer, f: c.flags } : null;
  }
  nearestCar(maxD = 4.5): { id: string; dist: number } | null {
    let best: { id: string; dist: number } | null = null;
    for (const [id, c] of this.carObjs) { const d = Math.hypot(c.x - this.player.x, c.z - this.player.z); if (d < maxD && (!best || d < best.dist)) best = { id, dist: d }; }
    return best;
  }
  private stopDriving() {
    this.drive = null; this.sim = null;
    this.pedals = { gas: 0, brake: 0, steer: 0 };
    sound.engine('me', null);
    for (const side of ['front', 'rear', 'left', 'right']) sound.scrape(`me:${side}`, null);
  }
  /** Steps out on whichever side is clear (or at a safe spot) and walks again. */
  leaveCar(safe?: { x: number; z: number }) {
    const id = this.drive?.id ?? this.ride;
    const c = id ? this.carObjs.get(id) : undefined;
    if (this.drive) this.stopDriving();
    this.ride = null;
    let at = safe;
    if (!at && c) {
      const rx = Math.cos(c.h), rz = -Math.sin(c.h);
      const opts2 = [[-2.3, 0], [2.3, 0], [0, -3.6], [0, 3.6]].map(([r, f]) => ({ x: c.x + rx * r + Math.sin(c.h) * f, z: c.z + rz * r + Math.cos(c.h) * f }));
      at = opts2.find((o) => !this.blocked(o.x, o.z)) ?? opts2[0];
    }
    at ??= { x: this.player.x, z: this.player.z };
    this.teleportTo(at.x, at.z, this.player.heading);
  }
  /** Takes the wheel of a car that is already here. */
  startDriving(id: string) {
    this.ride = null;
    const c = this.carObjs.get(id);
    this.drive = { id };
    const sim = new VehicleSim(c?.x ?? this.player.x, c?.z ?? this.player.z, c?.h ?? this.player.heading);
    sim.hand = HANDLING[this.opts.handling ?? 'standard'];
    sim.intensity = this.opts.intensity ?? 1;
    this.sim = sim;
    this.cam.yaw = sim.h + Math.PI;
    this.cam.lastLook = -10;
  }
  setHandling(preset: HandlingPreset, intensity: number) { this.opts.handling = preset; this.opts.intensity = intensity; if (this.sim) { this.sim.hand = HANDLING[preset]; this.sim.intensity = intensity; } }
  /** Puts a car at a recovery point (the server chose it; everyone sees the same place). */
  placeCar(id: string, x: number, z: number, h: number) {
    const c = this.carObjs.get(id);
    if (c) { c.x = c.tx = x; c.z = c.tz = z; c.h = c.th = h; c.vx = c.vz = 0; c.s = c.ts = 0; }
    if (this.drive?.id === id && this.sim) { this.sim.place(x, z, h); for (const side of ['front', 'rear', 'left', 'right']) sound.scrape(`me:${side}`, null); }
    if (this.drive?.id === id || this.ride === id) this.cam.yaw = h + Math.PI;
  }
  /** A hit the server confirmed for a car this student is in or near: sound and a nudge of the camera. */
  carImpact(id: string, strength: number, mat: string, x: number, z: number) {
    if (this.drive?.id === id) return; // the driver already heard it from their own physics
    sound.impact(x, z, strength, (mat as 'concrete') ?? 'car');
    if (this.ride === id && !this.opts.reducedCamera && !this.opts.reduced) this.shake = Math.max(this.shake, strength * 0.35);
  }
  /** Proposed recovery point: a clear spot on the nearest road, facing along it. */
  recoveryFor(x: number, z: number): { x: number; z: number; h: number } | null {
    const pts = this.scene.drive ? TASHKENT.recovery : [];
    const free = (q: { x: number; z: number }) => ![...this.carObjs.entries()].some(([id, c]) => id !== this.drive?.id && Math.hypot(c.x - q.x, c.z - q.z) < 5);
    const inside = inCourse(x, z);
    const course = inside ? TASHKENT.course.spawns.filter(free) : [];
    const list = (course.length ? course : pts.filter(free)).slice().sort((p1, p2) => Math.hypot(p1.x - x, p1.z - z) - Math.hypot(p2.x - x, p2.z - z));
    if (list.length && Math.hypot(list[0].x - x, list[0].z - z) < 200) return list[0];
    return this.surfaces.nearestRoad(x, z, this.scene.world.roads);
  }
  driveHud(): DriveHud | null {
    const m = this.sim;
    if (!m) return null;
    let signal: DriveHud['signal'] = null;
    for (const sig of this.scene.drive?.signals ?? []) {
      const d = Math.hypot(sig.x - m.x, sig.z - m.z);
      if (d < 30) { const dir = Math.abs(Math.sin(m.h)) > Math.abs(Math.cos(m.h)) ? 'x' : 'z'; signal = signalLight(sig, dir, Date.now() / 1000); }
    }
    return { kmh: m.kmh, gear: m.gear, reversing: m.reversing, braking: m.braking > 0.05, head: this.headlights, cam: this.camMode, stuck: m.stuckFor > 2.5, surface: m.surface, inCourse: inCourse(m.x, m.z), signal };
  }
  /** What the car can hit: solid things near its four corners (cached per collider). */
  private obstaclesNear(x: number, z: number): Obstacle[] {
    const seen = new Set<Collider>(), out: Obstacle[] = [];
    for (const [dx, dz] of [[0, 0], [2.6, 2.6], [-2.6, 2.6], [2.6, -2.6], [-2.6, -2.6]]) for (const c of this.grid.near(x + dx, z + dz)) {
      if (seen.has(c)) continue;
      seen.add(c);
      let o = this.obstacleCache.get(c);
      if (!o) { o = c.kind === 'box' ? { key: c, kind: 'box', x: c.x, z: c.z, hw: c.hw, hd: c.hd, rot: c.rot, h: c.h, mat: c.mat ?? 'stone' } : { key: c, kind: 'circle', x: c.x, z: c.z, r: c.r, h: c.h, mat: c.mat ?? 'stone' }; this.obstacleCache.set(c, o); }
      out.push(o);
    }
    return out;
  }
  private otherCars(sim: VehicleSim): OtherCar[] {
    if (!this.opts.courseContact || !inCourse(sim.x, sim.z)) return [];
    const out: OtherCar[] = [];
    for (const [id, c] of this.carObjs) if (id !== this.drive?.id && inCourse(c.x, c.z)) out.push({ id, x: c.x, z: c.z, h: c.h, vx: c.vx, vz: c.vz });
    return out;
  }
  private onSim(e: SimEvent, sim: VehicleSim) {
    if (e.type === 'curb') sound.curb(e.x, e.z, e.strength);
    else if (e.type === 'impact') {
      sound.impact(e.x, e.z, e.strength, e.mat);
      if (!this.opts.reducedCamera && !this.opts.reduced) this.shake = Math.max(this.shake, e.strength * 0.4);
      if (e.speed > 7 && e.mat !== 'car') this.warn('Careful — you hit something. Slow down!');
      this.onDrive?.({ type: 'impact', strength: e.strength, side: e.side, mat: e.mat, x: e.x, z: e.z, other: e.other });
    } else if (e.type === 'scrape') sound.scrape(`me:${e.side}`, e.state === 'start' ? { x: e.x, z: e.z, speed: Math.abs(sim.speed), mat: e.mat } : null);
    else if (e.type === 'brake-run') {
      const bs = TASHKENT.course.brake;
      const onStrip = !!this.scene.drive?.course && e.x0 >= bs.startX - 4 && e.x0 <= bs.endX && Math.abs(e.z0 - bs.z) < bs.w / 2 + 0.5;
      this.onDrive?.({ type: 'brake-run', speedKmh: e.speedKmh, distanceM: e.distanceM, durationS: e.durationS, onStrip });
      if (onStrip) this.onDrive?.({ type: 'course', task: 'braking', ok: true, value: e.distanceM, text: `Braking test: ${(Math.round(e.speedKmh * 10) / 10).toFixed(1)} km/h → stopped in ${(Math.round(e.distanceM * 10) / 10).toFixed(1)} m` });
    }
  }
  /** Course tasks for the driven car: slalom time (with cone penalties) and precision parking. */
  private courseTasks(sim: VehicleSim, dt: number) {
    if (!this.scene.drive?.course) return;
    const lz = -140;
    if (!this.slalom && sim.x > 176 && sim.x < 188 && Math.abs(sim.z - lz) < 5 && sim.speed > 1 && Math.sin(sim.h) > 0.7) this.slalom = { t0: this.t, knocks: 0 };
    if (this.slalom) {
      if (Math.abs(sim.z - lz) > 6.5 || sim.x < 170) { this.slalom = null; this.onDrive?.({ type: 'course', task: 'slalom', ok: false, text: 'Slalom: you left the lane. Start again at the first cone.' }); }
      else if (sim.x > 279) {
        const time = this.t - this.slalom.t0 + 2 * this.slalom.knocks;
        this.onDrive?.({ type: 'course', task: 'slalom', ok: true, value: time, text: `Slalom: ${time.toFixed(1)} s${this.slalom.knocks ? ` (${this.slalom.knocks} cone${this.slalom.knocks > 1 ? 's' : ''} +${2 * this.slalom.knocks} s)` : ' — clean run!'}` });
        this.slalom = null;
      }
    }
    const P = TASHKENT.course.parking;
    if (Math.abs(sim.speed) < 0.05 && inBox({ x: P.x, z: P.z, hw: P.hw + 0.8, hd: P.hd + 1.5 }, sim.x, sim.z)) {
      this.parkedFor += dt;
      if (this.parkedFor > 1.2 && !this.parkReported) {
        this.parkReported = true;
        const off = Math.hypot(sim.x - P.x, sim.z - P.z);
        let ang = Math.abs(((sim.h - P.h) % Math.PI + Math.PI * 1.5) % Math.PI - Math.PI / 2);
        ang = Math.min(ang, Math.PI - ang);
        const ok = off < 0.6 && ang < 0.18 && inBox(P, sim.x, sim.z, 0.25);
        this.onDrive?.({ type: 'course', task: 'parking', ok, value: off, text: ok ? `Parked! ${off.toFixed(2)} m from the centre, ${Math.round((ang * 180) / Math.PI)}° off.` : `Not quite: ${off.toFixed(2)} m from the centre, ${Math.round((ang * 180) / Math.PI)}° off. Aim for under 0.6 m and 10°.` });
      }
    } else { this.parkedFor = 0; if (Math.abs(sim.speed) > 0.5) this.parkReported = false; }
  }
  /** Signals: stop lines are enforced by friendly police (a warning, never a penalty to progress). */
  private signalChecks(sim: VehicleSim) {
    for (const sig of this.scene.drive?.signals ?? []) {
      const dx = sim.x - sig.x, dz = sim.z - sig.z;
      const dir: 'x' | 'z' = Math.abs(Math.sin(sim.h)) > Math.abs(Math.cos(sim.h)) ? 'x' : 'z';
      const along = dir === 'x' ? dx : dz, lateral = dir === 'x' ? dz : dx;
      const st = this.signalState.get(sig.id) ?? { near: false, warned: -100 };
      const box = sig.ped ? 2.5 : 7;
      const inBoxNow = Math.abs(along) < box && Math.abs(lateral) < 10.5;
      if (inBoxNow && !st.near && Math.abs(sim.speed) > 2.5 && signalLight(sig, dir, Date.now() / 1000) === 'red' && this.t - st.warned > 8) {
        st.warned = this.t;
        this.warn(sig.ped ? 'Red light at the crossing — people are walking. Stop at the line.' : 'Red light! Wait at the stop line until it turns green.');
      }
      st.near = inBoxNow;
      this.signalState.set(sig.id, st);
    }
  }
  private warn(text: string) {
    if (!this.opts.police || this.t - this.lastWarn < 3) return;
    this.lastWarn = this.t;
    this.warnings = this.warnings.filter((w) => this.t - w < 90);
    this.warnings.push(this.t);
    if (this.warnings.length >= 3 && this.drive && this.sim) {
      this.warnings = [];
      this.sim.vx = this.sim.vz = 0;
      this.onPolice?.({ kind: 'reset', text: 'The traffic officer stopped your car and is guiding it back to the road. Drive gently near crossings and people.' });
      return;
    }
    for (const o of this.officers) if (Math.hypot(o.x - this.player.x, o.z - this.player.z) < 60) o.wave = this.t;
    this.onPolice?.({ kind: 'warn', text });
  }
  private placeOfficers(root: Node) {
    const look = { skin: '#c99872', hair: '#1b1410', hairStyle: 'short' as const, outfit: '#1f2f5a', accent: '#f2d43a', bottom: '#1b2333', cap: '#1f2f5a', height: 1.78, backpack: false };
    if (this.scene.drive?.officers.length) {
      for (const o of this.scene.drive.officers) {
        const rig = buildMentor(this.r, look, this.opts.quality === 'low' ? 'low' : 'high');
        rig.root.position = [o.x, 0, o.z];
        root.add(rig.root);
        this.officers.push({ rig, x: o.x, z: o.z, facing: o.h, wave: -10, fixed: o.h });
        this.grid.add({ kind: 'circle', x: o.x, z: o.z, r: 0.4, h: 1.8, mat: 'stone' });
      }
      return;
    }
    // Officers stand at busy crossings: points where two roads meet, nearest the student first.
    const ends: [number, number][] = [];
    for (const r of this.scene.world.roads) ends.push([r.x0, r.z0], [r.x1, r.z1]);
    const cross: [number, number][] = [];
    for (const [x, z] of ends) if (ends.filter(([a, b]) => Math.hypot(a - x, b - z) < 4).length >= 2 && !cross.some(([a, b]) => Math.hypot(a - x, b - z) < 30)) cross.push([x, z]);
    const sp = this.markers[0]?.pos ?? [0, 0, 0];
    cross.sort((a, b) => Math.hypot(a[0] - sp[0], a[1] - sp[2]) - Math.hypot(b[0] - sp[0], b[1] - sp[2]));
    for (const [x, z] of cross.slice(0, 5)) {
      let px = x + 6, pz = z + 6;
      for (const c of this.grid.near(px, pz)) { const p = pushOut(c, px, pz, 0.6); if (p) { px = p[0]; pz = p[1]; } }
      const rig = buildMentor(this.r, look, this.opts.quality === 'low' ? 'low' : 'high');
      rig.root.position = [px, 0, pz];
      root.add(rig.root);
      this.officers.push({ rig, x: px, z: pz, facing: 0, wave: -10 });
    }
  }

  /** Where a groupmate's name tag goes (top of the head), or null if hidden. */
  remoteTagPos(id: string): V3 | null {
    const r = this.remotes.get(id);
    return r && !r.hidden ? [r.x, 2.25, r.z] : null;
  }

  teleportTo(x: number, z: number, heading: number) {
    this.player.x = x; this.player.z = z; this.player.y = 0; this.player.vy = 0;
    this.player.heading = heading;
    this.cam.yaw = heading + Math.PI;
    this.resolve();
  }
  teleportToLandmark(id: string) {
    const m = this.markers.find((x) => x.id === id);
    // Arrive just inside the marker ring, facing it, so E / Interact works straight away.
    if (m) this.teleportTo(m.pos[0] + 1.7, m.pos[2] + 1.7, Math.atan2(-1.7, -1.7));
  }
  distanceTo(id: string) {
    // Anywhere inside the closed course counts as being at the course (the marker is at its gate).
    if (id === 'course' && this.scene.drive?.course && inCourse(this.player.x, this.player.z)) return 0;
    const m = this.markers.find((x) => x.id === id);
    return m ? Math.hypot(m.pos[0] - this.player.x, m.pos[2] - this.player.z) : Infinity;
  }
  look(dYaw: number, dPitch: number) {
    this.cam.yaw += dYaw;
    this.cam.pitch = Math.min(1.2, Math.max(0.02, this.cam.pitch + dPitch));
    this.cam.lastLook = this.t;
  }
  zoom(f: number) { this.cam.dist = Math.min(40, Math.max(3.5, this.cam.dist * f)); }

  private blocked(x: number, z: number) {
    const w = this.scene.world;
    if (x < w.bounds.minX || x > w.bounds.maxX || z < w.bounds.minZ || z > w.bounds.maxZ) return true;
    return w.water.some((r) => inRect(r, x, z, PLAYER_R)) && !w.bridges.some((r) => inRect(r, x, z, -0.2));
  }
  private resolve() {
    for (let k = 0; k < 3; k++) for (const c of this.grid.near(this.player.x, this.player.z)) {
      if (this.player.y > c.h) continue;
      const p = pushOut(c, this.player.x, this.player.z, PLAYER_R);
      if (p) { this.player.x = p[0]; this.player.z = p[1]; }
    }
  }

  update(dt: number) {
    this.t += dt;
    const p = this.player, inp = this.input;
    const driving = this.drive ? this.carObjs.get(this.drive.id) : undefined;
    const riding = this.ride ? this.carObjs.get(this.ride) : undefined;
    if (this.drive && !driving) this.drive = null;
    if (this.ride && !riding) this.ride = null;
    if (driving && this.drive && this.sim && !this.frozen) {
      const sim = this.sim;
      const px0 = sim.x, pz0 = sim.z;
      sim.step(dt, this.pedals, { surfaceAt: (x, z) => this.surfaces.at(x, z), obstacles: (x, z) => this.obstaclesNear(x, z), others: this.otherCars(sim) });
      // Water and the edge of the map stop the car like a wall.
      if (this.blocked(sim.x, sim.z)) { sim.x = px0; sim.z = pz0; sim.vx = 0; sim.vz = 0; }
      for (const e of sim.events) this.onSim(e, sim);
      driving.x = driving.tx = sim.x; driving.z = driving.tz = sim.z; driving.h = driving.th = sim.h; driving.s = sim.speed;
      driving.steer = sim.steer; driving.flags = (sim.braking > 0.05 ? 1 : 0) | (sim.reversing ? 2 : 0) | (this.headlights ? 4 : 0);
      const spd = Math.abs(sim.speed);
      // Friendly police: a raised hand to slow down, a warning, or help when stuck. Progress is never affected.
      for (const o of this.officers) {
        const d = Math.hypot(o.x - sim.x, o.z - sim.z);
        if (d < 28 && spd > 11 && this.t - this.lastStop > 15) { this.lastStop = this.t; o.wave = this.t; this.onPolice?.({ kind: 'stop', text: 'The officer raises a hand: slow down and stop at the line.' }); }
        if (d < 30 && spd > 14) { this.warn('Slow down near the crossing, please!'); break; }
      }
      if (sim.stuckFor > 3 && this.t - this.lastStuck > 15) {
        this.lastStuck = this.t;
        const o = this.officers.slice().sort((p1, p2) => Math.hypot(p1.x - sim.x, p1.z - sim.z) - Math.hypot(p2.x - sim.x, p2.z - sim.z))[0];
        if (o) o.wave = this.t;
        this.onPolice?.({ kind: 'stuck', text: 'Stuck? An officer waves you back to the road — tap “Return to road”.' });
      }
      if (spd > 5) for (const w of this.walkers) { const q = w.rig.root.position; if (Math.hypot(q[0] - sim.x, q[2] - sim.z) < 2.4) { this.warn('Watch out for pedestrians!'); break; } }
      if (spd > 5) for (const r of this.remotes.values()) if (!r.hidden && Math.hypot(r.x - sim.x, r.z - sim.z) < 2.6) { this.warn('Mind the other students!'); break; }
      this.signalChecks(sim);
      this.courseTasks(sim, dt);
      sound.engine('me', { x: sim.x, z: sim.z, speed: sim.speed, throttle: Math.max(this.pedals.gas, sim.gear === 'R' ? this.pedals.brake : 0), maxSpeed: sim.hand.maxSpeed, rough: SURFACE[sim.surface].rough, reverse: sim.gear === 'R' });
      p.x = sim.x; p.z = sim.z; p.heading = sim.h; p.speed = 0; p.y = 0;
    } else if (riding) {
      p.x = riding.x; p.z = riding.z; p.heading = riding.h; p.speed = 0; p.y = 0;
    } else if (!this.frozen) {
      const mag = Math.min(1, Math.hypot(inp.x, inp.y));
      const a = this.cam.yaw;
      let dx = -Math.sin(a) * inp.y + Math.cos(a) * inp.x;
      let dz = -Math.cos(a) * inp.y - Math.sin(a) * inp.x;
      const l = Math.hypot(dx, dz) || 1;
      dx /= l; dz /= l;
      const target = mag < 0.05 ? 0 : (mag < 0.6 ? (WALK * mag) / 0.6 : RUN) * (inp.sprint ? SPRINT / RUN : 1);
      p.speed += (target - p.speed) * Math.min(1, dt * 10);
      if (mag > 0.05) {
        const want = Math.atan2(dx, dz);
        let d = want - p.heading;
        while (d > Math.PI) d -= Math.PI * 2;
        while (d < -Math.PI) d += Math.PI * 2;
        p.heading += d * Math.min(1, dt * 12);
      }
      const vx = Math.sin(p.heading) * p.speed, vz = Math.cos(p.heading) * p.speed;
      const nx = p.x + vx * dt, nz = p.z + vz * dt;
      if (!this.blocked(nx, nz)) { p.x = nx; p.z = nz; }
      else if (!this.blocked(nx, p.z)) p.x = nx;
      else if (!this.blocked(p.x, nz)) p.z = nz;
      else p.speed = 0;
      this.resolve();
      if (inp.jump && p.y === 0) p.vy = 6.2;
      inp.jump = false;
      p.vy -= 18 * dt;
      p.y = Math.max(0, p.y + p.vy * dt);
      if (p.y === 0) p.vy = 0;
      if (this.aimMode) p.heading = this.cam.yaw + Math.PI;
      // Camera drifts back behind a moving player unless the student is steering it.
      if (!this.aimMode && p.speed > 1 && this.t - this.cam.lastLook > 1.4) {
        let d = p.heading + Math.PI - this.cam.yaw;
        while (d > Math.PI) d -= Math.PI * 2;
        while (d < -Math.PI) d += Math.PI * 2;
        this.cam.yaw += d * Math.min(1, dt * 1.6);
      }
    } else p.speed = 0;
    this.playerNode.visible = !driving && !riding;
    this.playerNode.position = [p.x, 0, p.z];
    this.playerNode.rotation = [0, p.heading, 0];
    // Cars: the driven one comes from the physics, others glide to their latest network pose; every car's
    // wheels, steering, springs and lights are drawn from that.
    let audible = 0;
    const byDist = [...this.carObjs.entries()].sort((e1, e2) => Math.hypot(e1[1].x - p.x, e1[1].z - p.z) - Math.hypot(e2[1].x - p.x, e2[1].z - p.z));
    for (const [id, c] of byDist) {
      const mine = this.drive?.id === id && this.sim;
      if (!mine) {
        const k = Math.min(1, dt * 8);
        // extrapolate a little from the last known velocity so movement stays smooth between updates
        const lead = Math.min(0.15, this.t - c.seen);
        const gx = c.tx + c.vx * lead, gz = c.tz + c.vz * lead;
        if (Math.hypot(gx - c.x, gz - c.z) > 30) { c.x = gx; c.z = gz; } else { c.x += (gx - c.x) * k; c.z += (gz - c.z) * k; }
        let dh = c.th - c.h; while (dh > Math.PI) dh -= Math.PI * 2; while (dh < -Math.PI) dh += Math.PI * 2; c.h += dh * k;
        c.s += (c.ts - c.s) * k;
        c.steer += (c.steerT - c.steer) * Math.min(1, dt * 10);
        // springs from the observed motion (so passengers and onlookers see dips and leans too)
        const acc = (c.s - c.lastS) / Math.max(dt, 1e-3);
        let yr = c.h - c.lastH; while (yr > Math.PI) yr -= Math.PI * 2; while (yr < -Math.PI) yr += Math.PI * 2;
        const lat = c.s * (yr / Math.max(dt, 1e-3));
        c.pv += (80 * (Math.max(-0.08, Math.min(0.08, -acc * 0.006)) - c.pitch) - 12 * c.pv) * dt; c.pitch += c.pv * dt;
        c.rv += (80 * (Math.max(-0.07, Math.min(0.07, lat * 0.011)) - c.roll) - 12 * c.rv) * dt; c.roll += c.rv * dt;
        // wheel heights from the surface under each wheel (a curb shows, and riders hear it)
        const sn = Math.sin(c.h), cs = Math.cos(c.h), hb = SEDAN.wheelBase / 2, ht = SEDAN.track / 2;
        const wp: [number, number][] = [[hb, -ht], [hb, ht], [-hb, -ht], [-hb, ht]];
        let avg = 0;
        for (let i = 0; i < 4; i++) {
          const wx = c.x + sn * wp[i][0] + cs * wp[i][1], wz = c.z + cs * wp[i][0] - sn * wp[i][1];
          const g = SURFACE[this.surfaces.at(wx, wz)].height;
          if (g - c.ground[i] > 0.06 && Math.abs(c.s) > 0.5 && this.ride === id) sound.curb(wx, wz, Math.min(1, Math.abs(c.s) / 7 + 0.15));
          c.ground[i] = g; avg += g / 4;
        }
        c.hv += (80 * (avg - c.heave) - 12 * c.hv) * dt; c.heave += c.hv * dt;
        c.spin += (c.s / SEDAN.wheelR) * dt;
        c.lastS = c.s; c.lastH = c.h;
        // engines of nearby cars (and the one this student rides in)
        const d = Math.hypot(c.x - p.x, c.z - p.z);
        if (d < 55 && audible < 3 && !this.frozen) { audible++; sound.engine(id, { x: c.x, z: c.z, speed: c.s, throttle: c.flags & 1 ? 0 : Math.min(1, Math.max(0, acc / 3)), maxSpeed: 16.7, rough: SURFACE[this.surfaces.at(c.x, c.z)].rough, reverse: !!(c.flags & 2) }); }
        else sound.engine(id, null);
      }
      const sim = mine ? this.sim! : null;
      c.model.update(sim
        ? { x: sim.x, z: sim.z, h: sim.h, heave: sim.heave, pitch: sim.pitch, roll: sim.roll, steer: sim.steer, spin: sim.wheelSpin, wheelGround: sim.wheelGround, brake: sim.braking > 0.05, reverse: sim.reversing, head: this.headlights }
        : { x: c.x, z: c.z, h: c.h, heave: c.heave, pitch: c.pitch, roll: c.roll, steer: c.steer, spin: c.spin, wheelGround: c.ground, brake: !!(c.flags & 1), reverse: !!(c.flags & 2), head: !!(c.flags & 4) });
    }
    // Cones: any car that touches one knocks it over; it slides and lies down until the course resets.
    for (const cn of this.cones) {
      if (!cn.down) for (const [id, c] of this.carObjs) {
        const sn = Math.sin(c.h), cs = Math.cos(c.h), dx = cn.x - c.x, dz = cn.z - c.z;
        if (Math.abs(dx * cs - dz * sn) < SEDAN.halfW + 0.25 && Math.abs(dx * sn + dz * cs) < SEDAN.halfL + 0.25) {
          const sp = this.drive?.id === id && this.sim ? this.sim : c;
          cn.down = 1; cn.downAt = this.t; cn.vx = sp.vx * 0.7 + (Math.random() - 0.5); cn.vz = sp.vz * 0.7 + (Math.random() - 0.5);
          sound.curb(cn.x, cn.z, 0.3);
          if (this.drive?.id === id && this.slalom) this.slalom.knocks++;
          break;
        }
      }
      if (cn.down) {
        cn.x += cn.vx * dt; cn.z += cn.vz * dt; cn.vx *= Math.max(0, 1 - dt * 3); cn.vz *= Math.max(0, 1 - dt * 3);
        cn.node.rotation = [Math.min(Math.PI / 2, (this.t - cn.downAt) * 8), Math.atan2(cn.vx, cn.vz), 0];
        cn.node.position = [cn.x, 0.12 * Math.min(1, (this.t - cn.downAt) * 8), cn.z];
        // stand back up when no car has been near for a while
        if (this.t - cn.downAt > 20 && ![...this.carObjs.values()].some((c) => Math.hypot(c.x - cn.x0, c.z - cn.z0) < 12)) { cn.down = 0; cn.x = cn.x0; cn.z = cn.z0; cn.node.rotation = [0, 0, 0]; cn.node.position = [cn.x, 0, cn.z]; }
      }
    }
    // Chase camera: settles behind the car unless the student is looking around.
    const inCar = (this.drive && this.sim) ? { h: this.sim.h, s: this.sim.speed } : riding ? { h: riding.h, s: riding.s } : null;
    if (inCar && this.t - this.cam.lastLook > 1.5) {
      let d = inCar.h + Math.PI - this.cam.yaw;
      while (d > Math.PI) d -= Math.PI * 2;
      while (d < -Math.PI) d += Math.PI * 2;
      this.cam.yaw += d * Math.min(1, dt * (this.opts.reducedCamera ? 8 : 3.2));
      this.cam.pitch += (0.26 - this.cam.pitch) * Math.min(1, dt * 2);
    }
    this.shake = Math.max(0, this.shake - dt * 1.8);
    this.afx?.update(dt);
    for (const o of this.officers) {
      const d = Math.hypot(o.x - p.x, o.z - p.z);
      if (d < 25) o.facing = Math.atan2(p.x - o.x, p.z - o.z); else if (o.fixed !== undefined) o.facing = o.fixed;
      o.rig.root.rotation = [0, o.facing, 0];
      // directing traffic; a raised arm when warning a driver
      o.rig.animate(this.t, { pointing: this.t - o.wave < 2.5 || Math.sin(this.t * 0.7 + o.x) > 0.6, talking: this.t - o.wave < 2.5, reduced: this.opts.reduced });
    }
    this.rig.animate(this.t, { speed: p.speed, dt, air: p.y, reduced: this.opts.reduced });
    // Groupmates glide toward their latest reported position.
    for (const r of this.remotes.values()) {
      const k = Math.min(1, dt * 10);
      if (Math.hypot(r.tx - r.x, r.tz - r.z) > 25) { r.x = r.tx; r.z = r.tz; } else { r.x += (r.tx - r.x) * k; r.z += (r.tz - r.z) * k; }
      let dh = r.th - r.h;
      while (dh > Math.PI) dh -= Math.PI * 2;
      while (dh < -Math.PI) dh += Math.PI * 2;
      r.h += dh * k;
      r.s += (r.ts - r.s) * k;
      r.rig.root.visible = !r.hidden;
      r.rig.root.position = [r.x, 0, r.z];
      r.rig.root.rotation = [0, r.h, 0];
      r.rig.animate(this.t, { speed: r.s, dt, reduced: this.opts.reduced });
    }
    // Named characters turn to face a nearby player and talk
    for (const n of this.named) {
      const d = Math.hypot(n.pos[0] - p.x, n.pos[2] - p.z);
      if (d < 14) n.facing = Math.atan2(p.x - n.pos[0], p.z - n.pos[2]);
      n.rig.root.rotation = [0, n.facing, 0];
      n.rig.animate(this.t, { talking: d < 6, reduced: this.opts.reduced });
    }
    for (const w of this.walkers) {
      const len = Math.hypot(w.seg.x1 - w.seg.x0, w.seg.z1 - w.seg.z0);
      w.t += (w.dir * w.speed * dt) / len;
      if (w.t > 1 || w.t < 0) { w.dir = -w.dir; w.t = Math.min(1, Math.max(0, w.t)); }
      const ux = (w.seg.x1 - w.seg.x0) / len, uz = (w.seg.z1 - w.seg.z0) / len;
      const off = w.seg.w / 2 + 2 + w.side * 0.6;
      const x = w.seg.x0 + (w.seg.x1 - w.seg.x0) * w.t + uz * off * w.side, z = w.seg.z0 + (w.seg.z1 - w.seg.z0) * w.t - ux * off * w.side;
      w.rig.root.position = [x, 0.16, z];
      w.rig.root.rotation = [0, Math.atan2(ux * w.dir, uz * w.dir), 0];
      w.rig.animate(this.t, { speed: w.speed * 2.5, dt, reduced: this.opts.reduced });
    }
    for (const c of this.cars) {
      const ux = (c.seg.x1 - c.seg.x0) / c.len, uz = (c.seg.z1 - c.seg.z0) / c.len;
      const lane = (c.seg.w / 4) * c.lane;
      const x = c.seg.x0 + (c.seg.x1 - c.seg.x0) * c.t + uz * lane, z = c.seg.z0 + (c.seg.z1 - c.seg.z0) * c.t - ux * lane;
      const dir = c.lane > 0 ? 1 : -1;
      // Stop for the player
      const ahead = ((p.x - x) * ux + (p.z - z) * uz) * dir;
      const side = Math.abs((p.x - x) * uz - (p.z - z) * ux);
      let stop = ahead > 0 && ahead < 9 && side < 2.2;
      for (const sig of this.scene.drive?.signals ?? []) {
        const along = ((sig.x - x) * ux + (sig.z - z) * uz) * dir, off = Math.abs((sig.x - x) * uz - (sig.z - z) * ux);
        const axis = Math.abs(ux) > Math.abs(uz) ? 'x' : 'z';
        if (along > (sig.ped ? 4 : 9) && along < (sig.ped ? 12 : 17) && off < c.seg.w && signalLight(sig, axis, Date.now() / 1000) !== 'green') stop = true;
      }
      if (!stop) c.t += (dir * c.speed * dt) / c.len;
      if (c.t > 1) c.t -= 1;
      if (c.t < 0) c.t += 1;
      c.node.position = [x, 0, z];
      c.node.rotation = [0, Math.atan2(ux * dir, uz * dir), 0];
    }
    // Markers pulse; the objective gets a beacon
    for (const [id, ring] of this.ringNodes) {
      const s = this.opts.reduced ? 1 : 1 + Math.sin(this.t * 3 + id.length) * 0.08;
      ring.scale = [s, id === this.objective ? 1.8 : 1, s];
    }
    const obj = this.objective ? this.markers.find((m) => m.id === this.objective) : undefined;
    this.beacon.visible = !!obj && Math.hypot(obj.pos[0] - p.x, obj.pos[2] - p.z) > 12;
    if (obj) this.beacon.position = [obj.pos[0], 0, obj.pos[2]];
    // Shadows follow the player for crisp street-level detail
    const env = this.scene.env;
    env.shadowCenter = [p.x, 0, p.z];
    env.shadowRadius = this.opts.quality === 'high' ? 90 : 65;
  }

  /** The closest thing the player can interact with (within reach). */
  nearest(): Interactable | null {
    let best: Interactable | null = null;
    if (!this.drive && !this.ride) { const c = this.nearestCar(4.2); if (c) return { kind: 'car', id: c.id, landmark: '', dist: c.dist }; }
    if (this.scene.drive && !this.drive && !this.ride) {
      const kd = Math.hypot(TASHKENT.kiosk.x - this.player.x, TASHKENT.kiosk.z - this.player.z);
      if (kd < 3.6) return { kind: 'kiosk', id: 'kiosk', landmark: '', dist: kd, name: 'Car rental' };
      const ad = Math.hypot(TASHKENT.arenaGate.x - this.player.x, TASHKENT.arenaGate.z - this.player.z);
      if (ad < 3.4) return { kind: 'arena-gate', id: 'arena-gate', landmark: '', dist: ad, name: 'Blaster arena' };
    }
    for (const n of this.named) {
      const d = Math.hypot(n.pos[0] - this.player.x, n.pos[2] - this.player.z);
      if (d < 3.2 && (!best || d < best.dist)) best = { kind: 'npc', id: n.npc.id, landmark: n.npc.landmark, dist: d, name: n.npc.name };
    }
    for (const m of this.markers) {
      const d = Math.hypot(m.pos[0] - this.player.x, m.pos[2] - this.player.z);
      if (d < 3.4 && (!best || d < best.dist - 0.5)) best = { kind: 'landmark', id: m.id, landmark: m.id, dist: d };
    }
    return best;
  }

  mats(aspect: number): CameraMats {
    const p = this.player;
    const car = this.drive && this.sim ? { x: this.sim.x, z: this.sim.z, h: this.sim.h, s: this.sim.speed } : this.ride ? this.carObjs.get(this.ride) : undefined;
    if (car && this.drive && this.camMode === 'hood') {
      const fx = Math.sin(car.h), fz = Math.cos(car.h);
      const position: V3 = [car.x + fx * 0.35, 1.28, car.z + fz * 0.35];
      const view = lookAt(position, [position[0] + fx * 20, 1.0, position[2] + fz * 20]);
      const proj = perspective(1.0, aspect, 0.1, 3500);
      this.listen(position, fx, fz);
      return { view, proj, viewProj: mul(proj, view), position };
    }
    const sh = this.shake > 0 ? (Math.random() - 0.5) * this.shake : 0;
    // Arena: aim over the right shoulder so the centre of the screen (the reticle) shows where pulses go.
    const rx = Math.cos(this.cam.yaw), rz = -Math.sin(this.cam.yaw);
    const target: V3 = car ? [car.x + Math.sin(car.h) * 1.2 + sh, 1.35 + sh * 0.5, car.z + Math.cos(car.h) * 1.2] : this.aimMode ? [p.x - rx * 0.75, 1.75 + p.y * 0.6, p.z - rz * 0.75] : [p.x, 1.6 + p.y * 0.6, p.z];
    let d = this.aimMode ? Math.min(this.cam.dist, 4.6) : this.cam.dist + (car ? (this.opts.reducedCamera ? 0 : Math.min(2.5, Math.abs(car.s) * 0.12)) : 0);
    const ce = Math.cos(this.cam.pitch), se = Math.sin(this.cam.pitch);
    const dir: V3 = [Math.sin(this.cam.yaw) * ce, se, Math.cos(this.cam.yaw) * ce];
    // Keep the camera out of buildings
    for (let k = 1.2; k < d; k += 0.8) {
      const x = target[0] + dir[0] * k, y = target[1] + dir[1] * k, z = target[2] + dir[2] * k;
      if (this.grid.near(x, z).some((c) => y < c.h && (c.kind === 'circle' ? Math.hypot(x - c.x, z - c.z) < c.r : inRect({ x: c.x, z: c.z, hw: c.hw, hd: c.hd, rot: c.rot }, x, z)))) { d = Math.max(1.5, k - 0.8); break; }
    }
    const position: V3 = [target[0] + dir[0] * d, Math.max(0.6, target[1] + dir[1] * d), target[2] + dir[2] * d];
    const view = lookAt(position, target);
    this.listen(position, -dir[0], -dir[2]);
    const proj = perspective(0.95, aspect, 0.3, 3500);
    return { view, proj, viewProj: mul(proj, view), position };
  }

  private listen(pos: V3, fx: number, fz: number) {
    sound.listener(pos[0], pos[1], pos[2], fx, fz);
    sound.tickAmbience(pos[0], pos[2]);
  }
  /** Camera back behind the car (or the player). */
  resetCamera() { const h = this.sim?.h ?? (this.ride ? this.carObjs.get(this.ride)?.h : undefined) ?? this.player.heading; this.cam.yaw = h + Math.PI; this.cam.pitch = 0.26; this.cam.lastLook = -10; }

  // ---------------------------------------------------------------- minimap
  private buildMinimap() {
    const w = this.scene.world;
    const W = w.bounds.maxX - w.bounds.minX, D = w.bounds.maxZ - w.bounds.minZ;
    const size = 1024;
    this.mapScale = size / Math.max(W, D);
    const cv = document.createElement('canvas');
    cv.width = Math.ceil(W * this.mapScale);
    cv.height = Math.ceil(D * this.mapScale);
    const c = cv.getContext('2d');
    if (!c) return;
    const X = (x: number) => (x - w.bounds.minX) * this.mapScale, Z = (z: number) => (z - w.bounds.minZ) * this.mapScale;
    c.fillStyle = '#d9d4c7';
    c.fillRect(0, 0, cv.width, cv.height);
    const rect = (r: Rect, fill: string) => {
      c.save(); c.translate(X(r.x), Z(r.z)); c.rotate(-r.rot); c.fillStyle = fill; c.fillRect(-r.hw * this.mapScale, -r.hd * this.mapScale, r.hw * 2 * this.mapScale, r.hd * 2 * this.mapScale); c.restore();
    };
    for (const r of w.water) rect(r, '#7fb3d1');
    c.strokeStyle = '#8d8f93';
    c.lineCap = 'round';
    for (const s of w.roads) { c.lineWidth = Math.max(2, s.w * this.mapScale); c.beginPath(); c.moveTo(X(s.x0), Z(s.z0)); c.lineTo(X(s.x1), Z(s.z1)); c.stroke(); }
    for (const r of w.bridges) rect(r, '#a9a39a');
    for (const col of w.colliders) {
      if (col.kind === 'circle') { if (col.r < 1) continue; c.fillStyle = '#9b958a'; c.beginPath(); c.arc(X(col.x), Z(col.z), col.r * this.mapScale, 0, Math.PI * 2); c.fill(); }
      else rect({ x: col.x, z: col.z, hw: col.hw, hd: col.hd, rot: col.rot }, '#a7a196');
    }
    this.minimapImage = cv;
  }

  drawMinimap(ctx: CanvasRenderingContext2D, px: number, metersAcross = 260) {
    const img = this.minimapImage;
    const w = this.scene.world;
    ctx.save();
    ctx.clearRect(0, 0, px, px);
    ctx.beginPath(); ctx.arc(px / 2, px / 2, px / 2 - 1, 0, Math.PI * 2); ctx.clip();
    ctx.fillStyle = '#cfc9bb'; ctx.fillRect(0, 0, px, px);
    const k = px / metersAcross; // css px per meter
    ctx.translate(px / 2, px / 2);
    ctx.rotate(this.cam.yaw);
    ctx.scale(k, k);
    ctx.translate(-this.player.x, -this.player.z);
    if (img) ctx.drawImage(img, w.bounds.minX, w.bounds.minZ, img.width / this.mapScale, img.height / this.mapScale);
    for (const m of this.markers) {
      const isObj = m.id === this.objective;
      ctx.fillStyle = isObj ? '#ffcf3f' : '#f2a516';
      ctx.strokeStyle = '#13213a'; ctx.lineWidth = 1.5 / k;
      ctx.beginPath(); ctx.arc(m.pos[0], m.pos[2], (isObj ? 7 : 4.5) / k, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    }
    for (const n of this.named) { ctx.fillStyle = n.npc.role === 'mentor' ? '#2350d8' : '#13a39a'; ctx.beginPath(); ctx.arc(n.pos[0], n.pos[2], 3 / k, 0, Math.PI * 2); ctx.fill(); }
    ctx.restore();
    // Off-screen objective arrow on the rim
    const obj = this.objective ? this.markers.find((m) => m.id === this.objective) : undefined;
    if (obj) {
      const dx = obj.pos[0] - this.player.x, dz = obj.pos[2] - this.player.z;
      const a = this.cam.yaw;
      const sx = (dx * Math.cos(a) - dz * Math.sin(a)) * k, sz = (dx * Math.sin(a) + dz * Math.cos(a)) * k;
      const r = Math.hypot(sx, sz);
      if (r > px / 2 - 10) {
        const f = (px / 2 - 9) / r;
        ctx.save(); ctx.translate(px / 2 + sx * f, px / 2 + sz * f); ctx.rotate(Math.atan2(sz, sx) + Math.PI / 2);
        ctx.fillStyle = '#ffcf3f'; ctx.strokeStyle = '#13213a'; ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.moveTo(0, -7); ctx.lineTo(6, 5); ctx.lineTo(-6, 5); ctx.closePath(); ctx.fill(); ctx.stroke(); ctx.restore();
      }
    }
    // Player arrow (faces up when walking away from the camera)
    ctx.save(); ctx.translate(px / 2, px / 2); ctx.rotate(-(this.player.heading - this.cam.yaw + Math.PI));
    ctx.fillStyle = '#ffffff'; ctx.strokeStyle = '#2350d8'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(0, -8); ctx.lineTo(6, 6); ctx.lineTo(0, 3); ctx.lineTo(-6, 6); ctx.closePath(); ctx.fill(); ctx.stroke(); ctx.restore();
    // North marker
    const na = this.cam.yaw;
    ctx.fillStyle = '#13213a'; ctx.font = '700 11px system-ui'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('N', px / 2 + Math.sin(na) * (px / 2 - 9), px / 2 - Math.cos(na) * (px / 2 - 9));
  }
}

function dist2(s: RoadSeg, p: V3) {
  const mx = (s.x0 + s.x1) / 2, mz = (s.z0 + s.z1) / 2;
  return (mx - p[0]) ** 2 + (mz - p[2]) ** 2;
}
