import { cross, hexLin, ident, mul, norm, normalMat, sub, trs, xformPoint, type M4, type V3 } from './math3d';

export interface GeoData { pos: Float32Array; nrm: Float32Array; uv: Float32Array; col: Float32Array; idx: Uint32Array }

/**
 * Accumulates triangles for one material. Primitives are emitted in world
 * space through the current transform, so a whole city can be baked into a
 * handful of draw calls.
 */
export class Mesher {
  pos: number[] = [];
  nrm: number[] = [];
  uv: number[] = [];
  col: number[] = [];
  idx: number[] = [];
  private color: V3 = [1, 1, 1];
  private stack: M4[] = [ident()];
  private nstack: Float32Array[] = [normalMat(ident())];

  get vertexCount() { return this.pos.length / 3; }

  setColor(c: string | V3) { this.color = typeof c === 'string' ? hexLin(c) : c; return this; }

  /** Runs `fn` with an extra transform applied. */
  with(m: M4, fn: () => void) {
    const top = mul(this.stack[this.stack.length - 1], m);
    this.stack.push(top);
    this.nstack.push(normalMat(top));
    try { fn(); } finally { this.stack.pop(); this.nstack.pop(); }
  }
  at(t: V3, rotY = 0, fn: () => void, s: V3 | number = 1) { this.with(trs(t, [0, rotY, 0], s), fn); }

  private vert(p: V3, n: V3, u: number, v: number) {
    const m = this.stack[this.stack.length - 1];
    const nm = this.nstack[this.nstack.length - 1];
    const w = xformPoint(m, p);
    const nn = norm([nm[0] * n[0] + nm[3] * n[1] + nm[6] * n[2], nm[1] * n[0] + nm[4] * n[1] + nm[7] * n[2], nm[2] * n[0] + nm[5] * n[1] + nm[8] * n[2]]);
    this.pos.push(w[0], w[1], w[2]);
    this.nrm.push(nn[0], nn[1], nn[2]);
    this.uv.push(u, v);
    this.col.push(this.color[0], this.color[1], this.color[2]);
    return this.vertexCount - 1;
  }

  /** Quad a-b-c-d counter-clockwise when seen from the front. */
  quad(a: V3, b: V3, c: V3, d: V3, uv: [number, number, number, number] = [0, 0, 1, 1], n?: V3) {
    const nn = n ?? norm(cross(sub(b, a), sub(d, a)));
    const [u0, v0, u1, v1] = uv;
    const i = this.vert(a, nn, u0, v0);
    this.vert(b, nn, u1, v0);
    this.vert(c, nn, u1, v1);
    this.vert(d, nn, u0, v1);
    this.idx.push(i, i + 1, i + 2, i, i + 2, i + 3);
  }

  tri(a: V3, b: V3, c: V3) {
    const n = norm(cross(sub(b, a), sub(c, a)));
    const i = this.vert(a, n, 0, 0);
    this.vert(b, n, 1, 0);
    this.vert(c, n, 0.5, 1);
    this.idx.push(i, i + 1, i + 2);
  }

