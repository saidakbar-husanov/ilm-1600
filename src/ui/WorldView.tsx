import { useEffect, useRef, useState } from 'react';
import { CITY_BY_ID } from '../content/cities';
import type { MentorLook } from '../content/mentors';
import type { CityId } from '../engine/types';
import { CITY_LOADERS } from '../gfx/cities';
import type { Quality } from '../gfx/kit';
import { Renderer } from '../gfx/renderer';
import { World, type CarNetPose, type DriveEvent, type DriveHud, type Interactable, type PoliceEvent, type WorldNpc } from '../gfx/world';
import type { Damage } from '../gfx/vehicle/model';
import type { HandlingPreset } from '../content/drive';
import { sound } from '../audio/sound';
import { buildArena } from '../gfx/cities/arena';
import type { DeviceMode } from './device';

export interface WorldHandle {
  distanceTo(landmark: string): number;
  teleport(landmark: string): void;
  nearestLandmark(): string;
  position(): { x: number; z: number; heading: number };
  /** Puts the student next to a point (meeting a groupmate). */
  teleportXY(x: number, z: number): void;
  /** Leaves a car (at a safe spot near a landmark when the car is gone). */
  leaveCar(safe?: boolean): void;
  world(): World | null;
}
export interface CarInfo { id: string; color: string; label: string; pose: CarNetPose | null; mine: 'driver' | 'passenger' | null; canEnter: boolean; damage?: Damage }

interface Props {
  city: CityId;
  completed: boolean;
  quality: Quality;
  device: DeviceMode;
  reduced: boolean;
  paused: boolean;
  /** A panel (mission, landmark, sheet) is open: hide the interact prompt and on-screen controls. */
  overlay?: boolean;
  playerLook: MentorLook;
  npcs: WorldNpc[];
  spawn?: { x: number; z: number; heading: number };
  spawnLandmark: string;
  objective: string | null;
  headline?: string;
  onReady: (h: WorldHandle) => void;
  onNear: (i: Interactable | null) => void;
  onInteract: (i: Interactable) => void;
  onArrive: (landmark: string) => void;
  onPosition: (landmark: string, pos: { x: number; z: number; heading: number }) => void;
  onFail: () => void;
  /** Groupmates to draw (read every frame). */
  remotes?: () => RemoteAvatar[];
  /** The student's own position, every frame (the multiplayer client throttles what it sends). */
  onMove?: (x: number, z: number, heading: number, speed: number) => void;
  /** Rented cars in the group (read every frame) and the pose of the car this student drives. */
  cars?: () => CarInfo[];
  onCarPose?: (id: string, pose: CarNetPose & { s: number }) => void;
  /** Driving settings (admin presets and the student's camera preference). */
  drive?: { handling: HandlingPreset; intensity: number; courseContact: boolean; reducedCamera: boolean };
  onDriveEvent?: (e: DriveEvent) => void;
  /** Buttons on the driving dashboard. */
  onExitCar?: () => void;
  onRecover?: () => void;
  /** Frame-rate readout (Settings → Show frame rate). */
  showFps?: boolean;
  police?: boolean;
  onPolice?: (e: PoliceEvent) => void;
  /** The blaster arena instead of the city. */
  arena?: boolean;
  /** Extra per-frame work (arena projectiles). */
  onFrame?: (w: World, dt: number, now: number) => void;
}
export interface RemoteAvatar { id: string; name: string; look: MentorLook; key: string; pos: { x: number; z: number; h: number; s: number } | null; hidden?: boolean }

