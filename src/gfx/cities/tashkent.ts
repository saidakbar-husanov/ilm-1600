import { hexLin, trs, type V3 } from '../math3d';
import { makeEnv, Node } from '../renderer';
import { paintSign } from '../textures';
import { Kit, pose, type CityBuildInput, type CityScene } from '../kit';
import { AVENUE_GAPS, buildMetroDistrict } from './tashkent-district';
import { TASHKENT as DISTRICT } from '../../content/drive';

const polar = (a: number, r: number): [number, number] => [Math.cos(a) * r, Math.sin(a) * r];
const deg = Math.PI / 180;

export function buildTashkent({ r, quality, completed }: CityBuildInput): CityScene {
  const k = new Kit(r, quality);
  const hi = quality === 'high';
  k.ground(4200, 'urban');
  k.b('grass').setColor('#ffffff').plane(-125, 0.03, 0, 60, 1700, 24);

  // ---- Amir Timur Square: round park, radial paths, ring of plane trees
  k.b('paving').setColor('#ffffff').cap(circlePoly(60, 48), 0.04);
  k.b('grass').setColor('#ffffff').cap(circlePoly(50, 48), 0.07);
  k.b('paving').setColor('#e8e1d2').cap(circlePoly(14, 32), 0.1);
  for (let i = 0; i < 8; i++) { const [px, pz] = polar((i * 45) * deg, 32); k.b('paving').setColor('#ded6c6').plane(px, 0.09, pz, 4.5, 36, 0, Math.PI / 2 - (i * 45) * deg); }
  for (let i = 0; i < (hi ? 16 : 10); i++) { const [x, z] = polar((i / (hi ? 16 : 10)) * Math.PI * 2 + 0.1, 26); k.tree(x, z, 13, 'plane', i); }
  for (let i = 0; i < (hi ? 40 : 20); i++) { const [x, z] = polar((i / (hi ? 40 : 20)) * Math.PI * 2, 44); k.tree(x, z, 16, 'plane', i + 3); }
  // Equestrian monument (stylised)
  const gran = k.b('base').setColor('#6d6964');
  gran.box(0, 0, 0, 10, 1.2, 10);
  gran.box(0, 1.2, 0, 6.4, 4.6, 3.6);
  const bronze = k.b('metal').setColor('#4b3a26');
  bronze.with(trs([0, 5.8, 0], [0, 0.35, 0]), () => {
    bronze.sphere(0, 2.4, 0, 1, 10, { squashY: 0.7 });
    bronze.with(trs([0, 2.4, 0], [0, 0, Math.PI / 2], [1.1, 2.3, 1]), () => bronze.sphere(0, 0, 0, 1, 10));
    for (const [lx, lz, rot] of [[-1.5, -0.5, 0.2], [-1.5, 0.5, 0.2], [1.4, -0.5, -0.5], [1.4, 0.5, -0.5]] as [number, number, number][]) bronze.with(trs([lx, 1.9, lz], [0, 0, rot]), () => bronze.cyl(0, -1.9, 0, 0.18, 0.22, 1.9, 6));
    bronze.with(trs([2.6, 3.1, 0], [0, 0, -0.9]), () => bronze.cyl(0, 0, 0, 0.45, 0.35, 1.6, 8));
    bronze.with(trs([3.1, 4.1, 0], [0, 0, -0.3], [1.4, 0.6, 0.6]), () => bronze.sphere(0, 0, 0, 0.6, 8));
    bronze.cyl(0.2, 3.2, 0, 0.45, 0.4, 1.6, 8);
    bronze.sphere(0.2, 5.2, 0, 0.38, 8);
    bronze.with(trs([0.6, 4.4, 0.3], [0.2, 0, -1.2]), () => bronze.cyl(0, 0, 0, 0.12, 0.1, 1.5, 6));
  });

  // ---- Avenues and ring road
  for (const a of [0, 90, 180, 270]) { const [x0, z0] = polar(a * deg, 70); const [x1, z1] = polar(a * deg, 900); k.road(x0, z0, x1, z1, 20, true, true, a === 0 ? AVENUE_GAPS : []); }
  for (let i = 0; i < 36; i++) { const [x0, z0] = polar((i / 36) * Math.PI * 2, 68); const [x1, z1] = polar(((i + 1) / 36) * Math.PI * 2, 68); k.road(x0, z0, x1, z1, 13, false); }

  // ---- Hotel Uzbekistan: concave slab with lattice facade
  const arc: [number, number][] = [];
  for (let i = 0; i <= 14; i++) arc.push(polar((-78 + (i / 14) * 50) * deg, 118));
  for (let i = 14; i >= 0; i--) arc.push(polar((-78 + (i / 14) * 50) * deg, 134));
  k.b('lattice').setColor('#ffffff').prism(arc, 0, 64, { uvScale: 16 });
  k.b('concrete').setColor('#e6e1d6').prism(arc.map(([x, z]) => [x * 1.0, z * 1.0]), 64, 2.5);

  // ---- Metro station pavilion (signature mission)
  const metro: V3 = [92, 0, 52];
  const marble = k.b('base').setColor('#efeae0');
  marble.box(metro[0], 0, metro[2], 26, 0.8, 16);
  for (let i = 0; i < 6; i++) for (const dz of [-6, 6]) marble.cyl(metro[0] - 10 + i * 4, 0.8, metro[2] + dz, 0.6, 0.6, 6.5, 10);
  // Frieze of glazed blue ceramic courses, as on the station walls (ref. TAS03/TAS05 glaze and colour only, TAS04 marble).
  k.b('metroTile').setColor('#ffffff').box(metro[0], 7.3, metro[2], 28, 2.2, 18, { uvScale: 4 });
  k.b('base').setColor('#e6dccb').box(metro[0], 0.8, metro[2] - 7.6, 10, 6.5, 0.6);
  k.b('roof').box(metro[0], 9.5, metro[2], 28, 0.6, 18);
  k.b('base').setColor('#2b3036').box(metro[0], 0.81, metro[2], 8, 0.05, 6);
  const mSign = paintSign('M', { bg: '#1f5fe0', fg: '#ffffff', w: 128, h: 128 });
  k.b('metroSign', { map: mSign, kind: 'unlit', emissive: hexLin('#0b1d40'), castShadow: false }).box(metro[0] + 16, 8, metro[2] - 9, 4, 4, 0.4);
  k.b('base').setColor('#3b4249').cyl(metro[0] + 16, 0, metro[2] - 9, 0.25, 0.25, 8, 6);

  // ---- Tashkent Herald newsroom
  const news: V3 = [190, 0, 96];
  k.block(news[0], news[2], 36, 26, 28, 'glass', { floor: 4 });
  k.b('concrete').setColor('#e9e4da').box(news[0], 0, news[2], 38, 4.5, 28);
  const heraldSign = paintSign('TASHKENT HERALD', { bg: '#10233f', fg: '#ffffff', w: 512, h: 96 });
  k.b('heraldSign', { map: heraldSign, kind: 'unlit', emissive: hexLin('#0a0f1a'), castShadow: false }).box(news[0], 29, news[2] + 10, 30, 5, 0.6);

  // ---- Chorsu Bazaar (ref. TAS01 dome profile and arcade, TAS02 hall scale): a shallow ribbed dome of
  // turquoise and blue mosaic on a ring of tall white pointed arches with glazing between them.
  const chorsu: V3 = [-250, 0, -40];
  const CR = 40, ARCH = 16, RIM = 15;
  // the small halls sit between the mission spot (azimuth 0.9 → 0.67 rad round the dome) and its neighbours
  const HALL_OFFSET = 0.67 + Math.PI / 6;
  k.b('paving').setColor('#e3ddd0').cap(circlePoly(CR + 16, 48).map(([x, z]) => [chorsu[0] + x, chorsu[2] + z] as [number, number]), 0.06);
  k.b('base').setColor('#cfc8b8').cyl(chorsu[0], 0, chorsu[2], CR + 1.5, CR + 1.5, 1.1, 48);
  k.b('glass').setColor('#cfe2ea').cyl(chorsu[0], 1.1, chorsu[2], CR - 1.2, CR - 1.2, RIM - 1.1, 48, { uvScale: 5, caps: false });
  k.b('concrete').setColor('#f3f1ea').cyl(chorsu[0], RIM - 1.6, chorsu[2], CR + 1.2, CR + 1.4, 1.8, 48, { caps: false });
  k.b('chorsuDome').setColor('#ffffff').sphere(chorsu[0], RIM, chorsu[2], CR + 1.4, hi ? 48 : 28, { from: 0, to: Math.PI / 2, squashY: 0.52 });
  // White pointed arches: each spans two piers and rises to the dome's rim.
  const archW = k.b('concrete').setColor('#f6f4ee');
  for (let i = 0; i < ARCH; i++) {
    const a0 = (i / ARCH) * Math.PI * 2, a1 = ((i + 1) / ARCH) * Math.PI * 2;
    const pts: V3[] = [];
    for (let j = 0; j <= 12; j++) {
      const f = j / 12, a = a0 + (a1 - a0) * f;
      const rise = Math.pow(Math.sin(f * Math.PI), 0.42);
      const rr = CR + 1.6 + Math.sin(f * Math.PI) * 0.9;
      pts.push([chorsu[0] + Math.cos(a) * rr, 1.1 + rise * (RIM + 0.6), chorsu[2] + Math.sin(a) * rr]);
    }
    archW.tube(pts, 1.25, 7);
    const [px, pz] = polar(a0, CR + 1.6);
    archW.cyl(chorsu[0] + px, 0, chorsu[2] + pz, 1.7, 1.3, 2.4, 10);
    // glazing bars inside each arch
    for (const f of [0.3, 0.5, 0.7]) { const a = a0 + (a1 - a0) * f; const [gx, gz] = polar(a, CR - 0.9); k.b('metal').setColor('#8a9aa3').cyl(chorsu[0] + gx, 1.1, chorsu[2] + gz, 0.12, 0.12, (RIM - 1) * Math.pow(Math.sin(f * Math.PI), 0.42), 4, { caps: false }); }
  }
  // Lantern ring and skylight at the crown.
  const crown = RIM + (CR + 1.4) * 0.52;
  k.b('concrete').setColor('#f6f4ee').cyl(chorsu[0], crown - 0.6, chorsu[2], 6.5, 5.8, 1.6, 24);
  k.b('glass').setColor('#dfeef2').sphere(chorsu[0], crown + 1, chorsu[2], 5.6, 18, { from: 0, to: Math.PI / 2, squashY: 0.35 });
  // Smaller domed market halls around it, in the same mosaic.
  for (let i = 0; i < 6; i++) {
    const [x, z] = polar((i / 6) * Math.PI * 2 + HALL_OFFSET, 60);
    k.b('concrete').setColor('#f3f1ea').cyl(chorsu[0] + x, 0, chorsu[2] + z, 8.5, 8.5, 5.5, 18);
    k.b('glass').setColor('#cfe2ea').cyl(chorsu[0] + x, 0.6, chorsu[2] + z, 8.7, 8.7, 3.6, 18, { caps: false, uvScale: 3 });
    k.b('chorsuDome').sphere(chorsu[0] + x, 5.5, chorsu[2] + z, 9, 18, { from: 0, to: Math.PI / 2, squashY: 0.55 });
  }
  // Open stalls with coloured awnings on the approach.
  for (let i = 0; i < 10; i++) { const [x, z] = polar((i / 10) * Math.PI * 2, 78); k.b('base').setColor(['#d8433a', '#efe6d2', '#2c8fbe', '#e3a92b'][i % 4]).box(chorsu[0] + x, 0, chorsu[2] + z, 8, 3.2, 5, { rotY: -(i / 10) * Math.PI * 2 }); }

  // ---- Kukeldash Madrasa: portal, corner towers, domes
  const mad: V3 = [-215, 0, 120];
  const sb = k.b('sandBrick').setColor('#ffffff');
  sb.box(mad[0], 0, mad[2], 28, 24, 7, { uvScale: 8 });
  sb.box(mad[0] - 32, 0, mad[2] - 4, 36, 10, 9, { uvScale: 8 });
  sb.box(mad[0] + 32, 0, mad[2] - 4, 36, 10, 9, { uvScale: 8 });
  k.b('majolica').setColor('#ffffff').box(mad[0], 0.2, mad[2] + 3.6, 15, 18, 0.3, { uvScale: 5 });
  k.b('base').setColor('#6b4e35').box(mad[0], 0, mad[2] + 3.9, 10, 12, 0.2);
  k.b('base').with(trs([mad[0], 12, mad[2] + 3.9], [0, 0, Math.PI / 4]), () => k.b('base').box(0, -3.5, 0, 5, 5, 0.2));
  k.b('tileBand').box(mad[0], 21, mad[2] + 3.6, 28, 3, 0.4, { uvScale: 6 });
  for (const dx of [-15, 15]) { sb.cyl(mad[0] + dx, 0, mad[2] + 2, 2.6, 2.2, 27, 14, { uvScale: 6 }); k.b('dome').sphere(mad[0] + dx, 27, mad[2] + 2, 2.4, 12, { from: 0, to: Math.PI / 2 }); }
  for (const dx of [-28, 28]) { sb.cyl(mad[0] + dx, 10, mad[2] - 8, 7, 7, 4, 16, { uvScale: 6 }); k.b('dome').sphere(mad[0] + dx, 14, mad[2] - 8, 7, 18, { from: 0, to: Math.PI / 2, squashY: 0.9 }); }

  // ---- Tashkent TV Tower (375 m) on the skyline
  const tv: V3 = [-160, 0, -470];
  const steel = k.b('metal').setColor('#c7ccd1');
  for (let i = 0; i < 3; i++) { const [x, z] = polar((i / 3) * Math.PI * 2 + 0.5, 34); steel.tube([[tv[0] + x, 0, tv[2] + z], [tv[0] + x * 0.45, 45, tv[2] + z * 0.45], [tv[0], 92, tv[2]]], 2.6, 8); }
  steel.lathe(tv[0], 0, tv[2], [[6.5, 0], [5.5, 120], [4.2, 230], [2.4, 300]], 16);
  k.b('glass').setColor('#ffffff').lathe(tv[0], 96, tv[2], [[6, 0], [15, 3], [19, 8], [18, 13], [10, 19], [5, 22]], 24, { uvScale: 8 });
  k.b('glass').lathe(tv[0], 238, tv[2], [[4, 0], [9, 2], [9, 5], [4, 7]], 16, { uvScale: 6 });
  for (let i = 0; i < 8; i++) k.b('base').setColor(i % 2 ? '#e8e8e8' : '#d0362c').cyl(tv[0], 300 + i * 9, tv[2], 2.2 - i * 0.2, 2.0 - i * 0.2, 9, 8, { caps: false });
  steel.cyl(tv[0], 372, tv[2], 0.5, 0.1, 6, 6);

  // ---- Anhor canal with poplars
  k.b('water').setColor('#3b6e7d').plane(-125, 0.25, 0, 16, 1600, 0);
  k.b('concrete').setColor('#bdb6a8').plane(-135, 0.2, 0, 4, 1600, 0);
  k.b('concrete').setColor('#bdb6a8').plane(-115, 0.2, 0, 4, 1600, 0);
  if (hi) for (let z = -520; z < 520; z += 26) { if (Math.abs(z - 120) < 30) continue; k.tree(-142, z, 20, 'poplar', z); k.tree(-108, z + 13, 20, 'poplar', z + 1); }

  // ---- City fabric: Soviet-era panel blocks and new towers
  const rand = mulberry(31);
  const keepOut: [number, number, number][] = [[0, 0, 90], [metro[0], metro[2], 30], [news[0], news[2], 35], [chorsu[0], chorsu[2], 95], [mad[0], mad[2], 70], [tv[0], tv[2], 60], [-125, 0, 0]];
  const nBlocks = hi ? 190 : 80;
  for (let i = 0, tries = 0; i < nBlocks && tries < 4000; tries++) {
    const rr = 150 + Math.pow(rand(), 0.8) * 750, aa = rand() * Math.PI * 2;
    const x = Math.cos(aa) * rr, z = Math.sin(aa) * rr;
    if (Math.abs(x - -125) < 25) continue;
    if (x > DISTRICT.area.minX - 25 && x < DISTRICT.area.maxX + 25 && z > DISTRICT.area.minZ - 25 && z < DISTRICT.area.maxZ + 25) continue; // the metro district builds its own streets
    if (keepOut.some(([kx, kz, kr]) => Math.hypot(x - kx, z - kz) < kr + 20)) continue;
    if (Math.min(Math.abs(x), Math.abs(z)) < 22) continue; // keep avenues clear
    if (Math.hypot(x, z) < 160 && Math.atan2(z, x) < -20 * deg && Math.atan2(z, x) > -85 * deg) continue; // hotel
    const tall = rand() < 0.18;
    const h = tall ? 40 + rand() * 30 : 14 + Math.floor(rand() * 4) * 9;
    const rot = Math.round(rand()) * Math.PI / 2 + (rand() - 0.5) * 0.08;
    k.block(x, z, tall ? 22 : 44 + rand() * 30, tall ? 22 : 13, h, tall ? 'glass' : 'panel', { rotY: rot, floor: tall ? 3.8 : 2.9, tint: tall ? '#ffffff' : ['#ffffff', '#f2e9dc', '#e9eef2'][i % 3] });
    if (!tall) k.b('grass').setColor('#ffffff').plane(x, 0.03, z, 60, 34, 24, rot);
    if (hi && !tall && rand() < 0.7) { k.tree(x + 26 * Math.cos(rot), z - 26 * Math.sin(rot), 12, 'plane', i); k.tree(x - 20 * Math.cos(rot), z + 20 * Math.sin(rot), 11, 'plane', i + 2); }
    i++;
  }
  // Tashkent City towers to the west
  k.tower(-420, 230, [{ w: 34, d: 34, h: 120 }, { w: 30, d: 30, h: 60 }, { w: 22, d: 22, h: 30 }], 'glassDark', 0.3, 12);
  k.tower(-470, 300, [{ w: 30, d: 30, h: 95 }, { w: 24, d: 24, h: 40 }], 'glass', 0.1, 0);
  k.tower(-360, 320, [{ w: 26, d: 40, h: 80 }], 'glass', -0.2);

  // ---- Chimgan mountains to the north-east
  k.mountain(2100, -1300, 700, 620);
  k.mountain(2600, -700, 600, 520);
  k.mountain(1700, -1900, 600, 480);

  // ---- Walkable world: solid landmarks, the canal and its bridges
  k.solidBox(0, 0, 10, 10, 0, 12);
  for (let i = 0; i <= 12; i++) { const [x, z] = polar((-78 + i * (50 / 12)) * deg, 126); k.solidCircle(x, z, 9, 64); }
  for (let i = 0; i < 6; i++) for (const dz of [-6, 6]) k.solidCircle(metro[0] - 10 + i * 4, metro[2] + dz, 0.7, 7);
  k.solidCircle(metro[0] + 16, metro[2] - 9, 0.4, 8);
  k.solidCircle(chorsu[0], chorsu[2], CR + 1.6, 40);
  for (let i = 0; i < 6; i++) { const [x, z] = polar((i / 6) * Math.PI * 2 + HALL_OFFSET, 60); k.solidCircle(chorsu[0] + x, chorsu[2] + z, 9, 12); }
  for (let i = 0; i < 10; i++) { const [x, z] = polar((i / 10) * Math.PI * 2, 78); k.solidBox(chorsu[0] + x, chorsu[2] + z, 8, 5, -(i / 10) * Math.PI * 2, 3); }
  k.solidBox(mad[0], mad[2], 28, 7, 0, 24); k.solidBox(mad[0] - 32, mad[2] - 4, 36, 9, 0, 10); k.solidBox(mad[0] + 32, mad[2] - 4, 36, 9, 0, 10);
  for (const dx of [-15, 15]) k.solidCircle(mad[0] + dx, mad[2] + 2, 2.6, 27);
  for (let i = 0; i < 3; i++) { const [x, z] = polar((i / 3) * Math.PI * 2 + 0.5, 34); k.solidCircle(tv[0] + x, tv[2] + z, 3, 40); }
  k.solidCircle(tv[0], tv[2], 7, 300);
  k.water(-125, 0, 16, 1600);
  for (const bz of [-400, -200, 0, 200, 400]) {
    k.bridge(-125, bz, 22, bz === 0 ? 22 : 7);
    if (bz !== 0) { k.b('stone').setColor('#d9d2c3').box(-125, 0, bz, 22, 0.6, 7, { uvScale: 6 }); k.b('metal').setColor('#5a6166').box(-125, 0.6, bz - 3.3, 22, 1.1, 0.15); k.b('metal').box(-125, 0.6, bz + 3.3, 22, 1.1, 0.15); }
    else k.b('asphalt').setColor('#ffffff').box(-125, 0, 0, 24, 0.3, 20, { uvScale: 16 });
  }
  const district = buildMetroDistrict(k, hi);
  const statics = k.bake();
  const root = new Node();
  root.add(district.root);

  // Unlocked metro route (visible change)
  const routePts: V3[] = [[92, 0, 52], [40, 0, 75], [-40, 0, 72], [-125, 0, 40], [-215, 0, 50], [-250, 0, 30], [-200, 0, -200], [-160, 0, -420]];
  const route = k.route(routePts);
  // Livery after the current Tashkent trains (ref. TAS04): white cars, blue cab ends, blue and green stripes.
  const train = k.node((m) => {
    m.setColor('#f4f6f8');
    m.box(0, 0, 0, 3.4, 3.6, 22);
    m.setColor('#1f5fe0');
    for (const end of [-1, 1]) m.box(0, 0, end * 11.1, 3.5, 3.6, 0.6);
    m.box(0, 3.6, 0, 3.6, 0.35, 22.4);
    m.setColor('#3aa0e8'); m.box(0, 1.05, 0, 3.46, 0.32, 21.4);
    m.setColor('#2fa24f'); m.box(0, 0.75, 0, 3.46, 0.18, 21.4);
  }, { spec: 0.5, shine: 60, emissive: hexLin('#0a1a33') });
  route.add(train);
  route.visible = completed;
  root.add(route);
  const segLens = routePts.slice(1).map((p, i) => Math.hypot(p[0] - routePts[i][0], p[2] - routePts[i][2]));
  const total = segLens.reduce((a, b) => a + b, 0);

  const env = makeEnv({ sunElev: 0.62, sunAz: 2.2, sun: '#fff1d6', sunPower: 2.7, sky: '#9cc3ea', ground: '#8a7f62', horizon: '#d6e3ee', zenith: '#4a86c8', fog: 0.00042, exposure: 0.95, cloud: 0.45, center: [-40, 0, 0], radius: 420 });

  return {
    statics, root,
    world: k.world(900), env,
    drive: district.drive,
    home: pose([-30, 10, -20], 430, 0.95, 0.42),
    landmarks: {
      'amir-timur-square': { anchor: [0, 16, 0], radius: 50, pose: pose([0, 8, 0], 150, 0.75, 0.42) },
      metro: { anchor: [92, 14, 52], radius: 30, pose: pose([92, 6, 52], 95, 0.95, 0.32) },
      newsroom: { anchor: [190, 36, 96], radius: 30, pose: pose([190, 14, 96], 140, 0.55, 0.3), marker: [DISTRICT.heraldEntrance.x, 0, DISTRICT.heraldEntrance.z] },
      course: { anchor: [160, 6, -81], radius: 40, pose: pose([215, 4, -141], 170, 0.4, 0.55), marker: [168, 0, -74] },
      chorsu: { anchor: [-250, 44, -40], radius: 60, pose: pose([-250, 14, -40], 220, 0.9, 0.4) },
      madrasa: { anchor: [-215, 30, 120], radius: 40, pose: pose([-215, 12, 120], 150, 0.15, 0.25) },
      'tv-tower': { anchor: [-160, 200, -470], radius: 60, pose: pose([-160, 150, -470], 560, 0.55, 0.22) },
    },
    setCompleted(done) { route.visible = done; },
    update(t) {
      district.update(Date.now() / 1000);
      if (!route.visible) return;
      let d = (t * 22) % (total * 2);
      if (d > total) d = total * 2 - d;
      for (let i = 0; i < segLens.length; i++) {
        if (d <= segLens[i]) {
          const a = routePts[i], b = routePts[i + 1], f = d / segLens[i];
          train.position = [a[0] + (b[0] - a[0]) * f, 2.4, a[2] + (b[2] - a[2]) * f];
          train.rotation = [0, Math.atan2(b[0] - a[0], b[2] - a[2]), 0];
          break;
        }
        d -= segLens[i];
      }
    },
  };
}

function circlePoly(r: number, seg: number): [number, number][] {
  return Array.from({ length: seg }, (_, i) => polar((i / seg) * Math.PI * 2, r));
}

function mulberry(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
