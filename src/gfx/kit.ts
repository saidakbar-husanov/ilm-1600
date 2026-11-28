import type { CamPose } from './camera';
import type { BarrierMat, Box2, Signal, Surface } from '../content/drive';
import { Mesher } from './geometry';
import { hexLin, trs, type V3 } from './math3d';
import { GpuMesh, Node, Renderer, type Environment, type Material } from './renderer';

export type Quality = 'high' | 'low';

export interface LandmarkSpot { anchor: V3; pose: CamPose; radius: number; /** Where the player stands to interact (defaults to in front of the landmark). */ marker?: V3 }

export type Collider =
  | { kind: 'box'; x: number; z: number; hw: number; hd: number; rot: number; h: number; mat?: BarrierMat }
  | { kind: 'circle'; x: number; z: number; r: number; h: number; mat?: BarrierMat };
/** Driving data a city can provide: paved areas, traffic signals, protected plazas and the course. */
export interface DriveScene {
  /** Later entries win: lots and driveways over sidewalks, curb islands over the course. */
  areas: { box: Box2; surface: Surface }[];
  signals: Signal[];
  plazas: Box2[];
  officers: { x: number; z: number; h: number }[];
  course?: { bounds: Box2; cones: { x: number; z: number }[] };
}
export interface Rect { x: number; z: number; hw: number; hd: number; rot: number }
export interface RoadSeg { x0: number; z0: number; x1: number; z1: number; w: number }
export interface WorldData {
  colliders: Collider[];
  water: Rect[];
  bridges: Rect[];
  roads: RoadSeg[];
  bounds: { minX: number; maxX: number; minZ: number; maxZ: number };
}

export interface CityScene {
  /** Driving extras (Tashkent's metro district). */
  drive?: DriveScene;
  /** Walkable-world data for the open-world mode. */
  world: WorldData;
  statics: GpuMesh[];
  root: Node;
  env: Environment;
  landmarks: Record<string, LandmarkSpot>;
  home: CamPose;
  /** Visible change after the signature mission. */
  setCompleted(done: boolean): void;
  update(t: number, dt: number): void;
}

export interface CityBuildInput { r: Renderer; quality: Quality; completed: boolean; headline?: string }

const MATS: Record<string, Material> = {
  base: { spec: 0.08, shine: 16 },
  metal: { spec: 0.6, shine: 60 },
  glass: { map: 'glass', kind: 'glass', spec: 0.9, shine: 90 },
  glassDark: { map: 'glassDark', kind: 'glass', spec: 0.9, shine: 90 },
  panel: { map: 'panel', spec: 0.05 },
  stone: { map: 'stone', spec: 0.05 },
  brick: { map: 'brick', spec: 0.04 },
  artdeco: { map: 'artdeco', spec: 0.1 },
  gothic: { map: 'gothic', spec: 0.06 },
  lattice: { map: 'lattice', spec: 0.06 },
  majolica: { map: 'majolica', spec: 0.35, shine: 40 },
  dome: { map: 'dome', spec: 0.45, shine: 50 },
  chorsuDome: { map: 'chorsuDome', spec: 0.5, shine: 50 },
  metroTile: { map: 'metroTile', spec: 0.7, shine: 70 },
  granite: { map: 'granite', spec: 0.05 },
  goldGlass: { map: 'goldGlass', kind: 'glass', spec: 1.1, shine: 90 },
  wood: { map: 'wood', spec: 0.08 },
  steelPlate: { map: 'steelPlate', spec: 0.25, shine: 30 },
  tileBand: { map: 'tileBand', spec: 0.2 },
  sandBrick: { map: 'sandBrick', spec: 0.03 },
  paving: { map: 'paving', spec: 0.04 },
  grass: { map: 'grass', spec: 0.02, castShadow: false },
  steppe: { map: 'steppe', spec: 0.02, castShadow: false },
  urban: { map: 'urban', spec: 0.03, castShadow: false },
  shopfront: { map: 'shopfront', kind: 'glass', spec: 0.7, shine: 80 },
  sand: { map: 'sand', spec: 0.04, castShadow: false },
  asphalt: { map: 'asphalt', spec: 0.06, castShadow: false },
  concrete: { map: 'concrete', spec: 0.05 },
  roof: { map: 'roof', spec: 0.05 },
  gold: { map: 'gold', spec: 1.1, shine: 70 },
  foliage: { kind: 'foliage', spec: 0.02 },
  water: { kind: 'water', spec: 1.4, shine: 180, castShadow: false },
  glow: { kind: 'unlit', castShadow: false },
  etfe: { map: 'etfe', opacity: 0.78, spec: 0.5, shine: 40 },
  glassClear: { kind: 'glass', opacity: 0.45, spec: 1, shine: 120, color: hexLin('#9ec6dc') },
};

