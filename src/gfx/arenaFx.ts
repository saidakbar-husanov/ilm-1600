// Arena effects. Each outcome has its own shape (and sound), so it reads without relying on colour:
// concrete → square dust chips, metal → spark streaks, energy shield → a hexagon ripple,
// training target → an expanding ring, a confirmed tag → a six-point star burst with a rising "+1".
// Effects reuse shared meshes and are capped per quality level.
import { Mesher } from './geometry';
import { hexLin, type V3 } from './math3d';
import { Node, type GpuMesh, type Renderer } from './renderer';
import { BLASTER } from '../content/arena-layout';

export type ImpactKind = 'concrete' | 'metal' | 'shield' | 'target' | 'player' | 'neutral' | 'none';
interface Fx { node: Node; age: number; life: number; kind: string; x: number; y: number; z: number; h: number; dist: number; vel?: [number, number, number][]; parts?: Node[]; onArrive?: () => void; arrived?: boolean }

export const TEAM_COLOR = { A: '#ff8a1f', B: '#1fc8d8' } as const;

export class ArenaFx {
  private live: Fx[] = [];
  private mesh = new Map<string, GpuMesh>();
  constructor(private r: Renderer, private root: Node, private max: number, public reducedFlash = false, public reducedMotion = false) {}

  private m(key: string, build: (m: Mesher) => void, emissive: string, opacity = 1): GpuMesh {
    let g = this.mesh.get(key);
    if (!g) { const ms = new Mesher(); build(ms); g = this.r.createMesh(ms.build(), { kind: 'unlit', emissive: hexLin(emissive), castShadow: false, opacity }); this.mesh.set(key, g); }
    return g;
  }
  private add(f: Fx) {
    this.root.add(f.node);
    this.live.push(f);
    while (this.live.length > this.max) this.drop(this.live[0]);
  }
  private drop(f: Fx) {
    this.root.children = this.root.children.filter((n) => n !== f.node);
    this.live = this.live.filter((x) => x !== f);
  }

  /** The emitter flash and the travelling pulse. `onArrive` fires when the pulse reaches `dist`. */
  fire(x: number, z: number, h: number, dist: number, color: string, onArrive?: () => void) {
    const tip: V3 = [x + Math.sin(h) * 0.7 + Math.cos(h) * -0.28, 1.2, z + Math.cos(h) * 0.7 - Math.sin(h) * -0.28];
    // emitter flash: a short bright disc (smaller and dimmer with reduced flashes)
    const flash = new Node();
    flash.meshes.push(this.m(`flash${this.reducedFlash ? 'r' : ''}${color}`, (m) => { m.setColor(color); m.sphere(0, 0, 0, this.reducedFlash ? 0.09 : 0.22, 8); }, this.reducedFlash ? '#606060' : '#ffffff'));
    flash.position = tip;
    this.add({ node: flash, age: 0, life: this.reducedFlash ? 0.05 : 0.07, kind: 'flash', x: tip[0], y: 1.2, z: tip[2], h, dist: 0 });
    // the pulse: an elongated bright bolt
    const bolt = new Node();
    bolt.meshes.push(this.m(`bolt${color}`, (m) => { m.setColor(color); m.box(0, -0.06, -0.45, 0.12, 0.12, 0.9); m.setColor('#ffffff'); m.box(0, -0.03, -0.2, 0.06, 0.06, 0.45); }, color));
    bolt.rotation = [0, h, 0];
    this.add({ node: bolt, age: 0, life: Math.max(0.05, dist / BLASTER.speed) + 0.02, kind: 'bolt', x: tip[0], y: 1.2, z: tip[2], h, dist, onArrive });
  }

