// The rental sedan: a sprung body over four wheels that spin and steer, working head, brake and reverse
// lights, and bumpers and side panels that dent for a while after a hard knock.
import { Mesher } from '../geometry';
import { hexLin, type V3 } from '../math3d';
import { Node, type GpuMesh, type Renderer } from '../renderer';
import { SEDAN } from '../../content/drive';

export interface CarPose {
  x: number; z: number; h: number;
  heave: number; pitch: number; roll: number;
  steer: number; spin: number; wheelGround: number[];
  brake: boolean; reverse: boolean; head: boolean;
}
export interface Damage { front: number; rear: number; left: number; right: number }

const OFF_RED: V3 = [0.12, 0.0, 0.0], ON_RED: V3 = [3.2, 0.12, 0.08];
const OFF_WHITE: V3 = [0.05, 0.05, 0.05], ON_WHITE: V3 = [2.6, 2.6, 2.4];
const HEAD_ON: V3 = [3.4, 3.3, 2.9], HEAD_OFF: V3 = [0.35, 0.35, 0.32];

/** A tapered block (cabin, bonnet): bottom and top rectangles, x half-widths and z ranges. */
function frustum(m: Mesher, y0: number, y1: number, b: [number, number, number], t: [number, number, number]) {
  const [bw, bz0, bz1] = b, [tw, tz0, tz1] = t;
  const B = (x: number, z: number): V3 => [x, y0, z], T = (x: number, z: number): V3 => [x, y1, z];
  m.quad(B(-bw, bz1), B(bw, bz1), T(tw, tz1), T(-tw, tz1)); // front
  m.quad(B(bw, bz0), B(-bw, bz0), T(-tw, tz0), T(tw, tz0)); // back
  m.quad(B(bw, bz1), B(bw, bz0), T(tw, tz0), T(tw, tz1)); // right
  m.quad(B(-bw, bz0), B(-bw, bz1), T(-tw, tz1), T(-tw, tz0)); // left
  m.quad(T(-tw, tz1), T(tw, tz1), T(tw, tz0), T(-tw, tz0), [0, 0, 1, 1], [0, 1, 0]); // top
}

export class SedanModel {
  root = new Node();
  body = new Node();
  private wheels: Node[] = [];
  private front = new Node(); private rear = new Node(); private left = new Node(); private right = new Node();
  private scuffs: Record<keyof Damage, Node> = { front: new Node(), rear: new Node(), left: new Node(), right: new Node() };
  private brakeMesh: GpuMesh; private reverseMesh: GpuMesh; private headMesh: GpuMesh;
  private beam: Node;

