import { Kit } from '../kit';
import type { V3 } from '../math3d';

export function mulberry(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

type Facade = 'panel' | 'glass' | 'glassDark' | 'stone' | 'brick' | 'artdeco' | 'gothic' | 'concrete';

/** Background city fabric: blocks placed in a ring, avoiding landmarks. */
export function scatter(k: Kit, o: { seed: number; count: number; rMin: number; rMax: number; keepOut: [number, number, number][]; avoid?: (x: number, z: number) => boolean; styles: Facade[]; tints?: string[]; hMin?: number; hMax?: number; grid?: boolean; trees?: boolean; footprint?: [number, number] }) {
  const rand = mulberry(o.seed);
  for (let i = 0, tries = 0; i < o.count && tries < o.count * 30; tries++) {
    const rr = o.rMin + Math.pow(rand(), 0.8) * (o.rMax - o.rMin), aa = rand() * Math.PI * 2;
    const x = Math.cos(aa) * rr, z = Math.sin(aa) * rr;
    if (o.keepOut.some(([kx, kz, kr]) => Math.hypot(x - kx, z - kz) < kr + 25)) continue;
    if (o.avoid?.(x, z)) continue;
    const style = o.styles[Math.floor(rand() * o.styles.length)];
    const tall = style === 'glass' || style === 'glassDark' || style === 'artdeco';
    const hMin = o.hMin ?? (tall ? 50 : 14), hMax = o.hMax ?? (tall ? 140 : 40);
    const h = hMin + rand() * (hMax - hMin);
    const [fw, fd] = o.footprint ?? (tall ? [26, 26] : [46, 16]);
    const rot = o.grid ? 0 : Math.round(rand() * 2) * (Math.PI / 2) + (rand() - 0.5) * 0.1;
    k.block(x, z, fw * (0.7 + rand() * 0.6), fd * (0.8 + rand() * 0.5), h, style, { rotY: rot, floor: tall ? 3.8 : 3.1, tint: o.tints ? o.tints[i % o.tints.length] : '#ffffff' });
    if (o.trees !== false && k.quality === 'high' && !tall && rand() < 0.5) k.tree(x + 28, z + 14, 10, 'plane', i);
    i++;
  }
}

/**
 * Bayterek, centred on the origin (ref. AST01 for the silhouette): white columns that pinch in and open
 * into a spiky crown around a gold glass sphere 22 m across. The top of the sphere is exactly 105 m,
 * the height the Bayterek Survey mission gives, and no crown tip rises above it.
 */
export function bayterek(k: Kit, hi: boolean) {
  const white = k.b('base').setColor('#f6f4ef');
  const N = hi ? 18 : 12;
  for (let i = 0; i < N; i++) {
    const a = (i / N) * Math.PI * 2, tw = 0.22;
    const p = (rad: number, y: number, t: number): V3 => [Math.cos(a + t) * rad, y, Math.sin(a + t) * rad];
    white.tube([p(9.5, 0, 0), p(6.6, 16, tw * 0.25), p(4.6, 38, tw * 0.5), p(4.1, 58, tw * 0.7), p(5.4, 71, tw * 0.85), p(9.6, 81, tw), p(12.8, 91, tw), p(13.2, 99, tw), p(11.8, 104.5, tw)], 0.42, 5);
    const b = a + Math.PI / N;
    const q = (rad: number, y: number): V3 => [Math.cos(b) * rad, y, Math.sin(b) * rad];
    white.tube([q(6.2, 75), q(10.5, 83), q(14.2, 92), q(14.6, 98), q(13.8, 103)], 0.26, 4);
  }
  for (const [y, rr] of [[16, 6.6], [38, 4.6], [58, 4.1], [71, 5.4], [81, 9.6]] as [number, number][]) white.torus(0, y, 0, rr, 0.22, 36, 4);
  white.cyl(0, 0, 0, 2.6, 2.6, 83, 12);
  white.lathe(0, 0, 0, [[16, 0], [16, 1.2], [12, 1.2], [12, 2.4]], 32);
  k.b('glass').setColor('#dbe8ee').cyl(0, 0, 0, 8.6, 8.6, 4, 24, { uvScale: 4 });
  k.b('goldGlass').setColor('#ffffff').sphere(0, 94, 0, 11, hi ? 40 : 24);
}
