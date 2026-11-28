// Vehicle physics for the rental sedan: a single-track (bicycle) model with tyre grip per surface,
// speed-sensitive steering, brakes, reverse, a sprung body (pitch, roll, heave) and contact handling
// against curbs, walls, barriers and other cars. No rendering here, so it runs (and is tested) anywhere.
import { HANDLING, SEDAN, SURFACE, type BarrierMat, type Handling, type Surface } from '../../content/drive';

const G = 9.81;

export interface Obstacle {
  /** Stable identity so resting contact isn't reported as a new impact every frame. */
  key: object;
  kind: 'box' | 'circle';
  x: number; z: number;
  hw?: number; hd?: number; rot?: number; r?: number;
  h: number; mat: BarrierMat;
}
export interface OtherCar { id: string; x: number; z: number; h: number; vx: number; vz: number }
export interface SimEnv {
  surfaceAt(x: number, z: number): Surface;
  obstacles(x: number, z: number): Obstacle[];
  /** Other participating cars that can be hit (only on the closed course). */
  others?: OtherCar[];
}
/** Pedal and wheel input. Keyboard sets 0/1 values; touch and gamepad can be analog. */
export interface DriveInput { gas: number; brake: number; steer: number; analog?: boolean }

export type Side = 'front' | 'rear' | 'left' | 'right';
export type SimEvent =
  | { type: 'curb'; wheel: number; up: boolean; strength: number; x: number; z: number }
  | { type: 'impact'; strength: number; speed: number; side: Side; mat: BarrierMat; x: number; z: number; other?: string }
  | { type: 'scrape'; state: 'start' | 'stop'; side: Side; mat: BarrierMat; x: number; z: number }
  | { type: 'brake-run'; speedKmh: number; distanceM: number; durationS: number; x0: number; z0: number; x1: number; z1: number };

interface Contact { frames: number; lastImpactAt: number; scraping: boolean; side: Side; mat: BarrierMat; x: number; z: number; seen: boolean }

export class VehicleSim {
  // pose and motion
  x = 0; z = 0; h = 0;
  vx = 0; vz = 0; yawRate = 0;
  steer = 0; // road-wheel angle, rad
  gear: 'D' | 'R' | 'N' = 'N';
  braking = 0; // 0..1 brake actually applied (drives the brake lights)
  surface: Surface = 'asphalt';
  // sprung body (visual): heave (m), pitch (+ nose down), roll (+ right side down)
  heave = 0; pitch = 0; roll = 0;
  private hv = 0; private pv = 0; private rv = 0;
  wheelSpin = 0;
  wheelGround = [0, 0, 0, 0];
  longAccel = 0; latAccel = 0;
  /** Contact with something solid this frame (used for the stuck hint). */
  touching = false;
  stuckFor = 0;
  /** Multiplies bounce and spin from contacts (admin "collision intensity"). */
  intensity = 1;
  hand: Handling = HANDLING.standard;
  private t = 0;
  private holdStill = 0;
  private contacts = new Map<object, Contact>();
  private otherKeys = new Map<string, object>();
  private run: { x0: number; z0: number; v0: number; dist: number; t0: number } | null = null;
  events: SimEvent[] = [];

  constructor(x = 0, z = 0, h = 0) { this.place(x, z, h); }

  place(x: number, z: number, h: number) {
    this.x = x; this.z = z; this.h = h;
    this.vx = 0; this.vz = 0; this.yawRate = 0; this.steer = 0;
    this.heave = this.pitch = this.roll = this.hv = this.pv = this.rv = 0;
    this.contacts.clear(); this.run = null; this.stuckFor = 0;
  }

  get speed() { return this.vx * Math.sin(this.h) + this.vz * Math.cos(this.h); }
  get kmh() { return Math.abs(this.speed) * 3.6; }
  get reversing() { return this.gear === 'R' && this.speed < 0.2; }

  /** Advances the car; splits long frames so contacts stay stable on slow devices. */
  step(dt: number, input: DriveInput, env: SimEnv) {
    this.events = [];
    const n = Math.max(1, Math.ceil(dt / (1 / 60)));
    for (let i = 0; i < n; i++) this.sub(dt / n, input, env);
    // A contact that ended this frame stops its scrape sound.
    for (const [k, c] of this.contacts) {
      if (c.seen) continue;
      if (c.scraping) this.events.push({ type: 'scrape', state: 'stop', side: c.side, mat: c.mat, x: c.x, z: c.z });
      this.contacts.delete(k);
    }
    for (const c of this.contacts.values()) c.seen = false;
  }

