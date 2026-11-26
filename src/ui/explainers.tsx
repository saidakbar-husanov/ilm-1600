import { useEffect, useRef, useState } from 'react';
import { OrbitRig, type CamPose } from '../gfx/camera';
import { Mesher } from '../gfx/geometry';
import { Kit } from '../gfx/kit';
import { hexLin, type V3 } from '../gfx/math3d';
import { makeEnv, Node, Renderer, webgl2Available, type Environment, type GpuMesh, type Material } from '../gfx/renderer';
import { t } from '../content/i18n';
import type { StepCtx } from './steps';

// ---------------------------------------------------------------------------
// Shared mini-scene host for manipulable 3D explanations

interface Mini { statics: GpuMesh[]; root: Node; env: Environment; pose: CamPose; labels?: () => { id: string; p: V3; text: string; cls?: string }[] }

function useMiniScene(enabled: boolean, build: (r: Renderer) => Mini, deps: unknown[]) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const labelRef = useRef<HTMLDivElement>(null);
  const sceneRef = useRef<{ r: Renderer; mini: Mini; rig: OrbitRig } | null>(null);
  useEffect(() => {
    if (!enabled || !canvasRef.current) return;
    let r: Renderer;
    try { r = new Renderer(canvasRef.current, { shadows: true, maxPixelRatio: 1.5, shadowSize: 1024 }); } catch { return; }
    const mini = build(r);
    const rig = new OrbitRig(mini.pose);
    rig.minDist = 10; rig.maxDist = 600;
    const detach = rig.attach(canvasRef.current);
    sceneRef.current = { r, mini, rig };
    let raf = 0, last = performance.now();
    const loop = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000); last = now;
      r.resize();
      rig.update(dt);
      const s = sceneRef.current!;
      r.render(s.mini.statics, s.mini.root, s.mini.env, rig.mats(r.width / r.height), now / 1000);
      const box = labelRef.current;
      if (box && s.mini.labels) {
        const ls = s.mini.labels();
        box.innerHTML = '';
        for (const l of ls) {
          const sp = r.toScreen(l.p);
          if (!sp.visible) continue;
          const el = document.createElement('span');
          el.className = `mini-label ${l.cls ?? ''}`;
          el.textContent = l.text;
          el.style.transform = `translate(${sp.x}px, ${sp.y}px) translate(-50%, -50%)`;
          box.appendChild(el);
        }
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => { cancelAnimationFrame(raf); detach(); r.dispose(); sceneRef.current = null; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, ...deps]);
  return { canvasRef, labelRef, sceneRef };
}

const unlit = (hex: string): Material => ({ kind: 'unlit', color: hexLin(hex), castShadow: false });

/** A unit cylinder along +y; stretch it between two points in the xy-plane. */
function segmentNode(r: Renderer, mat: Material, radius = 0.6) {
  const m = new Mesher();
  m.cyl(0, 0, 0, radius, radius, 1, 8);
  const n = new Node();
  n.meshes.push(r.createMesh(m.build(), mat));
  return n;
}
function placeSegment(n: Node, a: V3, b: V3) {
  const dx = b[0] - a[0], dy = b[1] - a[1];
  const L = Math.hypot(dx, dy);
  n.position = a;
  n.rotation = [0, 0, Math.atan2(-dx, dy)];
  n.scale = [1, L, 1];
}

