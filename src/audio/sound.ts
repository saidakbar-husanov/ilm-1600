// Game audio, synthesized with Web Audio (no sound files to download). Engines follow load and speed,
// tyres follow the surface, and curbs, scrapes, impacts and arena effects each have their own voice,
// positioned in 3D around the camera. Four volume groups: vehicles, arena, ambience and interface.
import type { BarrierMat } from '../content/drive';

export type Bus = 'vehicles' | 'arena' | 'ambience' | 'ui';
export type Volumes = Record<Bus, number>;
type AC = AudioContext;

export interface EngineState { x: number; z: number; speed: number; throttle: number; maxSpeed: number; rough: number; reverse: boolean }

class EngineVoice {
  private osc1: OscillatorNode; private osc2: OscillatorNode; private filt: BiquadFilterNode; private gain: GainNode;
  private road: AudioBufferSourceNode; private roadF: BiquadFilterNode; private roadG: GainNode; private pan: PannerNode;
  constructor(private s: Sound, ctx: AC, out: AudioNode) {
    this.pan = s.panner(ctx, 8);
    this.osc1 = ctx.createOscillator(); this.osc1.type = 'sawtooth';
    this.osc2 = ctx.createOscillator(); this.osc2.type = 'square';
    this.filt = ctx.createBiquadFilter(); this.filt.type = 'lowpass'; this.filt.Q.value = 1.2;
    this.gain = ctx.createGain(); this.gain.gain.value = 0;
    this.osc1.connect(this.filt); this.osc2.connect(this.filt); this.filt.connect(this.gain); this.gain.connect(this.pan);
    this.road = ctx.createBufferSource(); this.road.buffer = s.noise(ctx); this.road.loop = true;
    this.roadF = ctx.createBiquadFilter(); this.roadF.type = 'bandpass'; this.roadF.Q.value = 0.7;
    this.roadG = ctx.createGain(); this.roadG.gain.value = 0;
    this.road.connect(this.roadF); this.roadF.connect(this.roadG); this.roadG.connect(this.pan);
    this.pan.connect(out);
    this.osc1.start(); this.osc2.start(); this.road.start();
  }
  update(e: EngineState, ctx: AC) {
    const t = ctx.currentTime, v = Math.abs(e.speed);
    // Three virtual gears: revs climb, drop at each shift, and rise with load.
    const span = e.maxSpeed / 3, inGear = (v % span) / span, gear = Math.min(2, Math.floor(v / span));
    const rpm = e.reverse ? 900 + v * 260 : 850 + inGear * 3200 * (1 - gear * 0.12) + gear * 600 + e.throttle * 400;
    const f = rpm / 22;
    this.osc1.frequency.setTargetAtTime(f, t, 0.05);
    this.osc2.frequency.setTargetAtTime(f / 2, t, 0.05);
    this.filt.frequency.setTargetAtTime(300 + e.throttle * 1500 + v * 30, t, 0.08);
    this.gain.gain.setTargetAtTime(0.035 + e.throttle * 0.09 + Math.min(0.05, v * 0.003), t, 0.06);
    this.roadF.frequency.setTargetAtTime(220 + e.rough * 900 + v * 18, t, 0.1);
    this.roadG.gain.setTargetAtTime(Math.min(0.32, v * 0.012) * (0.35 + e.rough), t, 0.1);
    this.s.place(this.pan, e.x, 0.6, e.z);
  }
  stop(ctx: AC) {
    const t = ctx.currentTime;
    this.gain.gain.setTargetAtTime(0, t, 0.05); this.roadG.gain.setTargetAtTime(0, t, 0.05);
    for (const n of [this.osc1, this.osc2, this.road]) try { n.stop(t + 0.3); } catch { /* already stopped */ }
  }
}