/** City construction kit: named material batches plus reusable props. */
export class Kit {
  private batches = new Map<string, { mesher: Mesher; mat: Material }>();
  colliders: Collider[] = [];
  waters: Rect[] = [];
  bridges: Rect[] = [];
  roads: RoadSeg[] = [];
  private lampCount = 0;
  constructor(public r: Renderer, public quality: Quality) {}

  /** Solid things the player cannot walk through. */
  solidBox(x: number, z: number, w: number, d: number, rot = 0, h = 50) { this.colliders.push({ kind: 'box', x, z, hw: w / 2, hd: d / 2, rot, h }); }
  solidCircle(x: number, z: number, r: number, h = 50) { this.colliders.push({ kind: 'circle', x, z, r, h }); }
  /** Water blocks walking except where a bridge rectangle overlaps it. */
  water(x: number, z: number, w: number, d: number, rot = 0) { this.waters.push({ x, z, hw: w / 2, hd: d / 2, rot }); }
  bridge(x: number, z: number, w: number, d: number, rot = 0) { this.bridges.push({ x, z, hw: w / 2, hd: d / 2, rot }); }

  world(b: number | WorldData['bounds']): WorldData {
    const bounds = typeof b === 'number' ? { minX: -b, maxX: b, minZ: -b, maxZ: b } : b;
    return { colliders: this.colliders, water: this.waters, bridges: this.bridges, roads: this.roads, bounds };
  }

  b(key: keyof typeof MATS | string, mat?: Material): Mesher {
    let e = this.batches.get(key);
    if (!e) {
      e = { mesher: new Mesher(), mat: mat ?? MATS[key] ?? MATS.base };
      this.batches.set(key, e);
    }
    return e.mesher;
  }

  bake(): GpuMesh[] {
    const out: GpuMesh[] = [];
    for (const { mesher, mat } of this.batches.values()) if (mesher.idx.length) out.push(this.r.createMesh(mesher.build(), mat));
    this.batches.clear();
    return out;
  }

  /** Builds a dynamic node from a one-off mesher. */
  node(build: (m: Mesher) => void, mat: Material | keyof typeof MATS = 'base'): Node {
    const m = new Mesher();
    build(m);
    const n = new Node();
    n.meshes.push(this.r.createMesh(m.build(), typeof mat === 'string' ? MATS[mat] : mat));
    return n;
  }

  ground(size: number, tex: 'grass' | 'steppe' | 'sand' | 'paving' | 'urban' = 'grass', y = 0) {
    this.b(tex).setColor('#ffffff').plane(0, y, 0, size, size, 24);
  }

