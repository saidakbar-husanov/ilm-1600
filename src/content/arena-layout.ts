// The blaster arena, shared by the scene and the server: cover (concrete blocks, metal crates and energy
// shields all stop shots), training targets, team spawn pads, and the one blaster's rules. The server uses
// the same shapes to decide what a shot hits, so a wall always blocks a shot for everyone.

export type CoverMat = 'concrete' | 'metal' | 'shield';
export interface Cover { x: number; z: number; hw: number; hd: number; h: number; mat: CoverMat }
export type Team = 'A' | 'B';

export const BLASTER = {
  range: 42,
  /** Energy: each pulse costs `cost`; it refills at `regen` per second. */
  energyMax: 100, cost: 22, regen: 30,
  /** Shortest gap between pulses, seconds. */
  minGap: 0.22,
  /** How close a pulse must pass to tag a player or hit a target (m). */
  playerR: 0.75, targetR: 0.7,
  /** Pulse speed for the visible projectile (m/s). */
  speed: 60,
};

const W = 56;
export const ARENA = {
  half: W,
  cover: [
    // perimeter walls
    { x: 0, z: -W, hw: W + 1, hd: 1, h: 3.2, mat: 'concrete' }, { x: 0, z: W, hw: W + 1, hd: 1, h: 3.2, mat: 'concrete' },
    { x: -W, z: 0, hw: 1, hd: W + 1, h: 3.2, mat: 'concrete' }, { x: W, z: 0, hw: 1, hd: W + 1, h: 3.2, mat: 'concrete' },
    // concrete blocks
    { x: -20, z: -18, hw: 4, hd: 1.4, h: 2.4, mat: 'concrete' }, { x: 20, z: 18, hw: 4, hd: 1.4, h: 2.4, mat: 'concrete' },
    { x: -20, z: 18, hw: 1.4, hd: 4, h: 2.4, mat: 'concrete' }, { x: 20, z: -18, hw: 1.4, hd: 4, h: 2.4, mat: 'concrete' },
    { x: 0, z: 0, hw: 3, hd: 3, h: 2.6, mat: 'concrete' },
    // metal crates
    { x: -34, z: 0, hw: 1.3, hd: 5, h: 1.9, mat: 'metal' }, { x: 34, z: 0, hw: 1.3, hd: 5, h: 1.9, mat: 'metal' },
    { x: 0, z: 34, hw: 5, hd: 1.3, h: 1.9, mat: 'metal' }, { x: -8, z: -30, hw: 1.6, hd: 1.6, h: 1.9, mat: 'metal' }, { x: 8, z: 30, hw: 1.6, hd: 1.6, h: 1.9, mat: 'metal' },
    // energy shields (thin, glowing; they stop pulses too)
    { x: -10, z: 10, hw: 3, hd: 0.2, h: 2.3, mat: 'shield' }, { x: 10, z: -10, hw: 3, hd: 0.2, h: 2.3, mat: 'shield' },
    { x: -26, z: -36, hw: 0.2, hd: 3, h: 2.3, mat: 'shield' }, { x: 26, z: 36, hw: 0.2, hd: 3, h: 2.3, mat: 'shield' },
  ] as Cover[],
  /** Practice lane along the south-west wall: shoot these before (or between) matches. */
  targets: [{ id: 't1', x: -50, z: -38 }, { id: 't2', x: -50, z: -30 }, { id: 't3', x: -50, z: -22 }],
  spawns: { A: [[-44, -10], [-44, 4], [-44, 18], [-38, -22]], B: [[44, 10], [44, -4], [44, -18], [38, 22]] } as Record<Team, [number, number][]>,
  exit: { x: 0, z: -50 },
};

/** Distance along a pulse to the first cover it meets (slab test on the boxes), with that cover's material. */
export function rayCover(ox: number, oz: number, h: number, range: number, covers: Cover[] = ARENA.cover): { dist: number; mat: CoverMat } | null {
  const dx = Math.sin(h), dz = Math.cos(h);
  let best: { dist: number; mat: CoverMat } | null = null;
  for (const c of covers) {
    let t0 = 0, t1 = range;
    for (const [o, d, lo, hi] of [[ox, dx, c.x - c.hw, c.x + c.hw], [oz, dz, c.z - c.hd, c.z + c.hd]] as [number, number, number, number][]) {
      if (Math.abs(d) < 1e-9) { if (o < lo || o > hi) { t0 = Infinity; break; } continue; }
      let a = (lo - o) / d, b = (hi - o) / d;
      if (a > b) [a, b] = [b, a];
      t0 = Math.max(t0, a); t1 = Math.min(t1, b);
      if (t0 > t1) break;
    }
    if (t0 <= t1 && t0 < range && t0 > 0.05 && (!best || t0 < best.dist)) best = { dist: t0, mat: c.mat };
  }
  return best;
}
/** Distance along a pulse to where it passes within r of a point, or null. */
export function rayCircle(ox: number, oz: number, h: number, cx: number, cz: number, r: number, range: number): number | null {
  const dx = Math.sin(h), dz = Math.cos(h), rx = cx - ox, rz = cz - oz;
  const along = rx * dx + rz * dz;
  if (along < 0 || along > range) return null;
  const off = Math.abs(rx * dz - rz * dx);
  return off <= r ? along - Math.sqrt(Math.max(0, r * r - off * off)) : null;
}
