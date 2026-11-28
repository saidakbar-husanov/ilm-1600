// Tashkent metro district: the polished driving example. A signalised junction (Gazeta ko'chasi), a
// pedestrian crossing at the metro, the car-rental point with painted bays, the Herald car park, plazas
// kept car-free by bollards, a Chorsu-style market arcade, the blaster-arena gate (a small ribbed dome
// after the Chorsu silhouette, ref. TAS01) and the closed driving course with its barriers.
import { TASHKENT as T, signalLight, walkSignal, type Box2, type Surface } from '../../content/drive';
import { hexLin, type V3 } from '../math3d';
import { Node, type GpuMesh } from '../renderer';
import { paintSign } from '../textures';
import type { DriveScene, Kit } from '../kit';

const RED: V3 = [3, 0.15, 0.1], YEL: V3 = [3, 2.1, 0.2], GRN: V3 = [0.2, 2.8, 0.9], DIM: V3 = [0.05, 0.05, 0.05];

export function buildMetroDistrict(k: Kit, hi: boolean): { drive: DriveScene; root: Node; update: (nowSec: number) => void } {
  const root = new Node();
  const paint = (x: number, z: number, w: number, d: number, rot = 0, c = '#f1eee6') => k.b('base').setColor(c).plane(x, 0.085, z, w, d, 0, rot);
  const areas: { box: Box2; surface: Surface }[] = [];
  const lot = (b: Box2, surface: Surface, tex: 'asphalt' | 'paving' = 'asphalt') => { areas.push({ box: b, surface }); k.b(tex).setColor(tex === 'paving' ? '#e7e0d2' : '#ffffff').plane(b.x, tex === 'paving' ? 0.06 : 0.055, b.z, b.hw * 2, b.hd * 2, tex === 'paving' ? 3 : 16, b.rot ?? 0); };

  // ---- Streets (the avenue is built by the city with gaps for the junction and driveways)
  for (const st of T.streets) k.road(st.x0, st.z0, st.x1, st.z1, st.w, true, true, st.z1 > 0 ? [{ s0: 26, s1: 38, side: 1 }] : []);

  // ---- Junction markings: stop lines and zebra crossings
  paint(144, 5, 0.5, 10); paint(176, -5, 0.5, 10); paint(163, 16.5, 6, 0.5); paint(157, -16.5, 6, 0.5);
  for (const zc of [12, -12]) for (let x = 154.6; x < 166; x += 1.6) paint(x, zc, 0.8, 3.6);
  for (let z = -9; z < 10; z += 1.6) paint(148, z, 3.6, 0.8);
  // Pedestrian crossing at the metro
  for (let z = -9.2; z < 10; z += 1.6) paint(95, z, 4, 0.8);
  paint(89.5, 5, 0.5, 10); paint(100.5, -5, 0.5, 10);

  // ---- Traffic signals: two heads per corner (one for each direction), lamps switch on the shared clock
  const lampMats: { sig: number; dir: 'x' | 'z'; color: 'red' | 'yellow' | 'green' | 'walk' | 'stop'; mesh: GpuMesh }[] = [];
  const pole = k.b('metal').setColor('#3a4046');
  T.signals.forEach((sig, si) => {
    const corners: [number, number][] = sig.ped ? [[sig.x - 4, 11.4], [sig.x + 4, -11.4]] : [[sig.x - 7.2, 11.2], [sig.x + 7.2, 11.2], [sig.x - 7.2, -11.2], [sig.x + 7.2, -11.2]];
    for (const [cx, cz] of corners) { pole.cyl(cx, 0, cz, 0.09, 0.08, 3.6, 8); k.solidCircle(cx, cz, 0.12, 3.6); }
    const dirs: ('x' | 'z')[] = sig.ped ? ['x'] : ['x', 'z'];
    for (const dir of dirs) {
      // housings
      const house = k.b('metal').setColor('#1c1f22');
      for (const [cx, cz] of corners) {
        const face = dir === 'x' ? (cx < sig.x ? -1 : 1) : (cz > 0 ? 1 : -1);
        const hx = dir === 'x' ? cx + face * 0.02 : cx, hz = dir === 'z' ? cz + face * 0.02 : cz;
        house.box(hx, 2.55, hz, dir === 'x' ? 0.22 : 0.34, 0.95, dir === 'x' ? 0.34 : 0.22);
      }
      for (const [color, y] of [['red', 3.25], ['yellow', 2.95], ['green', 2.65]] as const) {
        const n = k.node((m) => {
          m.setColor(color === 'red' ? '#ff3b2f' : color === 'yellow' ? '#ffc21a' : '#29d46a');
          for (const [cx, cz] of corners) {
            const face = dir === 'x' ? (cx < sig.x ? -1 : 1) : (cz > 0 ? 1 : -1);
            // lamp faces traffic approaching the junction
            if (dir === 'x') m.box(cx + face * 0.13, y, cz, 0.05, 0.22, 0.22); else m.box(cx, y, cz + face * 0.13, 0.22, 0.22, 0.05);
            // visor
            m.setColor('#111316');
            if (dir === 'x') m.box(cx + face * 0.2, y + 0.12, cz, 0.16, 0.03, 0.26); else m.box(cx, y + 0.12, cz + face * 0.2, 0.26, 0.03, 0.16);
            m.setColor(color === 'red' ? '#ff3b2f' : color === 'yellow' ? '#ffc21a' : '#29d46a');
          }
        }, { kind: 'unlit', emissive: [...DIM] as V3, castShadow: false });
        lampMats.push({ sig: si, dir, color, mesh: n.meshes[0] });
        root.add(n);
      }
    }
    if (sig.ped) {
      // Walk signals: a figure shape (green) and a raised-hand block (red), so the meaning does not rest on colour.
      for (const [cx, cz] of corners) k.b('metal').setColor('#1c1f22').box(cx, 2.0, cz - Math.sign(cz) * 0.2, 0.36, 0.42, 0.12);
      for (const which of ['walk', 'stop'] as const) {
        const n = k.node((m) => {
          m.setColor(which === 'walk' ? '#29d46a' : '#ff3b2f');
          for (const [cx, cz] of corners) {
            const fz = cz - Math.sign(cz) * 0.27;
            if (which === 'walk') { m.box(cx - 0.06, 2.06, fz, 0.05, 0.16, 0.02); m.box(cx - 0.06, 2.25, fz, 0.07, 0.06, 0.02); m.box(cx - 0.02, 2.06, fz, 0.06, 0.04, 0.02); }
            else m.box(cx + 0.08, 2.08, fz, 0.12, 0.18, 0.02);
          }
        }, { kind: 'unlit', emissive: [...DIM] as V3, castShadow: false });
        lampMats.push({ sig: si, dir: 'x', color: which, mesh: n.meshes[0] });
        root.add(n);
      }
    }
  });

  // ---- Rental point: lot, painted bays, kiosk with its sign
  lot(T.rentalLot, 'lot');
  lot(T.rentalDriveway, 'lot');
  for (let i = 0; i <= 9; i++) paint(113.7 + i * 3.4, 31, 0.12, 5.6);
  paint(130, 33.8, 30.6, 0.12);
  paint(130, 22.4, 30, 0.1, 0, '#d8d2c2');
  const kioskSign = paintSign('IJARA · CAR RENTAL', { bg: '#1f5fe0', fg: '#ffffff', w: 512, h: 96 });
  k.b('base').setColor('#f4f1ea').box(T.kiosk.x, 0.05, T.kiosk.z, 3, 2.6, 2.4);
  k.b('shopfront').setColor('#ffffff').box(T.kiosk.x - 1.52, 0.9, T.kiosk.z, 0.04, 1.3, 1.8);
  k.b('metal').setColor('#2a6fd6').box(T.kiosk.x, 2.65, T.kiosk.z, 3.6, 0.18, 3);
  k.b('kioskSign', { map: kioskSign, kind: 'unlit', emissive: hexLin('#0a1630'), castShadow: false }).box(T.kiosk.x, 2.9, T.kiosk.z, 3.4, 0.6, 0.08, { rotY: Math.PI / 2 });
  k.solidBox(T.kiosk.x, T.kiosk.z, 3.2, 2.6, 0, 3);
  const pSign = paintSign('P', { bg: '#1f5fe0', fg: '#ffffff', w: 128, h: 128 });
  k.b('pSign', { map: pSign, kind: 'unlit', emissive: hexLin('#0a1630'), castShadow: false }).box(113, 2.2, 17.8, 0.9, 0.9, 0.05);
  k.b('metal').setColor('#3a4046').cyl(113, 0, 17.7, 0.05, 0.05, 2.2, 6);

  // ---- Plazas (paving) and the bollards that keep cars out
  for (const p of T.plazas) lot(p, 'paving', 'paving');
  const boll = k.b('metal').setColor('#2c3136');
  const bollTop = k.b('base').setColor('#f2c230');
  for (const b of T.bollards) { boll.cyl(b.x, 0, b.z, 0.13, 0.12, 0.9, 8); bollTop.box(b.x, 0.72, b.z, 0.27, 0.07, 0.27); k.colliders.push({ kind: 'circle', x: b.x, z: b.z, r: 0.16, h: 0.9, mat: 'metal' }); }

  // ---- Metro entrance: stair pavilion in station colours (white tile, blue M, ref. TAS04 platform tiles)
  k.b('metroTile').setColor('#ffffff').box(92, 0.06, 39.5, 8, 0.3, 4);
  k.b('base').setColor('#1a1d22').box(92, 0.07, 39.5, 6, 0.32, 3);
  for (let i = 0; i < 5; i++) k.b('granite').setColor('#c9c3b7').box(92, 0.38 - i * 0.07, 38.2 + i * 0.35, 6, 0.06, 0.35);
  k.b('glassClear').box(92, 2.6, 39.5, 8.4, 0.12, 4.6);
  for (const sx of [-4, 4]) for (const sz of [37.5, 41.5]) k.b('metal').setColor('#1f5fe0').cyl(92 + sx, 0, sz, 0.08, 0.08, 2.6, 6);
  k.solidBox(92, 41.2, 8.4, 0.6, 0, 3); for (const sx of [-4.1, 4.1]) k.solidBox(92 + sx, 39.5, 0.3, 4.4, 0, 3);

  // ---- Herald car park and forecourt; a few parked cars in the bays
  lot(T.heraldLot, 'lot');
  lot(T.heraldDriveway, 'lot');
  for (let i = 0; i <= 9; i++) paint(174.3 + i * 3.4, 53.5, 0.12, 5.6);
  paint(190, 50.7, 30.6, 0.12);
  const parked = k.b('metal');
  for (const i of [1, 4, 5, 8]) {
    const b = T.heraldBays[i];
    parked.setColor(['#c8ccd2', '#2f3a48', '#b02a2a', '#e8e4da'][i % 4]);
    parked.box(b.x, 0.3, b.z, 1.84, 0.55, 4.5); parked.setColor('#26313c'); parked.box(b.x, 0.85, b.z - 0.2, 1.6, 0.5, 2.0);
    parked.setColor('#18191b'); for (const sx of [-0.78, 0.78]) for (const sz of [-1.35, 1.35]) parked.box(b.x + sx, 0, b.z + sz, 0.22, 0.66, 0.66);
    k.colliders.push({ kind: 'box', x: b.x, z: b.z, hw: 0.95, hd: 2.3, rot: 0, h: 1.4, mat: 'car' });
  }

  // ---- Market arcade along the avenue (Chorsu frontage scale, ref. TAS02: white pointed arches, blue tile band)
  const arcX0 = 58, arcX1 = 148, arcZ = -29;
  k.b('base').setColor('#f3efe6').box((arcX0 + arcX1) / 2, 0, arcZ, arcX1 - arcX0, 8.5, 10);
  k.b('tileBand').setColor('#ffffff').box((arcX0 + arcX1) / 2, 7.2, arcZ + 5.02, arcX1 - arcX0, 0.9, 0.05, { uvScale: 2 });
  const shell = k.b('base');
  for (let x = arcX0 + 4; x < arcX1 - 2; x += 6) {
    // dark arched opening: a doorway with a pointed top (two leaning halves), then the keystone
    shell.setColor('#3b332b');
    shell.box(x, 0.06, arcZ + 5.01, 3.6, 4.4, 0.06);
    shell.with(new Float32Array([Math.cos(0.5), Math.sin(0.5), 0, 0, -Math.sin(0.5), Math.cos(0.5), 0, 0, 0, 0, 1, 0, x - 0.9, 4.3, arcZ + 5.01, 1]), () => shell.box(0, 0, 0, 2.0, 0.9, 0.06));
    shell.with(new Float32Array([Math.cos(-0.5), Math.sin(-0.5), 0, 0, -Math.sin(-0.5), Math.cos(-0.5), 0, 0, 0, 0, 1, 0, x + 0.9, 4.3, arcZ + 5.01, 1]), () => shell.box(0, 0, 0, 2.0, 0.9, 0.06));
    shell.setColor('#e8e2d5');
    shell.box(x, 5.55, arcZ + 5.03, 0.25, 0.25, 0.08);
    if (hi) { // stalls under the arches
      k.b('wood').setColor('#ffffff').box(x, 0.06, arcZ + 6.2, 3.2, 0.85, 1.2);
      k.b('base').setColor(['#e0732d', '#e3c53a', '#7cb342', '#c94040'][Math.abs(Math.round(x)) % 4]).box(x, 0.91, arcZ + 6.2, 3, 0.22, 1);
      k.b('metal').setColor(['#2a6fd6', '#1b9e8a'][Math.abs(Math.round(x / 6)) % 2]).box(x, 3.4, arcZ + 6.6, 3.6, 0.08, 2.2);
    }
  }
  k.solidBox((arcX0 + arcX1) / 2, arcZ, arcX1 - arcX0, 10, 0, 9);
  k.solidBox((arcX0 + arcX1) / 2, arcZ + 6.2, arcX1 - arcX0, 1.3, 0, 1);

  // ---- Blaster arena gate: a small turquoise ribbed dome on white pointed arches (the Chorsu silhouette)
  const ag = { x: 215, z: -40 };
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2, px = ag.x + Math.cos(a) * 6.5, pz = ag.z + Math.sin(a) * 6.5;
    k.b('base').setColor('#f6f3ec').box(px, 0, pz, 1.1, 5.2, 1.1);
  }
  k.b('base').setColor('#f6f3ec').cyl(ag.x, 5.2, ag.z, 7.4, 7.4, 1.2, 32);
  k.b('chorsuDome').setColor('#ffffff').lathe(ag.x, 6.4, ag.z, [[7.2, 0], [6.9, 1.3], [6, 2.7], [4.4, 3.9], [2.4, 4.6], [0.4, 4.85]], 32, { uvScale: 2 });
  k.b('glow', { kind: 'unlit', emissive: hexLin('#20c9e8'), castShadow: false }).setColor('#20c9e8').cyl(ag.x, 0.06, ag.z, 5.4, 5.4, 0.05, 32);
  const arenaSign = paintSign('BLASTER ARENA', { bg: '#0d1f3a', fg: '#4ee2ff', w: 512, h: 96 });
  k.b('arenaSign', { map: arenaSign, kind: 'unlit', emissive: hexLin('#06101f'), castShadow: false }).box(ag.x, 5.4, ag.z + 7.5, 7, 1.2, 0.12);
  k.solidCircle(ag.x, ag.z, 7.4, 11);

  // ---- The closed driving course
  const C = T.course;
  lot(C.bounds, 'course');
  areas.push({ box: { x: C.gate.x, z: C.gate.z + 1, hw: C.gate.w / 2, hd: 2 }, surface: 'course' });
  // braking strip: edge lines, start line, the cue board line and distance boards every 5 m
  const bs = C.brake;
  paint((bs.x0 + bs.endX) / 2, bs.z - bs.w / 2, bs.endX - bs.x0, 0.15); paint((bs.x0 + bs.endX) / 2, bs.z + bs.w / 2, bs.endX - bs.x0, 0.15);
  for (let i = 0; i < 9; i++) paint(bs.startX, bs.z - bs.w / 2 + 0.5 + i, 0.6, 0.5, 0, i % 2 ? '#1d1f22' : '#f1eee6');
  paint(bs.cueX, bs.z, 0.6, bs.w, 0, '#d9472b');
  for (let d = 5; bs.cueX + d < bs.endX - 2; d += 5) {
    paint(bs.cueX + d, bs.z - bs.w / 2 + 0.6, 0.15, 1.2); paint(bs.cueX + d, bs.z + bs.w / 2 - 0.6, 0.15, 1.2);
    const sign = paintSign(`${d} m`, { bg: '#f1eee6', fg: '#1d1f22', w: 128, h: 64 });
    k.b(`dist${d}`, { map: sign, kind: 'unlit', emissive: hexLin('#202020'), castShadow: false }).box(bs.cueX + d, 0.5, bs.z + bs.w / 2 + 1.1, 1, 0.5, 0.05);
  }
  const brakeBoard = paintSign('BRAKE', { bg: '#d9472b', fg: '#ffffff', w: 256, h: 96 });
  k.b('brakeBoard', { map: brakeBoard, kind: 'unlit', emissive: hexLin('#200805'), castShadow: false }).box(bs.cueX, 1.6, bs.z + bs.w / 2 + 1.4, 2.2, 0.8, 0.06);
  k.b('metal').setColor('#3a4046').cyl(bs.cueX, 0, bs.z + bs.w / 2 + 1.45, 0.05, 0.05, 1.6, 6);
  // slalom lane edges
  paint(222, -140 - 5, 92, 0.12); paint(222, -140 + 5, 92, 0.12);
  // parking box lines
  const P = C.parking;
  paint(P.x - P.hw, P.z, 0.12, P.hd * 2); paint(P.x + P.hw, P.z, 0.12, P.hd * 2); paint(P.x, P.z - P.hd, P.hw * 2, 0.12);
  k.b('base').setColor('#1f5fe0').plane(P.x, 0.088, P.z - 0.4, 1.1, 1.1, 0);
  // curb island: raised paving with a curb (the curb-bump example)
  const ci = C.curbIsland;
  areas.push({ box: ci, surface: 'sidewalk' });
  k.b('paving').setColor('#e2ddd3').box(ci.x, 0, ci.z, ci.hw * 2, 0.16, ci.hd * 2, { uvScale: 4 });
  k.b('concrete').setColor('#cfcac0').box(ci.x, 0, ci.z, ci.hw * 2 + 0.24, 0.2, ci.hd * 2 + 0.24, { noTop: true });
  // course-car bays
  for (const sp of C.spawns) { paint(sp.x, sp.z - 2.4, 5.6, 0.12); paint(sp.x, sp.z + 2.4, 5.6, 0.12); }
  // barriers: concrete jersey walls (red/white tips) and a metal W-beam guard rail on posts
  for (const b of C.barriers) {
    k.colliders.push({ kind: 'box', x: b.x, z: b.z, hw: b.hw, hd: b.hd, rot: 0, h: b.h, mat: b.mat });
    if (b.mat === 'concrete') {
      const along = b.hw > b.hd;
      k.b('concrete').setColor('#d6d1c6').box(b.x, 0, b.z, along ? b.hw * 2 : b.hw * 2 + 0.2, 0.3, along ? b.hd * 2 + 0.2 : b.hd * 2);
      k.b('concrete').setColor('#d6d1c6').box(b.x, 0.3, b.z, b.hw * 2, b.h - 0.3, b.hd * 2);
      if (hi) { const len = (along ? b.hw : b.hd) * 2, n = Math.floor(len / 3); for (let i = 0; i < n; i++) { const o = -len / 2 + 1.5 + i * 3; k.b('base').setColor(i % 2 ? '#d9472b' : '#f6f3ec').box(along ? b.x + o : b.x, 0.62, along ? b.z : b.z + o, along ? 2.6 : b.hw * 2 + 0.01, 0.16, along ? b.hd * 2 + 0.01 : 2.6); } }
    } else {
      const len = b.hw * 2;
      for (let x = b.x - b.hw; x <= b.x + b.hw; x += 2) k.b('metal').setColor('#8d949b').box(x, 0, b.z, 0.12, b.h, 0.12);
      k.b('steelPlate').setColor('#c7ccd2').box(b.x, b.h - 0.38, b.z, len, 0.32, 0.1);
    }
  }
  // gate arch and sign; floodlights; the start booth
  const gateSign = paintSign('AVTODROM · DRIVING COURSE', { bg: '#10233f', fg: '#ffffff', w: 512, h: 80 });
  for (const sx of [-1, 1]) { k.b('metal').setColor('#2c3136').box(C.gate.x + sx * (C.gate.w / 2 + 0.6), 0, C.gate.z, 0.4, 4.6, 0.4); k.solidBox(C.gate.x + sx * (C.gate.w / 2 + 0.6), C.gate.z, 0.5, 0.5, 0, 5); }
  k.b('gateSign', { map: gateSign, kind: 'unlit', emissive: hexLin('#0a0f1a'), castShadow: false }).box(C.gate.x, 4.0, C.gate.z, C.gate.w + 1.6, 0.8, 0.2);
  for (const [fx, fz] of [[142, -83], [288, -83], [142, -199], [288, -199]]) { k.b('metal').setColor('#3a4046').cyl(fx, 0, fz, 0.16, 0.12, 12, 8); k.b('glow', { kind: 'unlit', emissive: hexLin('#fff2c8'), castShadow: false }).setColor('#fff7dd').box(fx, 11.6, fz, 1.4, 0.4, 0.8); }
  k.b('base').setColor('#f3efe6').box(147, 0, -96, 7, 3.4, 5); k.b('shopfront').setColor('#ffffff').box(150.52, 1, -96, 0.05, 1.6, 4);
  k.solidBox(147, -96, 7, 5, 0, 4);
  // cones (dynamic: the world knocks them over)
  const cones = C.slalom.map((c) => ({ x: c.x, z: c.z }));

  const update = (nowSec: number) => {
    for (const l of lampMats) {
      const sig = T.signals[l.sig];
      let on: boolean;
      if (l.color === 'walk') on = walkSignal(sig, nowSec);
      else if (l.color === 'stop') on = !walkSignal(sig, nowSec);
      else on = signalLight(sig, l.dir, nowSec) === l.color;
      l.mesh.material.emissive = on ? (l.color === 'red' || l.color === 'stop' ? RED : l.color === 'yellow' ? YEL : GRN) : DIM;
    }
  };
  update(Date.now() / 1000);
  return { drive: { areas, signals: T.signals, plazas: T.plazas, officers: T.officers, course: { bounds: C.bounds, cones } }, root, update };
}

/** Gaps in the east avenue's sidewalks: the Gazeta junction and the rental driveway (north side). */
export const AVENUE_GAPS = [{ s0: 84, s1: 96 }, { s0: 54, s1: 66, side: -1 as const }];
