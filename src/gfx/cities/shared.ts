import { Kit } from '../kit';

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
