import { useEffect, useRef, useState } from 'react';
import { CITY_BY_ID } from '../content/cities';
import type { MentorLook } from '../content/mentors';
import type { CityId } from '../engine/types';
import { CITY_LOADERS } from '../gfx/cities';
import type { Quality } from '../gfx/kit';
import { Renderer } from '../gfx/renderer';
import { World, type Interactable, type PoliceEvent, type WorldNpc } from '../gfx/world';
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
export interface CarInfo { id: string; color: string; label: string; pose: { x: number; z: number; h: number; s?: number } | null; mine: 'driver' | 'passenger' | null; canEnter: boolean }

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
  onCarPose?: (id: string, x: number, z: number, h: number, s: number) => void;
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
      const w = new World(r, scene, { quality: p.quality, ...counts, reduced: p.reduced, playerLook: p.playerLook, npcs: p.arena ? [] : p.npcs, spawn: p.arena ? undefined : p.spawn, spawnLandmark: p.arena ? 'arena-exit' : p.spawnLandmark, police: !p.arena && !!p.police });
      w.onPolice = (e) => live.current.onPolice?.(e);
      worldRef.current = w;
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
      let last = performance.now(), lastPosT = 0, lastNear = '', lastSave = { x: w.player.x, z: w.player.z, t: 0 }, arrivedAt = '', mateSig = '', carSig = '';
      const loop = (now: number) => {
        raf = requestAnimationFrame(loop);
        const L = live.current;
        const dt = Math.min(0.05, (now - last) / 1000);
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
          w.syncCar(c.id, c.color, c.pose);
          if (c.mine === 'driver' && w.drive?.id !== c.id) w.startDriving(c.id);
          else if (c.mine === 'passenger' && w.ride !== c.id) { w.drive = null; w.ride = c.id; }
          else if (!c.mine && (w.drive?.id === c.id || w.ride === c.id)) w.leaveCar();
        }
        if (w.drive) { const cp = w.carPose(w.drive.id); if (cp) L.onCarPose?.(w.drive.id, cp.x, cp.z, cp.h, cp.s); }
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
    };
    const typing = (e: KeyboardEvent) => !!(e.target as HTMLElement)?.closest?.('input, textarea, select, .sheet, .runner, .calc, .lm-card, .intro, .auth, .chooser');
    const down = (e: KeyboardEvent) => {
      if (typing(e) || live.current.paused) return;
      const k = e.key.toLowerCase();
      if (['w', 'a', 's', 'd', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright', 'shift'].includes(k)) { keys.add(k); sync(); e.preventDefault(); }
      if (k === ' ' && worldRef.current) { worldRef.current.input.jump = true; e.preventDefault(); }
      if ((k === 'e' || k === 'enter') && worldRef.current) { const n = worldRef.current.nearest(); if (n) { live.current.onInteract(n); e.preventDefault(); } }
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
              <kbd>{touch ? 'Tap' : 'E'}</kbd> {near.kind === 'car' ? (p.cars?.().find((c) => c.id === near.id)?.canEnter ? 'Get in the car' : 'This car is full') : near.kind === 'npc' ? `Talk to ${near.name}` : p.arena ? 'Leave the arena' : `${city.landmarks.find((l) => l.id === near.landmark)?.name ?? ''} — missions`}
            </button>
          )}
          {p.overlay ? null : touch ? <TouchControls world={worldRef} /> : <p className="key-hint">W A S D move · Shift run · Space jump · E interact · drag to look · scroll to zoom</p>}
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