  private wheels(): [number, number][] {
    const s = Math.sin(this.h), c = Math.cos(this.h), hb = SEDAN.wheelBase / 2, ht = SEDAN.track / 2;
    // FL, FR, RL, RR (right = (cos h, -sin h))
    return [[hb, -ht], [hb, ht], [-hb, -ht], [-hb, ht]].map(([f, r]) => [this.x + s * f + c * r, this.z + c * f - s * r]);
  }

  private sub(dt: number, inp: DriveInput, env: SimEnv) {
    this.t += dt;
    const H = this.hand;
    const s = Math.sin(this.h), c = Math.cos(this.h);
    let vf = this.vx * s + this.vz * c; // forward
    let vl = this.vx * c - this.vz * s; // right
    // Surfaces under the four wheels: grip, rolling resistance and curb height.
    const ws = this.wheels();
    let grip = 0, roll = 0;
    const kinds = ws.map(([wx, wz]) => env.surfaceAt(wx, wz));
    for (const k of kinds) { grip += SURFACE[k].grip; roll += SURFACE[k].roll; }
    grip /= 4; roll /= 4;
    this.surface = env.surfaceAt(this.x, this.z);
    const mu = H.grip * grip;
    // Curbs: a wheel climbing (or dropping off) a curb thumps the body and costs a little speed.
    for (let i = 0; i < 4; i++) {
      const gh = SURFACE[kinds[i]].height, d = gh - this.wheelGround[i];
      if (Math.abs(d) > 0.06) {
        const strength = Math.min(1, Math.abs(vf) / 7 + 0.15) * (d > 0 ? 1 : 0.55);
        const front = i < 2 ? 1 : -1, side = i % 2 ? 1 : -1;
        this.hv += d * 9 * strength; this.pv -= front * d * 4 * strength; this.rv += side * d * 7 * strength;
        if (d > 0) vf *= 1 - 0.05 * Math.min(1, Math.abs(vf) / 4 + 0.3);
        this.events.push({ type: 'curb', wheel: i, up: d > 0, strength, x: ws[i][0], z: ws[i][1] });
      }
      this.wheelGround[i] = gh;
    }
    // Pedals: gas goes forward (or brakes while rolling back); brake slows, then reverses once stopped.
    let drive = 0, brake = 0;
    const gas = Math.max(0, Math.min(1, inp.gas)), back = Math.max(0, Math.min(1, inp.brake));
    if (gas > 0 && vf < -0.3) brake = Math.max(brake, gas);
    else if (gas > 0) { this.gear = 'D'; drive = H.accel * gas * Math.max(0, 1 - (vf / H.maxSpeed) ** 2); }
    // Holding the brake brings the car to a firm stop; keep holding (0.8 s) to engage reverse.
    if (back > 0 && gas === 0 && Math.abs(vf) <= 0.3 && this.gear !== 'R') this.holdStill += dt; else if (back === 0 || Math.abs(vf) > 0.3) this.holdStill = 0;
    if (back > 0 && vf > 0.3) brake = Math.max(brake, back);
    else if (back > 0 && gas === 0 && (this.gear === 'R' || this.holdStill >= 0.8)) { this.gear = 'R'; drive = -H.accel * 0.6 * back * Math.max(0, 1 - (vf / -H.maxReverse) ** 2); }
    else if (back > 0 && gas === 0) brake = Math.max(brake, back);
    if (gas === 0 && back === 0 && Math.abs(vf) < 0.2 && this.gear !== 'R') this.gear = Math.abs(vf) < 0.05 ? 'N' : this.gear;
    this.braking = brake;
    // Braking measurement: from the first brake input until the car stops.
    if (brake > 0 && vf > 2 && !this.run) this.run = { x0: this.x, z0: this.z, v0: vf, dist: 0, t0: this.t };
    if (this.run && gas > 0 && vf > 0.3) this.run = null;
    const decel = brake * Math.min(H.brake, mu * G * 1.02) + roll + (gas === 0 && back === 0 ? H.engineBrake : 0) + 0.0028 * vf * vf;
    const before = vf;
    vf += drive * dt;
    const dv = decel * dt;
    if (Math.abs(vf) <= dv && drive === 0) vf = 0; // a reliable stop: no creeping or rocking
    else vf -= Math.sign(vf) * Math.min(dv, Math.abs(vf));
    this.longAccel = (vf - before) / dt;
    if (this.run) {
      this.run.dist += Math.abs(vf) * dt;
      if (vf <= 0.02) {
        this.events.push({ type: 'brake-run', speedKmh: this.run.v0 * 3.6, distanceM: this.run.dist, durationS: this.t - this.run.t0, x0: this.run.x0, z0: this.run.z0, x1: this.x, z1: this.z });
        this.run = null;
      }
    }
    // Steering: less lock at speed, and the wheel moves at a fixed rate so keys feel smooth.
    const target = Math.max(-1, Math.min(1, inp.steer)) * H.steerMax / (1 + (vf / H.steerHalfAt) ** 2);
    const rate = (inp.analog ? 2 : 1) * H.steerRate * dt;
    this.steer += Math.max(-rate, Math.min(rate, target - this.steer));
    if (inp.steer === 0 && !inp.analog) this.steer *= Math.max(0, 1 - dt * 3 * Math.min(1, Math.abs(vf) / 3)); // self-centring
    // Yaw from the steering geometry, limited by grip (gentle understeer when pushed).
    let yawT = (vf * Math.tan(this.steer)) / SEDAN.wheelBase;
    const latNeed = Math.abs(vf * yawT), latMax = mu * G;
    if (latNeed > latMax) yawT *= latMax / latNeed;
    this.yawRate += (yawT - this.yawRate) * Math.min(1, dt * 9);
    this.latAccel = vf * this.yawRate;
    // Tyres scrub sideways speed (slides after a knock die away within a moment).
    const scrub = Math.min(Math.abs(vl), mu * G * dt * 1.4);
    vl -= Math.sign(vl) * scrub;
    vl *= Math.max(0, 1 - dt * 2);
    // Integrate.
    this.h += this.yawRate * dt;
    const s2 = Math.sin(this.h), c2 = Math.cos(this.h);
    this.vx = vf * s2 + vl * c2;
    this.vz = vf * c2 - vl * s2;
    this.x += this.vx * dt;
    this.z += this.vz * dt;
    this.touching = false;
    // Contacts: walls, barriers, parked cars, then other drivers' cars on the course.
    for (let pass = 0; pass < 2; pass++) {
      for (const o of env.obstacles(this.x, this.z)) {
        if (o.h < 0.3) continue;
        const ct = o.kind === 'circle' ? this.vsCircle(o) : this.vsBox(o.x, o.z, o.hw!, o.hd!, o.rot ?? 0);
        if (ct) this.resolve(o.key, ct.nx, ct.nz, ct.depth, o.mat, 0, 0, undefined, pass === 0);
      }
      for (const oc of env.others ?? []) {
        const ct = this.vsBox(oc.x, oc.z, SEDAN.halfW, SEDAN.halfL, oc.h);
        if (!ct) continue;
        let key = this.otherKeys.get(oc.id);
        if (!key) this.otherKeys.set(oc.id, (key = {}));
        this.resolve(key, ct.nx, ct.nz, ct.depth * 0.5, 'car', oc.vx, oc.vz, oc.id, pass === 0);
      }
    }
    if (this.touching && gas + back > 0 && Math.abs(this.speed) < 0.4) this.stuckFor += dt; else if (!this.touching || Math.abs(this.speed) > 1) this.stuckFor = 0;
    this.wheelSpin += (this.speed / SEDAN.wheelR) * dt;
    // Sprung body: settles after bumps, dips under braking, squats under power, leans out of turns.
    const k = H.spring, d = H.damping;
    const pitchT = -this.longAccel * 0.006, rollT = this.latAccel * 0.011;
    this.pv += (k * (pitchT - this.pitch) - d * this.pv) * dt; this.pitch += this.pv * dt;
    this.rv += (k * (rollT - this.roll) - d * this.rv) * dt; this.roll += this.rv * dt;
    const avgG = (this.wheelGround[0] + this.wheelGround[1] + this.wheelGround[2] + this.wheelGround[3]) / 4;
    this.hv += (k * (avgG - this.heave) - d * this.hv) * dt; this.heave += this.hv * dt;
    this.pitch = Math.max(-0.12, Math.min(0.12, this.pitch)); this.roll = Math.max(-0.1, Math.min(0.1, this.roll));
  }