  /** `gaps`: stretches (metres from the start) without sidewalk, curb or lamps, for junctions and driveways; side 1 = right of travel, -1 = left. */
  road(x0: number, z0: number, x1: number, z1: number, w: number, lanes = true, dress = true, gaps: { s0: number; s1: number; side?: 1 | -1 }[] = []) {
    const len = Math.hypot(x1 - x0, z1 - z0);
    const ang = Math.atan2(x1 - x0, z1 - z0);
    const ux = (x1 - x0) / len, uz = (z1 - z0) / len; // along
    const nx = uz, nz = -ux; // across
    this.roads.push({ x0, z0, x1, z1, w });
    const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
    this.b('asphalt').setColor('#ffffff').plane(cx, 0.05, cz, w, len, 16, ang);
    if (lanes && this.quality === 'high') {
      const g = this.b('base').setColor('#e9e4d4');
      for (let s2 = 6; s2 < len - 6; s2 += 14) {
        const t = s2 / len;
        g.plane(x0 + (x1 - x0) * t, 0.08, z0 + (z1 - z0) * t, 0.35, 6, 0, ang);
      }
    }
    if (!dress) return;
    // Sidewalks with curbs
    const sw = 4;
    const inGap = (s2: number, side: number) => gaps.some((g) => s2 > g.s0 && s2 < g.s1 && (g.side === undefined || g.side === side));
    for (const side of [-1, 1]) {
      // pieces of sidewalk between the gaps on this side
      const cuts = gaps.filter((g) => g.side === undefined || g.side === side).sort((a, b) => a.s0 - b.s0);
      let from = 0;
      const pieces: [number, number][] = [];
      for (const g of cuts) { if (g.s0 > from) pieces.push([from, Math.min(len, g.s0)]); from = Math.max(from, g.s1); }
      if (from < len) pieces.push([from, len]);
      for (const [a, b] of pieces) {
        const pl = b - a, mid = (a + b) / 2, px = x0 + ux * mid, pz = z0 + uz * mid;
        const ox = nx * side * (w / 2 + sw / 2), oz = nz * side * (w / 2 + sw / 2);
        this.b('paving').setColor('#e2ddd3').at([px + ox, 0, pz + oz], ang, () => this.b('paving').box(0, 0, 0, sw, 0.16, pl, { uvScale: 4, noBottom: true }));
        const kx = nx * side * (w / 2 + 0.12), kz = nz * side * (w / 2 + 0.12);
        this.b('concrete').setColor('#cfcac0').at([px + kx, 0, pz + kz], ang, () => this.b('concrete').box(0, 0, 0, 0.24, 0.2, pl, { noBottom: true }));
      }
    }
    // Zebra crossings at both ends
    if (this.quality === 'high' && len > 40) {
      const z = this.b('base').setColor('#f1eee6');
      for (const t of [8 / len, 1 - 8 / len]) {
        const px = x0 + (x1 - x0) * t, pz = z0 + (z1 - z0) * t;
        for (let k = -w / 2 + 1.2; k < w / 2 - 0.6; k += 1.6) z.plane(px + nx * k, 0.09, pz + nz * k, 0.8, 4, 0, ang);
      }
    }
    // Street lamps
    const step = this.quality === 'high' ? 32 : 64;
    if (this.lampCount > (this.quality === 'high' ? 900 : 260)) return;
    const pole = this.b('metal').setColor('#4a5258');
    const head = this.b('lampHead', { kind: 'unlit', color: [1, 0.93, 0.78], castShadow: false });
    let side = 1;
    for (let s2 = 10; s2 < len - 6; s2 += step) {
      side = -side;
      if (inGap(s2, side)) continue;
      const px = x0 + ux * s2 + nx * side * (w / 2 + 0.7), pz = z0 + uz * s2 + nz * side * (w / 2 + 0.7);
      pole.cyl(px, 0, pz, 0.12, 0.09, 7.5, 6, { caps: false });
      pole.tube([[px, 7.4, pz], [px - nx * side * 1.6, 7.7, pz - nz * side * 1.6]], 0.07, 4);
      head.box(px - nx * side * 1.7, 7.35, pz - nz * side * 1.7, 0.6, 0.25, 0.35, { rotY: ang });
      this.lampCount++;
    }
  }

  tree(x: number, z: number, h = 9, kind: 'plane' | 'poplar' | 'palm' | 'pine' = 'plane', tint = 0) {
    const trunk = this.b('base').setColor(kind === 'palm' ? '#8a6a46' : '#5b4634');
    const leaf = this.b('foliage');
    const greens = ['#4d7a35', '#5b8a3c', '#43702f', '#6a9445'];
    const g = greens[Math.abs(Math.round(x * 7 + z * 13) + Math.round(tint)) % greens.length];
    if (kind === 'palm') {
      trunk.cyl(x, 0, z, 0.35, 0.25, h, 6, { caps: false });
      leaf.setColor('#4f8a3a');
      for (let i = 0; i < 7; i++) {
        const a = (i / 7) * Math.PI * 2;
        leaf.with(trs([x, h, z], [0.9, a, 0]), () => leaf.box(0, 0, 0, 1.1, 4.2, 0.15));
      }
      return;
    }
    this.solidCircle(x, z, 0.5, h);
    trunk.cyl(x, 0, z, 0.3, 0.22, h * 0.45, 6, { caps: false });
    leaf.setColor(g);
    if (kind === 'poplar') leaf.lathe(x, h * 0.25, z, [[0.2, 0], [1.4, h * 0.2], [1.5, h * 0.45], [0.9, h * 0.68], [0.05, h * 0.78]], 7);
    else if (kind === 'pine') leaf.lathe(x, h * 0.2, z, [[2.6, 0], [1.6, h * 0.35], [0.05, h * 0.85]], 7);
    else {
      const seg = this.quality === 'high' ? 9 : 6;
      leaf.sphere(x, h * 0.62, z, h * 0.33, seg, { squashY: 0.8 });
      leaf.sphere(x + h * 0.15, h * 0.75, z - h * 0.1, h * 0.22, seg - 2);
    }
  }

