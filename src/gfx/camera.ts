import { clamp, lerp, lookAt, mul, perspective, type V3 } from './math3d';
import type { CameraMats } from './renderer';

export interface CamPose { target: V3; distance: number; azimuth: number; elevation: number }

/**
 * Orbit camera with smooth fly-to. Pointer: drag to orbit, two fingers or wheel
 * to zoom; keyboard handled by the owner via nudge(). Reduced motion makes
 * every fly-to instant.
 */
export class OrbitRig {
  cur: CamPose;
  goal: CamPose;
  fov = 0.85;
  minDist = 25;
  maxDist = 1400;
  instant = false;
  private flyT = 1;
  private flyFrom: CamPose;
  private flyDur = 1.4;
  private pointers = new Map<number, { x: number; y: number }>();
  private pinch = 0;
  private dragMoved = 0;
  onTap?: (x: number, y: number) => void;
  onUserMove?: () => void;

  constructor(pose: CamPose) {
    this.cur = { ...pose, target: [...pose.target] as V3 };
    this.goal = { ...pose, target: [...pose.target] as V3 };
    this.flyFrom = { ...pose };
  }

  flyTo(p: Partial<CamPose>, seconds = 1.4) {
    this.flyFrom = { ...this.cur, target: [...this.cur.target] as V3 };
    this.goal = { ...this.goal, ...p, target: (p.target ? [...p.target] : [...this.goal.target]) as V3 };
    // take the short way round
    let da = this.goal.azimuth - this.flyFrom.azimuth;
    while (da > Math.PI) da -= Math.PI * 2;
    while (da < -Math.PI) da += Math.PI * 2;
    this.goal.azimuth = this.flyFrom.azimuth + da;
    this.flyDur = seconds;
    this.flyT = this.instant ? 1 : 0;
    if (this.instant) this.cur = { ...this.goal, target: [...this.goal.target] as V3 };
  }

  nudge(dAz: number, dEl: number, dZoom: number, pan?: [number, number]) {
    this.flyT = 1;
    this.goal.azimuth += dAz;
    this.goal.elevation = clamp(this.goal.elevation + dEl, 0.08, 1.45);
    this.goal.distance = clamp(this.goal.distance * Math.exp(dZoom), this.minDist, this.maxDist);
    if (pan) {
      const s = this.goal.distance * 0.0015;
      const ca = Math.cos(this.goal.azimuth), sa = Math.sin(this.goal.azimuth);
      this.goal.target = [this.goal.target[0] + (pan[0] * ca + pan[1] * sa) * s, this.goal.target[1], this.goal.target[2] + (-pan[0] * sa + pan[1] * ca) * s];
    }
    this.onUserMove?.();
  }

  update(dt: number) {
    if (this.flyT < 1) {
      this.flyT = Math.min(1, this.flyT + dt / this.flyDur);
      const e = this.flyT < 0.5 ? 4 * this.flyT ** 3 : 1 - Math.pow(-2 * this.flyT + 2, 3) / 2;
      const a = this.flyFrom, b = this.goal;
      // rise a little mid-flight for long hops
      const hop = Math.sin(e * Math.PI) * Math.min(0.35, Math.hypot(b.target[0] - a.target[0], b.target[2] - a.target[2]) / 2000);
      this.cur = {
        target: [lerp(a.target[0], b.target[0], e), lerp(a.target[1], b.target[1], e), lerp(a.target[2], b.target[2], e)],
        distance: lerp(a.distance, b.distance, e) * (1 + hop),
        azimuth: lerp(a.azimuth, b.azimuth, e),
        elevation: lerp(a.elevation, b.elevation, e) + hop * 0.5,
      };
    } else {
      const k = this.instant ? 1 : 1 - Math.exp(-dt * 8);
      this.cur.azimuth = lerp(this.cur.azimuth, this.goal.azimuth, k);
      this.cur.elevation = lerp(this.cur.elevation, this.goal.elevation, k);
      this.cur.distance = lerp(this.cur.distance, this.goal.distance, k);
      this.cur.target = [lerp(this.cur.target[0], this.goal.target[0], k), lerp(this.cur.target[1], this.goal.target[1], k), lerp(this.cur.target[2], this.goal.target[2], k)];
    }
  }

  position(): V3 {
    const { target, distance, azimuth, elevation } = this.cur;
    return [target[0] + Math.sin(azimuth) * Math.cos(elevation) * distance, target[1] + Math.sin(elevation) * distance, target[2] + Math.cos(azimuth) * Math.cos(elevation) * distance];
  }

  mats(aspect: number): CameraMats {
    const position = this.position();
    const view = lookAt(position, this.cur.target);
    const far = Math.max(4000, this.cur.distance * 8);
    const proj = perspective(this.fov, aspect, Math.max(0.5, this.cur.distance * 0.01), far);
    return { view, proj, viewProj: mul(proj, view), position };
  }

  attach(el: HTMLElement) {
    const down = (e: PointerEvent) => {
      el.setPointerCapture(e.pointerId);
      this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      this.dragMoved = 0;
      if (this.pointers.size === 2) this.pinch = this.pinchDist();
    };
    const move = (e: PointerEvent) => {
      const p = this.pointers.get(e.pointerId);
      if (!p) return;
      const dx = e.clientX - p.x, dy = e.clientY - p.y;
      this.dragMoved += Math.abs(dx) + Math.abs(dy);
      p.x = e.clientX;
      p.y = e.clientY;
      if (this.pointers.size === 1) {
        if (e.shiftKey || e.buttons === 2) this.nudge(0, 0, 0, [-dx, -dy]);
        else this.nudge(-dx * 0.005, dy * 0.004, 0);
      } else if (this.pointers.size === 2) {
        const d = this.pinchDist();
        if (this.pinch) this.nudge(0, 0, Math.log(this.pinch / d));
        this.pinch = d;
      }
    };
    const up = (e: PointerEvent) => {
      if (this.pointers.size === 1 && this.dragMoved < 6) {
        const r = el.getBoundingClientRect();
        this.onTap?.(e.clientX - r.left, e.clientY - r.top);
      }
      this.pointers.delete(e.pointerId);
      this.pinch = 0;
    };
    const wheel = (e: WheelEvent) => { e.preventDefault(); this.nudge(0, 0, e.deltaY * 0.0012); };
    el.addEventListener('pointerdown', down);
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
    el.addEventListener('wheel', wheel, { passive: false });
    el.addEventListener('contextmenu', (e) => e.preventDefault());
    return () => {
      el.removeEventListener('pointerdown', down);
      el.removeEventListener('pointermove', move);
      el.removeEventListener('pointerup', up);
      el.removeEventListener('pointercancel', up);
      el.removeEventListener('wheel', wheel);
    };
  }

  private pinchDist() {
    const [a, b] = [...this.pointers.values()];
    return Math.hypot(a.x - b.x, a.y - b.y) || 1;
  }
}