class ScrapeVoice {
  private src: AudioBufferSourceNode; private f: BiquadFilterNode; private g: GainNode; private pan: PannerNode; private ring?: OscillatorNode;
  constructor(private s: Sound, ctx: AC, out: AudioNode, mat: BarrierMat, x: number, z: number) {
    this.pan = s.panner(ctx, 6);
    this.src = ctx.createBufferSource(); this.src.buffer = s.noise(ctx); this.src.loop = true;
    this.f = ctx.createBiquadFilter(); this.f.type = 'bandpass';
    this.f.frequency.value = mat === 'metal' || mat === 'car' ? 3200 : 1100; this.f.Q.value = mat === 'metal' ? 5 : 1.4;
    this.g = ctx.createGain(); this.g.gain.value = 0;
    this.src.connect(this.f); this.f.connect(this.g); this.g.connect(this.pan); this.pan.connect(out);
    if (mat === 'metal' || mat === 'car') { this.ring = ctx.createOscillator(); this.ring.type = 'triangle'; this.ring.frequency.value = 1800; const rg = ctx.createGain(); rg.gain.value = 0.05; this.ring.connect(rg); rg.connect(this.g); this.ring.start(); }
    this.src.start();
    this.g.gain.setTargetAtTime(0.32, ctx.currentTime, 0.02);
    s.place(this.pan, x, 0.4, z);
  }
  update(ctx: AC, x: number, z: number, speed: number) { this.g.gain.setTargetAtTime(Math.min(0.42, 0.12 + speed * 0.03), ctx.currentTime, 0.03); this.s.place(this.pan, x, 0.4, z); }
  stop(ctx: AC) { const t = ctx.currentTime; this.g.gain.setTargetAtTime(0, t, 0.025); try { this.src.stop(t + 0.15); this.ring?.stop(t + 0.15); } catch { /* stopped */ } }
}

export class Sound {
  private ctx: AC | null = null;
  private master: GainNode | null = null;
  private buses = new Map<Bus, GainNode>();
  private noiseBuf: AudioBuffer | null = null;
  private vol: Volumes = { vehicles: 0.8, arena: 0.8, ambience: 0.5, ui: 0.7 };
  private engines = new Map<string, EngineVoice>();
  private scrapes = new Map<string, ScrapeVoice>();
  private amb: { src: AudioBufferSourceNode; g: GainNode } | null = null;
  private hornAt = 0;
  /** Recent sound events (for the automated checks and the developer panel). */
  log: { t: number; type: string; detail: string }[] = [];

  /** Browsers only allow sound after a tap or key press. */
  unlock() {
    if (typeof window === 'undefined') return;
    try {
      if (!this.ctx) {
        const C = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        if (!C) return;
        this.ctx = new C();
        this.master = this.ctx.createGain(); this.master.gain.value = 0.9; this.master.connect(this.ctx.destination);
        for (const b of ['vehicles', 'arena', 'ambience', 'ui'] as Bus[]) { const g = this.ctx.createGain(); g.gain.value = this.vol[b]; g.connect(this.master); this.buses.set(b, g); }
      }
      if (this.ctx.state === 'suspended') void this.ctx.resume();
    } catch { this.ctx = null; }
  }
  get ready() { return !!this.ctx && this.ctx.state === 'running'; }
  setVolumes(v: Partial<Volumes>) {
    this.vol = { ...this.vol, ...v };
    if (this.ctx) for (const [b, g] of this.buses) g.gain.setTargetAtTime(this.vol[b], this.ctx.currentTime, 0.05);
  }
  private rec(type: string, detail = '') { this.log.push({ t: Date.now(), type, detail }); if (this.log.length > 300) this.log.splice(0, 100); }