function ViewToggle({ flat, setFlat, can3d }: { flat: boolean; setFlat: (v: boolean) => void; can3d: boolean }) {
  if (!can3d) return <p className="fine">Flat view (3D is off in light mode).</p>;
  return (
    <div className="seg-group" role="group" aria-label="View">
      <button className={`seg ${!flat ? 'on' : ''}`} aria-pressed={!flat} onClick={() => setFlat(false)}>{t('view3d')}</button>
      <button className={`seg ${flat ? 'on' : ''}`} aria-pressed={flat} onClick={() => setFlat(true)}>{t('flatView')}</button>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Tower trigonometry: move the observer, watch θ, switch to the labelled triangle

export function TowerTrig({ c, id, lite }: { c: StepCtx; id: string; lite: boolean }) {
  const can3d = !lite && webgl2Available();
  const d = c.sub(`${id}:d`, 75);
  const tri = c.sub(`${id}:tri`, false);
  const [flat, setFlat] = useState(!can3d);
  const H = 105;
  const theta = (Math.atan(H / d) * 180) / Math.PI;
  const state = useRef({ d, tri });
  state.current = { d, tri };
  useEffect(() => { c.setCanNext(c.sub(`${id}:moved`, false) as boolean); c.onSpeaker(null); });
  const { canvasRef, labelRef } = useMiniScene(can3d && !flat, (r) => {
    const k = new Kit(r, 'high');
    k.ground(900, 'steppe');
    k.b('paving').setColor('#ffffff').plane(0, 0.05, 0, 260, 40, 12);
    const w = k.b('base').setColor('#f4f2ec');
    for (let i = 0; i < 12; i++) { const a = (i / 12) * Math.PI * 2; w.tube([[Math.cos(a) * 9, 0, Math.sin(a) * 9], [Math.cos(a) * 4, 40, Math.sin(a) * 4], [Math.cos(a) * 3, 70, Math.sin(a) * 3], [Math.cos(a) * 9, 90, Math.sin(a) * 9]], 0.7, 6); }
    k.b('gold').setColor('#ffffff').sphere(0, 94, 0, 11, 24);
    const statics = k.bake();
    const root = new Node();
    const sight = segmentNode(r, unlit('#f2a516'), 0.5);
    const opp = segmentNode(r, unlit('#e5533c'), 0.7);
    const adj = segmentNode(r, unlit('#2350d8'), 0.7);
    const person = k.node((m) => { m.setColor('#1f5fe0'); m.cyl(0, 0, 0, 0.9, 0.7, 3.2, 8); m.setColor('#e2b896'); m.sphere(0, 4, 0, 0.8, 8); });
    root.add(sight, opp, adj, person);
    const mini: Mini = {
      statics, root,
      env: makeEnv({ sunElev: 0.7, sunAz: 2.6, sun: '#fff3dc', sunPower: 2.8, sky: '#a9c9ec', ground: '#8f8a6a', horizon: '#dce6ef', zenith: '#4f8acb', fog: 0.0012, cloud: 0.3, radius: 160 }),
      pose: { target: [55, 48, 0], distance: 185, azimuth: 0.08, elevation: 0.2 },
      labels: () => {
        const { d: dd, tri: tt } = state.current;
        placeSegment(sight, [dd, 0.5, 0], [0, H, 0]);
        placeSegment(opp, [0, 0.4, 0.5], [0, H, 0.5]);
        placeSegment(adj, [0, 0.4, 0.5], [dd, 0.4, 0.5]);
        opp.visible = adj.visible = tt;
        person.position = [dd, 0, 0];
        const th = (Math.atan(H / dd) * 180) / Math.PI;
        const out = [{ id: 'th', p: [dd - 10, 5, 0] as V3, text: `θ = ${th.toFixed(1)}°`, cls: 'accent' }];
        if (tt) out.push(
          { id: 'o', p: [-22, H * 0.4, 0], text: 'opposite: h = 105 m', cls: 'coral' },
          { id: 'a', p: [dd / 2, -6, 0], text: `adjacent: d = ${dd} m`, cls: 'cobalt' },
          { id: 'h', p: [dd * 0.62 + 8, H * 0.62, 0], text: 'hypotenuse (line of sight)', cls: 'saffron' },
        );
        return out;
      },
    };
    return mini;
  }, [flat]);
  return (
    <div className="explainer">
      <div className="explainer-head">
        <p className="prompt">Move the surveyor. Watch the angle change, then switch to the labeled triangle.</p>
        <ViewToggle flat={flat} setFlat={setFlat} can3d={can3d} />
      </div>
      {!flat ? (
        <div className="mini-stage"><canvas ref={canvasRef} aria-label="3D view of the tower, the surveyor and the line of sight" /><div className="mini-labels" ref={labelRef} aria-hidden="true" /></div>
      ) : (
        <svg viewBox="0 0 340 220" className="flat-fig" role="img" aria-label={`Right triangle: tower height 105 m, distance ${d} m, angle ${theta.toFixed(1)} degrees.`}>
          <path d={`M${30 + d * 1.8} 190 L30 190 L30 ${190 - H * 1.6}`} fill="var(--fig-fill)" stroke="none" />
          <line x1="30" y1="190" x2={30 + d * 1.8} y2="190" stroke="var(--cobalt)" strokeWidth="3" />
          <line x1="30" y1="190" x2="30" y2={190 - H * 1.6} stroke="var(--coral)" strokeWidth="3" />
          <line x1={30 + d * 1.8} y1="190" x2="30" y2={190 - H * 1.6} stroke="var(--saffron)" strokeWidth="3" />
          <path d="M30 178 h12 v12" fill="none" stroke="var(--ink)" />
          <text x={30 + d * 0.9} y="208" textAnchor="middle" className="fig-label">d = {d} m (adjacent)</text>
          <text x="36" y={190 - H * 0.8} className="fig-label">h = 105 m (opposite)</text>
          <text x={30 + d * 1.8 - 44} y="182" className="fig-label accent">θ = {theta.toFixed(1)}°</text>
        </svg>
      )}
      <label className="slider">
        <span>Distance from the base: <strong>{d} m</strong></span>
        <input type="range" min={25} max={150} value={d} onChange={(e) => c.setSub({ [`${id}:d`]: +e.target.value, [`${id}:moved`]: true })} aria-label="Surveyor distance in meters" />
      </label>
      <label className="check"><input type="checkbox" checked={tri} onChange={(e) => c.setSub({ [`${id}:tri`]: e.target.checked, [`${id}:moved`]: true })} /> Show the labeled right triangle</label>
      <div className="equation" aria-live="polite">
        <p><strong>What changes:</strong> moving closer makes θ larger; the tower’s height stays 105 m.</p>
        <p><strong>Why tangent:</strong> tan θ = opposite ÷ adjacent = h ÷ d = 105 ÷ {d} = {(H / d).toFixed(3)}</p>
        <p><strong>Solving for h:</strong> h = d · tan θ = {d} m × {(H / d).toFixed(3)} = 105 m</p>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Cylinder volume: predict, then double the height, then the radius

export function CylinderVolume({ c, id, lite }: { c: StepCtx; id: string; lite: boolean }) {
  const can3d = !lite && webgl2Available();
  const [flat, setFlat] = useState(!can3d);
  const stage = c.sub(`${id}:stage`, 0); // 0 predict height, 1 height shown, 2 radius shown
  const predH = c.sub<string | null>(`${id}:ph`, null);
  const predR = c.sub<string | null>(`${id}:pr`, null);
  const r = stage >= 2 ? 20 : 10, h = stage === 1 ? 12 : 6;
  const anim = useRef({ r: 10, h: 6, tr: r, th: h });
  anim.current.tr = r; anim.current.th = h;
  const reduced = c.reduced;
  useEffect(() => { c.setCanNext(stage >= 2); c.onSpeaker(null); });
  const { canvasRef, labelRef } = useMiniScene(can3d && !flat, (rr) => {
    const k = new Kit(rr, 'high');
    k.ground(600, 'sand');
    k.b('paving').setColor('#ffffff').cap(Array.from({ length: 40 }, (_, i) => [Math.cos((i / 40) * Math.PI * 2) * 34, Math.sin((i / 40) * Math.PI * 2) * 34] as [number, number]), 0.05);
    const statics = k.bake();
    const root = new Node();
    const tank = (() => { const m = new Mesher(); m.setColor('#d7dde2'); m.cyl(0, 0, 0, 1.03, 1.03, 1, 48, { caps: false }); const n = new Node(); n.meshes.push(rr.createMesh(m.build(), { kind: 'glass', opacity: 0.35, spec: 1, shine: 100, color: hexLin('#cfe3ef') })); return n; })();
    const water = (() => { const m = new Mesher(); m.setColor('#2f84a8'); m.cyl(0, 0, 0, 1, 1, 1, 48); const n = new Node(); n.meshes.push(rr.createMesh(m.build(), { spec: 0.8, shine: 80 })); return n; })();
    const ruler = segmentNode(rr, unlit('#e5533c'), 0.35);
    const radiusBar = segmentNode(rr, unlit('#2350d8'), 0.35);
    root.add(water, tank, ruler, radiusBar);
    return {
      statics, root,
      env: makeEnv({ sunElev: 0.8, sunAz: 2.2, sun: '#fff2d8', sunPower: 3, sky: '#b8d4ee', ground: '#b89f73', horizon: '#ece3d2', zenith: '#5d97d1', fog: 0.002, cloud: 0.2, radius: 60 }),
      pose: { target: [0, 6, 0], distance: 85, azimuth: 0.5, elevation: 0.42 },
      labels: () => {
        const a = anim.current;
        const k2 = reduced ? 1 : 0.08;
        a.r += (a.tr - a.r) * k2; a.h += (a.th - a.h) * k2;
        water.scale = [a.r, a.h, a.r]; tank.scale = [a.r, a.h + 1.5, a.r];
        placeSegment(ruler, [a.r + 3, 0, 0], [a.r + 3, a.h, 0]);
        ruler.rotation = [0, 0, 0];
        radiusBar.position = [0, a.h + 0.2, 0]; radiusBar.rotation = [0, 0, -Math.PI / 2]; radiusBar.scale = [1, a.r, 1];
        return [
          { id: 'h', p: [a.r + 6, a.h / 2, 0] as V3, text: `h = ${a.h.toFixed(0)} m`, cls: 'coral' },
          { id: 'r', p: [a.r / 2, a.h + 3, 0] as V3, text: `r = ${a.r.toFixed(0)} m`, cls: 'cobalt' },
        ];
      },
    };
  }, [flat]);
  const V = (rr: number, hh: number) => rr * rr * hh;
  const opt = ['2 times', '4 times', '8 times'];
  return (
    <div className="explainer">
      <div className="explainer-head"><p className="prompt">Predict first, then watch.</p><ViewToggle flat={flat} setFlat={setFlat} can3d={can3d} /></div>
      {!flat ? <div className="mini-stage"><canvas ref={canvasRef} aria-label="3D reservoir" /><div className="mini-labels" ref={labelRef} aria-hidden="true" /></div> : (
        <svg viewBox="0 0 340 200" className="flat-fig" role="img" aria-label={`Cylinder cross-section, radius ${r} m, height ${h} m.`}>
          <rect x={170 - r * 6} y={180 - h * 10} width={r * 12} height={h * 10} fill="var(--turq)" opacity="0.5" stroke="var(--ink)" />
          <ellipse cx="170" cy={180 - h * 10} rx={r * 6} ry="10" fill="var(--turq)" stroke="var(--ink)" />
          <text x="170" y="196" textAnchor="middle" className="fig-label">r = {r} m, h = {h} m</text>
        </svg>
      )}
      <div className="equation">
        <p>V = π · r · r · h = π · {r} · {r} · {h} = <strong>{V(r, h)}π m³</strong> {stage > 0 && <>({V(r, h) / 600}× the original 600π)</>}</p>
      </div>
      {stage === 0 && (
        <div className="quick-check">
          <p><strong>Step 1.</strong> If we double the height (6 m → 12 m), the volume becomes…</p>
          <div className="row">{opt.map((o) => <button key={o} className={`btn ${predH === o ? 'on' : ''}`} onClick={() => c.setSub({ [`${id}:ph`]: o })}>{o}</button>)}</div>
          {predH && <button className="btn primary" onClick={() => c.setSub({ [`${id}:stage`]: 1 })}>Double the height</button>}
        </div>
      )}
      {stage === 1 && (
        <div className="quick-check">
          <p className={predH === '2 times' ? 'ok-note' : 'error'}>You predicted {predH}. It’s <strong>2 times</strong>: h appears once in π·r·r·h.</p>
          <p><strong>Step 2.</strong> Put the height back to 6 m. If we double the radius (10 m → 20 m), the volume becomes…</p>
          <div className="row">{opt.map((o) => <button key={o} className={`btn ${predR === o ? 'on' : ''}`} onClick={() => c.setSub({ [`${id}:pr`]: o })}>{o}</button>)}</div>
          {predR && <button className="btn primary" onClick={() => c.setSub({ [`${id}:stage`]: 2 })}>Double the radius</button>}
        </div>
      )}
      {stage >= 2 && <p className={predR === '4 times' ? 'ok-note' : 'error'}>You predicted {predR}. It’s <strong>4 times</strong>: r appears twice, so the volume scales by 2 × 2. The floor area quadruples while the height stays put.</p>}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Bridge parabola: move a point along the arch; the top is the vertex

export function BridgeParabola({ c, id, lite }: { c: StepCtx; id: string; lite: boolean }) {
  const can3d = !lite && webgl2Available();
  const [flat, setFlat] = useState(!can3d);
  const x = c.sub(`${id}:x`, 10);
  const h = (v: number) => -0.02 * (v - 40) ** 2 + 32;
  const xs = useRef(x);
  xs.current = x;
  useEffect(() => { c.setCanNext(c.sub(`${id}:moved`, false) as boolean); c.onSpeaker(null); });
  const { canvasRef, labelRef } = useMiniScene(can3d && !flat, (r) => {
    const k = new Kit(r, 'high');
    k.ground(700, 'grass');
    k.b('water').setColor('#3d6a80').plane(40, 0.3, 0, 76, 400, 0);
    k.b('stone').setColor('#ffffff').box(-6, 0, 0, 12, 4, 30, { uvScale: 10 });
    k.b('stone').box(86, 0, 0, 12, 4, 30, { uvScale: 10 });
    const arch: V3[] = [];
    for (let i = 0; i <= 40; i++) { const xx = i * 2; arch.push([xx, h(xx) + 0.3, 0]); }
    k.b('metal').setColor('#e9ecef').tube(arch, 0.9, 10);
    const deck = k.b('base').setColor('#c9ced3');
    deck.box(40, 8, 0, 92, 0.8, 6);
    for (let xx = 8; xx <= 72; xx += 8) k.b('metal').tube([[xx, h(xx), 0], [xx, 8.4, 0]], 0.18, 5);
    const grid = k.b('grid', { kind: 'unlit', color: hexLin('#9fb3c8'), castShadow: false });
    for (let gx = 0; gx <= 80; gx += 10) grid.box(gx, 0, -4, 0.15, 40, 0.15);
    for (let gy = 0; gy <= 40; gy += 10) grid.box(40, gy, -4, 80, 0.15, 0.15);
    const statics = k.bake();
    const root = new Node();
    const dot = k.node((m) => { m.setColor('#ffffff'); m.sphere(0, 0, 0, 1.6, 14); }, { kind: 'unlit', color: hexLin('#f2a516'), castShadow: false });
    const vtx = k.node((m) => { m.setColor('#ffffff'); m.sphere(0, 0, 0, 1.2, 12); }, { kind: 'unlit', color: hexLin('#e5533c'), castShadow: false });
    vtx.position = [40, 32.3, 0];
    root.add(dot, vtx);
    return {
      statics, root,
      env: makeEnv({ sunElev: 0.55, sunAz: 2.4, sun: '#fff0d8', sunPower: 2.6, sky: '#a8c0d8', ground: '#7b7f66', horizon: '#d9e0e6', zenith: '#5a86b8', fog: 0.0016, cloud: 0.7, radius: 90 }),
      pose: { target: [40, 18, 0], distance: 120, azimuth: 0.05, elevation: 0.1 },
      labels: () => {
        const xx = xs.current;
        dot.position = [xx, h(xx) + 0.3, 0.8];
        return [
          { id: 'p', p: [xx, h(xx) + 5, 1] as V3, text: `(${xx}, ${h(xx).toFixed(1)})`, cls: 'saffron' },
          { id: 'v', p: [40, 37, 0] as V3, text: 'vertex (40, 32)', cls: 'coral' },
        ];
      },
    };
  }, [flat]);
  const X = (v: number) => 30 + v * 3.5, Y = (v: number) => 180 - v * 4.4;
  return (
    <div className="explainer">
      <div className="explainer-head"><p className="prompt">Slide the point along the arch. Watch the height peak at the vertex.</p><ViewToggle flat={flat} setFlat={setFlat} can3d={can3d} /></div>
      {!flat ? <div className="mini-stage"><canvas ref={canvasRef} aria-label="3D arch bridge with a coordinate grid" /><div className="mini-labels" ref={labelRef} aria-hidden="true" /></div> : (
        <svg viewBox="0 0 340 200" className="flat-fig" role="img" aria-label={`Graph of h(x) = −0.02(x − 40)² + 32; point at x = ${x}.`}>
          {[0, 10, 20, 30, 40, 50, 60, 70, 80].map((g) => <line key={g} x1={X(g)} y1={Y(0)} x2={X(g)} y2={Y(40)} stroke="var(--grid)" />)}
          {[0, 10, 20, 30, 40].map((g) => <line key={g} x1={X(0)} y1={Y(g)} x2={X(80)} y2={Y(g)} stroke="var(--grid)" />)}
          <polyline fill="none" stroke="var(--cobalt)" strokeWidth="3" points={Array.from({ length: 41 }, (_, i) => `${X(i * 2)},${Y(h(i * 2))}`).join(' ')} />
          <circle cx={X(40)} cy={Y(32)} r="5" fill="var(--coral)" /><text x={X(40) + 8} y={Y(32) - 6} className="fig-label small">vertex (40, 32)</text>
          <circle cx={X(x)} cy={Y(h(x))} r="6" fill="var(--saffron)" stroke="var(--ink)" />
          {[0, 40, 80].map((g) => <text key={g} x={X(g)} y={196} textAnchor="middle" className="fig-label small">{g}</text>)}
        </svg>
      )}
      <label className="slider">
        <span>Horizontal distance x: <strong>{x} m</strong> → height h(x) = <strong>{h(x).toFixed(2)} m</strong></span>
        <input type="range" min={0} max={80} value={x} onChange={(e) => c.setSub({ [`${id}:x`]: +e.target.value, [`${id}:moved`]: true })} aria-label="Horizontal distance x in meters" />
      </label>
      <div className="equation">
        <p><strong>What changes:</strong> as x moves toward 40, the squared term (x − 40)² shrinks to 0, so less is subtracted from 32.</p>
        <p><strong>Why the vertex is the top:</strong> h(x) = −0.02(x − 40)² + 32 is largest when (x − 40)² = 0, at x = 40, giving h = 32 m.</p>
        <p><strong>Answer with units:</strong> maximum height 32 m, 40 m from the left bank.</p>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// New York subway data (crisp 2D chart)

export function SubwayData({ c, id }: { c: StepCtx; id: string }) {
  const pick = c.sub<string | null>(`${id}:pick`, null);
  useEffect(() => { c.setCanNext(pick === 'b'); c.onSpeaker(null); });
  const bars = [{ name: 'Express lines', before: 100, after: 112.5, col: 'var(--cobalt)' }, { name: 'Lines without express', before: 100, after: 111, col: 'var(--turq)' }];
  return (
    <div className="explainer">
      <p className="prompt">Ridership index (before = 100). Compare lines with and without the new express trains.</p>
      <div className="bars" role="img" aria-label="Express lines rose to 112.5; lines without express rose to 111.">
        {bars.map((b) => (
          <div key={b.name} className="bar-row">
            <span className="bar-name">{b.name}</span>
            <span className="bar-track"><span className="bar before" style={{ width: `${(b.before / 120) * 100}%` }}>100</span></span>
            <span className="bar-track"><span className="bar after" style={{ width: `${(b.after / 120) * 100}%`, background: b.col }}>{b.after}</span></span>
          </div>
        ))}
      </div>
      <div className="quick-check">
        <p>The gap between the two groups is only 1.5 points. What does that suggest?</p>
        <div className="choices small">
          <button className={`choice ${pick === 'a' ? 'wrong' : ''}`} onClick={() => c.setSub({ [`${id}:pick`]: 'a' })}><span className="ctext">The express trains caused the whole rise.</span></button>
          <button className={`choice ${pick === 'b' ? 'right' : ''}`} onClick={() => c.setSub({ [`${id}:pick`]: 'b' })}><span className="ctext">Something lifted all lines; express trains can explain at most a small part.</span></button>
        </div>
        {pick === 'a' && <p className="error">If express trains caused it, lines without them shouldn’t have risen almost as much.</p>}
        {pick === 'b' && <p className="ok-note">Right — keep that in mind when you judge the editorial.</p>}
      </div>
    </div>
  );
}