  /** A building block with a textured facade and flat roof. */
  block(x: number, z: number, w: number, d: number, h: number, facade: 'panel' | 'glass' | 'glassDark' | 'stone' | 'brick' | 'artdeco' | 'gothic' | 'concrete', o: { rotY?: number; floor?: number; roofColor?: string; tint?: string; shops?: boolean } = {}) {
    const floor = o.floor ?? 3.4;
    const m = this.b(facade).setColor(o.tint ?? '#ffffff');
    const shop = o.shops !== false && h > 9 && facade !== 'gothic';
    const base = shop ? 4.2 : 0;
    m.with(trs([x, base, z], [0, o.rotY ?? 0, 0]), () => m.box(0, 0, 0, w, h - base, d, { uvScale: floor * 4, noTop: true, noBottom: true }));
    if (shop) {
      this.b('shopfront').setColor('#ffffff').at([x, 0, z], o.rotY ?? 0, () => this.b('shopfront').box(0, 0, 0, w + 0.3, base, d + 0.3, { uvScale: 8, uvScaleY: base, noTop: true, noBottom: true }));
      if (this.quality === 'high') {
        const awn = ['#b8452f', '#2d6c8f', '#3f7d4a', '#b58a2c', '#5b4b8a'][Math.abs(Math.round(x * 3 + z)) % 5];
        this.b('base').setColor(awn).at([x, 0, z], o.rotY ?? 0, () => this.b('base').box(0, 3.4, d / 2 + 0.9, w * 0.7, 0.18, 1.8));
      }
    }
    this.solidBox(x, z, w + 0.4, d + 0.4, o.rotY ?? 0, h);
    this.b('roof').setColor(o.roofColor ?? '#ffffff').at([x, h, z], o.rotY ?? 0, () => this.b('roof').box(0, 0, 0, w, 0.6, d));
    if (this.quality === 'high' && h > 18) {
      this.b('metal').setColor('#9aa1a6').at([x, h + 0.6, z], o.rotY ?? 0, () => {
        this.b('metal').box(w * 0.15, 0, -d * 0.1, w * 0.25, 2.2, d * 0.3);
        this.b('metal').box(-w * 0.25, 0, d * 0.15, 1.6, 1.2, 1.6);
        this.b('metal').box(-w * 0.1, 0, d * 0.2, 1.6, 1.2, 1.6);
      });
      const pb = this.b('base').setColor('#6d6a66');
      pb.at([x, h + 0.6, z], o.rotY ?? 0, () => { pb.box(0, 0, d / 2, w, 0.9, 0.3); pb.box(0, 0, -d / 2, w, 0.9, 0.3); pb.box(w / 2, 0, 0, 0.3, 0.9, d); pb.box(-w / 2, 0, 0, 0.3, 0.9, d); });
    }
  }

  /** Setback skyscraper: list of tiers from the ground up. */
  tower(x: number, z: number, tiers: { w: number; d: number; h: number }[], facade: 'glass' | 'glassDark' | 'stone' | 'artdeco', rotY = 0, spire = 0) {
    let y = 0;
    const m = this.b(facade).setColor('#ffffff');
    if (tiers[0]) this.solidBox(x, z, tiers[0].w + 0.4, tiers[0].d + 0.4, rotY, tiers.reduce((a, t) => a + t.h, 0));
    for (const t of tiers) {
      m.at([x, y, z], rotY, () => m.box(0, 0, 0, t.w, t.h, t.d, { uvScale: 14, noBottom: true }));
      y += t.h;
    }
    if (spire) this.b('metal').setColor('#c9ced2').cyl(x, y, z, 0.8, 0.15, spire, 6);
    return y;
  }

  mountain(x: number, z: number, r: number, h: number, snow = true) {
    const m = this.b('base');
    m.setColor('#7d8a8f').lathe(x, 0, z, [[r, 0], [r * 0.6, h * 0.45], [r * 0.25, h * 0.8], [0.01, h]], 9);
    if (snow) this.b('base').setColor('#f1f4f6').lathe(x, h * 0.72, z, [[r * 0.3, 0], [r * 0.15, h * 0.14], [0.01, h * 0.28]], 9);
  }

  /** Thin glowing route line with station markers (used for unlocked routes). */
  route(points: V3[], color = '#38c6ff') {
    const n = new Node();
    const mesh = this.node((m) => {
      m.setColor('#ffffff');
      const path: V3[] = [];
      for (let i = 0; i < points.length - 1; i++) {
        const a = points[i], b = points[i + 1];
        const steps = Math.max(2, Math.round(Math.hypot(b[0] - a[0], b[2] - a[2]) / 10));
        for (let s = 0; s < steps; s++) path.push([a[0] + (b[0] - a[0]) * (s / steps), 1.2, a[2] + (b[2] - a[2]) * (s / steps)]);
      }
      path.push([points[points.length - 1][0], 1.2, points[points.length - 1][2]]);
      m.tube(path, 1.1, 6);
      for (const p of points) m.cyl(p[0], 0, p[2], 4, 4, 1.6, 16);
    }, { kind: 'unlit', color: hexLin(color), emissive: hexLin(color), castShadow: false });
    n.add(mesh);
    return n;
  }
}

export const pose = (target: V3, distance: number, azimuth: number, elevation: number): CamPose => ({ target, distance, azimuth, elevation });