  /** Axis-aligned box resting on y0. `uvScale` = meters per texture repeat (world-scaled UVs). */
  box(cx: number, y0: number, cz: number, w: number, h: number, d: number, o: { rotY?: number; uvScale?: number; uvScaleY?: number; noBottom?: boolean; noTop?: boolean } = {}) {
    this.at([cx, y0, cz], o.rotY ?? 0, () => {
      const x0 = -w / 2, x1 = w / 2, z0 = -d / 2, z1 = d / 2, y1 = h;
      const su = o.uvScale ?? 0, sv = o.uvScaleY ?? su;
      const U = (len: number) => (su ? len / su : 1);
      const Vv = (len: number) => (sv ? len / sv : 1);
      this.quad([x0, 0, z1], [x1, 0, z1], [x1, y1, z1], [x0, y1, z1], [0, 0, U(w), Vv(h)], [0, 0, 1]);
      this.quad([x1, 0, z0], [x0, 0, z0], [x0, y1, z0], [x1, y1, z0], [0, 0, U(w), Vv(h)], [0, 0, -1]);
      this.quad([x1, 0, z1], [x1, 0, z0], [x1, y1, z0], [x1, y1, z1], [0, 0, U(d), Vv(h)], [1, 0, 0]);
      this.quad([x0, 0, z0], [x0, 0, z1], [x0, y1, z1], [x0, y1, z0], [0, 0, U(d), Vv(h)], [-1, 0, 0]);
      if (!o.noTop) this.quad([x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], [0, 0, U(w), U(d)], [0, 1, 0]);
      if (!o.noBottom) this.quad([x0, 0, z0], [x1, 0, z0], [x1, 0, z1], [x0, 0, z1], [0, 0, 1, 1], [0, -1, 0]);
    });
  }

  /** Surface of revolution. profile: [radius, y] from bottom to top. */
  lathe(cx: number, y0: number, cz: number, profile: [number, number][], seg = 24, o: { uvScale?: number; arc?: number; start?: number; flat?: boolean } = {}) {
    this.at([cx, y0, cz], 0, () => {
      const arc = o.arc ?? Math.PI * 2;
      const start = o.start ?? 0;
      const rows = profile.length;
      // profile normals (2D) from neighbouring tangents
      const pn: [number, number][] = profile.map((_, i) => {
        const a = profile[Math.max(0, i - 1)];
        const b = profile[Math.min(rows - 1, i + 1)];
        const dr = b[0] - a[0], dy = b[1] - a[1];
        const l = Math.hypot(dr, dy) || 1;
        return [dy / l, -dr / l];
      });
      let vacc = 0;
      const vcoord: number[] = [0];
      for (let i = 1; i < rows; i++) { vacc += Math.hypot(profile[i][0] - profile[i - 1][0], profile[i][1] - profile[i - 1][1]); vcoord.push(vacc); }
      const base = this.vertexCount;
      const circ = (r: number) => (o.uvScale ? (arc * Math.max(r, 0.5)) / o.uvScale : 1);
      const maxR = Math.max(...profile.map((p) => p[0]));
      for (let s = 0; s <= seg; s++) {
        const a = start + (s / seg) * arc;
        const ca = Math.cos(a), sa = Math.sin(a);
        for (let i = 0; i < rows; i++) {
          const [r, y] = profile[i];
          const [nr, ny] = pn[i];
          this.vert([r * ca, y, r * sa], [nr * ca, ny, nr * sa], (s / seg) * circ(maxR), o.uvScale ? vcoord[i] / o.uvScale : i / (rows - 1));
        }
      }
      for (let s = 0; s < seg; s++) {
        for (let i = 0; i < rows - 1; i++) {
          const a = base + s * rows + i, b = base + (s + 1) * rows + i;
          this.idx.push(a, a + 1, b + 1, a, b + 1, b);
        }
      }
    });
  }

  cyl(cx: number, y0: number, cz: number, rBot: number, rTop: number, h: number, seg = 16, o: { caps?: boolean; uvScale?: number } = {}) {
    this.lathe(cx, y0, cz, [[rBot, 0], [rTop, h]], seg, { uvScale: o.uvScale });
    if (o.caps !== false) {
      if (rTop > 0) this.disc(cx, y0 + h, cz, rTop, seg, 1);
      if (rBot > 0) this.disc(cx, y0, cz, rBot, seg, -1);
    }
  }

  disc(cx: number, y: number, cz: number, r: number, seg = 16, dir: 1 | -1 = 1) {
    const c = this.vert([cx, y, cz], [0, dir, 0], 0.5, 0.5);
    for (let s = 0; s <= seg; s++) {
      const a = (s / seg) * Math.PI * 2;
      this.vert([cx + Math.cos(a) * r, y, cz + Math.sin(a) * r], [0, dir, 0], 0.5 + Math.cos(a) / 2, 0.5 + Math.sin(a) / 2);
    }
    for (let s = 0; s < seg; s++) dir === 1 ? this.idx.push(c, c + 2 + s, c + 1 + s) : this.idx.push(c, c + 1 + s, c + 2 + s);
  }