  /** Separation from an obstacle box (SAT on the two rectangles). Normal points from the obstacle to the car. */
  private vsBox(bx: number, bz: number, bhw: number, bhd: number, brot: number) {
    const ax: [number, number][] = [[Math.cos(this.h), -Math.sin(this.h)], [Math.sin(this.h), Math.cos(this.h)], [Math.cos(brot), -Math.sin(brot)], [Math.sin(brot), Math.cos(brot)]];
    const dx = bx - this.x, dz = bz - this.z;
    let best = Infinity, nx = 0, nz = 0;
    for (const [axx, axz] of ax) {
      const d = dx * axx + dz * axz;
      const ra = SEDAN.halfW * Math.abs(ax[0][0] * axx + ax[0][1] * axz) + SEDAN.halfL * Math.abs(ax[1][0] * axx + ax[1][1] * axz);
      const rb = bhw * Math.abs(ax[2][0] * axx + ax[2][1] * axz) + bhd * Math.abs(ax[3][0] * axx + ax[3][1] * axz);
      const o = ra + rb - Math.abs(d);
      if (o <= 0) return null;
      if (o < best) { best = o; nx = -Math.sign(d || 1) * axx; nz = -Math.sign(d || 1) * axz; }
    }
    return { nx, nz, depth: best };
  }
  private vsCircle(o: Obstacle) {
    const s = Math.sin(this.h), c = Math.cos(this.h), dx = o.x - this.x, dz = o.z - this.z;
    const lr = dx * c - dz * s, lf = dx * s + dz * c;
    const cr = Math.max(-SEDAN.halfW, Math.min(SEDAN.halfW, lr)), cf = Math.max(-SEDAN.halfL, Math.min(SEDAN.halfL, lf));
    const px = this.x + cr * c + cf * s, pz = this.z - cr * s + cf * c;
    const ex = px - o.x, ez = pz - o.z, dist = Math.hypot(ex, ez), r = o.r!;
    if (dist >= r) return null;
    if (dist < 1e-4) return { nx: -s, nz: -c, depth: r };
    return { nx: ex / dist, nz: ez / dist, depth: r - dist };
  }