  constructor(r: Renderer, color: string, quality: 'high' | 'low' = 'high') {
    const hi = quality === 'high';
    const mk = (fn: (m: Mesher) => void, mat: Parameters<Renderer['createMesh']>[1]) => { const m = new Mesher(); fn(m); return r.createMesh(m.build(), mat); };
    const paint = hexLin(color);
    const hw = SEDAN.halfW, hl = SEDAN.halfL;
    // Body shell (paint): sills, doors, bonnet and boot, roof.
    this.body.meshes.push(mk((m) => {
      m.setColor(paint);
      m.box(0, 0.3, -0.1, hw * 2, 0.5, hl * 2 - 0.5); // main body between the bumpers
      frustum(m, 0.8, 0.88, [hw, 0.95, hl - 0.25], [hw - 0.06, 0.95, hl - 0.4]); // bonnet
      frustum(m, 0.8, 0.9, [hw, -hl + 0.25, -1.1], [hw - 0.06, -hl + 0.35, -1.1]); // boot lid
      frustum(m, 1.36, 1.42, [0.74, -0.78, 0.32], [0.7, -0.72, 0.26]); // roof
      m.setColor(paint.map((c) => c * 0.82) as V3);
      for (const sx of [-1, 1]) m.box(sx * (hw - 0.01), 0.42, 0, 0.02, 0.06, 2.2); // shoulder crease
      // mirrors
      for (const sx of [-1, 1]) { m.setColor(paint); m.box(sx * (hw + 0.1), 0.98, 0.72, 0.2, 0.12, 0.12); }
    }, { spec: 0.9, shine: 90 }));
    // Glass cabin and dark trim.
    this.body.meshes.push(mk((m) => {
      m.setColor('#22303c');
      frustum(m, 0.88, 1.36, [hw - 0.08, -1.1, 0.95], [0.72, -0.78, 0.32]);
    }, { spec: 1.2, shine: 140, kind: hi ? 'glass' : 'std', opacity: hi ? 0.88 : 1 }));
    this.body.meshes.push(mk((m) => {
      m.setColor('#1d2126');
      m.box(0, 0.62, hl - 0.02, 1.0, 0.16, 0.06); // grille
      for (const sx of [-1, 1]) for (const z of [-1.45, 1.45]) m.box(sx * (hw - 0.02), 0.6, z, 0.06, 0.32, 1.05); // wheel arches
      for (const sx of [-1, 1]) m.box(sx * (hw + 0.002), 0.46, 0.1, 0.01, 0.42, 0.02); // door gap
      for (const sx of [-1, 1]) m.box(sx * (hw + 0.002), 0.46, -0.95, 0.01, 0.42, 0.02);
      m.setColor('#f2f2ea'); m.box(0, 0.46, -hl - 0.02, 0.52, 0.12, 0.03); // number plate
      m.setColor('#2f9b52'); m.box(-0.22, 0.46, -hl - 0.035, 0.07, 0.11, 0.01);
    }, { spec: 0.3, shine: 30 }));
    // Bumpers and side panels are separate so they can dent.
    const bumper = (z: number) => mk((m) => { m.setColor('#2a2e33'); m.box(0, 0.3, z, hw * 2 + 0.04, 0.3, 0.26); m.setColor(paint); m.box(0, 0.6, z, hw * 2, 0.18, 0.24); }, { spec: 0.6, shine: 50 });
    this.front.meshes.push(bumper(hl - 0.13)); this.rear.meshes.push(bumper(-hl + 0.13));
    for (const [n, sx] of [[this.left, -1], [this.right, 1]] as [Node, number][]) n.meshes.push(mk((m) => { m.setColor(paint); m.box(sx * (hw + 0.005), 0.34, -0.4, 0.02, 0.36, 2.3); }, { spec: 0.9, shine: 90 }));
    // Scuffs shown while damaged (shape cue, not only colour).
    const scuff = (fn: (m: Mesher) => void) => mk((m) => { m.setColor('#5b5650'); fn(m); }, { spec: 0.1, shine: 8 });
    this.scuffs.front.meshes.push(scuff((m) => { for (let i = 0; i < 5; i++) m.box(-0.5 + i * 0.25, 0.38 + (i % 2) * 0.12, hl + 0.005, 0.18, 0.03, 0.02); }));
    this.scuffs.rear.meshes.push(scuff((m) => { for (let i = 0; i < 5; i++) m.box(-0.5 + i * 0.25, 0.38 + (i % 2) * 0.12, -hl - 0.005, 0.18, 0.03, 0.02); }));
    this.scuffs.left.meshes.push(scuff((m) => { for (let i = 0; i < 6; i++) m.box(-hw - 0.02, 0.36 + (i % 3) * 0.08, -1.2 + i * 0.35, 0.02, 0.025, 0.3); }));
    this.scuffs.right.meshes.push(scuff((m) => { for (let i = 0; i < 6; i++) m.box(hw + 0.02, 0.36 + (i % 3) * 0.08, -1.2 + i * 0.35, 0.02, 0.025, 0.3); }));
    for (const s of Object.values(this.scuffs)) { s.visible = false; this.body.add(s); }
    this.body.add(this.front, this.rear, this.left, this.right);
    // Lights (their own materials so the glow can switch per car).
    this.headMesh = mk((m) => { m.setColor('#fbf6e6'); for (const sx of [-1, 1]) m.box(sx * 0.62, 0.66, hl - 0.02, 0.42, 0.14, 0.06); }, { kind: 'unlit', emissive: [...HEAD_OFF] as V3, castShadow: false });
    this.brakeMesh = mk((m) => { m.setColor('#9a1414'); for (const sx of [-1, 1]) m.box(sx * 0.64, 0.7, -hl + 0.02, 0.4, 0.13, 0.06); m.box(0, 1.33, -0.8, 0.4, 0.04, 0.03); }, { kind: 'unlit', emissive: [...OFF_RED] as V3, castShadow: false });
    this.reverseMesh = mk((m) => { m.setColor('#e8e8e8'); for (const sx of [-1, 1]) m.box(sx * 0.36, 0.7, -hl + 0.01, 0.12, 0.1, 0.06); }, { kind: 'unlit', emissive: [...OFF_WHITE] as V3, castShadow: false });
    this.body.meshes.push(this.headMesh, this.brakeMesh, this.reverseMesh);
    // Headlight pool on the road ahead (only while the lights are on).
    this.beam = new Node();
    this.beam.meshes.push(mk((m) => { m.setColor('#fff4cf'); m.plane(0, 0.04, hl + 4.2, 3.2, 7, 0); }, { kind: 'unlit', opacity: 0.16, emissive: [0.5, 0.48, 0.4], castShadow: false }));
    this.beam.visible = false;
    // Contact shadow: grounds the car on any surface.
    const shadow = new Node();
    shadow.meshes.push(mk((m) => { m.setColor('#000000'); m.plane(0, 0.035, 0, hw * 2 + 0.5, hl * 2 + 0.5, 0); }, { kind: 'unlit', opacity: 0.3, castShadow: false }));
    // Wheels: tyre, rim and spokes (so rotation reads), steering at the front.
    const seg = hi ? 18 : 10;
    for (let i = 0; i < 4; i++) {
      const w = new Node();
      const side = i % 2 ? 1 : -1;
      w.meshes.push(mk((m) => {
        m.setColor('#18191b');
        m.with(new Float32Array([0, 1, 0, 0, -1, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]), () => m.cyl(0, -0.11, 0, SEDAN.wheelR, SEDAN.wheelR, 0.22, seg));
        m.setColor('#c9ccd0');
        const ox = side * 0.115;
        if (hi) for (let k = 0; k < 5; k++) { const a = (k / 5) * Math.PI * 2; m.with(new Float32Array([1, 0, 0, 0, 0, Math.cos(a), Math.sin(a), 0, 0, -Math.sin(a), Math.cos(a), 0, ox, 0, 0, 1]), () => m.box(0, 0.02, 0, 0.02, SEDAN.wheelR * 0.62, 0.07)); }
        m.with(new Float32Array([0, 1, 0, 0, -1, 0, 0, 0, 0, 0, 1, 0, ox, 0, 0, 1]), () => m.cyl(0, -0.005, 0, SEDAN.wheelR * 0.36, SEDAN.wheelR * 0.36, 0.01, seg));
      }, { spec: 0.4, shine: 40 }));
      this.wheels.push(w);
      this.root.add(w);
    }
    this.root.add(shadow, this.body, this.beam);
  }