  /** What the pulse hit, drawn at the actual impact point. */
  impact(kind: ImpactKind, x: number, z: number, h: number, color = '#ffffff') {
    if (kind === 'none') return;
    const node = new Node();
    node.position = [x, 1.2, z];
    if (kind === 'concrete' || kind === 'metal') {
      // chips (squares) or sparks (thin streaks) flying back off the surface
      const parts: Node[] = [], vel: [number, number, number][] = [];
      const n = kind === 'metal' ? 9 : 7;
      for (let i = 0; i < n; i++) {
        const p = new Node();
        p.meshes.push(kind === 'metal'
          ? this.m('spark', (m) => { m.setColor('#ffe9a0'); m.box(0, 0, -0.18, 0.03, 0.03, 0.36); }, '#ffd76a')
          : this.m('chip', (m) => { m.setColor('#bfc3c8'); m.box(0, -0.06, 0, 0.12, 0.12, 0.12); }, '#8d9196'));
        const a = h + Math.PI + (Math.random() - 0.5) * 2.2, up = Math.random() * (kind === 'metal' ? 3 : 2.2);
        const sp = kind === 'metal' ? 7 + Math.random() * 5 : 3 + Math.random() * 2;
        vel.push([Math.sin(a) * sp, up, Math.cos(a) * sp]);
        p.rotation = [0, a, 0];
        node.add(p); parts.push(p);
      }
      if (kind === 'concrete') { const ring = new Node(); ring.meshes.push(this.m('dust', (m) => { m.setColor('#d8d4cc'); m.box(0, -0.4, 0, 0.9, 0.8, 0.9); }, '#a8a49c', 0.35)); node.add(ring); parts.push(ring); vel.push([0, 0, 0]); }
      this.add({ node, age: 0, life: kind === 'metal' ? 0.35 : 0.55, kind, x, y: 1.2, z, h, dist: 0, vel, parts });
    } else if (kind === 'shield') {
      node.meshes.push(this.m('hex', (m) => { m.setColor('#7ff3ff'); for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2; m.with(new Float32Array([Math.cos(a), Math.sin(a), 0, 0, -Math.sin(a), Math.cos(a), 0, 0, 0, 0, 1, 0, Math.cos(a + Math.PI / 6) * 0.5, Math.sin(a + Math.PI / 6) * 0.5, 0, 1]), () => m.box(0, -0.03, 0, 0.06, 0.56, 0.04)); } }, '#5fe7ff', 0.85));
      node.rotation = [0, h, 0];
      this.add({ node, age: 0, life: 0.5, kind, x, y: 1.2, z, h, dist: 0 });
    } else if (kind === 'target') {
      node.meshes.push(this.m('ring', (m) => { m.setColor('#ffffff'); m.torus(0, 0, 0, 0.5, 0.06, 24, 6); }, '#ffffff', 0.9));
      node.rotation = [0, h, 0];
      this.add({ node, age: 0, life: 0.6, kind, x, y: 1.2, z, h, dist: 0 });
    } else if (kind === 'player') {
      node.meshes.push(this.m(`star${color}`, (m) => { m.setColor(color); for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2; m.with(new Float32Array([1, 0, 0, 0, 0, Math.cos(a), Math.sin(a), 0, 0, -Math.sin(a), Math.cos(a), 0, 0, 0, 0, 1]), () => m.box(0, 0, 0, 0.08, 0.9, 0.16)); } m.setColor('#ffffff'); m.sphere(0, 0, 0, 0.22, 10); }, color));
      node.rotation = [0, h + Math.PI / 2, 0];
      const plus = new Node();
      plus.meshes.push(this.m(`plus${color}`, (m) => { m.setColor(color); m.box(-0.05, -0.2, -0.02, 0.1, 0.4, 0.04); m.box(-0.2, -0.05, -0.02, 0.4, 0.1, 0.04); m.box(0.32, -0.25, -0.02, 0.1, 0.5, 0.04); }, color));
      plus.position = [0, 0.6, 0];
      node.add(plus);
      this.add({ node, age: 0, life: 0.85, kind, x, y: 1.2, z, h, dist: 0, parts: [plus], vel: [[0, 1.6, 0]] });
    } else {
      node.meshes.push(this.m('puff', (m) => { m.setColor('#ffffff'); m.sphere(0, 0, 0, 0.18, 8); }, '#d0d0d0', 0.7));
      this.add({ node, age: 0, life: 0.18, kind, x, y: 1.2, z, h, dist: 0 });
    }
  }

  update(dt: number) {
    for (const f of [...this.live]) {
      f.age += dt;
      const k = f.age / f.life;
      if (f.kind === 'bolt') {
        const along = Math.min(f.dist, f.age * BLASTER.speed);
        f.node.position = [f.x + Math.sin(f.h) * along, f.y, f.z + Math.cos(f.h) * along];
        if (!f.arrived && along >= f.dist) { f.arrived = true; f.onArrive?.(); }
      } else if (f.kind === 'flash') f.node.scale = [1 + k * 0.6, 1 + k * 0.6, 1 + k * 0.6];
      else if (f.kind === 'concrete' || f.kind === 'metal') {
        f.parts?.forEach((p, i) => { const v = f.vel![i]; p.position = [v[0] * f.age, v[1] * f.age - 4.9 * f.age * f.age * (f.kind === 'metal' ? 0.6 : 1), v[2] * f.age]; if (f.kind === 'concrete' && i === f.parts!.length - 1) p.scale = [1 + k * 1.6, 0.4 + k * 0.4, 1 + k * 1.6]; });
      } else if (f.kind === 'shield' || f.kind === 'target') { const s = 0.6 + k * (f.kind === 'shield' ? 1.4 : 1.8); f.node.scale = [s, s, s]; }
      else if (f.kind === 'player') {
        const s = this.reducedMotion ? 1 : 0.6 + Math.min(1, k * 3) * 0.9;
        f.node.scale = [s, s, s];
        if (f.parts?.[0]) f.parts[0].position = [0, 0.6 + 1.6 * f.age, 0];
      }
      if (f.age >= f.life) this.drop(f);
    }
  }
}

/** The one sport blaster: a rounded body, a ring emitter, a fin and a glowing energy cell in the team colour. */
export function buildBlaster(r: Renderer, team: 'A' | 'B'): Node {
  const n = new Node();
  const body = new Mesher();
  body.setColor('#f4f1ea'); body.box(0, -0.07, -0.05, 0.13, 0.15, 0.46); body.sphere(0, 0, 0.18, 0.085, 10);
  body.setColor('#2b3038'); body.box(0, -0.2, -0.12, 0.08, 0.16, 0.09); body.box(0, 0.06, -0.1, 0.03, 0.06, 0.2);
  body.setColor('#2b3038'); body.torus(0, 0, 0.26, 0.07, 0.02, 14, 5, { rotX: Math.PI / 2 });
  n.meshes.push(r.createMesh(body.build(), { spec: 0.6, shine: 60 }));
  const cell = new Mesher();
  cell.setColor(TEAM_COLOR[team]); cell.box(0.068, -0.03, -0.12, 0.01, 0.06, 0.26); cell.box(-0.068, -0.03, -0.12, 0.01, 0.06, 0.26); cell.sphere(0, 0, 0.27, 0.035, 8);
  n.meshes.push(r.createMesh(cell.build(), { kind: 'unlit', emissive: hexLin(TEAM_COLOR[team]), castShadow: false }));
  return n;
}
