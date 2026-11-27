import { hexLin, trs, type V3 } from '../math3d';
import { makeEnv, Node } from '../renderer';
import type { Mesher } from '../geometry';
import { paintSign } from '../textures';
import { Kit, pose, type CityBuildInput, type CityScene } from '../kit';
import { scatter } from './shared';

const arch = (x: number) => -0.02 * (x - 40) ** 2 + 32;

export function buildLondon({ r, quality, completed }: CityBuildInput): CityScene {
  const k = new Kit(r, quality);
  const hi = quality === 'high';
  k.b('urban').setColor('#ffffff').plane(0, 0, -1165, 5000, 2200, 24);
  k.b('urban').setColor('#ffffff').plane(0, 0, 1165, 5000, 2200, 24);
  // The Thames runs east–west, 130 m wide, with stone embankments
  k.b('water').setColor('#4b5d5f').plane(0, -5, 0, 5000, 132, 0);
  k.b('stone').setColor('#8f8a7f').plane(0, -9, 0, 5000, 140, 0);
  k.b('granite').setColor('#cbc3b3').box(0, -8, -68, 5000, 8.5, 6, { uvScale: 6 });
  k.b('granite').box(0, -8, 68, 5000, 8.5, 6, { uvScale: 6 });
  k.road(-2000, -90, 2000, -90, 16);
  k.road(-2000, 90, 2000, 90, 16);
  if (hi) for (let x = -900; x <= 900; x += 22) { k.tree(x, -76, 12, 'plane', x); k.tree(x + 11, 76, 12, 'plane', x + 1); }

  // ---- Palace of Westminster and the Elizabeth Tower (north bank, west)
  const pw: V3 = [-420, 0, -150];
  k.b('gothic').setColor('#ffffff').box(pw[0], 0, pw[2], 260, 24, 60, { uvScale: 16 });
  for (let x = -120; x <= 120; x += 20) k.b('stone').setColor('#d8c89f').with(trs([pw[0] + x, 24, pw[2] + 30], [0, Math.PI / 4, 0]), () => k.b('stone').lathe(0, 0, 0, [[2.2, 0], [0.1, 9]], 4));
  const vt: V3 = [pw[0] - 140, 0, pw[2]];
  k.b('gothic').box(vt[0], 0, vt[2], 24, 92, 24, { uvScale: 16 });
  const et: V3 = [-260, 0, -110];
  const g = k.b('gothic');
  g.box(et[0], 0, et[2], 12, 60, 12, { uvScale: 12 });
  g.box(et[0], 60, et[2], 15, 2, 15, { uvScale: 12 });
  k.b('clock', { map: 'clockFace' }).box(et[0], 62, et[2], 14.2, 14, 14.2);
  g.box(et[0], 76, et[2], 13, 6, 13, { uvScale: 10 });
  k.b('roof').setColor('#3f4a50').with(trs([et[0], 82, et[2]], [0, Math.PI / 4, 0]), () => k.b('roof').lathe(0, 0, 0, [[9.2, 0], [0.3, 14]], 4));
  k.b('gold').setColor('#ffffff').cyl(et[0], 96, et[2], 0.6, 0.1, 4, 6);

  // ---- London Eye (south bank)
  const le: V3 = [-150, 0, 110];
  const steel = k.b('metal').setColor('#eef1f3');
  steel.torus(le[0], 72, le[2], 62, 1.1, 64, 8, { rotX: Math.PI / 2, rotY: Math.PI / 2 });
  steel.torus(le[0], 72, le[2], 58, 0.6, 64, 6, { rotX: Math.PI / 2, rotY: Math.PI / 2 });
  for (let i = 0; i < 16; i++) { const a = (i / 16) * Math.PI * 2; steel.tube([[le[0], 72, le[2]], [le[0], 72 + Math.sin(a) * 60, le[2] + Math.cos(a) * 60]], 0.2, 4); }
  steel.tube([[le[0], 0, le[2] + 40], [le[0], 72, le[2]]], 1.4, 8);
  steel.tube([[le[0], 0, le[2] - 2], [le[0], 72, le[2]]], 1.4, 8);
  for (let i = 0; i < 32; i++) { const a = (i / 32) * Math.PI * 2; k.b('glassClear').setColor('#ffffff').sphere(le[0], 72 + Math.sin(a) * 64, le[2] + Math.cos(a) * 64, 2.2, 8, { squashY: 0.7 }); }

  // ---- Tower Bridge (east)
  const tb: V3 = [620, 0, 0];
  for (const dz of [-38, 38]) {
    k.b('gothic').box(tb[0], -9, tb[2] + dz, 20, 55, 16, { uvScale: 12 });
    for (const [dx, dzz] of [[-8, -6], [8, -6], [-8, 6], [8, 6]]) k.b('roof').setColor('#4d5559').with(trs([tb[0] + dx, 46, tb[2] + dz + dzz], [0, Math.PI / 4, 0]), () => k.b('roof').lathe(0, 0, 0, [[2.6, 0], [0.2, 12]], 4));
    k.b('roof').with(trs([tb[0], 46, tb[2] + dz], [0, Math.PI / 4, 0]), () => k.b('roof').lathe(0, 0, 0, [[8, 0], [0.4, 16]], 4));
  }
  k.b('base').setColor('#5d8fb8').box(tb[0], 40, tb[2], 6, 4, 60);
  k.b('base').setColor('#5d8fb8').box(tb[0] + 4, 40, tb[2], 0.6, 4, 60);
  k.b('base').setColor('#8a8f94').box(tb[0], 6, tb[2], 14, 1.5, 240);
  for (const dx of [-6, 6]) { k.b('base').setColor('#5d8fb8').tube([[tb[0] + dx, 6, -125], [tb[0] + dx, 24, -80], [tb[0] + dx, 38, -46]], 0.8, 6); k.b('base').tube([[tb[0] + dx, 6, 125], [tb[0] + dx, 24, 80], [tb[0] + dx, 38, 46]], 0.8, 6); }

  // ---- St Paul’s Cathedral
  const sp: V3 = [180, 0, -260];
  k.b('stone').setColor('#e9e1cf').box(sp[0], 0, sp[2], 50, 30, 150, { uvScale: 14 });
  k.b('stone').box(sp[0], 0, sp[2], 110, 26, 40, { uvScale: 14 });
  k.b('stone').cyl(sp[0], 30, sp[2], 20, 20, 18, 32);
  for (let i = 0; i < 24; i++) { const a = (i / 24) * Math.PI * 2; k.b('base').setColor('#f2ede1').cyl(sp[0] + Math.cos(a) * 21, 30, sp[2] + Math.sin(a) * 21, 0.7, 0.7, 14, 6); }
  k.b('roof').setColor('#6f7a7a').sphere(sp[0], 48, sp[2], 19, hi ? 28 : 18, { from: 0, to: Math.PI / 2, squashY: 1.15 });
  k.b('stone').cyl(sp[0], 70, sp[2], 3.5, 3, 10, 12);
  k.b('gold').setColor('#ffffff').sphere(sp[0], 82, sp[2], 1.6, 8);

  // ---- The Shard (south bank, east)
  const sh: V3 = [430, 0, 230];
  k.b('glass').setColor('#f1f4f7').with(trs(sh, [0, 0.4, 0]), () => k.b('glass').lathe(0, 0, 0, [[34, 0], [24, 120], [12, 230], [2, 306]], 4, { uvScale: 14 }));

  // ---- New footbridge arch (signature mission) at x = 60..140
  const fb: V3 = [60, 0, 0];
  const archPts: V3[] = [];
  for (let i = 0; i <= 40; i++) { const x = i * 2; archPts.push([fb[0] + x, arch(x) - 3, fb[2] - 40 + x]); }
  k.b('stone').setColor('#ffffff').box(fb[0], -9, -44, 12, 13, 12, { uvScale: 8 });
  k.b('stone').box(fb[0] + 80, -9, 44, 12, 13, 12, { uvScale: 8 });

  // ---- City fabric: brick terraces, stone offices, a few glass towers in the City
  scatter(k, { seed: 21, count: hi ? 150 : 60, rMin: 160, rMax: 1100, keepOut: [[pw[0], pw[2], 150], [le[0], le[2], 70], [tb[0], tb[2], 140], [sp[0], sp[2], 90], [sh[0], sh[2], 50], [et[0], et[2], 30]], avoid: (x, z) => Math.abs(z) < 110 || (x > 230 && x < 570 && z > 140 && z < 195), styles: ['brick', 'brick', 'stone', 'stone', 'glass'], tints: ['#ffffff', '#f1e4d7', '#e8e0d4'], hMin: 14, hMax: 36 });
  k.tower(300, -330, [{ w: 40, d: 40, h: 120 }, { w: 30, d: 30, h: 60 }], 'glass', 0.2);
  k.tower(360, -260, [{ w: 30, d: 44, h: 170 }], 'glassDark', -0.3);
  k.tower(250, -420, [{ w: 34, d: 34, h: 150 }, { w: 22, d: 22, h: 40 }], 'glass', 0.5);

  // ---- Walkable world: the Thames is crossed on bridges
  k.solidBox(pw[0], pw[2], 260, 60, 0, 24); k.solidBox(vt[0], vt[2], 24, 24, 0, 92); k.solidBox(et[0], et[2], 12, 12, 0, 96);
  k.solidCircle(le[0], le[2] + 40, 1.6, 70); k.solidCircle(le[0], le[2] - 2, 1.6, 70);
  k.solidBox(sp[0], sp[2], 50, 150, 0, 30); k.solidBox(sp[0], sp[2], 110, 40, 0, 26); k.solidCircle(sp[0], sp[2], 22, 82);
  k.solidBox(sh[0], sh[2], 50, 50, 0.4, 306);
  k.water(0, 0, 5000, 132);
  k.bridge(tb[0], tb[2], 14, 260);
  k.bridge(fb[0] + 40, 0, 7, 120, Math.PI / 4);
  // ---- Westminster Bridge (ref. LON01 spans and river silhouette, LON02 colour): seven shallow
  // elliptical arches in green-painted iron on stone piers, beside the Elizabeth Tower.
  const WB = -225;
  k.road(WB, -112, WB, 112, 15, true, false);
  k.bridge(WB, 0, 24, 150);
  const piersZ = [-50, -30, -10, 10, 30, 50];
  const green = k.b('steelPlate').setColor('#5f8f7d');
  const spans: [number, number][] = [[-65, -52], [-48, -32], [-28, -12], [-8, 8], [12, 28], [32, 48], [52, 65]];
  const SPRING = -5.4, CROWN = -1.7, DECK = -0.9;
  for (const [z0, z1] of spans) {
    const zc = (z0 + z1) / 2, hw = (z1 - z0) / 2;
    const archY = (z: number) => SPRING + (CROWN - SPRING) * Math.sqrt(Math.max(0, 1 - ((z - zc) / hw) ** 2));
    const poly: [number, number][] = [[z0, DECK], [z1, DECK], [z1, SPRING]];
    for (let j = 1; j < 16; j++) { const z = z1 - (j / 16) * (z1 - z0); poly.push([z, archY(z)]); }
    poly.push([z0, SPRING]);
    for (const x0 of [WB - 12, WB + 11.4]) plate(green, poly, x0, 0.6);
    // arch ribs under the deck
    for (const dx of [-8, -3, 3, 8]) { const rib: V3[] = []; for (let j = 0; j <= 16; j++) { const z = z0 + (j / 16) * (z1 - z0); rib.push([WB + dx, archY(z), z]); } green.tube(rib, 0.28, 5); }
  }
  green.box(WB, DECK, 0, 23.6, 0.9, 140);
  for (const side of [-1, 1]) {
    green.box(WB + side * 11.4, 0, 0, 0.35, 1.15, 140);
    green.box(WB + side * 11.4, 0.95, 0, 0.6, 0.18, 140);
    k.b('paving').setColor('#d9d3c6').box(WB + side * 9.4, 0, 0, 4, 0.16, 140, { uvScale: 4 });
    for (let z = -60; z <= 60; z += 20) {
      green.cyl(WB + side * 11.4, 0, z, 0.18, 0.12, 5.2, 8);
      green.box(WB + side * 11.4, 5.1, z, 0.25, 0.2, 2.2);
      for (const dz of [-1, 0, 1]) k.b('lampHead', { kind: 'unlit', color: [1, 0.93, 0.78], castShadow: false }).sphere(WB + side * 11.4, dz === 0 ? 5.9 : 5.2, z + dz * 1, 0.32, 8);
    }
  }
  const pierStone = k.b('granite').setColor('#e3ddd2');
  for (const z of [...piersZ, -67, 67]) {
    pierStone.box(WB, -9, z, 26, 9 + SPRING + 0.3, 4.2, { uvScale: 4 });
    for (const side of [-1, 1]) pierStone.prism([[WB + side * 13, z - 2.1], [WB + side * 15.6, z], [WB + side * 13, z + 2.1]], -9, 9 + SPRING + 0.8);
  }

  // ---- London Bridge (ref. LON04): three concrete spans with haunched girders on granite piers.
  const LB = 380;
  k.road(LB, -112, LB, 112, 16, true, false);
  k.bridge(LB, 0, 26, 150);
  const lbPoly: [number, number][] = [[-70, 0], [70, 0]];
  for (let j = 0; j <= 56; j++) {
    const z = 70 - (j / 56) * 140;
    const nearPier = Math.min(Math.abs(Math.abs(z) - 24), Math.abs(Math.abs(z) - 68));
    lbPoly.push([z, -1.3 - 2.6 * Math.exp(-(nearPier ** 2) / 90)]);
  }
  plate(k.b('concrete').setColor('#c3c1ba'), lbPoly, LB - 13, 26);
  for (const z of [-24, 24]) {
    k.b('granite').setColor('#d6cdb9').box(LB, -9, z, 22, 5.6, 6, { uvScale: 4 });
    for (const side of [-1, 1]) k.b('granite').prism([[LB + side * 11, z - 3], [LB + side * 14, z], [LB + side * 11, z + 3]], -9, 5.6);
  }
  for (const side of [-1, 1]) {
    k.b('concrete').setColor('#b9b7b0').box(LB + side * 12.6, 0, 0, 0.6, 1.2, 140);
    k.b('paving').setColor('#d7d2c8').box(LB + side * 10.2, 0, 0, 4.4, 0.16, 140, { uvScale: 4 });
    for (let z = -56; z <= 56; z += 28) { k.b('metal').setColor('#8f969b').cyl(LB + side * 12.6, 1.2, z, 0.16, 0.12, 10, 6, { caps: false }); k.b('lampHead', { kind: 'unlit', color: [1, 0.95, 0.85], castShadow: false }).box(LB + side * 12, 11, z, 1.4, 0.3, 0.5); }
  }

  // ---- Brick railway viaduct by London Bridge station (ref. LON05 brick arches; LON03 glazed concourse).
  const VZ = 165;
  k.b('brick2', { map: 'sandBrick', spec: 0.03 }).setColor('#86624e').box(400, 0, VZ, 300, 11, 14, { uvScale: 6 });
  k.b('concrete').setColor('#8e8a83').box(400, 11, VZ, 300, 1.2, 15);
  for (let x = 262; x <= 538; x += 12) {
    const glazed = x > 370 && x < 420;
    const arc: [number, number][] = [[x - 4.2, 0], [x + 4.2, 0]];
    for (let j = 0; j <= 10; j++) { const a = (j / 10) * Math.PI; arc.push([x + Math.cos(a) * 4.2, 6 + Math.sin(a) * 4.2]); }
    // arch recess faces the river (north face is z = VZ - 7)
    plate2(k.b(glazed ? 'glass' : 'base').setColor(glazed ? '#cfe1ea' : '#3a2f2a'), arc, VZ - 7.05, 0.1);
  }
  const stSign = paintSign('LONDON BRIDGE STATION', { bg: '#1e2a44', fg: '#ffffff', w: 512, h: 64 });
  k.b('lbSign', { map: stSign, kind: 'unlit', castShadow: false }).box(395, 9.6, VZ - 7.2, 30, 1.6, 0.2);
  k.solidBox(400, VZ, 300, 14, 0, 12);
  const statics = k.bake();
  const root = new Node();
  // Arch: scaffolded and grey before the mission, white and lit after
  const archDone = k.node((m) => { m.setColor('#ffffff'); m.tube(archPts, 1.1, 10); for (let i = 4; i <= 36; i += 4) { const p = archPts[i]; m.tube([p, [p[0], 6, p[2]]], 0.18, 4); } m.box(fb[0] + 40, 5.5, 0, 8, 1, 116, { rotY: -Math.atan2(80, 80) + Math.PI / 4 }); }, { spec: 0.6, shine: 60, emissive: hexLin('#3a3420') });
  const glowStrip = k.node((m) => { m.setColor('#ffffff'); m.tube(archPts.map(([x, y, z]) => [x, y - 1.2, z] as V3), 0.35, 6); }, { kind: 'unlit', color: hexLin('#ffd98a'), castShadow: false });
  const scaffold = k.node((m) => {
    m.setColor('#9aa0a4');
    m.tube(archPts.slice(0, 14), 1.1, 8);
    m.tube(archPts.slice(27), 1.1, 8);
    for (let i = 0; i <= 40; i += 3) { const p = archPts[i]; m.box(p[0], -2, p[2], 0.4, Math.max(2, p[1] + 2), 0.4); }
    m.setColor('#e3b23c');
    m.box(fb[0] + 40, -2, -10, 1.6, 70, 1.6);
    m.box(fb[0] + 40 + 14, 66, -10, 30, 1.4, 1.4);
  });
  archDone.visible = glowStrip.visible = completed;
  scaffold.visible = !completed;
  root.add(archDone, glowStrip, scaffold);
  // Red buses on the embankment roads
  const buses: Node[] = [];
  for (let i = 0; i < (hi ? 6 : 3); i++) {
    const b = k.node((m) => { m.setColor('#c8102e'); m.box(0, 0.5, 0, 11, 4.2, 2.6); m.setColor('#1f2529'); m.box(0, 2.4, 0, 11.2, 0.8, 2.7); m.box(0, 4, 0, 11.2, 0.6, 2.7); }, 'base');
    b.position = [-800 + i * 300, 0, i % 2 ? 86 : -86];
    buses.push(b);
    root.add(b);
  }

  return {
    statics, root,
    world: k.world(1100),
    env: makeEnv({ sunElev: 0.42, sunAz: 2.7, sun: '#fff0dc', sunPower: 2.2, sky: '#aebccb', ground: '#77746a', horizon: '#d3d9df', zenith: '#6f8fb4', fog: 0.0005, exposure: 1.05, cloud: 0.9, center: [60, 0, -40], radius: 560 }),
    home: pose([60, 20, -40], 720, 0.55, 0.3),
    landmarks: {
      'arch-bridge': { anchor: [fb[0] + 40, 40, 0], radius: 60, marker: [fb[0] + 84, 0, 50], pose: pose([fb[0] + 40, 14, 0], 190, 0.95, 0.2) },
      'elizabeth-tower': { anchor: [et[0], 104, et[2]], radius: 40, pose: pose([et[0], 50, et[2]], 220, 0.4, 0.15) },
      'tower-bridge': { anchor: [tb[0], 70, tb[2]], radius: 60, marker: [tb[0], 0, 92], pose: pose([tb[0], 25, tb[2]], 260, 1.3, 0.15) },
      'london-eye': { anchor: [le[0], 142, le[2]], radius: 70, pose: pose([le[0], 60, le[2]], 300, 1.55, 0.1) },
      'st-pauls': { anchor: [sp[0], 92, sp[2]], radius: 60, pose: pose([sp[0], 40, sp[2]], 260, 0.8, 0.2) },
    },
    setCompleted(done) { archDone.visible = glowStrip.visible = done; scaffold.visible = !done; },
    update(t) {
      buses.forEach((b, i) => { const dir = i % 2 ? 1 : -1; b.position = [((t * 12 * dir + i * 300 + 1000) % 2000) - 1000, 0, b.position[2]]; });
    },
  };
}

/** A flat plate whose outline is given as (z, y) points, standing in the z–y plane from x0 to x0 + thick. */
function plate(m: Mesher, poly: [number, number][], x0: number, thick: number) {
  const local = poly.map(([z, y]) => [-y, z] as [number, number]);
  m.with(trs([x0, 0, 0], [0, 0, -Math.PI / 2]), () => { m.prism(local, 0, thick); m.cap(local, 0, -1); });
}
/** A flat plate whose outline is given as (x, y) points, standing in the x–y plane from z0 to z0 + thick. */
function plate2(m: Mesher, poly: [number, number][], z0: number, thick: number) {
  const local = poly.map(([x, y]) => [x, -y] as [number, number]);
  // rotating +90° about x: local (x, z) → world (x, −z), so z carries −y; local y → world z
  m.with(trs([0, 0, z0], [Math.PI / 2, 0, 0]), () => { m.prism(local, 0, thick); m.cap(local, 0, -1); });
}
