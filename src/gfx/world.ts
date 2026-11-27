// Open-world runtime: the player walks, runs and jumps through a city,
// meets characters, finds mission markers, and dodges traffic.
import type { MentorLook } from '../content/mentors';
import { Mesher } from './geometry';
import { hexLin, lookAt, mul, perspective, type V3 } from './math3d';
import { buildMentor, type MentorRig } from './mentor3d';
import { Node, Renderer, type CameraMats } from './renderer';
import type { CityScene, Collider, Quality, Rect, RoadSeg } from './kit';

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
}
export interface Interactable { kind: 'landmark' | 'npc' | 'car'; id: string; landmark: string; dist: number; name?: string }
/** A rented car in the group (drawn for everyone; driven by one student). */
interface CarObj { node: Node; x: number; z: number; h: number; s: number; tx: number; tz: number; th: number; seen: number }
interface Officer { rig: MentorRig; x: number; z: number; facing: number; wave: number }
export type PoliceEvent = { kind: 'warn' | 'reset'; text: string };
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
  drive: { id: string; speed: number } | null = null;
  ride: string | null = null;
  private carRoot = new Node();
  fx = new Node();
  private shotsFx: { node: Node; x: number; z: number; h: number; dist: number; age: number; hitAt: number; burst?: Node }[] = [];
  officers: Officer[] = [];
  onPolice?: (e: PoliceEvent) => void;
  private warnings: number[] = [];
  private lastWarn = -10;
  minimapImage: HTMLCanvasElement | null = null;
  private mapScale = 1;

  constructor(private r: Renderer, public scene: CityScene, private opts: WorldOptions) {
    const w = scene.world;
    this.grid = new Grid(w.colliders);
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
  fireFx(color: string, effect: string, x: number, z: number, h: number, dist: number, hit: boolean) {
    const glow = { kind: 'unlit' as const, color: hexLin(color), emissive: hexLin(color), castShadow: false };
    const node = this.node((m) => {
      m.setColor('#ffffff');
      m.sphere(0, 0, 0, effect === 'sparkle' ? 0.32 : 0.26, 10);
      if (effect === 'trail') for (let i = 1; i <= 4; i++) m.sphere(0, 0, -i * 0.45, 0.22 - i * 0.04, 6);
      if (effect === 'sparkle') for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2; m.sphere(Math.cos(a) * 0.45, Math.sin(a) * 0.45, 0, 0.08, 4); }
    }, glow);
    node.position = [x, 1.3, z];
    node.rotation = [0, h, 0];
    this.fx.add(node);
    const burst = hit ? this.node((m) => { m.setColor('#ffffff'); for (let i = 0; i < 10; i++) { const a = (i / 10) * Math.PI * 2; m.sphere(Math.cos(a) * 0.6, 0.3 + (i % 3) * 0.3, Math.sin(a) * 0.6, 0.18, 5); } }, glow) : undefined;
    if (burst) { burst.visible = false; this.fx.add(burst); }
    this.shotsFx.push({ node, x, z, h, dist, age: 0, hitAt: dist / 42, burst });
  }

  // ---------------------------------------------------------------- cars
  syncCar(id: string, color: string, pose: { x: number; z: number; h: number; s?: number } | null) {
    let c = this.carObjs.get(id);
    if (!c) {
      if (!pose) return;
      const node = this.node((m) => {
        m.setColor(color); m.box(0, 0.38, 0, 2.0, 0.8, 4.6); m.box(0, 1.18, -0.25, 1.8, 0.66, 2.6);
        m.setColor('#9fc3d6'); m.box(0, 1.2, 1.06, 1.7, 0.54, 0.05); m.box(0, 1.2, -1.56, 1.7, 0.5, 0.05);
        m.setColor('#1b1b1b'); for (const [wx, wz] of [[-0.95, 1.45], [0.95, 1.45], [-0.95, -1.45], [0.95, -1.45]]) m.cyl(wx, 0.38, wz, 0.38, 0.38, 0.12, 12);
        m.setColor('#fff2c0'); m.box(-0.62, 0.6, 2.31, 0.38, 0.2, 0.02); m.box(0.62, 0.6, 2.31, 0.38, 0.2, 0.02);
        m.setColor('#f2a516'); m.box(0, 1.56, -0.25, 0.9, 0.12, 0.5);
      }, { spec: 0.9, shine: 70 });
      this.carRoot.add(node);
      c = { node, x: pose.x, z: pose.z, h: pose.h, s: 0, tx: pose.x, tz: pose.z, th: pose.h, seen: this.t };
      this.carObjs.set(id, c);
    }
    // The driver's own car is moved by local physics; everyone else's follows the network.
    if (pose && this.drive?.id !== id) { c.tx = pose.x; c.tz = pose.z; c.th = pose.h; c.s = pose.s ?? 0; c.seen = this.t; }
  }
  removeCar(id: string) {
    const c = this.carObjs.get(id);
    if (!c) return;
    this.carRoot.children = this.carRoot.children.filter((n) => n !== c.node);
    this.carObjs.delete(id);
    if (this.drive?.id === id) this.drive = null;
    if (this.ride === id) this.ride = null;
  }
  carPose(id: string) { const c = this.carObjs.get(id); return c ? { x: c.x, z: c.z, h: c.h, s: this.drive?.id === id ? this.drive.speed : c.s } : null; }
  nearestCar(maxD = 4.5): { id: string; dist: number } | null {
    let best: { id: string; dist: number } | null = null;
    for (const [id, c] of this.carObjs) { const d = Math.hypot(c.x - this.player.x, c.z - this.player.z); if (d < maxD && (!best || d < best.dist)) best = { id, dist: d }; }
    return best;
  }
  /** Steps out beside the car (or at a safe spot) and walks again. */
  leaveCar(safe?: { x: number; z: number }) {
    const id = this.drive?.id ?? this.ride;
    const c = id ? this.carObjs.get(id) : undefined;
    this.drive = null; this.ride = null;
    const at = safe ?? (c ? { x: c.x + Math.cos(c.h) * 2.4, z: c.z - Math.sin(c.h) * 2.4 } : { x: this.player.x, z: this.player.z });
    this.teleportTo(at.x, at.z, this.player.heading);
  }
  /** Takes the wheel. A car parked off the road (beside a building, say) first rolls onto the nearest road, facing along it. */
  startDriving(id: string) {
    this.ride = null;
    this.drive = { id, speed: 0 };
    const c = this.carObjs.get(id);
    if (!c) return;
    const spot = this.roadSpot(c.x, c.z);
    if (spot && spot.d > 2.5 && spot.d < 30) {
      // keep the heading closest to the way the car already faced
      const h = Math.cos(spot.h - c.h) >= 0 ? spot.h : spot.h + Math.PI;
      c.x = c.tx = spot.x; c.z = c.tz = spot.z; c.h = c.th = h;
    }
  }
  private roadSpot(x0: number, z0: number) {
    let best: { x: number; z: number; h: number; d: number } | null = null;
    for (const s of this.scene.world.roads) {
      const dx = s.x1 - s.x0, dz = s.z1 - s.z0, len2 = dx * dx + dz * dz;
      const t = Math.max(0, Math.min(1, ((x0 - s.x0) * dx + (z0 - s.z0) * dz) / (len2 || 1)));
      const x = s.x0 + dx * t, z = s.z0 + dz * t, d = Math.hypot(x0 - x, z0 - z);
      if (!best || d < best.d) best = { x, z, h: Math.atan2(dx, dz), d };
    }
    return best;
  }
  /** Puts a car back on the nearest road, stopped (used by the police after repeated unsafe driving). */
  private resetCar(c: CarObj) {
    let best: { x: number; z: number; h: number; d: number } | null = null;
    for (const s of this.scene.world.roads) {
      const dx = s.x1 - s.x0, dz = s.z1 - s.z0, len2 = dx * dx + dz * dz;
      const t = Math.max(0, Math.min(1, ((c.x - s.x0) * dx + (c.z - s.z0) * dz) / (len2 || 1)));
      const x = s.x0 + dx * t, z = s.z0 + dz * t, d = Math.hypot(c.x - x, c.z - z);
      if (!best || d < best.d) best = { x, z, h: Math.atan2(dx, dz), d };
    }
    if (best) { c.x = c.tx = best.x; c.z = c.tz = best.z; c.h = c.th = best.h; }
    if (this.drive) this.drive.speed = 0;
  }
  private warn(text: string) {
    if (!this.opts.police || this.t - this.lastWarn < 3) return;
    this.lastWarn = this.t;
    this.warnings = this.warnings.filter((w) => this.t - w < 90);
    this.warnings.push(this.t);
    const c = this.drive ? this.carObjs.get(this.drive.id) : undefined;
    if (this.warnings.length >= 3 && c) {
      this.warnings = [];
      this.resetCar(c);
      this.onPolice?.({ kind: 'reset', text: 'The traffic officer has moved your car back to the road and stopped it. Drive gently near crossings and people.' });
      return;
    }
    for (const o of this.officers) if (Math.hypot(o.x - this.player.x, o.z - this.player.z) < 60) o.wave = this.t;
    this.onPolice?.({ kind: 'warn', text });
  }
  private placeOfficers(root: Node) {
    // Officers stand at busy crossings: points where two roads meet, nearest the student first.
    const ends: [number, number][] = [];
    for (const r of this.scene.world.roads) ends.push([r.x0, r.z0], [r.x1, r.z1]);
    const cross: [number, number][] = [];
    for (const [x, z] of ends) if (ends.filter(([a, b]) => Math.hypot(a - x, b - z) < 4).length >= 2 && !cross.some(([a, b]) => Math.hypot(a - x, b - z) < 30)) cross.push([x, z]);
    const sp = this.markers[0]?.pos ?? [0, 0, 0];
    cross.sort((a, b) => Math.hypot(a[0] - sp[0], a[1] - sp[2]) - Math.hypot(b[0] - sp[0], b[1] - sp[2]));
    const look = { skin: '#c99872', hair: '#1b1410', hairStyle: 'short' as const, outfit: '#1f2f5a', accent: '#f2d43a', bottom: '#1b2333', cap: '#1f2f5a', height: 1.78, backpack: false };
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
    if (driving && this.drive && !this.frozen) {
      // Arcade car: throttle forward/back, steer left/right; stays on land and out of buildings.
      const d = this.drive;
      const target = inp.y * (inp.sprint ? 20 : 14);
      d.speed += (target - d.speed) * Math.min(1, dt * (inp.y === 0 ? 1.6 : 1.2));
      if (Math.abs(d.speed) > 0.4) driving.h -= inp.x * dt * 1.7 * Math.sign(d.speed) * Math.min(1, Math.abs(d.speed) / 6);
      const nx = driving.x + Math.sin(driving.h) * d.speed * dt, nz = driving.z + Math.cos(driving.h) * d.speed * dt;
      let hit = this.blocked(nx, nz);
      let fx = nx, fz = nz;
      if (!hit) for (const c of this.grid.near(nx, nz)) { if (c.h < 1) continue; const q = pushOut(c, fx, fz, 1.5); if (q) { hit = true; fx = q[0]; fz = q[1]; } }
      if (hit && Math.abs(d.speed) > 7) this.warn('Careful — you bumped into something. Slow down!');
      if (hit) { d.speed *= -0.25; if (!this.blocked(fx, fz)) { driving.x = fx; driving.z = fz; } }
      else { driving.x = nx; driving.z = nz; }
      driving.tx = driving.x; driving.tz = driving.z; driving.th = driving.h;
      const spd = Math.abs(d.speed);
      if (spd > 14) for (const o of this.officers) if (Math.hypot(o.x - driving.x, o.z - driving.z) < 30) { this.warn('Slow down near the crossing, please!'); break; }
      if (spd > 5) for (const w of this.walkers) { const q = w.rig.root.position; if (Math.hypot(q[0] - driving.x, q[2] - driving.z) < 2.4) { this.warn('Watch out for pedestrians!'); break; } }
      if (spd > 5) for (const r of this.remotes.values()) if (!r.hidden && Math.hypot(r.x - driving.x, r.z - driving.z) < 2.6) { this.warn('Mind the other students!'); break; }
      p.x = driving.x; p.z = driving.z; p.heading = driving.h; p.speed = 0; p.y = 0;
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
      // Camera drifts back behind a moving player unless the student is steering it.
      if (p.speed > 1 && this.t - this.cam.lastLook > 1.4) {
        let d = p.heading + Math.PI - this.cam.yaw;
        while (d > Math.PI) d -= Math.PI * 2;
        while (d < -Math.PI) d += Math.PI * 2;
        this.cam.yaw += d * Math.min(1, dt * 1.6);
      }
    } else p.speed = 0;
    this.playerNode.visible = !driving && !riding;
    this.playerNode.position = [p.x, 0, p.z];
    this.playerNode.rotation = [0, p.heading, 0];
    for (const [id, c] of this.carObjs) {
      if (this.drive?.id !== id) {
        const k = Math.min(1, dt * 8);
        if (Math.hypot(c.tx - c.x, c.tz - c.z) > 30) { c.x = c.tx; c.z = c.tz; } else { c.x += (c.tx - c.x) * k; c.z += (c.tz - c.z) * k; }
        let dh = c.th - c.h; while (dh > Math.PI) dh -= Math.PI * 2; while (dh < -Math.PI) dh += Math.PI * 2; c.h += dh * k;
      }
      c.node.position = [c.x, 0, c.z];
      c.node.rotation = [0, c.h, 0];
    }
    for (const f of this.shotsFx) {
      f.age += dt;
      const along = Math.min(f.dist, f.age * 42);
      f.node.position = [f.x + Math.sin(f.h) * along, 1.3, f.z + Math.cos(f.h) * along];
      f.node.visible = f.age < f.hitAt;
      if (f.burst) { f.burst.visible = f.age >= f.hitAt && f.age < f.hitAt + 0.6; f.burst.position = f.node.position; f.burst.scale = [1 + (f.age - f.hitAt) * 2, 1, 1 + (f.age - f.hitAt) * 2]; }
    }
    const done = this.shotsFx.filter((f) => f.age > f.hitAt + 0.7);
    if (done.length) { this.fx.children = this.fx.children.filter((n) => !done.some((f) => f.node === n || f.burst === n)); this.shotsFx = this.shotsFx.filter((f) => !done.includes(f)); }
    for (const o of this.officers) {
      const d = Math.hypot(o.x - p.x, o.z - p.z);
      if (d < 25) o.facing = Math.atan2(p.x - o.x, p.z - o.z);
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
      const stop = ahead > 0 && ahead < 9 && side < 2.2;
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
    const target: V3 = [p.x, 1.6 + p.y * 0.6, p.z];
    let d = this.cam.dist + (this.drive || this.ride ? 5 : 0);
    const ce = Math.cos(this.cam.pitch), se = Math.sin(this.cam.pitch);
    const dir: V3 = [Math.sin(this.cam.yaw) * ce, se, Math.cos(this.cam.yaw) * ce];
    // Keep the camera out of buildings
    for (let k = 1.2; k < d; k += 0.8) {
      const x = target[0] + dir[0] * k, y = target[1] + dir[1] * k, z = target[2] + dir[2] * k;
      if (this.grid.near(x, z).some((c) => y < c.h && (c.kind === 'circle' ? Math.hypot(x - c.x, z - c.z) < c.r : inRect({ x: c.x, z: c.z, hw: c.hw, hd: c.hd, rot: c.rot }, x, z)))) { d = Math.max(1.5, k - 0.8); break; }
    }
    const position: V3 = [target[0] + dir[0] * d, Math.max(0.6, target[1] + dir[1] * d), target[2] + dir[2] * d];
    const view = lookAt(position, target);
    const proj = perspective(0.95, aspect, 0.3, 3500);
    return { view, proj, viewProj: mul(proj, view), position };
  }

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