  private resolve(key: object, nx: number, nz: number, depth: number, mat: BarrierMat, ovx: number, ovz: number, other: string | undefined, report: boolean) {
    this.touching = true;
    this.x += nx * depth; this.z += nz * depth;
    // Contact point: the car's surface along the normal.
    const s = Math.sin(this.h), c = Math.cos(this.h);
    const reach = SEDAN.halfW * Math.abs(nx * c - nz * s) + SEDAN.halfL * Math.abs(nx * s + nz * c);
    const px = this.x - nx * reach, pz = this.z - nz * reach;
    const rx = px - this.x, rz = pz - this.z;
    const vcx = this.vx + this.yawRate * rz - ovx, vcz = this.vz - this.yawRate * rx - ovz;
    const vn = vcx * nx + vcz * nz;
    const I = (SEDAN.halfL ** 2 + SEDAN.halfW ** 2) / 3;
    const rxn = rz * nx - rx * nz;
    const twoBody = other !== undefined;
    const kN = (twoBody ? 2 : 1) + (rxn * rxn) / I;
    const e = (mat === 'metal' ? 0.12 : mat === 'car' ? 0.25 : 0.18) * this.intensity;
    if (vn < 0) {
      const j = (-(1 + e) * vn) / kN;
      this.vx += j * nx; this.vz += j * nz; this.yawRate += (rxn * j) / I * Math.min(1.2, this.intensity);
      // Friction along the surface: metal slides, concrete grabs a little more.
      const tx = -nz, tz = nx, vt = vcx * tx + vcz * tz;
      const mu = mat === 'metal' ? 0.18 : mat === 'car' ? 0.3 : 0.28;
      const jt = Math.max(-mu * j, Math.min(mu * j, -vt / (twoBody ? 2 : 1)));
      this.vx += jt * tx; this.vz += jt * tz;
    }
    if (!report) return;
    // Classify: a new contact with real approach speed is an impact; sliding along it is a scrape.
    const lr = -(nx * c - nz * s), lf = -(nx * s + nz * c);
    const side: Side = Math.abs(lf) > Math.abs(lr) ? (lf > 0 ? 'front' : 'rear') : (lr > 0 ? 'right' : 'left');
    let ct = this.contacts.get(key);
    const fresh = !ct;
    if (!ct) { ct = { frames: 0, lastImpactAt: -10, scraping: false, side, mat, x: px, z: pz, seen: true }; this.contacts.set(key, ct); }
    ct.seen = true; ct.frames++; ct.side = side; ct.x = px; ct.z = pz;
    const approach = Math.max(0, -vn);
    if ((fresh && approach > 0.9) || (approach > 2.5 && this.t - ct.lastImpactAt > 0.4)) {
      ct.lastImpactAt = this.t;
      this.events.push({ type: 'impact', strength: Math.min(1, approach / 9), speed: approach, side, mat, x: px, z: pz, other });
    }
    const tangential = Math.abs(vcx * -nz + vcz * nx);
    if (!ct.scraping && tangential > 1.2 && ct.frames > 1) { ct.scraping = true; this.events.push({ type: 'scrape', state: 'start', side, mat, x: px, z: pz }); }
    else if (ct.scraping && tangential < 0.5) { ct.scraping = false; this.events.push({ type: 'scrape', state: 'stop', side, mat, x: px, z: pz }); }
  }
}
