// What a wheel is standing on: lots, driveways and the course first, then road asphalt, then the raised
// sidewalk band beside every road (with its 16 cm curb), then paved ground. Junctions come out as asphalt
// because the crossing road is checked before any sidewalk.
import { inBox, type Box2, type Surface } from '../../content/drive';
import type { RoadSeg } from '../kit';

const CELL = 40, SIDEWALK = 4;

export class Surfaces {
  private cells = new Map<string, RoadSeg[]>();
  constructor(roads: RoadSeg[], private areas: { box: Box2; surface: Surface }[] = []) {
    for (const r of roads) {
      const pad = r.w / 2 + SIDEWALK + 1;
      const minX = Math.min(r.x0, r.x1) - pad, maxX = Math.max(r.x0, r.x1) + pad, minZ = Math.min(r.z0, r.z1) - pad, maxZ = Math.max(r.z0, r.z1) + pad;
      for (let gx = Math.floor(minX / CELL); gx <= Math.floor(maxX / CELL); gx++)
        for (let gz = Math.floor(minZ / CELL); gz <= Math.floor(maxZ / CELL); gz++) {
          const k = `${gx},${gz}`;
          let a = this.cells.get(k);
          if (!a) this.cells.set(k, (a = []));
          a.push(r);
        }
    }
  }
  /** Distance from the centre line of a road, if (x, z) lies alongside it. */
  private across(r: RoadSeg, x: number, z: number) {
    const dx = r.x1 - r.x0, dz = r.z1 - r.z0, len2 = dx * dx + dz * dz || 1;
    const t = ((x - r.x0) * dx + (z - r.z0) * dz) / len2;
    if (t < -0.02 || t > 1.02) return Infinity;
    return Math.abs((x - r.x0) * dz - (z - r.z0) * dx) / Math.sqrt(len2);
  }
  at(x: number, z: number): Surface {
    for (let i = this.areas.length - 1; i >= 0; i--) if (inBox(this.areas[i].box, x, z)) return this.areas[i].surface;
    const list = this.cells.get(`${Math.floor(x / CELL)},${Math.floor(z / CELL)}`);
    if (!list) return 'paving';
    let side = false;
    for (const r of list) {
      const d = this.across(r, x, z);
      if (d <= r.w / 2) return 'asphalt';
      if (d <= r.w / 2 + SIDEWALK) side = true;
    }
    return side ? 'sidewalk' : 'paving';
  }
  /** Nearest point on any road centre lane, facing along the road (used to put a stuck car back). */
  nearestRoad(x: number, z: number, roads: RoadSeg[]): { x: number; z: number; h: number } | null {
    let best: { x: number; z: number; h: number; d: number } | null = null;
    for (const r of roads) {
      const dx = r.x1 - r.x0, dz = r.z1 - r.z0, len2 = dx * dx + dz * dz || 1;
      const t = Math.max(0.05, Math.min(0.95, ((x - r.x0) * dx + (z - r.z0) * dz) / len2));
      const px = r.x0 + dx * t, pz = r.z0 + dz * t, d = Math.hypot(x - px, z - pz);
      if (!best || d < best.d) best = { x: px, z: pz, h: Math.atan2(dx, dz), d };
    }
    return best;
  }
}