  update(p: CarPose) {
    this.root.position = [p.x, 0, p.z];
    this.root.rotation = [0, p.h, 0];
    this.body.position = [0, p.heave, 0];
    this.body.rotation = [p.pitch, 0, p.roll];
    const hb = SEDAN.wheelBase / 2, ht = SEDAN.track / 2;
    const pos: [number, number][] = [[-ht, hb], [ht, hb], [-ht, -hb], [ht, -hb]];
    for (let i = 0; i < 4; i++) {
      this.wheels[i].position = [pos[i][0], (p.wheelGround[i] ?? 0) + SEDAN.wheelR, pos[i][1]];
      this.wheels[i].rotation = [p.spin, i < 2 ? p.steer : 0, 0];
    }
    this.brakeMesh.material.emissive = p.brake ? ON_RED : OFF_RED;
    this.reverseMesh.material.emissive = p.reverse ? ON_WHITE : OFF_WHITE;
    this.headMesh.material.emissive = p.head ? HEAD_ON : HEAD_OFF;
    this.beam.visible = p.head;
  }

  /** Cosmetic only: 0 none, 1 scuffed, 2 dented. */
  setDamage(d: Damage) {
    this.front.position = [0, -0.02 * d.front, -0.09 * d.front]; this.front.rotation = [0.05 * d.front, 0.03 * d.front, 0];
    this.rear.position = [0, -0.02 * d.rear, 0.09 * d.rear]; this.rear.rotation = [-0.05 * d.rear, -0.03 * d.rear, 0];
    this.left.position = [0.05 * d.left, 0, 0]; this.right.position = [-0.05 * d.right, 0, 0];
    for (const k of ['front', 'rear', 'left', 'right'] as const) this.scuffs[k].visible = d[k] > 0;
  }
}
