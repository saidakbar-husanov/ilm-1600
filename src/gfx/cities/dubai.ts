import { hexLin, trs, type V3 } from '../math3d';
import { makeEnv, Node } from '../renderer';
import { Kit, pose, type CityBuildInput, type CityScene } from '../kit';
import { scatter } from './shared';

export function buildDubai({ r, quality, completed }: CityBuildInput): CityScene {
  const k = new Kit(r, quality);
  const hi = quality === 'high';
  k.ground(5000, 'sand');
  // Gulf to the north
  k.b('water').setColor('#2f7f9a').plane(0, 0.3, -1900, 6000, 2400, 0);
  // Sheikh Zayed-style highway with palms
  k.road(-1200, -120, 1200, -120, 34);
  k.road(-1200, 230, 1200, 230, 20);
  k.road(60, -900, 60, 900, 20);
  if (hi) for (let x = -900; x <= 900; x += 30) { k.tree(x, -150, 11, 'palm'); k.tree(x + 15, -90, 11, 'palm'); }

  // ---- Burj Khalifa: Y-shaped plan rising in spiralling setbacks to 828 m
  const bk: V3 = [0, 0, -420];
  const glass = k.b('glass').setColor('#eef2f6');
  let y = 0;
  const tiers = 26;
  for (let i = 0; i < tiers; i++) {
    const th = 22;
    const f = 1 - i / tiers;
    for (let w = 0; w < 3; w++) {
      const len = 10 + 46 * Math.pow(f, 1.15) * (w === i % 3 ? 0.85 : 1);
      const a = (w / 3) * Math.PI * 2;
      glass.with(trs([bk[0], y, bk[2]], [0, a, 0]), () => glass.box(len / 2, 0, 0, len, th, 22 * Math.max(0.45, f) + 6, { uvScale: 14, noBottom: true }));
    }
    glass.cyl(bk[0], y, bk[2], 15 * Math.max(0.5, f) + 5, 15 * Math.max(0.5, f) + 5, th, 12, { caps: false });
    y += th;
  }
  k.b('metal').setColor('#e3e7ea').cyl(bk[0], y, bk[2], 4, 0.6, 828 - y, 8);

  // ---- Burj Al Arab: a sail on its own island
  const ba: V3 = [-760, 0, -1080];
  k.b('sand').setColor('#ffffff').cap(Array.from({ length: 24 }, (_, i) => [ba[0] + Math.cos((i / 24) * Math.PI * 2) * 60, ba[2] + Math.sin((i / 24) * Math.PI * 2) * 60] as [number, number]), 0.5);
  const sail: [number, number][] = [];
  for (let i = 0; i <= 16; i++) { const t = i / 16; sail.push([-30 + 75 * Math.sin(t * Math.PI * 0.55) * (1 - t * 0.2), t * 300]); }
  sail.push([-30, 300], [-30, 0]);
  k.b('base').setColor('#f3f4f2').with(trs([ba[0], 0, ba[2]], [Math.PI / 2, 0.6, 0]), () => k.b('base').prism(sail.map(([x, h]) => [x, -h]) as [number, number][], -8, 16));
  k.b('metal').setColor('#c9cdd1').cyl(ba[0] - 18, 0, ba[2] + 14, 2.5, 1, 321, 8);

  // ---- Dubai Frame: two golden towers joined by a sky bridge
  const df: V3 = [460, 0, 180];
  k.b('gold').setColor('#ffffff').box(df[0] - 52, 0, df[2], 22, 150, 22, { uvScale: 20 });
  k.b('gold').box(df[0] + 52, 0, df[2], 22, 150, 22, { uvScale: 20 });
  k.b('gold').box(df[0], 150, df[2], 126, 18, 22, { uvScale: 20 });
  k.b('glassDark').setColor('#ffffff').box(df[0], 146, df[2], 82, 4, 18);

  // ---- Museum of the Future: a silver torus standing on a green mound
  const mf: V3 = [-360, 0, 80];
  k.b('grass').setColor('#ffffff').lathe(mf[0], 0, mf[2], [[60, 0], [40, 10], [0.1, 12]], 24);
  k.b('metal').setColor('#cfd5da').torus(mf[0], 52, mf[2], 34, 15, 48, 18, { rotX: Math.PI / 2, rotY: 0.4 });

  // ---- The reservoir (signature mission)
  const rv: V3 = [120, 0, 380];
  k.b('concrete').setColor('#e8e4dc').cyl(rv[0], 0, rv[2], 41, 41, 2, 48);
  k.b('concrete').setColor('#f1ede5').lathe(rv[0], 0, rv[2], [[40, 0], [40, 20], [38, 20], [38, 2]], 48, { uvScale: 10 });
  for (let i = 0; i < 12; i++) { const a = (i / 12) * Math.PI * 2; k.b('metal').setColor('#9ea7ae').box(rv[0] + Math.cos(a) * 40.5, 0, rv[2] + Math.sin(a) * 40.5, 1.2, 21, 1.2); }
  k.b('metal').setColor('#8b959c').tube([[rv[0] + 40, 18, rv[2]], [rv[0] + 70, 18, rv[2]], [rv[0] + 70, 1, rv[2]], [rv[0] + 200, 1, rv[2] - 120]], 1.5, 8);

  // ---- Spice souk: low walls and wind towers
  const sk: V3 = [-160, 0, 300];
  for (let i = 0; i < 9; i++) {
    const x = sk[0] + (i % 3) * 38 - 38, z = sk[2] + Math.floor(i / 3) * 30 - 30;
    k.b('sandBrick').setColor('#ffffff').box(x, 0, z, 30, 9, 22, { uvScale: 8 });
    if (i % 2 === 0) { k.b('sandBrick').box(x + 8, 9, z, 6, 9, 6, { uvScale: 6 }); k.b('base').setColor('#6b5a45').box(x + 8, 15, z + 3.05, 4, 3, 0.2); }
  }

  // ---- Dubai Creek beside the souk (ref. DXB03, DXB04): quays, moored dhows, abras crossing,
  // and low sand-coloured buildings with balconies on the far bank.
  const CK = { x0: -470, x1: 20, z: 395, w: 44 };
  const ckx = (CK.x0 + CK.x1) / 2, ckl = CK.x1 - CK.x0;
  k.b('water').setColor('#2f7d8c').plane(ckx, 0.25, CK.z, ckl, CK.w, 0);
  for (const side of [-1, 1]) {
    const qz = CK.z + side * (CK.w / 2 + 1.2);
    k.b('sandBrick').setColor('#efe0c4').box(ckx, 0, qz, ckl, 0.7, 2.4, { uvScale: 4 });
    for (let x = CK.x0 + 12; x < CK.x1 - 6; x += 16) k.b('wood').setColor('#ffffff').cyl(x, 0, qz - side * 1.4, 0.25, 0.25, 1.6, 6);
  }
  for (let i = 0; i < 6; i++) k.block(CK.x0 + 45 + i * 78, CK.z + 52, 60, 22, 16 + (i % 3) * 6, 'stone', { tint: ['#f3e6cc', '#efe1c9', '#f6ecd8'][i % 3], floor: 3.2 });
  // moored dhows along the souk side
  for (let i = 0; i < 4; i++) {
    const x = CK.x0 + 70 + i * 110, z = CK.z - CK.w / 2 + 4.5;
    const dh = k.b('wood').setColor('#ffffff');
    dh.box(x, 0.2, z, 22, 2.4, 6.5, { uvScale: 3 });
    dh.box(x - 9, 2.6, z, 5, 1.6, 6, { uvScale: 2 });
    dh.prism([[x + 11, z - 3.25], [x + 16, z], [x + 11, z + 3.25]], 0.2, 2.6);
    k.b('base').setColor('#3b2a1c').cyl(x + 2, 2.6, z, 0.2, 0.14, 9, 6);
  }
  k.water(ckx, CK.z, ckl, CK.w);
  k.solidBox(ckx, CK.z + CK.w / 2 + 1.2, ckl, 2.4, 0, 1); // far-bank quay keeps the bank tidy

  // ---- Dubai Marina (ref. DXB01 tower spacing, DXB02 railing-height waterfront): a canal between
  // slim towers, yachts at the pontoons and a railed Marina Walk.
  const MA = { x: -880, z0: -85, z1: 205, w: 70 };
  const maz = (MA.z0 + MA.z1) / 2, mal = MA.z1 - MA.z0;
  k.b('water').setColor('#2a6f6a').plane(MA.x, 0.25, maz, MA.w, mal, 0);
  k.water(MA.x, maz, MA.w, mal);
  for (const side of [-1, 1]) {
    const ex = MA.x + side * (MA.w / 2);
    k.b('paving').setColor('#e9e2d4').plane(ex + side * 5, 0.07, maz, 10, mal, 6);
    k.b('metal').setColor('#eef1f3').box(ex + side * 0.3, 1.0, maz, 0.18, 0.16, mal);
    k.b('metal').box(ex + side * 0.3, 0.5, maz, 0.1, 0.1, mal);
    for (let z = MA.z0 + 2; z < MA.z1; z += 2.5) k.b('metal').box(ex + side * 0.3, 0, z, 0.08, 1.1, 0.08);
    if (hi) for (let z = MA.z0 + 10; z < MA.z1; z += 24) k.tree(ex + side * 8, z, 9, 'palm');
    // towers: tall glass and sand-coloured residential slabs, closely spaced
    for (let i = 0; i < 7; i++) {
      const z = MA.z0 + 18 + i * 42 + (side > 0 ? 20 : 0);
      const h = 190 + ((i * 53 + (side > 0 ? 71 : 0)) % 140);
      const x = ex + side * (34 + (i % 2) * 10);
      if ((i + (side > 0 ? 1 : 0)) % 3) k.tower(x, z, [{ w: 24, d: 24, h: h * 0.82 }, { w: 19, d: 19, h: h * 0.12 }, { w: 12, d: 12, h: h * 0.06 }], i % 3 ? 'glass' : 'glassDark', 0.25 * side + i * 0.1, i % 2 ? 0 : 22);
      else k.tower(x, z, [{ w: 30, d: 24, h: h * 0.7 }, { w: 24, d: 20, h: h * 0.15 }], 'stone', 0.1 * side, 12);
    }
  }
  for (let i = 0; i < 12; i++) {
    const z = MA.z0 + 14 + i * 23, x = MA.x + (i % 2 ? 24 : -24), L = 14 + (i % 3) * 4;
    const y = k.b('base').setColor('#fbfbfa');
    y.box(x, 0.2, z, 5, 2, L);
    y.prism([[x - 2.5, z + L / 2], [x, z + L / 2 + 4], [x + 2.5, z + L / 2]], 0.2, 2);
    y.box(x, 2.2, z - 1, 4, 1.6, L * 0.5);
    y.box(x, 3.8, z - 2, 3.2, 1, L * 0.3);
    k.b('glassDark').setColor('#ffffff').box(x, 2.6, z - 1, 4.06, 0.7, L * 0.45);
  }

  // ---- Downtown and Marina towers
  const towers: [number, number, number, number][] = [[-180, -300, 34, 250], [-120, -380, 30, 300], [140, -330, 36, 280], [220, -420, 30, 330], [300, -300, 28, 220], [-260, -420, 28, 200], [80, -560, 34, 240], [-60, -560, 26, 260]];
  towers.forEach(([x, z, w, h], i) => k.tower(x, z, [{ w, d: w * 0.8, h: h * 0.6 }, { w: w * 0.8, d: w * 0.65, h: h * 0.3 }, { w: w * 0.55, d: w * 0.45, h: h * 0.1 }], i % 3 ? 'glass' : 'glassDark', i * 0.4, i % 2 ? 24 : 0));
  scatter(k, { seed: 12, count: hi ? 90 : 40, rMin: 250, rMax: 1100, keepOut: [[bk[0], bk[2], 90], [df[0], df[2], 90], [mf[0], mf[2], 80], [rv[0], rv[2], 80], [sk[0], sk[2], 90]], avoid: (x, z) => z < -700 || Math.abs(z + 120) < 40 || Math.abs(x - 60) < 25 || (x > -500 && x < 50 && z > 350 && z < 470) || (x < -760 && x > -1010 && z > -110 && z < 240), styles: ['concrete', 'glass', 'stone'], tints: ['#f5ecdc', '#ffffff', '#efe3cf'] });
  // Dunes on the horizon
  for (let i = 0; i < 14; i++) { const a = (i / 14) * Math.PI + 0.2; k.b('sand').setColor('#ffffff').lathe(Math.cos(a) * 2300, 0, Math.sin(a) * 2300 + 400, [[260, 0], [140, 40], [0.1, 60]], 10); }

  // ---- Walkable world (the Gulf is the northern edge)
  k.solidCircle(bk[0], bk[2], 60, 828);
  k.solidBox(df[0] - 52, df[2], 22, 22, 0, 168); k.solidBox(df[0] + 52, df[2], 22, 22, 0, 168);
  k.solidCircle(mf[0], mf[2], 42, 90);
  k.solidCircle(rv[0], rv[2], 41, 20);
  for (let i = 0; i < 9; i++) k.solidBox(sk[0] + (i % 3) * 38 - 38, sk[2] + Math.floor(i / 3) * 30 - 30, 30, 22, 0, 9);
  k.water(0, -1900, 6000, 2400);
  const statics = k.bake();
  const root = new Node();
  // Reservoir water: low before the mission, full and fountaining after
  const water = k.node((m) => { m.setColor('#ffffff'); m.disc(0, 0, 0, 37.8, 48, 1); }, { kind: 'water', color: hexLin('#2c7e9c'), spec: 1.4, shine: 160, castShadow: false });
  water.position = [rv[0], completed ? 18.5 : 4, rv[2]];
  const fountains = new Node();
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const jet = k.node((m) => { m.setColor('#ffffff'); m.cyl(0, 0, 0, 0.9, 0.3, 14, 8); }, { kind: 'unlit', color: hexLin('#cdeefc'), opacity: 0.75, castShadow: false });
    jet.position = [rv[0] + Math.cos(a) * 60, 0, rv[2] + Math.sin(a) * 60];
    fountains.add(jet);
  }
  fountains.visible = completed;
  root.add(water, fountains);
  // Abras shuttling across the creek: wooden hull, flat canopy on posts, a small flag.
  const abras: Node[] = [];
  for (let i = 0; i < 4; i++) {
    const hull = k.node((m) => {
      m.setColor('#ffffff'); m.box(0, 0, 0, 3.2, 1.1, 10);
      m.setColor('#e4dccb'); m.box(0, 1.1, 0, 2.6, 0.5, 7);
    }, 'wood');
    const top = k.node((m) => {
      m.setColor('#6d4a2d'); for (const [x, z] of [[-1.3, -3.5], [1.3, -3.5], [-1.3, 3.5], [1.3, 3.5]]) m.cyl(x, 1.1, z, 0.08, 0.08, 2, 4, { caps: false });
      m.setColor('#e9e1cf'); m.box(0, 3.1, 0, 3.4, 0.22, 8.4);
      m.setColor('#d22a2a'); m.box(0, 3.3, -3.9, 0.06, 1, 0.5);
      m.setColor('#1d8a3a'); m.box(0, 3.95, -3.45, 0.06, 0.33, 0.9);
      m.setColor('#f4f4f4'); m.box(0, 3.62, -3.45, 0.06, 0.33, 0.9);
      m.setColor('#151515'); m.box(0, 3.3, -3.45, 0.06, 0.33, 0.9);
      m.setColor('#3a3a3a'); m.cyl(0, 3.3, -4.2, 0.04, 0.04, 1.3, 4, { caps: false });
    }, 'base');
    hull.add(top);
    abras.push(hull);
    root.add(hull);
  }

  return {
    statics, root,
    world: k.world({ minX: -1200, maxX: 1200, minZ: -690, maxZ: 1200 }),
    env: makeEnv({ sunElev: 0.75, sunAz: 2.0, sun: '#fff0d4', sunPower: 3.2, sky: '#b4cfe8', ground: '#c7a676', horizon: '#ebe2d0', zenith: '#5b97d4', fog: 0.00028, exposure: 0.9, cloud: 0.15, center: [0, 0, 0], radius: 650 }),
    home: pose([0, 40, -40], 900, 0.35, 0.3),
    landmarks: {
      reservoir: { anchor: [rv[0], 28, rv[2]], radius: 45, pose: pose([rv[0], 8, rv[2]], 180, 0.5, 0.4) },
      'burj-khalifa': { anchor: [bk[0], 600, bk[2]], radius: 70, pose: pose([bk[0], 300, bk[2]], 1100, 0.3, 0.15) },
      souk: { anchor: [sk[0], 24, sk[2]], radius: 60, pose: pose([sk[0], 6, sk[2]], 200, 0.7, 0.45) },
      'museum-future': { anchor: [mf[0], 96, mf[2]], radius: 60, pose: pose([mf[0], 40, mf[2]], 240, 1.0, 0.2) },
      'dubai-frame': { anchor: [df[0], 175, df[2]], radius: 70, pose: pose([df[0], 70, df[2]], 320, 0.0, 0.15) },
    },
    setCompleted(done) { fountains.visible = done; water.position = [rv[0], done ? 18.5 : 4, rv[2]]; },
    update(t) {
      abras.forEach((a, i) => {
        // each crosses and returns, pausing at the landings
        const ph = ((t / 26 + i * 0.27) % 1) * 2;
        const f = ph < 1 ? Math.min(1, Math.max(0, (ph - 0.1) / 0.8)) : Math.min(1, Math.max(0, (2 - ph - 0.1) / 0.8));
        const e = f * f * (3 - 2 * f);
        a.position = [CK.x0 + 60 + i * 115, 0.15, CK.z - CK.w / 2 + 7 + e * (CK.w - 14)];
        a.rotation = [0, ph < 1 ? 0 : Math.PI, Math.sin(t * 1.7 + i) * 0.03];
      });
      if (!fountains.visible) return;
      fountains.children.forEach((j, i) => { j.scale = [1, 0.85 + Math.sin(t * 3 + i) * 0.15, 1]; });
    },
  };
}
