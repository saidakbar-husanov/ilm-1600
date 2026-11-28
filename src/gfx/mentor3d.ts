import type { MentorLook } from '../content/mentors';
import { Mesher } from './geometry';
import { trs } from './math3d';
import { Node, Renderer } from './renderer';

export interface AnimInput {
  talking?: boolean;
  pointing?: boolean;
  reduced?: boolean;
  /** Ground speed in m/s: 0 idle, ~4 walk, ~9 run, ~16 sprint. */
  speed?: number;
  /** Seconds since the last frame (needed for the walk cycle). */
  dt?: number;
  /** Height above the ground while jumping. */
  air?: number;
}

export interface MentorRig {
  root: Node;
  head: Node;
  armL: Node;
  armR: Node;
  legL: Node;
  legR: Node;
  body: Node;
  animate(t: number, o: AnimInput): void;
}

/**
 * Procedural characters (mentors, playable students, people in the street):
 * hips, two legs, torso, two arms and a head, so they can idle, talk, point,
 * walk, run and jump.
 */
export function buildMentor(r: Renderer, look: MentorLook, lod: 'high' | 'low' = 'high'): MentorRig {
  const H = look.height;
  const seg = (n: number) => (lod === 'low' ? Math.max(4, Math.round(n * 0.55)) : n);
  const shoulder = look.body === 'feminine' ? 0.23 : look.body === 'masculine' ? 0.27 : 0.25;
  const make = (fn: (m: Mesher) => void) => {
    const m = new Mesher();
    fn(m);
    const n = new Node();
    n.meshes.push(r.createMesh(m.build(), { spec: 0.18, shine: 20 }));
    return n;
  };
  // Youthful proportions: a slightly larger head on a slimmer frame.
  const legH = H * 0.46, torsoH = H * 0.32, headR = H * (look.young ? 0.081 : 0.075);
  const robe = look.top ? look.top === 'robe' : look.hat === 'doppi';
  const longSkirt = look.hairStyle === 'scarf';
  const leg = (side: number) => {
    const n = make((m) => {
      m.setColor(look.bottom ?? '#2a2f36');
      m.cyl(0, -legH, 0, 0.075, 0.095, legH, 8);
      m.setColor(look.accent);
      m.box(0, -legH - 0.02, 0.05, 0.13, 0.09, 0.28);
    });
    n.position = [side * 0.1, legH + 0.06, 0];
    return n;
  };
  const legL = leg(-1);
  const legR = leg(1);
  const body = make((m) => {
    m.setColor(look.outfit);
    if (robe) {
      m.lathe(0, legH * 0.25, 0, [[0.27, 0], [0.24, legH * 0.75], [0.2, legH * 0.75 + torsoH * 0.6], [0.24, legH * 0.75 + torsoH], [0.08, legH * 0.75 + torsoH + 0.03]], 12);
      m.setColor(look.accent);
      m.lathe(0, legH * 0.25, 0, [[0.272, 0], [0.272, 0.05]], 12);
    } else {
      if (longSkirt) { m.setColor(look.bottom ?? look.outfit); m.lathe(0, legH * 0.18, 0, [[0.24, 0], [0.19, legH * 0.82]], 12); m.setColor(look.outfit); }
      const w = shoulder - 0.02;
      m.lathe(0, legH, 0, [[look.body === 'feminine' ? 0.2 : 0.19, 0], [w - 0.03, torsoH * 0.5], [w, torsoH * 0.95], [0.08, torsoH + 0.03]], seg(12));
      m.setColor(look.accent);
      if (look.top === 'jacket') {
        // open jacket: a lighter shirt shows down the front
        m.box(0, legH + torsoH * 0.05, w - 0.045, 0.1, torsoH * 0.85, 0.03);
        m.setColor(look.outfit);
        for (const sx of [-1, 1]) m.box(sx * 0.075, legH + torsoH * 0.05, w - 0.04, 0.05, torsoH * 0.85, 0.03);
      } else if (look.top === 'hoodie') {
        m.setColor(look.outfit);
        m.box(0, legH + torsoH * 0.12, w - 0.04, 0.2, 0.1, 0.04);
        m.sphere(0, legH + torsoH + 0.02, -0.09, 0.11, seg(10), { squashY: 0.8 });
      } else m.box(0, legH + torsoH * 0.3, 0.17, 0.12, 0.12, 0.04);
      if (look.neckScarf) { m.setColor(look.accent === '#f4e6d2' ? '#b8452f' : look.accent); m.torus(0, legH + torsoH - 0.01, 0, 0.085, 0.03, seg(12), 5); m.box(0.05, legH + torsoH * 0.6, 0.1, 0.05, 0.14, 0.02); }
      if (look.backpack !== false && !look.beard) { m.setColor(look.cap ?? '#3a3f46'); m.box(0, legH + torsoH * 0.25, -0.2, 0.3, 0.36, 0.14); }
    }
  });
  const neckY = legH + torsoH;
  const head = make((m) => {
    m.setColor(look.skin);
    m.cyl(0, 0, 0, 0.05, 0.05, 0.08, 8);
    m.sphere(0, 0.08 + headR, 0, headR, seg(14), { squashY: 1.12 });
    m.setColor('#1c1c1c');
    const eyeR = look.young ? 0.016 : 0.013;
    m.sphere(-0.045, 0.08 + headR * 1.1, headR * 0.9, eyeR, 6);
    m.sphere(0.045, 0.08 + headR * 1.1, headR * 0.9, eyeR, 6);
    if (look.young) {
      m.setColor('#ffffff');
      m.sphere(-0.04, 0.08 + headR * 1.14, headR * 0.9 + eyeR * 0.8, 0.004, 4);
      m.sphere(0.05, 0.08 + headR * 1.14, headR * 0.9 + eyeR * 0.8, 0.004, 4);
      m.setColor('#efa9a2');
      m.sphere(-0.062, 0.08 + headR * 0.82, headR * 0.8, 0.018, 6, { squashY: 0.55 });
      m.sphere(0.062, 0.08 + headR * 0.82, headR * 0.8, 0.018, 6, { squashY: 0.55 });
    }
    if (look.face) {
      // brows and mouth give each face choice its expression
      const by = 0.08 + headR * (look.young ? 1.3 : 1.38), tilt = look.face === 'focused' ? 0.25 : look.face === 'bright' ? -0.12 : 0;
      m.setColor(look.hair);
      for (const sx of [-1, 1]) m.with(trs([sx * 0.045, by, headR * 0.86], [0, 0, sx * tilt]), () => m.box(0, 0, 0, 0.04, 0.008, 0.01));
      const my = 0.08 + headR * 0.62;
      if (look.face === 'bright') { m.setColor('#7a2e2a'); m.box(0, my - 0.006, headR * 0.93, 0.055, 0.022, 0.01); m.setColor('#f6f3ee'); m.box(0, my + 0.002, headR * 0.95, 0.045, 0.008, 0.008); }
      else if (look.face === 'friendly') { m.setColor('#8a3b33'); m.torus(0, my + 0.012, headR * 0.9, 0.022, 0.004, 10, 3, { rotX: Math.PI / 2 - 0.25 }); }
      else { m.setColor('#8a3b33'); m.box(0, my, headR * 0.93, look.face === 'calm' ? 0.03 : 0.04, 0.006, 0.008); }
    }
    m.setColor(look.hair);
    const top = 0.08 + headR;
    switch (look.hairStyle) {
      case 'curls':
        for (let i = 0; i < 11; i++) { const a = (i / 11) * Math.PI * 2; m.sphere(Math.cos(a) * headR * 0.75, top + headR * 0.55 + (i % 3) * 0.01, Math.sin(a) * headR * 0.75 - 0.01, headR * 0.42, 7); }
        m.sphere(0, top + headR * 0.75, -0.01, headR * 0.6, 8);
        break;
      case 'bun':
        m.sphere(0, top + headR * 0.12, -0.012, headR * 1.04, 12, { from: -0.2, to: Math.PI / 2 });
        m.sphere(0, top + headR * 0.75, -headR * 0.7, headR * 0.45, 9);
        break;
      case 'long':
        m.sphere(0, top + headR * 0.12, -0.012, headR * 1.05, 12, { from: -0.3, to: Math.PI / 2 });
        m.box(0, top - headR * 2.6, -headR * 0.55, headR * 2.1, headR * 2.8, headR * 0.7);
        break;
      case 'scarf': {
        m.setColor(look.scarf ?? '#6b4a8a');
        m.sphere(0, top + headR * 0.05, -0.02, headR * 1.18, 14, { from: -0.9, to: Math.PI / 2 });
        m.lathe(0, 0, 0, [[0.11, 0], [0.1, 0.1], [headR * 1.15, 0.16]], 12);
        break;
      }
      case 'short':
        m.sphere(0, top + headR * 0.08, -0.01, headR * 1.03, 12, { from: -0.1, to: Math.PI / 2 });
        if (look.cap) { m.setColor(look.cap); m.sphere(0, top + headR * 0.2, 0, headR * 1.08, 12, { from: 0.1, to: Math.PI / 2 }); m.box(0, top + headR * 0.35, headR * 0.95, headR * 1.4, 0.015, headR * 0.9); }
        break;
      case 'buzz':
        m.sphere(0, top + headR * 0.02, -0.005, headR * 1.01, seg(12), { from: 0, to: Math.PI / 2 });
        break;
      case 'ponytail':
        m.sphere(0, top + headR * 0.1, -0.012, headR * 1.04, seg(12), { from: -0.2, to: Math.PI / 2 });
        m.with(trs([0, top + headR * 0.4, -headR * 1.0], [0.35, 0, 0]), () => m.cyl(0, -headR * 2.2, 0, headR * 0.22, headR * 0.32, headR * 2.2, seg(8)));
        break;
      default:
        m.sphere(0, top + headR * 0.05, -0.01, headR * 1.03, 12, { from: -0.5, to: Math.PI / 2 });
    }
    if (look.headphones) {
      m.setColor('#1f2328');
      m.torus(0, top - headR * 0.1, 0, headR * 1.12, 0.012, seg(14), 4, { rotY: Math.PI / 2 });
      m.setColor('#e23b3b');
      for (const sx of [-1, 1]) m.with(trs([sx * headR * 1.08, top - headR * 0.9, 0], [0, 0, Math.PI / 2]), () => m.cyl(0, -0.02, 0, 0.035, 0.035, 0.04, seg(10)));
    }
    if (look.beard) { m.setColor(look.hair); m.sphere(0, 0.08 + headR * 0.45, headR * 0.55, headR * 0.6, 9, { squashY: 0.9 }); }
    if (look.hat === 'doppi') {
      m.setColor('#1d1d1f');
      m.box(0, top + headR * 0.55, 0, headR * 1.7, headR * 0.6, headR * 1.7);
      m.setColor('#f3f0e6');
      for (let i = 0; i < 4; i++) m.with(trs([0, top + headR * 0.6, 0], [0, (i * Math.PI) / 2, 0]), () => m.box(0, 0, headR * 0.86, headR * 0.5, headR * 0.35, 0.005));
    }
    if (look.glasses) {
      m.setColor('#202428');
      m.torus(-0.045, 0.08 + headR * 1.1, headR * 0.95, 0.03, 0.006, 12, 4, { rotX: Math.PI / 2 });
      m.torus(0.045, 0.08 + headR * 1.1, headR * 0.95, 0.03, 0.006, 12, 4, { rotX: Math.PI / 2 });
    }
  });
  head.position = [0, neckY, 0];
  const arm = (side: number) => {
    const n = make((m) => {
      m.setColor(look.outfit);
      m.cyl(0, -torsoH * 0.95, 0, 0.05, 0.06, torsoH * 0.95, 8);
      m.setColor(look.skin);
      m.sphere(0, -torsoH * 0.98, 0, 0.05, 8);
    });
    n.position = [side * shoulder, neckY - 0.03, 0];
    return n;
  };
  const armL = arm(-1);
  const armR = arm(1);
  const root = new Node();
  const pelvis = new Node();
  pelvis.add(body, head, armL, armR, legL, legR);
  root.add(pelvis);
  const phase0 = look.height * 10;
  let stride = 0;
  return {
    root, head, armL, armR, body, legL, legR,
    animate(t, o) {
      const speed = o.speed ?? 0;
      if (o.reduced && speed < 0.2) { head.rotation = [0, 0, 0]; armR.rotation = [0, 0, o.pointing ? -1.2 : 0.05]; armL.rotation = [0, 0, -0.05]; legL.rotation = legR.rotation = [0, 0, 0]; pelvis.position = [0, 0, 0]; return; }
      if (speed > 0.2) {
        // Walk / run cycle driven by distance travelled.
        stride += (o.dt ?? 0.016) * (2.2 + speed * 0.55);
        const amp = Math.min(0.95, 0.35 + speed * 0.05);
        const s = Math.sin(stride * 2);
        legL.rotation = [s * amp, 0, 0];
        legR.rotation = [-s * amp, 0, 0];
        armL.rotation = [-s * amp * 0.8, 0, -0.08];
        armR.rotation = [s * amp * 0.8, 0, 0.08];
        const bob = Math.abs(Math.cos(stride * 2)) * 0.05 * Math.min(1, speed / 6);
        pelvis.position = [0, bob + (o.air ?? 0), 0];
        pelvis.rotation = [Math.min(0.25, speed * 0.015), 0, 0];
        head.rotation = [-Math.min(0.2, speed * 0.012), 0, 0];
        return;
      }
      pelvis.rotation = [0, 0, 0];
      pelvis.position = [0, o.air ?? 0, 0];
      legL.rotation = legR.rotation = [o.air ? -0.4 : 0, 0, 0];
      const breathe = Math.sin(t * 1.6 + phase0) * 0.012;
      body.scale = [1, 1 + breathe, 1];
      head.position = [0, neckY + breathe * H, 0];
      const talk = o.talking ? Math.sin(t * 9 + phase0) * 0.06 : 0;
      head.rotation = [talk + Math.sin(t * 0.7 + phase0) * 0.03, Math.sin(t * 0.4 + phase0) * 0.25, 0];
      armL.rotation = [Math.sin(t * 1.2 + phase0) * 0.05, 0, -0.08];
      armR.rotation = o.pointing ? [-0.9, 0, -0.35 + Math.sin(t * 3) * 0.05] : o.talking ? [Math.sin(t * 4 + phase0) * 0.35 - 0.3, 0, 0.12] : [Math.sin(t * 1.1 + phase0) * 0.05, 0, 0.08];
    },
  };
}

export const buildCharacter = buildMentor;