  noise(ctx: AC) {
    if (this.noiseBuf) return this.noiseBuf;
    const b = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate), d = b.getChannelData(0);
    let last = 0;
    for (let i = 0; i < d.length; i++) { const w = Math.random() * 2 - 1; last = last * 0.6 + w * 0.4; d[i] = last; }
    return (this.noiseBuf = b);
  }
  panner(ctx: AC, ref: number) {
    const p = ctx.createPanner();
    p.panningModel = 'equalpower'; p.distanceModel = 'inverse'; p.refDistance = ref; p.rolloffFactor = 1.1; p.maxDistance = 200;
    return p;
  }
  place(p: PannerNode, x: number, y: number, z: number) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    if (p.positionX) { p.positionX.setTargetAtTime(x, t, 0.02); p.positionY.setTargetAtTime(y, t, 0.02); p.positionZ.setTargetAtTime(z, t, 0.02); } else p.setPosition(x, y, z);
  }
  /** Ears at the camera, facing where it looks. */
  listener(px: number, py: number, pz: number, fx: number, fz: number) {
    const ctx = this.ctx; if (!ctx) return;
    const l = ctx.listener, t = ctx.currentTime;
    if (l.positionX) {
      l.positionX.setTargetAtTime(px, t, 0.02); l.positionY.setTargetAtTime(py, t, 0.02); l.positionZ.setTargetAtTime(pz, t, 0.02);
      l.forwardX.setTargetAtTime(fx, t, 0.02); l.forwardY.setTargetAtTime(0, t, 0.02); l.forwardZ.setTargetAtTime(fz, t, 0.02);
      l.upX.value = 0; l.upY.value = 1; l.upZ.value = 0;
    } else { l.setPosition(px, py, pz); l.setOrientation(fx, 0, fz, 0, 1, 0); }
  }
  private out(b: Bus) { return this.buses.get(b)!; }

  // ---------------------------------------------------------------- vehicles
  engine(id: string, e: EngineState | null) {
    const ctx = this.ctx; if (!ctx) return;
    let v = this.engines.get(id);
    if (!e) { if (v) { v.stop(ctx); this.engines.delete(id); } return; }
    if (!v) { v = new EngineVoice(this, ctx, this.out('vehicles')); this.engines.set(id, v); this.rec('engine', id); }
    v.update(e, ctx);
  }
  stopAllEngines() { for (const id of [...this.engines.keys()]) this.engine(id, null); for (const id of [...this.scrapes.keys()]) this.scrape(id, null); }

  /** A wheel going up or down a curb: a short, low tyre thump. */
  curb(x: number, z: number, strength: number) {
    this.rec('curb', strength.toFixed(2));
    const ctx = this.ctx; if (!ctx) return;
    const t = ctx.currentTime, pan = this.panner(ctx, 6); this.place(pan, x, 0.2, z); pan.connect(this.out('vehicles'));
    const o = ctx.createOscillator(); o.type = 'sine'; o.frequency.setValueAtTime(95, t); o.frequency.exponentialRampToValueAtTime(42, t + 0.12);
    const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.55 * strength + 0.1, t + 0.008); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.16);
    o.connect(g); g.connect(pan); o.start(t); o.stop(t + 0.2);
    this.burst(ctx, pan, 'lowpass', 400, 0.06, 0.25 * strength);
  }
  /** A collision: a body thud plus the material (concrete thump, metal clang, car crunch). */
  impact(x: number, z: number, strength: number, mat: BarrierMat) {
    this.rec('impact', `${mat}:${strength.toFixed(2)}`);
    const ctx = this.ctx; if (!ctx) return;
    const t = ctx.currentTime, pan = this.panner(ctx, 8); this.place(pan, x, 0.5, z); pan.connect(this.out('vehicles'));
    const o = ctx.createOscillator(); o.type = 'sine'; o.frequency.setValueAtTime(70, t); o.frequency.exponentialRampToValueAtTime(35, t + 0.25);
    const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.4 + strength * 0.6, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.35);
    o.connect(g); g.connect(pan); o.start(t); o.stop(t + 0.4);
    this.burst(ctx, pan, mat === 'metal' || mat === 'car' ? 'bandpass' : 'lowpass', mat === 'metal' ? 2400 : mat === 'car' ? 1500 : 700, 0.25 + strength * 0.2, 0.3 + strength * 0.5);
    if (mat === 'metal' || mat === 'car') this.tone(ctx, pan, mat === 'metal' ? 640 : 420, 0.5, 0.12 * (0.5 + strength), 'triangle');
  }
  /** Scraping along a barrier: starts with contact, follows the contact side, stops when contact ends. */
  scrape(id: string, s: { x: number; z: number; speed: number; mat: BarrierMat } | null) {
    const ctx = this.ctx;
    const v = this.scrapes.get(id);
    if (!s) { if (v && ctx) v.stop(ctx); if (v || !ctx) { this.scrapes.delete(id); if (v) this.rec('scrape-stop', id); } return; }
    if (!ctx) { if (!this.scrapes.has(id)) this.rec('scrape-start', `${id}:${s.mat}`); return; }
    if (!v) { this.scrapes.set(id, new ScrapeVoice(this, ctx, this.out('vehicles'), s.mat, s.x, s.z)); this.rec('scrape-start', `${id}:${s.mat}`); }
    else v.update(ctx, s.x, s.z, s.speed);
  }
  horn(x: number, z: number) {
    const ctx = this.ctx; if (!ctx) return;
    const pan = this.panner(ctx, 30); this.place(pan, x, 1, z); pan.connect(this.out('ambience'));
    this.tone(ctx, pan, 392, 0.35, 0.08, 'square'); this.tone(ctx, pan, 494, 0.35, 0.06, 'square');
  }

  // ---------------------------------------------------------------- arena
  fire(x: number, z: number, mine: boolean) {
    this.rec('fire', mine ? 'mine' : 'other');
    const ctx = this.ctx; if (!ctx) return;
    const t = ctx.currentTime, pan = this.panner(ctx, mine ? 20 : 8); this.place(pan, x, 1.3, z); pan.connect(this.out('arena'));
    const o = ctx.createOscillator(); o.type = 'square'; o.frequency.setValueAtTime(1400, t); o.frequency.exponentialRampToValueAtTime(260, t + 0.13);
    const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.18, t + 0.005); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.15);
    const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 2600;
    o.connect(f); f.connect(g); g.connect(pan); o.start(t); o.stop(t + 0.18);
  }
  /** Shot stopped by cover: concrete = dull thud, metal = bright ping, shield = sweeping whoomp. */
  surfaceHit(x: number, z: number, mat: 'concrete' | 'metal' | 'shield') {
    this.rec('hit-' + mat);
    const ctx = this.ctx; if (!ctx) return;
    const pan = this.panner(ctx, 8); this.place(pan, x, 1.2, z); pan.connect(this.out('arena'));
    if (mat === 'concrete') this.burst(ctx, pan, 'lowpass', 520, 0.18, 0.5);
    else if (mat === 'metal') { this.tone(ctx, pan, 1760, 0.3, 0.14, 'sine'); this.tone(ctx, pan, 2630, 0.18, 0.06, 'sine'); this.burst(ctx, pan, 'highpass', 3000, 0.05, 0.2); }
    else { const t = ctx.currentTime, o = ctx.createOscillator(); o.type = 'sine'; o.frequency.setValueAtTime(320, t); o.frequency.exponentialRampToValueAtTime(980, t + 0.25); const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.16, t + 0.03); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.32); o.connect(g); g.connect(pan); o.start(t); o.stop(t + 0.35); }
  }
  /** Training target: a two-note bell. */
  targetHit(x: number, z: number) {
    this.rec('hit-target');
    const ctx = this.ctx; if (!ctx) return;
    const pan = this.panner(ctx, 10); this.place(pan, x, 1.3, z); pan.connect(this.out('arena'));
    this.tone(ctx, pan, 880, 0.45, 0.14, 'sine'); this.tone(ctx, pan, 1320, 0.45, 0.09, 'sine', 0.06);
  }
  /** A tag the server confirmed: a rising three-note chime (yours) or a falling one (you were tagged). */
  tag(mine: boolean) {
    this.rec(mine ? 'tag-confirmed' : 'tagged');
    const ctx = this.ctx; if (!ctx) return;
    const notes = mine ? [660, 880, 1175] : [784, 587, 440];
    notes.forEach((f, i) => this.tone(ctx, this.out('arena'), f, 0.18, 0.12, 'triangle', i * 0.07));
  }

  // ---------------------------------------------------------------- ambience and interface
  ambience(kind: 'city' | 'arena' | null) {
    const ctx = this.ctx; if (!ctx) return;
    if (this.amb) { const a = this.amb; a.g.gain.setTargetAtTime(0, ctx.currentTime, 0.2); try { a.src.stop(ctx.currentTime + 1); } catch { /* stopped */ } this.amb = null; }
    if (!kind) return;
    const src = ctx.createBufferSource(); src.buffer = this.noise(ctx); src.loop = true;
    const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = kind === 'city' ? 380 : 900;
    const g = ctx.createGain(); g.gain.value = 0; g.gain.setTargetAtTime(kind === 'city' ? 0.14 : 0.05, ctx.currentTime, 0.6);
    src.connect(f); f.connect(g); g.connect(this.out('ambience')); src.start();
    this.amb = { src, g };
  }
  /** Occasional distant traffic in the city. */
  tickAmbience(px: number, pz: number) {
    if (!this.ctx || !this.amb || Date.now() < this.hornAt) return;
    this.hornAt = Date.now() + 9000 + Math.random() * 14000;
    const a = Math.random() * Math.PI * 2;
    this.horn(px + Math.cos(a) * 70, pz + Math.sin(a) * 70);
  }
  /** The pedestrian-crossing tick at the metro. */
  crossingTick(x: number, z: number) {
    const ctx = this.ctx; if (!ctx) return;
    const pan = this.panner(ctx, 5); this.place(pan, x, 1.5, z); pan.connect(this.out('ambience'));
    this.tone(ctx, pan, 1250, 0.04, 0.06, 'square');
  }
  ui(kind: 'click' | 'confirm' | 'error' | 'warn') {
    this.rec('ui-' + kind);
    const ctx = this.ctx; if (!ctx) return;
    const out = this.out('ui');
    if (kind === 'click') this.tone(ctx, out, 1500, 0.035, 0.08, 'square');
    else if (kind === 'confirm') { this.tone(ctx, out, 740, 0.1, 0.1, 'triangle'); this.tone(ctx, out, 990, 0.14, 0.1, 'triangle', 0.08); }
    else if (kind === 'warn') { this.tone(ctx, out, 520, 0.18, 0.12, 'square'); this.tone(ctx, out, 520, 0.18, 0.12, 'square', 0.25); }
    else this.tone(ctx, out, 220, 0.25, 0.12, 'sawtooth');
  }

  private tone(ctx: AC, out: AudioNode, f: number, dur: number, peak: number, type: OscillatorType, delay = 0) {
    const t = ctx.currentTime + delay, o = ctx.createOscillator(); o.type = type; o.frequency.value = f;
    const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(peak, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(out); o.start(t); o.stop(t + dur + 0.05);
  }
  private burst(ctx: AC, out: AudioNode, type: BiquadFilterType, f: number, dur: number, peak: number) {
    const t = ctx.currentTime, src = ctx.createBufferSource(); src.buffer = this.noise(ctx);
    const fl = ctx.createBiquadFilter(); fl.type = type; fl.frequency.value = f; fl.Q.value = type === 'bandpass' ? 2.5 : 0.8;
    const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(Math.max(0.001, peak), t + 0.005); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(fl); fl.connect(g); g.connect(out); src.start(t, Math.random()); src.stop(t + dur + 0.05);
  }
}

export const sound = new Sound();
// Read by automated tests: which sounds played (curb, scrape, impact, hits…).
if (typeof window !== 'undefined') (window as unknown as { __ilmSound?: Sound }).__ilmSound = sound;
