import { hexLin, trs, type V3 } from '../math3d';
import { makeEnv, Node } from '../renderer';
import { Kit, pose, type CityBuildInput, type CityScene } from '../kit';
import { scatter } from './shared';

export function buildAstana({ r, quality, completed }: CityBuildInput): CityScene {
  const k = new Kit(r, quality);
  const hi = quality === 'high';
  k.ground(4200, 'steppe');
  // Nurzhol Boulevard: a long paved axis with lawns, fountains and trees
  k.b('paving').setColor('#ffffff').plane(0, 0.05, 0, 1000, 70, 12);
  for (let x = -460; x <= 460; x += 70) {
    if (Math.abs(x) < 40) continue;
    k.b('grass').setColor('#ffffff').plane(x, 0.08, 0, 44, 22, 24);
    k.b('water').setColor('#4a7f99').plane(x, 0.12, 0, 18, 8, 0);
  }
  if (hi) for (let x = -470; x <= 470; x += 20) { k.tree(x, -30, 9, 'poplar', x); k.tree(x + 10, 30, 9, 'poplar', x + 1); }
  k.road(-520, -60, 520, -60, 16);
  k.road(-520, 60, 520, 60, 16);

  // ---- Bayterek: white lattice "tree" holding a golden sphere (105 m)
  const white = k.b('base').setColor('#f6f4ef');
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2, tw = 0.35;
    const p = (rad: number, y: number, tw2: number): V3 => [Math.cos(a + tw2) * rad, y, Math.sin(a + tw2) * rad];
    white.tube([p(10, 0, 0), p(6, 20, tw * 0.3), p(4, 45, tw * 0.6), p(4.5, 70, tw * 0.8), p(8, 82, tw), p(10.5, 92, tw)], 0.55, 6);
  }
  white.cyl(0, 0, 0, 3, 3, 86, 12);
  white.lathe(0, 0, 0, [[16, 0], [16, 1.2], [12, 1.2], [12, 2.4]], 32);
  k.b('gold').setColor('#ffffff').sphere(0, 97, 0, 11, hi ? 32 : 20);
  k.b('paving').setColor('#e7e2d8').cap(Array.from({ length: 40 }, (_, i) => [Math.cos((i / 40) * Math.PI * 2) * 40, Math.sin((i / 40) * Math.PI * 2) * 40] as [number, number]), 0.1);

  // ---- Khan Shatyr: tilted transparent tent (west end)
  const ks: V3 = [-560, 0, 10];
  k.b('etfe').setColor('#ffffff').with(trs(ks, [0, 0, 0.12]), () => k.b('etfe').lathe(0, 0, 0, [[95, 0], [70, 40], [38, 95], [10, 140], [2, 150]], hi ? 40 : 24, { uvScale: 20 }));
  k.b('metal').setColor('#d1d4d6').with(trs(ks, [0, 0, 0.12]), () => k.b('metal').cyl(0, 140, 0, 1.6, 0.4, 32, 8));

  // ---- Ak Orda: white palace with a blue dome and golden spire (east end)
  const ao: V3 = [520, 0, -10];
  k.b('stone').setColor('#ffffff').box(ao[0], 0, ao[2], 40, 26, 130, { uvScale: 14 });
  k.b('base').setColor('#f4f1ea').cyl(ao[0], 26, ao[2], 14, 14, 10, 24);
  k.b('dome').setColor('#9fd0ff').sphere(ao[0], 36, ao[2], 14, 24, { from: 0, to: Math.PI / 2, squashY: 1.2 });
  k.b('gold').cyl(ao[0], 52, ao[2], 1.6, 0.2, 28, 8);
  for (const dz of [-48, 48]) k.b('base').setColor('#f4f1ea').cyl(ao[0] - 22, 0, ao[2] + dz, 1.4, 1.4, 24, 8);

  // ---- Palace of Peace and Reconciliation: pyramid with a glass apex (across the river)
  const py: V3 = [720, 0, 180];
  k.b('stone').setColor('#efe9dc').with(trs(py, [0, Math.PI / 4, 0]), () => k.b('stone').lathe(0, 0, 0, [[44, 0], [11.3, 46]], 4, { uvScale: 12 }));
  k.b('glass').setColor('#f3d58a').with(trs(py, [0, Math.PI / 4, 0]), () => k.b('glass').lathe(0, 46, 0, [[11.3, 0], [0.1, 16]], 4));

  // ---- EXPO glass sphere (Nur Alem)
  const na: V3 = [140, 0, 520];
  k.b('concrete').setColor('#ffffff').cyl(na[0], 0, na[2], 46, 46, 8, 32);
  k.b('glassDark').setColor('#ffffff').sphere(na[0], 46, na[2], 40, hi ? 32 : 20);

  // ---- Esil river
  k.b('water').setColor('#3f6f86').plane(640, 0.2, 0, 90, 2400, 0);
  k.b('grass').setColor('#ffffff').plane(580, 0.06, 0, 30, 2400, 24);
  k.b('grass').setColor('#ffffff').plane(700, 0.06, 0, 30, 2400, 24);

  // ---- Business district towers north of the boulevard
  const towers: [number, number, number, number][] = [[-300, -220, 30, 180], [-250, -300, 26, 140], [-180, -260, 34, 220], [-120, -330, 24, 120], [80, -260, 30, 160], [160, -320, 28, 190], [240, -240, 30, 130]];
  towers.forEach(([x, z, w, h], i) => k.tower(x, z, [{ w, d: w, h: h * 0.7 }, { w: w * 0.85, d: w * 0.85, h: h * 0.3 }], i % 2 ? 'glass' : 'glassDark', i * 0.3, i % 3 === 0 ? 20 : 0));
  scatter(k, { seed: 7, count: hi ? 110 : 50, rMin: 180, rMax: 900, keepOut: [[0, 0, 80], [ks[0], ks[2], 120], [ao[0], ao[2], 90], [py[0], py[2], 80], [na[0], na[2], 80], [640, 0, 0]], avoid: (x, z) => Math.abs(z) < 90 || Math.abs(x - 640) < 70, styles: ['panel', 'panel', 'glass', 'concrete'], tints: ['#ffffff', '#f6e7d1', '#e4eef6', '#f0d9c4'] });

  // ---- Walkable world
  k.solidCircle(0, 0, 12, 105);
  k.solidCircle(ks[0], ks[2], 90, 150);
  k.solidBox(ao[0], ao[2], 40, 130, 0, 26);
  k.solidBox(py[0], py[2], 62, 62, 0, 62);
  k.solidCircle(na[0], na[2], 46, 86);
  k.water(640, 0, 90, 2400);
  k.road(520, 0, 780, 0, 18);
  k.bridge(640, 0, 120, 26);
  k.b('stone').setColor('#d6d0c4').box(640, -0.6, 0, 100, 0.9, 26, { uvScale: 8 });
  k.b('metal').setColor('#8a949b').box(640, 0.3, -12.5, 100, 1.1, 0.25); k.b('metal').box(640, 0.3, 12.5, 100, 1.1, 0.25);
  const statics = k.bake();
  const root = new Node();
  // Survey beacon (visible change after the signature mission)
  const beacon = new Node();
  beacon.add(k.node((m) => {
    m.setColor('#ffffff');
    m.cyl(0, 108, 0, 1.2, 1.2, 600, 10, { caps: false });
    m.torus(0, 97, 0, 14, 0.6, 48, 6);
    for (const [x, z] of [[75, 0], [-52, 50], [0, -70]] as [number, number][]) { m.tube([[x, 1, z], [0, 97, 0]], 0.4, 4); m.cyl(x, 0, z, 3, 3, 1.5, 12); }
  }, { kind: 'unlit', color: hexLin('#ffe9a6'), emissive: hexLin('#ffb43a'), castShadow: false, opacity: 0.85 }));
  beacon.visible = completed;
  root.add(beacon);

  return {
    statics, root,
    world: k.world(1000),
    env: makeEnv({ sunElev: 0.5, sunAz: 2.9, sun: '#fff1dc', sunPower: 2.8, sky: '#a8c8ec', ground: '#8e8b62', horizon: '#dfe8ef', zenith: '#3f7fd0', fog: 0.00036, cloud: 0.55, center: [0, 0, 0], radius: 520 }),
    home: pose([-40, 20, 0], 640, 1.25, 0.35),
    landmarks: {
      bayterek: { anchor: [0, 112, 0], radius: 40, pose: pose([0, 55, 0], 230, 1.1, 0.18) },
      'khan-shatyr': { anchor: [ks[0], 160, ks[2]], radius: 100, pose: pose([ks[0], 50, ks[2]], 420, 1.2, 0.2) },
      'ak-orda': { anchor: [ao[0], 82, ao[2]], radius: 60, pose: pose([ao[0], 30, ao[2]], 280, 1.4, 0.2) },
      pyramid: { anchor: [py[0], 66, py[2]], radius: 50, pose: pose([py[0], 25, py[2]], 240, 1.9, 0.2) },
      'nur-alem': { anchor: [na[0], 92, na[2]], radius: 50, pose: pose([na[0], 40, na[2]], 260, 0.4, 0.2) },
    },
    setCompleted(done) { beacon.visible = done; },
    update() { /* static city */ },
  };
}