/** The open world: a playable 3D city with the student's character. */
export function WorldView(p: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const mapRef = useRef<HTMLCanvasElement>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const labelRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const worldRef = useRef<World | null>(null);
  const live = useRef(p);
  live.current = p;
  const [loading, setLoading] = useState(true);
  const [near, setNear] = useState<Interactable | null>(null);
  const [objDist, setObjDist] = useState<number | null>(null);
  const [mates, setMates] = useState<{ id: string; name: string }[]>([]);
  const plateRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const city = CITY_BY_ID.get(p.city)!;
  const touch = p.device !== 'laptop';
  // A rebuild gets a fresh <canvas>: the old renderer releases its WebGL context on dispose.
  const buildKey = `${p.arena ? 'arena' : p.city}|${p.quality}|${p.completed}|${p.device}|${!!p.police}|${JSON.stringify(p.playerLook)}`;
  const [carTags, setCarTags] = useState<{ id: string; label: string }[]>([]);
  const [dash, setDash] = useState<(DriveHud & { passenger?: boolean }) | null>(null);
  const [fps, setFps] = useState<number | null>(null);
  // Admin presets can change while playing.
  useEffect(() => { const w = worldRef.current; if (w && p.drive) w.setHandling(p.drive.handling, p.drive.intensity); }, [p.drive?.handling, p.drive?.intensity]);
  const carRefs = useRef<Record<string, HTMLDivElement | null>>({});

  useEffect(() => {
    const canvas = canvasRef.current!;
    let r: Renderer;
    try {
      r = new Renderer(canvas, { shadows: true, maxPixelRatio: p.quality === 'high' ? 1.75 : 1.25, shadowSize: p.quality === 'high' ? 2048 : 1024, texSize: p.quality === 'high' ? 512 : 256 });
    } catch (e) {
      console.warn('3D unavailable, using the lite map:', e);
      p.onFail();
      return;
    }
    let disposed = false;
    const lost = () => { if (!disposed) live.current.onFail(); };
    canvas.addEventListener('webglcontextlost', lost);
    let raf = 0;
    (p.arena ? Promise.resolve(buildArena) : CITY_LOADERS[p.city]()).then((build) => {
      if (disposed) return;
      const scene = build({ r, quality: p.quality, completed: p.completed, headline: p.headline });
      const counts = p.arena ? { crowd: 0, cars: 0 } : p.device === 'laptop' ? { crowd: 24, cars: 14 } : p.device === 'tablet' ? { crowd: 12, cars: 8 } : { crowd: 6, cars: 4 };
      const dv = live.current.drive;
      const w = new World(r, scene, { quality: p.quality, ...counts, reduced: p.reduced, playerLook: p.playerLook, npcs: p.arena ? [] : p.npcs, spawn: p.arena ? undefined : p.spawn, spawnLandmark: p.arena ? 'arena-exit' : p.spawnLandmark, police: !p.arena && !!p.police, handling: dv?.handling, intensity: dv?.intensity, courseContact: dv?.courseContact, reducedCamera: dv?.reducedCamera });
      w.onPolice = (e) => live.current.onPolice?.(e);
      w.onDrive = (e) => live.current.onDriveEvent?.(e);
      sound.ambience(p.arena ? 'arena' : 'city');
      worldRef.current = w;
      // Read by automated tests (the same way the live client is exposed as __ilmMp).
      (globalThis as { __ilmWorld?: World }).__ilmWorld = w;
      live.current.onReady({
        distanceTo: (id) => w.distanceTo(id),
        teleport: (id) => w.teleportToLandmark(id),
        position: () => ({ x: Math.round(w.player.x * 10) / 10, z: Math.round(w.player.z * 10) / 10, heading: Math.round(w.player.heading * 100) / 100 }),
        teleportXY: (x, z) => w.teleportTo(x + 1.8, z + 1.2, Math.atan2(-1.8, -1.2)),
        leaveCar: (safe) => {
          if (!safe) { w.leaveCar(); return; }
          const m = w.markers.slice().sort((a, b) => Math.hypot(a.pos[0] - w.player.x, a.pos[2] - w.player.z) - Math.hypot(b.pos[0] - w.player.x, b.pos[2] - w.player.z))[0];
          w.leaveCar(m ? { x: m.pos[0] + 1.7, z: m.pos[2] + 1.7 } : undefined);
        },
        world: () => w,
        nearestLandmark: () => w.markers.slice().sort((a, b) => Math.hypot(a.pos[0] - w.player.x, a.pos[2] - w.player.z) - Math.hypot(b.pos[0] - w.player.x, b.pos[2] - w.player.z))[0]?.id ?? city.hub,
      });
      setLoading(false);
      setNear(null); live.current.onNear(null);
      let last = performance.now(), lastPosT = 0, lastNear = '', lastSave = { x: w.player.x, z: w.player.z, t: 0 }, arrivedAt = '', mateSig = '', carSig = '', lastHud = 0, frames = 0, fpsT0 = performance.now();
      const perf = { fps: 0, frameMs: 0, samples: [] as number[], quality: p.quality, scene: p.arena ? 'arena' : p.city };
      (globalThis as { __ilmPerf?: typeof perf }).__ilmPerf = perf;
      const loop = (now: number) => {
        raf = requestAnimationFrame(loop);
        const L = live.current;
        // Up to 0.1 s per frame: slow devices still play in real time (the car physics sub-steps at 60 Hz).
        const dt = Math.min(0.1, (now - last) / 1000);
        last = now;
        if (L.paused || document.hidden) return;
        w.frozen = false;
        w.objective = L.objective;
        w.update(dt);
        scene.update(now / 1000, dt);
        r.resize();
        r.render(scene.statics, scene.root, scene.env, w.mats(r.width / r.height), now / 1000);
        L.onMove?.(w.player.x, w.player.z, w.player.heading, w.player.speed);
        // Rented cars: draw them, seat this student, and report the pose of the car they drive.
        const carList = L.cars?.() ?? [];
        const carIds = new Set(carList.map((c) => c.id));
        for (const id of [...w.carObjs.keys()]) if (!carIds.has(id)) w.removeCar(id);
        for (const c of carList) {
          w.syncCar(c.id, c.color, c.pose, c.damage);
          if (c.mine === 'driver' && w.drive?.id !== c.id) w.startDriving(c.id);
          else if (c.mine === 'passenger' && w.ride !== c.id) { w.drive = null; w.ride = c.id; }
          else if (!c.mine && (w.drive?.id === c.id || w.ride === c.id)) w.leaveCar();
        }
        if (w.drive) { const cp = w.carPose(w.drive.id); if (cp) L.onCarPose?.(w.drive.id, cp); }
        pollPad(w);
        if (now - lastHud > 100) {
          lastHud = now;
          const hud = w.driveHud();
          const rideCar = w.ride ? carList.find((c) => c.id === w.ride) : undefined;
          setDash(hud ?? (rideCar ? { kmh: Math.abs(w.carPose(rideCar.id)?.s ?? 0) * 3.6, gear: (w.carPose(rideCar.id)?.f ?? 0) & 2 ? 'R' : 'D', reversing: !!((w.carPose(rideCar.id)?.f ?? 0) & 2), braking: !!((w.carPose(rideCar.id)?.f ?? 0) & 1), head: !!((w.carPose(rideCar.id)?.f ?? 0) & 4), cam: 'chase', stuck: false, surface: '', inCourse: false, signal: null, passenger: true } : null));
        }
        frames++;
        if (now - fpsT0 >= 1000) {
          const fps = (frames * 1000) / (now - fpsT0);
          perf.samples.push(Math.round(fps * 10) / 10); if (perf.samples.length > 120) perf.samples.shift();
          perf.fps = fps; perf.frameMs = 1000 / Math.max(1, fps);
          frames = 0; fpsT0 = now;
          if (L.showFps) setFps(Math.round(fps));
        }
        const csig = carList.map((c) => `${c.id}:${c.label}`).join('|');
        if (csig !== carSig) { carSig = csig; setCarTags(carList.map((c) => ({ id: c.id, label: c.label }))); }
        for (const c of carList) {
          const el = carRefs.current[c.id];
          const cp = w.carPose(c.id);
          if (!el || !cp) continue;
          const sp = r.toScreen([cp.x, 2.6, cp.z]);
          const d = Math.hypot(cp.x - w.player.x, cp.z - w.player.z);
          el.style.transform = `translate(${Math.round(sp.x)}px, ${Math.round(sp.y)}px) translate(-50%, -100%) scale(${Math.max(0.6, Math.min(1.1, 16 / Math.max(6, d))).toFixed(2)})`;
          el.style.opacity = sp.visible && d < 140 ? '1' : '0';
        }
        L.onFrame?.(w, dt, now);
        // Groupmates: add, move and dress them; name tags scale with distance.
        const list = L.remotes?.() ?? [];
        const ids = new Set(list.map((x) => x.id));
        for (const id of [...w.remotes.keys()]) if (!ids.has(id)) w.removeRemote(id);
        for (const x of list) w.syncRemote(x.id, x.look, x.key, x.pos, !!x.hidden);
        const sig = list.filter((x) => w.remotes.has(x.id)).map((x) => `${x.id}:${x.name}`).join('|');
        if (sig !== mateSig) { mateSig = sig; setMates(list.filter((x) => w.remotes.has(x.id)).map((x) => ({ id: x.id, name: x.name }))); }
        for (const x of list) {
          const el = plateRefs.current[x.id];
          const p3 = w.remoteTagPos(x.id);
          if (!el) continue;
          if (!p3) { el.style.opacity = '0'; continue; }
          const sp = r.toScreen(p3);
          const d = Math.hypot(p3[0] - w.player.x, p3[2] - w.player.z);
          const scale = Math.max(0.55, Math.min(1.15, 14 / Math.max(6, d)));
          el.style.transform = `translate(${Math.round(sp.x)}px, ${Math.round(sp.y)}px) translate(-50%, -100%) scale(${scale.toFixed(2)})`;
          el.style.opacity = sp.visible && d < 120 ? String(Math.max(0.45, 1 - d / 140)) : '0';
        }
        // Floating name tags over characters and landmarks
        for (const m of w.markers) {
          const el = labelRefs.current[m.id];
          if (!el) continue;
          const sp = r.toScreen([m.pos[0], 4.2, m.pos[2]]);
          const d = Math.hypot(m.pos[0] - w.player.x, m.pos[2] - w.player.z);
          const show = sp.visible && d < 160;
          el.style.transform = `translate(${Math.round(sp.x)}px, ${Math.round(sp.y)}px) translate(-50%, -100%)`;
          el.style.opacity = show ? String(Math.max(0.35, 1 - d / 160)) : '0';
        }
        const n = w.nearest();
        const key = n ? `${n.kind}:${n.id}` : '';
        if (key !== lastNear) { lastNear = key; setNear(n); L.onNear(n); }
        if (L.objective) {
          const d = w.distanceTo(L.objective);
          setObjDist((old) => (old === null || Math.abs(old - d) > 2 ? d : old));
          if (d < 6 && arrivedAt !== L.objective) { arrivedAt = L.objective; L.onArrive(L.objective); }
          if (d > 10 && arrivedAt === L.objective) arrivedAt = '';
        } else setObjDist(null);
        // Player position on the element (read by tests and accessibility tools); cheap, twice a second.
        if (rootRef.current && now - lastPosT > 500) { lastPosT = now; rootRef.current.dataset.pos = `${w.player.x.toFixed(1)},${w.player.z.toFixed(1)}`; }
        const mc = mapRef.current;
        if (mc) {
          const css = mc.clientWidth, dpr = Math.min(2, window.devicePixelRatio || 1);
          if (mc.width !== Math.round(css * dpr)) { mc.width = mc.height = Math.round(css * dpr); }
          const ctx = mc.getContext('2d');
          if (ctx) { ctx.setTransform(dpr, 0, 0, dpr, 0, 0); w.drawMinimap(ctx, css); }
        }
        if (now - lastSave.t > 15000 && Math.hypot(w.player.x - lastSave.x, w.player.z - lastSave.z) > 15) {
          lastSave = { x: w.player.x, z: w.player.z, t: now };
          const nearestId = w.markers.slice().sort((a, b) => Math.hypot(a.pos[0] - w.player.x, a.pos[2] - w.player.z) - Math.hypot(b.pos[0] - w.player.x, b.pos[2] - w.player.z))[0]?.id;
          L.onPosition(nearestId ?? city.hub, { x: Math.round(w.player.x * 10) / 10, z: Math.round(w.player.z * 10) / 10, heading: Math.round(w.player.heading * 100) / 100 });
        }
      };
      raf = requestAnimationFrame(loop);
    });
    // ---- Input: keyboard (laptop) and pointer look on the canvas
    const keys = new Set<string>();
    const sync = () => {
      const w = worldRef.current;
      if (!w) return;
      w.input.y = (keys.has('w') || keys.has('arrowup') ? 1 : 0) - (keys.has('s') || keys.has('arrowdown') ? 1 : 0);
      w.input.x = (keys.has('d') || keys.has('arrowright') ? 1 : 0) - (keys.has('a') || keys.has('arrowleft') ? 1 : 0);
      w.input.sprint = keys.has('shift');
      // Driving: W/↑ gas, S/↓ brake (hold to reverse), A/D steer. (On screen, right is the car's -x side.)
      if (!padActive) w.pedals = { gas: keys.has('w') || keys.has('arrowup') ? 1 : 0, brake: keys.has('s') || keys.has('arrowdown') ? 1 : 0, steer: (keys.has('a') || keys.has('arrowleft') ? 1 : 0) - (keys.has('d') || keys.has('arrowright') ? 1 : 0) };
    };
    // Typing never drives: the moment any text field takes focus (chat, answers), every held key and pedal is released.
    const release = () => { keys.clear(); sync(); const w = worldRef.current; if (w) { w.pedals = { gas: 0, brake: 0, steer: 0 }; w.input.x = w.input.y = 0; } };
    const focusIn = (e: FocusEvent) => { if ((e.target as HTMLElement)?.matches?.('input, textarea, select, [contenteditable]')) release(); };
    const unlock = () => sound.unlock();
    window.addEventListener('focusin', focusIn);
    window.addEventListener('pointerdown', unlock);
    document.addEventListener('visibilitychange', release);
    // Gamepad (standard mapping): left stick steers or walks, RT gas, LT brake, A interact/exit, Y camera, X lights, B reset camera.
    let padActive = false;
    const padPrev: boolean[] = [];
    const pollPad = (w: World) => {
      const pads = typeof navigator !== 'undefined' && navigator.getGamepads ? navigator.getGamepads() : [];
      const gp = [...(pads ?? [])].find((g) => g && g.connected);
      if (!gp) { if (padActive) { padActive = false; sync(); } return; }
      const ax = Math.abs(gp.axes[0] ?? 0) > 0.12 ? gp.axes[0] : 0, ay = Math.abs(gp.axes[1] ?? 0) > 0.12 ? gp.axes[1] : 0;
      const rt = gp.buttons[7]?.value ?? 0, lt = gp.buttons[6]?.value ?? 0;
      const pressed = (i: number) => { const now2 = !!gp.buttons[i]?.pressed, was = padPrev[i]; padPrev[i] = now2; return now2 && !was; };
      const used = ax !== 0 || ay !== 0 || rt > 0.05 || lt > 0.05;
      if (used) padActive = true;
      if (padActive) {
        if (w.drive) w.pedals = { gas: rt, brake: lt, steer: -ax, analog: true };
        else { w.input.x = ax; w.input.y = -ay; }
      }
      if (pressed(0)) { if (w.drive || w.ride) live.current.onExitCar?.(); else { const n = w.nearest(); if (n) live.current.onInteract(n); } }
      if (pressed(3) && w.drive) w.camMode = w.camMode === 'chase' ? 'hood' : 'chase';
      if (pressed(2) && w.drive) w.headlights = !w.headlights;
      if (pressed(1)) w.resetCamera();
    };
    const typing = (e: KeyboardEvent) => !!(e.target as HTMLElement)?.closest?.('input, textarea, select, .sheet, .runner, .calc, .lm-card, .intro, .auth, .chooser');
    const down = (e: KeyboardEvent) => {
      if (typing(e) || live.current.paused) return;
      const k = e.key.toLowerCase();
      sound.unlock();
      if (['w', 'a', 's', 'd', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright', 'shift'].includes(k)) { keys.add(k); sync(); e.preventDefault(); }
      const w = worldRef.current;
      const inCar = !!(w && (w.drive || w.ride));
      if (inCar && w) {
        if (k === 'e' && !e.repeat) { live.current.onExitCar?.(); e.preventDefault(); return; }
        if (k === 'c' && w.drive && !e.repeat) { w.camMode = w.camMode === 'chase' ? 'hood' : 'chase'; sound.ui('click'); }
        if (k === 'r' && !e.repeat) w.resetCamera();
        if (k === 'l' && w.drive && !e.repeat) { w.headlights = !w.headlights; sound.ui('click'); }
        return;
      }
      if (k === ' ' && w) { w.input.jump = true; e.preventDefault(); }
      if ((k === 'e' || k === 'enter') && w) { const n = w.nearest(); if (n) { live.current.onInteract(n); e.preventDefault(); } }
    };
    const up = (e: KeyboardEvent) => { keys.delete(e.key.toLowerCase()); sync(); };
    const blur = () => { keys.clear(); sync(); };
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    window.addEventListener('blur', blur);
    let drag: { id: number; x: number; y: number } | null = null;
    const pd = (e: PointerEvent) => { if (e.target !== canvas) return; drag = { id: e.pointerId, x: e.clientX, y: e.clientY }; try { canvas.setPointerCapture(e.pointerId); } catch { /* pointer already gone */ } };
    const pm = (e: PointerEvent) => {
      if (!drag || drag.id !== e.pointerId || !worldRef.current) return;
      worldRef.current.look(-(e.clientX - drag.x) * 0.006, (e.clientY - drag.y) * 0.004);
      drag.x = e.clientX; drag.y = e.clientY;
    };
    const pu = (e: PointerEvent) => { if (drag?.id === e.pointerId) drag = null; };
    const wheel = (e: WheelEvent) => { e.preventDefault(); worldRef.current?.zoom(Math.exp(e.deltaY * 0.001)); };
    canvas.addEventListener('pointerdown', pd);
    canvas.addEventListener('pointermove', pm);
    canvas.addEventListener('pointerup', pu);
    canvas.addEventListener('pointercancel', pu);
    canvas.addEventListener('wheel', wheel, { passive: false });
    return () => {
      disposed = true;
      canvas.removeEventListener('webglcontextlost', lost);
      cancelAnimationFrame(raf);
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
      window.removeEventListener('blur', blur);
      window.removeEventListener('focusin', focusIn);
      window.removeEventListener('pointerdown', unlock);
      document.removeEventListener('visibilitychange', release);
      sound.ambience(null);
      sound.stopAllEngines();
      r.dispose();
      worldRef.current = null;
    };
    // The world is rebuilt when the city, quality, character or completion changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [buildKey]);

  const objName = p.objective ? city.landmarks.find((l) => l.id === p.objective)?.name : null;
  return (
    <div ref={rootRef} className={`world-view dev-${p.device}`}>
      <canvas key={buildKey} ref={canvasRef} className="city-canvas" aria-label={p.arena ? 'Blaster arena. Move with W A S D or the joystick.' : `${city.name}. Move with W A S D or the joystick, drag to look around.`} />
      <div className={`labels ${p.paused ? 'hidden' : ''}`} aria-hidden="true">
        {!p.arena && city.landmarks.map((l) => <div key={l.id} ref={(el: HTMLDivElement | null) => { labelRefs.current[l.id] = el; }} className={`world-tag ${l.id === p.objective ? 'obj' : ''}`} style={{ opacity: 0 }}>{l.name}</div>)}
        {mates.map((m) => <div key={m.id} ref={(el: HTMLDivElement | null) => { plateRefs.current[m.id] = el; }} className="nameplate" data-mate={m.id} style={{ opacity: 0 }}>{m.name}</div>)}
        {carTags.map((c) => <div key={c.id} ref={(el: HTMLDivElement | null) => { carRefs.current[c.id] = el; }} className="nameplate car-tag" data-car={c.id} style={{ opacity: 0 }}>{c.label}</div>)}
      </div>
      {!p.paused && (
        <>
          <canvas ref={mapRef} className="minimap" aria-label="Minimap" role="img" />
          {objName && objDist !== null && objDist > 6 && <div className="objective" role="status"><span className="obj-dot" /> {objName} · {Math.round(objDist)} m</div>}
          {near && !p.overlay && (
            <button className="interact" onClick={() => p.onInteract(near)}>
              <kbd>{touch ? 'Tap' : 'E'}</kbd> {near.kind === 'kiosk' ? 'Rent a car' : near.kind === 'arena-gate' ? 'Enter the blaster arena' : near.kind === 'car' ? (p.cars?.().find((c) => c.id === near.id)?.canEnter ? 'Get in the car' : 'This car is full') : near.kind === 'npc' ? `Talk to ${near.name}` : p.arena ? 'Leave the arena' : `${city.landmarks.find((l) => l.id === near.landmark)?.name ?? ''} — missions`}
            </button>
          )}
          {dash && !p.overlay && <DriveDash d={dash} touch={touch} world={worldRef} onExit={() => p.onExitCar?.()} onRecover={() => p.onRecover?.()} />}
          {p.overlay ? null : dash && !dash.passenger ? (touch ? <TouchDrive world={worldRef} /> : <p className="key-hint">W/↑ gas · S/↓ brake (hold to reverse) · A D steer · C camera · R reset view · L lights · E get out</p>) : touch ? (dash ? null : <TouchControls world={worldRef} />) : dash ? <p className="key-hint">You’re a passenger · drag to look · R reset view · E get out</p> : <p className="key-hint">W A S D move · Shift run · Space jump · E interact · drag to look · scroll to zoom</p>}
          {p.showFps && fps !== null && <div className="fps" aria-label="Frame rate">{fps} FPS · {p.quality}</div>}
        </>
      )}
      {loading && <div className="loading" role="status">Loading {city.name}…</div>}
    </div>
  );
}

/** Virtual joystick (left) and action buttons (right) for phones and tablets. */
function TouchControls({ world }: { world: { current: World | null } }) {
  const base = useRef<HTMLDivElement>(null);
  const [knob, setKnob] = useState<[number, number]>([0, 0]);
  const [run, setRun] = useState(false);
  const id = useRef<number | null>(null);
  type PE = { clientX: number; clientY: number; pointerId: number; target: EventTarget };
  const move = (e: PE) => {
    const b = base.current!.getBoundingClientRect();
    const R = b.width / 2;
    let dx = e.clientX - (b.left + R), dy = e.clientY - (b.top + R);
    const l = Math.hypot(dx, dy);
    if (l > R) { dx = (dx / l) * R; dy = (dy / l) * R; }
    setKnob([dx, dy]);
    const w = world.current;
    if (w) { w.input.x = dx / R; w.input.y = -dy / R; }
  };
  const end = () => { id.current = null; setKnob([0, 0]); const w = world.current; if (w) { w.input.x = 0; w.input.y = 0; } };
  useEffect(() => { const w = world.current; if (w) w.input.sprint = run; }, [run, world]);
  return (
    <>
      <div className="joystick" ref={base} role="application" aria-label="Move joystick"
        onPointerDown={(e: PE) => { id.current = e.pointerId; try { (e.target as HTMLElement).setPointerCapture(e.pointerId); } catch { /* pointer already gone */ } move(e); }}
        onPointerMove={(e: PE) => { if (id.current === e.pointerId) move(e); }}
        onPointerUp={end} onPointerCancel={end}>
        <div className="knob" style={{ transform: `translate(${knob[0]}px, ${knob[1]}px)` }} />
      </div>
      <div className="action-btns">
        <button className={`act ${run ? 'on' : ''}`} aria-pressed={run} onClick={() => setRun((v) => !v)}>Run</button>
        <button className="act" onClick={() => { if (world.current) world.current.input.jump = true; }}>Jump</button>
      </div>
    </>
  );
}

/** Driving dashboard: speed in km/h, gear and reverse, brake and lights, camera, return to road and exit.
 *  On touch screens it is a compact pill (speed, gear, Get out) with the other buttons behind “⋯”. */
function DriveDash({ d, touch, world, onExit, onRecover }: { d: DriveHud & { passenger?: boolean }; touch: boolean; world: { current: World | null }; onExit: () => void; onRecover: () => void }) {
  const w = world.current;
  const [more, setMore] = useState(false);
  const buttons = (
    <>
      {!d.passenger && <button className="btn sm" onClick={() => { if (w) { w.camMode = w.camMode === 'chase' ? 'hood' : 'chase'; sound.ui('click'); } }}>{d.cam === 'chase' ? 'Hood view' : 'Chase view'}</button>}
      <button className="btn sm" onClick={() => w?.resetCamera()}>Reset view</button>
      {!d.passenger && <button className="btn sm" aria-pressed={d.head} onClick={() => { if (w) w.headlights = !w.headlights; }}>Lights</button>}
      <button className={`btn sm ${d.stuck ? 'primary' : ''}`} onClick={onRecover}>Return to road</button>
    </>
  );
  return (
    <div className={`drive-dash ${touch ? 'touch' : ''}`} role="group" aria-label="Car dashboard">
      <div className="speedo" aria-live="off"><b data-kmh={Math.round(d.kmh)}>{Math.round(d.kmh)}</b><small>km/h</small></div>
      <div className={`gear ${d.reversing ? 'rev' : ''}`} aria-label={d.reversing ? 'Reverse gear' : `Gear ${d.gear}`}>{d.reversing ? (touch ? 'R' : 'R · reversing') : d.gear}</div>
      {!touch && <div className="lamps" aria-hidden="true"><span className={`lamp brake ${d.braking ? 'on' : ''}`}>■ brake</span><span className={`lamp head ${d.head ? 'on' : ''}`}>◐ lights</span></div>}
      {d.signal && <div className={`sig ${d.signal}`} aria-label={`Traffic light ${d.signal}`}>{d.signal === 'red' ? '■ STOP' : d.signal === 'yellow' ? '▲ READY' : '● GO'}</div>}
      {touch ? (
        <div className="dash-btns">
          {d.stuck && <button className="btn sm primary" onClick={onRecover}>Return to road</button>}
          <button className="btn sm exit" onClick={onExit}>Get out</button>
          <button className="btn sm" aria-expanded={more} aria-label="More car controls" onClick={() => setMore((v) => !v)}>⋯</button>
          {more && <div className="dash-more">{buttons}</div>}
        </div>
      ) : (
        <div className="dash-btns">{buttons}<button className="btn sm exit" onClick={onExit}>Get out</button></div>
      )}
    </div>
  );
}

/** Touch driving: a wide steering pad on the left, brake and gas pedals on the right. Everything lets go the moment a text field opens. */
function TouchDrive({ world }: { world: { current: World | null } }) {
  const [steer, setSteer] = useState(0);
  const [gas, setGas] = useState(false);
  const [brake, setBrake] = useState(false);
  const steerId = useRef<number | null>(null), gasId = useRef<number | null>(null), brakeId = useRef<number | null>(null);
  const pad = useRef<HTMLDivElement>(null);
  const apply = (g: boolean, b: boolean, st: number) => { const w = world.current; if (w) w.pedals = { gas: g ? 1 : 0, brake: b ? 1 : 0, steer: st, analog: true }; };
  const state = useRef({ g: false, b: false, st: 0 });
  const set = (o: Partial<{ g: boolean; b: boolean; st: number }>) => { state.current = { ...state.current, ...o }; apply(state.current.g, state.current.b, state.current.st); setGas(state.current.g); setBrake(state.current.b); setSteer(state.current.st); };
  useEffect(() => {
    const releaseAll = () => { steerId.current = gasId.current = brakeId.current = null; set({ g: false, b: false, st: 0 }); };
    const focus = (e: FocusEvent) => { if ((e.target as HTMLElement)?.matches?.('input, textarea, select, [contenteditable]')) releaseAll(); };
    window.addEventListener('focusin', focus); window.addEventListener('blur', releaseAll); document.addEventListener('visibilitychange', releaseAll);
    return () => { window.removeEventListener('focusin', focus); window.removeEventListener('blur', releaseAll); document.removeEventListener('visibilitychange', releaseAll); releaseAll(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  type PE = { clientX: number; pointerId: number; target: EventTarget };
  const steerAt = (e: PE) => { const b = pad.current!.getBoundingClientRect(); const v = Math.max(-1, Math.min(1, ((e.clientX - (b.left + b.width / 2)) / (b.width / 2)) * 1.25)); set({ st: -v }); };
  const cap = (e: PE) => { try { (e.target as HTMLElement).setPointerCapture(e.pointerId); } catch { /* gone */ } };
  return (
    <>
      <div className="steer-pad" ref={pad} role="slider" aria-label="Steering" aria-valuemin={-100} aria-valuemax={100} aria-valuenow={Math.round(-steer * 100)}
        onPointerDown={(e: PE) => { steerId.current = e.pointerId; cap(e); steerAt(e); }}
        onPointerMove={(e: PE) => { if (steerId.current === e.pointerId) steerAt(e); }}
        onPointerUp={() => { steerId.current = null; set({ st: 0 }); }} onPointerCancel={() => { steerId.current = null; set({ st: 0 }); }}>
        <span className="wheel" style={{ transform: `rotate(${-steer * 90}deg)` }}>◎</span>
        <span className="arrows">◀ steer ▶</span>
      </div>
      <div className="pedals">
        <button className={`pedal brake ${brake ? 'on' : ''}`} aria-pressed={brake}
          onPointerDown={(e: PE) => { brakeId.current = e.pointerId; cap(e); set({ b: true }); }}
          onPointerUp={() => { brakeId.current = null; set({ b: false }); }} onPointerCancel={() => { brakeId.current = null; set({ b: false }); }}>Brake<small>hold to reverse</small></button>
        <button className={`pedal gas ${gas ? 'on' : ''}`} aria-pressed={gas}
          onPointerDown={(e: PE) => { gasId.current = e.pointerId; cap(e); set({ g: true }); }}
          onPointerUp={() => { gasId.current = null; set({ g: false }); }} onPointerCancel={() => { gasId.current = null; set({ g: false }); }}>Gas</button>
      </div>
    </>
  );
}