  sphere(cx: number, cy: number, cz: number, r: number, seg = 16, o: { from?: number; to?: number; squashY?: number } = {}) {
    const from = o.from ?? -Math.PI / 2, to = o.to ?? Math.PI / 2;
    const rows = Math.max(3, Math.round(seg / 2));
    const prof: [number, number][] = [];
    for (let i = 0; i <= rows; i++) {
      const p = from + (i / rows) * (to - from);
      prof.push([Math.cos(p) * r, Math.sin(p) * r * (o.squashY ?? 1)]);
    }
    this.lathe(cx, cy, cz, prof, seg);
  }

  /** Extruded polygon (x,z points, any simple polygon) from y0 to y0+h. */
  prism(poly: [number, number][], y0: number, h: number, o: { uvScale?: number; smooth?: boolean; noTop?: boolean } = {}) {
    const n = poly.length;
    // orientation: make counter-clockwise when viewed from above (+y looking down: x right, z down)
    let area = 0;
    for (let i = 0; i < n; i++) { const [x1, z1] = poly[i]; const [x2, z2] = poly[(i + 1) % n]; area += x1 * z2 - x2 * z1; }
    const P = area > 0 ? poly : poly.slice().reverse();
    let u = 0;
    for (let i = 0; i < n; i++) {
      const [x1, z1] = P[i];
      const [x2, z2] = P[(i + 1) % n];
      const L = Math.hypot(x2 - x1, z2 - z1);
      const su = o.uvScale ? L / o.uvScale : 1;
      const sv = o.uvScale ? h / o.uvScale : 1;
      const nrm: V3 = norm([z1 - z2, 0, x2 - x1]);
      this.quad([x2, y0, z2], [x1, y0, z1], [x1, y0 + h, z1], [x2, y0 + h, z2], [u, 0, u + su, sv], [-nrm[0], 0, -nrm[2]]);
      if (o.uvScale) u += su;
    }
    if (!o.noTop) this.cap(P, y0 + h, 1);
  }

  /** Flat polygon cap (ear clipping). */
  cap(poly: [number, number][], y: number, dir: 1 | -1 = 1) {
    const base = this.vertexCount;
    for (const [x, z] of poly) this.vert([x, y, z], [0, dir, 0], x / 20, z / 20);
    const tris = earcut(poly);
    for (let i = 0; i < tris.length; i += 3) {
      if (dir === 1) this.idx.push(base + tris[i], base + tris[i + 2], base + tris[i + 1]);
      else this.idx.push(base + tris[i], base + tris[i + 1], base + tris[i + 2]);
    }
  }

  /** Tube along a path. */
  tube(path: V3[], r: number, seg = 8) {
    const base = this.vertexCount;
    for (let i = 0; i < path.length; i++) {
      const p = path[i];
      const t = norm(sub(path[Math.min(path.length - 1, i + 1)], path[Math.max(0, i - 1)]));
      let side = cross(t, [0, 1, 0]);
      if (Math.hypot(...side) < 1e-3) side = cross(t, [1, 0, 0]);
      side = norm(side);
      const up = norm(cross(side, t));
      for (let s = 0; s <= seg; s++) {
        const a = (s / seg) * Math.PI * 2;
        const n: V3 = [side[0] * Math.cos(a) + up[0] * Math.sin(a), side[1] * Math.cos(a) + up[1] * Math.sin(a), side[2] * Math.cos(a) + up[2] * Math.sin(a)];
        this.vert([p[0] + n[0] * r, p[1] + n[1] * r, p[2] + n[2] * r], n, s / seg, i / (path.length - 1));
      }
    }
    for (let i = 0; i < path.length - 1; i++) {
      for (let s = 0; s < seg; s++) {
        const a = base + i * (seg + 1) + s, b = a + seg + 1;
        this.idx.push(a, b, b + 1, a, b + 1, a + 1);
      }
    }
  }

