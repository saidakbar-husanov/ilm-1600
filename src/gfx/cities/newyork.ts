import { hexLin, trs, type V3 } from '../math3d';
import { makeEnv, Node } from '../renderer';
import { paintSign } from '../textures';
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

  // ---- Brooklyn Bridge over the East River
  const bb: V3 = [880, 0, -200];
  for (const dx of [-150, 150]) {
    const s = k.b('stone').setColor('#d8cdb8');
    s.box(bb[0] + dx, 0, bb[2] - 14, 14, 84, 10, { uvScale: 10 });
    s.box(bb[0] + dx, 0, bb[2] + 14, 14, 84, 10, { uvScale: 10 });
    s.box(bb[0] + dx, 56, bb[2], 14, 28, 38, { uvScale: 10 });
  }
  k.b('base').setColor('#8a8f93').box(bb[0], 36, bb[2], 520, 2, 26);
  for (const dz of [-12, 12]) {
    const cable: V3[] = [];
    for (let i = 0; i <= 30; i++) { const x = -150 + i * 10; const yy = 82 - 46 * (1 - ((x / 150) ** 2)); cable.push([bb[0] + x, yy, bb[2] + dz]); }
    k.b('metal').setColor('#cfd3d6').tube(cable, 0.5, 5);
    k.b('metal').tube([[bb[0] - 150, 82, bb[2] + dz], [bb[0] - 260, 38, bb[2] + dz]], 0.5, 5);
    k.b('metal').tube([[bb[0] + 150, 82, bb[2] + dz], [bb[0] + 260, 38, bb[2] + dz]], 0.5, 5);
  }

  // ---- Data desk (newspaper building), subway entrance, Trial Hall
  k.block(DESK[0], DESK[2], 90, 50, 70, 'stone', { floor: 4 });
  const sign = paintSign('THE CITY DATA DESK', { bg: '#14161a', fg: '#f4f1ea', w: 512, h: 96 });
  k.b('deskSign', { map: sign, kind: 'unlit', castShadow: false }).box(DESK[0], 60, DESK[2] + 25.4, 60, 7, 0.4);
  const rail = k.b('base').setColor('#2f6b4f');
  rail.box(SUB[0] - 4, 0, SUB[2], 0.4, 1.4, 12);
  rail.box(SUB[0] + 4, 0, SUB[2], 0.4, 1.4, 12);
  rail.box(SUB[0], 0, SUB[2] - 6, 8, 1.4, 0.4);
  for (const dx of [-4, 4]) { rail.cyl(SUB[0] + dx, 0, SUB[2] + 6, 0.2, 0.2, 3.5, 6); k.b('globe', { kind: 'unlit', color: hexLin('#66e08f'), castShadow: false }).sphere(SUB[0] + dx, 3.9, SUB[2] + 6, 0.6, 10); }
  k.b('base').setColor('#2a2d31').box(SUB[0], 0.02, SUB[2], 7.6, 0.05, 11.6);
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
