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

  // ---- Downtown and Marina towers
  const towers: [number, number, number, number][] = [[-180, -300, 34, 250], [-120, -380, 30, 300], [140, -330, 36, 280], [220, -420, 30, 330], [300, -300, 28, 220], [-260, -420, 28, 200], [80, -560, 34, 240], [-60, -560, 26, 260]];
  towers.forEach(([x, z, w, h], i) => k.tower(x, z, [{ w, d: w * 0.8, h: h * 0.6 }, { w: w * 0.8, d: w * 0.65, h: h * 0.3 }, { w: w * 0.55, d: w * 0.45, h: h * 0.1 }], i % 3 ? 'glass' : 'glassDark', i * 0.4, i % 2 ? 24 : 0));
  scatter(k, { seed: 12, count: hi ? 90 : 40, rMin: 250, rMax: 1100, keepOut: [[bk[0], bk[2], 90], [df[0], df[2], 90], [mf[0], mf[2], 80], [rv[0], rv[2], 80], [sk[0], sk[2], 90]], avoid: (x, z) => z < -700 || Math.abs(z + 120) < 40 || Math.abs(x - 60) < 25, styles: ['concrete', 'glass', 'stone'], tints: ['#f5ecdc', '#ffffff', '#efe3cf'] });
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
      if (!fountains.visible) return;
      fountains.children.forEach((j, i) => { j.scale = [1, 0.85 + Math.sin(t * 3 + i) * 0.15, 1]; });
    },
  };
}