  torus(cx: number, cy: number, cz: number, R: number, r: number, seg = 32, tubeSeg = 8, o: { rotX?: number; rotY?: number } = {}) {
    this.with(trs([cx, cy, cz], [o.rotX ?? 0, o.rotY ?? 0, 0]), () => {
      const path: V3[] = [];
      for (let i = 0; i <= seg; i++) { const a = (i / seg) * Math.PI * 2; path.push([Math.cos(a) * R, 0, Math.sin(a) * R]); }
      this.tube(path, r, tubeSeg);
    });
  }

  /** Flat ground rectangle at height y. */
  plane(cx: number, y: number, cz: number, w: number, d: number, uvScale = 0, rotY = 0) {
    this.at([cx, y, cz], rotY, () => {
      const su = uvScale ? w / uvScale : 1, sv = uvScale ? d / uvScale : 1;
      this.quad([-w / 2, 0, d / 2], [w / 2, 0, d / 2], [w / 2, 0, -d / 2], [-w / 2, 0, -d / 2], [0, 0, su, sv], [0, 1, 0]);
    });
  }

  build(): GeoData {
    return { pos: new Float32Array(this.pos), nrm: new Float32Array(this.nrm), uv: new Float32Array(this.uv), col: new Float32Array(this.col), idx: new Uint32Array(this.idx) };
  }
}

/** Ear-clipping triangulation for a simple polygon in the xz-plane. */
export function earcut(poly: [number, number][]): number[] {
  const n = poly.length;
  if (n < 3) return [];
  let area = 0;
  for (let i = 0; i < n; i++) { const a = poly[i], b = poly[(i + 1) % n]; area += a[0] * b[1] - b[0] * a[1]; }
  const idx = [...Array(n).keys()];
  if (area < 0) idx.reverse();
  const out: number[] = [];
  const isConvex = (a: [number, number], b: [number, number], c: [number, number]) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]) > 0;
  const inside = (p: [number, number], a: [number, number], b: [number, number], c: [number, number]) => {
    const d1 = (p[0] - b[0]) * (a[1] - b[1]) - (a[0] - b[0]) * (p[1] - b[1]);
    const d2 = (p[0] - c[0]) * (b[1] - c[1]) - (b[0] - c[0]) * (p[1] - c[1]);
    const d3 = (p[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (p[1] - a[1]);
    return !((d1 < 0 || d2 < 0 || d3 < 0) && (d1 > 0 || d2 > 0 || d3 > 0));
  };
  let guard = 0;
  while (idx.length > 3 && guard++ < 5000) {
    let clipped = false;
    for (let i = 0; i < idx.length; i++) {
      const ia = idx[(i + idx.length - 1) % idx.length], ib = idx[i], ic = idx[(i + 1) % idx.length];
      const a = poly[ia], b = poly[ib], c = poly[ic];
      if (!isConvex(a, b, c)) continue;
      let ok = true;
      for (const j of idx) { if (j === ia || j === ib || j === ic) continue; if (inside(poly[j], a, b, c)) { ok = false; break; } }
      if (!ok) continue;
      out.push(ia, ib, ic);
      idx.splice(i, 1);
      clipped = true;
      break;
    }
    if (!clipped) break;
  }
  if (idx.length === 3) out.push(idx[0], idx[1], idx[2]);
  return out;
}

export function circlePoly(r: number, seg: number, cx = 0, cz = 0, start = 0): [number, number][] {
  return Array.from({ length: seg }, (_, i) => { const a = start + (i / seg) * Math.PI * 2; return [cx + Math.cos(a) * r, cz + Math.sin(a) * r] as [number, number]; });
}
