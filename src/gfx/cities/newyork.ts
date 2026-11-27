import { hexLin, trs, type V3 } from '../math3d';
import { makeEnv, Node } from '../renderer';
import { paintSign } from '../textures';
import type { Mesher } from '../geometry';
import { Kit, pose, type CityBuildInput, type CityScene } from '../kit';
import { mulberry } from './shared';

export function buildNewYork({ r, quality, completed, headline }: CityBuildInput): CityScene {
  const k = new Kit(r, quality);
  const hi = quality === 'high';
  k.ground(5000, 'urban');
  // Harbor to the south, rivers east and west
  k.b('water').setColor('#3b5f72').plane(0, 0.3, 1700, 6000, 2000, 0);
  k.b('water').setColor('#3b5f72').plane(-1100, 0.3, -400, 900, 3000, 0);
  k.b('water').setColor('#3b5f72').plane(1050, 0.3, -400, 800, 3000, 0);

  // ---- Manhattan grid: avenues (north–south) and streets
  for (let x = -600; x <= 600; x += 120) k.road(x, -1800, x, 700, 18, hi);
  for (let z = -1700; z <= 650; z += 70) k.road(-650, z, 650, z, 11, false);
  const rand = mulberry(99);
  const ESB: V3 = [0, 0, -560], WTC: V3 = [-300, 0, 560], CHR: V3 = [120, 0, -770];
  const DESK: V3 = [60, 0, 220], SUB: V3 = [-60, 0, 300], HALL: V3 = [300, 0, 300], TS: V3 = [-60, 0, -350];
  const reserved = [ESB, WTC, CHR, DESK, SUB, HALL, TS];
  for (let x = -540; x <= 540; x += 120) {
    for (let z = -1660; z <= 620; z += 70) {
      const cx = x + 60, cz = z + 35;
      if (reserved.some((p) => Math.abs(p[0] - cx) < 70 && Math.abs(p[2] - cz) < 60)) continue;
      if (cx > 540 && cz > 0) continue;
      const midtown = Math.exp(-((cz + 600) ** 2) / (2 * 380 ** 2));
      const downtown = Math.exp(-((cz - 520) ** 2) / (2 * 160 ** 2));
      const hMax = 30 + 240 * Math.max(midtown, downtown * 0.9);
      const n = rand() < 0.5 ? 2 : 1;
      for (let j = 0; j < n; j++) {
        const w = n === 2 ? 44 : 90, ox = n === 2 ? (j ? 24 : -24) : 0;
        const h = 18 + rand() * hMax;
        const style = h > 110 ? (rand() < 0.5 ? 'glass' : 'glassDark') : h > 60 ? (rand() < 0.5 ? 'artdeco' : 'stone') : rand() < 0.5 ? 'brick' : 'stone';
        if (h > 150 && rand() < 0.5) k.tower(cx + ox, cz, [{ w: w * 0.95, d: 48, h: h * 0.6 }, { w: w * 0.75, d: 40, h: h * 0.3 }, { w: w * 0.5, d: 30, h: h * 0.1 }], style as 'glass', 0, rand() < 0.3 ? 12 : 0);
        else k.block(cx + ox, cz, w * 0.9, 52, h, style as 'glass', { floor: 3.6 });
      }
    }
  }

  // ---- Empire State Building
  const ad = k.b('artdeco').setColor('#ffffff');
  ad.box(ESB[0], 0, ESB[2], 80, 25, 56, { uvScale: 16 });
  ad.box(ESB[0], 25, ESB[2], 60, 240, 40, { uvScale: 16 });
  ad.box(ESB[0], 265, ESB[2], 44, 30, 30, { uvScale: 14 });
  ad.box(ESB[0], 295, ESB[2], 30, 20, 22, { uvScale: 12 });
  ad.box(ESB[0], 315, ESB[2], 20, 12, 16, { uvScale: 10 });
  k.b('metal').setColor('#d9dcde').cyl(ESB[0], 327, ESB[2], 6, 3, 30, 8);
  k.b('metal').cyl(ESB[0], 357, ESB[2], 1.2, 0.3, 86, 6);

  // ---- Chrysler Building crown
  k.b('artdeco').box(CHR[0], 0, CHR[2], 40, 210, 40, { uvScale: 14 });
  for (let i = 0; i < 6; i++) k.b('metal').setColor('#e8ecef').cyl(CHR[0], 210 + i * 9, CHR[2], 16 - i * 2.4, 13 - i * 2.4, 9, 16, { caps: false });
  k.b('metal').cyl(CHR[0], 264, CHR[2], 1.5, 0.2, 55, 8);

  // ---- One World Trade Center: square base twisting into a rotated square
  const glass = k.b('glass').setColor('#eef3f8');
  glass.box(WTC[0], 0, WTC[2], 62, 58, 62, { uvScale: 14 });
  const B = (i: number): V3 => [WTC[0] + Math.cos(Math.PI / 4 + (i * Math.PI) / 2) * 43.8, 58, WTC[2] + Math.sin(Math.PI / 4 + (i * Math.PI) / 2) * 43.8];
  const T = (i: number): V3 => [WTC[0] + Math.cos((i * Math.PI) / 2) * 21, 417, WTC[2] + Math.sin((i * Math.PI) / 2) * 21];
  for (let i = 0; i < 4; i++) {
    glass.quad(B(i), B(i + 1), T(i + 1), T(i + 1), [0, 0, 4, 26]);
    glass.quad(T(i), B(i), T(i + 1), T(i + 1), [0, 0, 4, 26]);
  }
  k.b('metal').setColor('#e9ecee').cyl(WTC[0], 417, WTC[2], 3, 0.4, 124, 8);

  // ---- Statue of Liberty on its island in the harbor
  const sl: V3 = [-500, 0, 1250];
  k.b('grass').setColor('#ffffff').cap(Array.from({ length: 11 }, (_, i) => { const a = (i / 11) * Math.PI * 2; const rr = i % 2 ? 70 : 90; return [sl[0] + Math.cos(a) * rr, sl[2] + Math.sin(a) * rr] as [number, number]; }), 0.6);
  k.b('stone').setColor('#ffffff').box(sl[0], 0, sl[2], 28, 27, 28, { uvScale: 10 });
  const cu = k.b('base').setColor('#7fb5a2');
  cu.lathe(sl[0], 27, sl[2], [[7, 0], [5.5, 14], [4, 26], [2.5, 30]], 12);
  cu.sphere(sl[0], 33, sl[2], 3, 10);
  for (let i = 0; i < 7; i++) { const a = (i / 7) * Math.PI - Math.PI; cu.with(trs([sl[0] + Math.cos(a) * 3, 35, sl[2] + Math.sin(a) * 3], [0, -a, 0.9]), () => cu.cyl(0, 0, 0, 0.4, 0.05, 4, 4)); }
  cu.tube([[sl[0] + 3, 28, sl[2]], [sl[0] + 4.5, 36, sl[2]], [sl[0] + 5, 44, sl[2]]], 1, 6);
  k.b('gold').setColor('#ffffff').lathe(sl[0] + 5, 44, sl[2], [[0.8, 0], [2, 2], [0.1, 4.5]], 10);

  // ---- Brooklyn Bridge over the East River (ref. NYC01 tower silhouette against the skyline, NYC02 the
  // deck truss from below): granite towers with twin pointed arches, four main cables, vertical
  // suspenders and the diagonal stays that give the bridge its web.
  const bb: V3 = [880, 0, -200];
  const DECKY = 36;
  const gran = k.b('granite').setColor('#bdb3a3');
  for (const dx of [-150, 150]) {
    const tx = bb[0] + dx;
    gran.box(tx, 0, bb[2], 16, DECKY, 44, { uvScale: 5 });
    for (const pz of [-18.5, 0, 18.5]) gran.box(tx, DECKY, bb[2] + pz, 16, 22, 7, { uvScale: 5 });
    for (const [z0, z1] of [[-15, -3.5], [3.5, 15]] as [number, number][]) {
      const zc = (z0 + z1) / 2, hw = (z1 - z0) / 2, spring = DECKY + 22, apex = spring + 13;
      const poly: [number, number][] = [[bb[2] + z0, spring], [bb[2] + z0, apex + 6], [bb[2] + z1, apex + 6], [bb[2] + z1, spring]];
      // pointed (two-centred) arch from the right springing over the apex to the left
      for (let j = 1; j < 18; j++) {
        const f = j / 18, zz = z1 - f * (z1 - z0);
        const d = Math.abs(zz - zc) / hw;
        poly.push([bb[2] + zz, spring + (apex - spring) * Math.sqrt(Math.max(0, 1 - d * d)) ** 0.75 * (1 - 0.15 * d)]);
      }
      plateZY(gran, poly, tx - 8, 16);
    }
    gran.box(tx, DECKY + 41, bb[2], 16, 7, 44, { uvScale: 5 });
    k.b('granite').setColor('#aea493').box(tx, DECKY + 47.5, bb[2], 17.5, 1.4, 45.5, { uvScale: 5 });
  }
  // deck with its dark steel truss
  const truss = k.b('steelPlate').setColor('#5b5049');
  truss.box(bb[0], DECKY - 0.8, bb[2], 520, 1.6, 26);
  for (const dz of [-13, 13]) {
    truss.box(bb[0], DECKY - 4, bb[2] + dz, 520, 0.6, 0.6);
    for (let x = -258; x < 258; x += 6) truss.tube([[bb[0] + x, DECKY - 4, bb[2] + dz], [bb[0] + x + 6, DECKY - 0.4, bb[2] + dz]], 0.18, 4);
  }
  k.b('base').setColor('#8a8f93').box(bb[0], DECKY + 0.8, bb[2], 520, 0.3, 24);
  const TOP = DECKY + 45;
  const cableY = (x: number) => TOP - (TOP - DECKY - 2) * (1 - (x / 150) ** 2);
  const wire = k.b('metal').setColor('#9fa29e');
  for (const dz of [-12, -4, 4, 12]) {
    const cable: V3[] = [];
    for (let i = 0; i <= 30; i++) { const x = -150 + i * 10; cable.push([bb[0] + x, cableY(x), bb[2] + dz]); }
    wire.tube(cable, dz % 12 === 0 ? 0.38 : 0.3, 5);
    wire.tube([[bb[0] - 150, TOP, bb[2] + dz], [bb[0] - 260, DECKY + 2, bb[2] + dz]], 0.3, 5);
    wire.tube([[bb[0] + 150, TOP, bb[2] + dz], [bb[0] + 260, DECKY + 2, bb[2] + dz]], 0.3, 5);
    if (hi && Math.abs(dz) === 12) for (let x = -144; x <= 144; x += 6) wire.tube([[bb[0] + x, cableY(x), bb[2] + dz], [bb[0] + x, DECKY + 1, bb[2] + dz]], 0.06, 3);
  }
  // diagonal stays fanning out from the tower tops
  if (hi) for (const dx of [-150, 150]) for (const dir of [-1, 1]) for (let j = 1; j <= 7; j++) for (const dz of [-12, 12]) wire.tube([[bb[0] + dx, TOP - 3, bb[2] + dz], [bb[0] + dx + dir * j * 14, DECKY + 1, bb[2] + dz]], 0.07, 3);

  // ---- Manhattan Bridge upstream (ref. NYC05): steel towers with an arched portal and a deep deck truss.
  const mb: V3 = [880, 0, -520];
  const mblue = k.b('steelPlate').setColor('#7f93a3');
  for (const dx of [-150, 150]) {
    const tx = mb[0] + dx;
    for (const dz of [-14, 14]) mblue.box(tx, 0, mb[2] + dz, 5, 98, 5);
    const portal: V3[] = [];
    for (let j = 0; j <= 16; j++) { const a = (j / 16) * Math.PI; portal.push([tx, 86 + Math.sin(a) * 9, mb[2] - Math.cos(a) * 14]); }
    mblue.tube(portal, 0.9, 6);
    for (const y of [52, 70]) mblue.box(tx, y, mb[2], 3, 2.4, 28);
    for (const [y0, y1] of [[52, 70], [70, 86]] as [number, number][]) { mblue.tube([[tx, y0, mb[2] - 14], [tx, y1, mb[2] + 14]], 0.4, 4); mblue.tube([[tx, y0, mb[2] + 14], [tx, y1, mb[2] - 14]], 0.4, 4); }
  }
  mblue.box(mb[0], 40, mb[2], 520, 8, 24);
  const mtr = k.b('metal').setColor('#6c7c89');
  for (const dz of [-12.2, 12.2]) for (let x = -258; x < 258; x += 8) mtr.tube([[mb[0] + x, 40, mb[2] + dz], [mb[0] + x + 8, 48, mb[2] + dz]], 0.22, 4);
  const mCableY = (x: number) => 98 - 50 * (1 - (x / 150) ** 2);
  for (const dz of [-13, -5, 5, 13]) {
    const cable: V3[] = [];
    for (let i = 0; i <= 30; i++) { const x = -150 + i * 10; cable.push([mb[0] + x, mCableY(x), mb[2] + dz]); }
    wire.tube(cable, 0.45, 5);
    wire.tube([[mb[0] - 150, 98, mb[2] + dz], [mb[0] - 260, 48, mb[2] + dz]], 0.45, 5);
    wire.tube([[mb[0] + 150, 98, mb[2] + dz], [mb[0] + 260, 48, mb[2] + dz]], 0.45, 5);
    if (hi && Math.abs(dz) === 13) for (let x = -144; x <= 144; x += 8) wire.tube([[mb[0] + x, mCableY(x), mb[2] + dz], [mb[0] + x, 48, mb[2] + dz]], 0.06, 3);
  }

  // ---- Elevated subway line over the avenue (ref. NYC04): green steel columns and girders, a station
  // with a red canopy, and a stair rising straight from the sidewalk.
  const EL = { x: -120, z0: 190, z1: 420, y: 9 };
  const el = k.b('steelPlate').setColor('#3f8f78');
  for (let z = EL.z0; z <= EL.z1; z += 15) for (const side of [-1, 1]) { el.box(EL.x + side * 8.5, 0, z, 0.8, EL.y, 0.8); k.solidBox(EL.x + side * 8.5, z, 0.9, 0.9, 0, EL.y); }
  for (const side of [-1, 1]) el.box(EL.x + side * 8.5, EL.y, (EL.z0 + EL.z1) / 2, 1.2, 1.6, EL.z1 - EL.z0 + 4);
  for (let z = EL.z0; z <= EL.z1; z += 15) el.box(EL.x, EL.y, z, 18, 1.2, 0.8);
  el.box(EL.x, EL.y + 1.2, (EL.z0 + EL.z1) / 2, 14, 0.5, EL.z1 - EL.z0 + 4);
  const ST = { z0: 280, z1: 330 };
  el.box(EL.x, EL.y + 1.7, (ST.z0 + ST.z1) / 2, 19, 0.4, ST.z1 - ST.z0);
  for (let z = ST.z0; z <= ST.z1; z += 10) for (const side of [-1, 1]) el.box(EL.x + side * 9, EL.y + 2.1, z, 0.3, 3.6, 0.3);
  for (const side of [-1, 1]) k.b('base').setColor('#a23a35').with(trs([EL.x + side * 6.5, EL.y + 5.7, (ST.z0 + ST.z1) / 2], [0, 0, side * 0.22]), () => k.b('base').box(0, 0, 0, 6.5, 0.25, ST.z1 - ST.z0));
  // the stair from the east sidewalk up to the platform, with railings and globe lamps at its foot
  const stairX = EL.x + 12.2, footZ = ST.z0 - 24;
  for (let i = 0; i < 24; i++) { const y = (i + 1) * (EL.y + 1.9) / 24; k.b('concrete').setColor('#b9b6ad').box(stairX, y - 0.25, footZ + i, 2.6, 0.25, 1); }
  for (const side of [-1, 1]) { el.tube([[stairX + side * 1.4, 1.1, footZ], [stairX + side * 1.4, EL.y + 3, footZ + 24]], 0.07, 4); for (let i = 0; i <= 24; i += 6) el.box(stairX + side * 1.4, (i * (EL.y + 1.9)) / 24, footZ + i, 0.12, 1.1, 0.12); }
  el.box(stairX, 0, footZ + 23, 3, EL.y + 1.9, 0.5);
  k.b('base').setColor('#e0b52b').box(stairX, 0, footZ - 0.1, 2.6, 0.06, 0.5);
  for (const side of [-1, 1]) { el.cyl(stairX + side * 1.6, 0, footZ - 0.4, 0.12, 0.1, 3, 6); k.b('globe', { kind: 'unlit', color: hexLin('#66e08f'), castShadow: false }).sphere(stairX + side * 1.6, 3.35, footZ - 0.4, 0.45, 10); }
  k.solidBox(stairX, footZ + 12, 3, 24, 0, EL.y);

  // ---- Data desk (newspaper building), subway entrance, Trial Hall
  k.block(DESK[0], DESK[2], 90, 50, 70, 'stone', { floor: 4 });
  const sign = paintSign('THE CITY DATA DESK', { bg: '#14161a', fg: '#f4f1ea', w: 512, h: 96 });
  k.b('deskSign', { map: sign, kind: 'unlit', castShadow: false }).box(DESK[0], 60, DESK[2] + 25.4, 60, 7, 0.4);
  // Street-level subway entrance (ref. NYC03 sidewalk scale and globe lamp, NYC04 green ironwork).
  const rail = k.b('steelPlate').setColor('#3f8f78');
  for (const [x, z, w, d] of [[SUB[0] - 4, SUB[2], 0.12, 12], [SUB[0] + 4, SUB[2], 0.12, 12], [SUB[0], SUB[2] - 6, 8, 0.12]] as [number, number, number, number][]) {
    rail.box(x, 1.05, z, w + 0.1, 0.12, d + 0.1);
    rail.box(x, 0.5, z, w, 0.08, d);
    const n = Math.round(Math.max(w, d) / 1.5);
    for (let i = 0; i <= n; i++) rail.box(w > d ? x - w / 2 + (i * w) / n : x, 0, w > d ? z : z - d / 2 + (i * d) / n, 0.1, 1.1, 0.1);
  }
  for (const dx of [-4, 4]) { rail.cyl(SUB[0] + dx, 0, SUB[2] + 6, 0.13, 0.1, 3.4, 8); k.b('globe', { kind: 'unlit', color: hexLin('#66e08f'), castShadow: false }).sphere(SUB[0] + dx, 3.75, SUB[2] + 6, 0.5, 12); }
  const subSign = paintSign('SUBWAY', { bg: '#141414', fg: '#ffffff', w: 256, h: 64 });
  k.b('subSign', { map: subSign, kind: 'unlit', castShadow: false }).box(SUB[0], 1.3, SUB[2] - 6.1, 4, 0.9, 0.12);
  k.b('subStairs', { map: stairsCanvas(), spec: 0.05, castShadow: false }).setColor('#ffffff').plane(SUB[0], 0.03, SUB[2], 7.6, 11.6, 0);
  const hall = k.b('stone').setColor('#f2ede3');
  hall.box(HALL[0], 0, HALL[2], 80, 4, 50, { uvScale: 10 });
  hall.box(HALL[0], 4, HALL[2] - 6, 70, 26, 34, { uvScale: 10 });
  for (let i = 0; i < 8; i++) k.b('base').setColor('#f6f3ec').cyl(HALL[0] - 31 + i * 8.8, 4, HALL[2] + 14, 1.5, 1.4, 24, 12);
  k.b('stone').setColor('#f2ede3').prism([[HALL[0] - 38, HALL[2] + 17], [HALL[0] + 38, HALL[2] + 17], [HALL[0] + 38, HALL[2] - 23], [HALL[0] - 38, HALL[2] - 23]], 28, 4);

  // ---- Times Square billboards
  const boards = ['ILM 1600', 'ENGLISH + MATH = 1600', 'READ · REASON · REVISE', 'TASHKENT → NEW YORK'];
  boards.forEach((txt, i) => {
    const c = paintSign(txt, { bg: ['#d7263d', '#1f5fe0', '#13a39a', '#f2a516'][i], fg: '#ffffff', w: 512, h: 256 });
    k.b(`bb${i}`, { map: c, kind: 'unlit', castShadow: false }).box(TS[0] + (i % 2 ? 40 : -40), 30 + Math.floor(i / 2) * 28, TS[2] + 35.5, 48, 24, 0.5);
  });
  k.block(TS[0] - 40, TS[2] + 10, 60, 50, 110, 'glassDark');
  k.block(TS[0] + 40, TS[2] + 10, 60, 50, 140, 'glassDark');

  // ---- Walkable world: Manhattan between the rivers and the harbor
  k.solidBox(ESB[0], ESB[2], 80, 56, 0, 443); k.solidBox(CHR[0], CHR[2], 40, 40, 0, 319); k.solidBox(WTC[0], WTC[2], 62, 62, 0, 541);
  k.solidBox(HALL[0], HALL[2] - 6, 70, 34, 0, 30);
  for (let i = 0; i < 8; i++) k.solidCircle(HALL[0] - 31 + i * 8.8, HALL[2] + 14, 1.5, 24);
  k.solidBox(SUB[0] - 4, SUB[2], 0.4, 12, 0, 1.4); k.solidBox(SUB[0] + 4, SUB[2], 0.4, 12, 0, 1.4); k.solidBox(SUB[0], SUB[2] - 6, 8, 0.4, 0, 1.4);
  k.b('stone').setColor('#a89f8f').box(-600, 0, 700, 40, 0.8, 30, { uvScale: 6 });
  const statics = k.bake();
  const root = new Node();
  // The student's headline on the big screen (visible change after the mission)
  const headCanvas = paintSign(headline ?? 'DATA SHOW A LINK, NOT PROOF', { bg: '#0d1b2a', fg: '#ffffff', w: 1024, h: 256, sub: 'Express trains and ridership — the City Data Desk' });
  const screen = k.node((m) => { m.setColor('#ffffff'); m.box(0, 0, 0, 100, 25, 0.6); }, { map: headCanvas, kind: 'unlit', castShadow: false });
  screen.position = [TS[0], 92, TS[2] + 36];
  screen.visible = completed;
  // Trial Hall beacons once the headline runs
  const hallLights = k.node((m) => { m.setColor('#ffffff'); for (const dx of [-36, 36]) m.cyl(HALL[0] + dx, 32, HALL[2] + 14, 1, 1, 220, 8, { caps: false }); }, { kind: 'unlit', color: hexLin('#ffe7a3'), opacity: 0.55, castShadow: false });
  hallLights.visible = completed;
  root.add(screen, hallLights);

  return {
    statics, root,
    world: k.world({ minX: -645, maxX: 645, minZ: -1760, maxZ: 690 }),
    env: makeEnv({ sunElev: 0.34, sunAz: 2.5, sun: '#ffe2bd', sunPower: 2.5, sky: '#a9bfd8', ground: '#6e6a63', horizon: '#e4d8cb', zenith: '#4c79b4', fog: 0.00034, exposure: 1.0, cloud: 0.5, center: [0, 0, -150], radius: 700 }),
    home: pose([0, 60, -200], 1250, 0.25, 0.3),
    landmarks: {
      'data-desk': { anchor: [DESK[0], 84, DESK[2]], radius: 60, pose: pose([DESK[0], 30, DESK[2]], 260, 0.15, 0.25) },
      subway: { anchor: [SUB[0], 14, SUB[2]], radius: 20, pose: pose([SUB[0], 4, SUB[2]], 90, 0.3, 0.3) },
      'empire-state': { anchor: [ESB[0], 450, ESB[2]], radius: 60, pose: pose([ESB[0], 200, ESB[2]], 800, 0.25, 0.12) },
      liberty: { anchor: [sl[0], 60, sl[2]], radius: 40, marker: [-600, 0, 682], pose: pose([sl[0], 25, sl[2]], 220, 0.4, 0.12) },
      'brooklyn-bridge': { anchor: [bb[0], 96, bb[2]], radius: 80, marker: [630, 0, -200], pose: pose([bb[0], 40, bb[2]], 420, 0.35, 0.15) },
      'trial-hall': { anchor: [HALL[0], 40, HALL[2]], radius: 50, pose: pose([HALL[0], 16, HALL[2]], 170, 0.0, 0.2) },
    },
    setCompleted(done) { screen.visible = hallLights.visible = done; },
    update() { /* static */ },
  };
}

/** A flat plate whose outline is given as (z, y) points, standing in the z–y plane from x0 to x0 + thick. */
function plateZY(m: Mesher, poly: [number, number][], x0: number, thick: number) {
  const local = poly.map(([z, y]) => [-y, z] as [number, number]);
  m.with(trs([x0, 0, 0], [0, 0, -Math.PI / 2]), () => { m.prism(local, 0, thick); m.cap(local, 0, -1); });
}

/** Looking down a subway stair: steps fading into the dark. */
function stairsCanvas(): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = 128; c.height = 256;
  const g = c.getContext('2d')!;
  g.fillStyle = '#121416'; g.fillRect(0, 0, 128, 256);
  for (let i = 0; i < 14; i++) {
    const y = 256 - (i + 1) * 17, light = Math.max(0, 150 - i * 11);
    g.fillStyle = `rgb(${light},${light},${light - 6})`; g.fillRect(6, y, 116, 5);
    g.fillStyle = `rgb(${light * 0.5},${light * 0.5},${light * 0.5})`; g.fillRect(6, y + 5, 116, 12);
  }
  g.fillStyle = '#e0b52b'; g.fillRect(6, 246, 116, 6);
  return c;
}
