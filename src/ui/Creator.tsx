// Character creator: presets, body, face, skin, hair, outfit and accessories, with a rotating 3D preview.
import { useEffect, useMemo, useRef, useState } from 'react';
import { APPEARANCE_OPTIONS, LABELS, lookFromAppearance, presetAppearance, type Appearance } from '../content/appearance';
import { buildMentor } from '../gfx/mentor3d';
import { lookAt, mul, perspective } from '../gfx/math3d';
import { makeEnv, Node, Renderer, webgl2Available } from '../gfx/renderer';
import { Avatar2D } from './Friends';
import { Sheet } from './common';

export function CharacterCreator({ initial, displayName, username, nameplate: np0, onSave, onClose, saving }: {
  initial: Appearance | null; displayName: string; username: string; nameplate: 'display' | 'username';
  onSave: (a: Appearance, nameplate: 'display' | 'username') => void; onClose?: () => void; saving?: boolean;
}) {
  const [a, setA] = useState<Appearance>(initial ?? presetAppearance('ruxshona'));
  const [nameplate, setNameplate] = useState(np0);
  const set = (p: Partial<Appearance>) => setA((x) => ({ ...x, ...p, preset: p.preset ?? 'custom' }));
  const toggle = (acc: string) => setA((x) => ({ ...x, preset: 'custom', accessories: x.accessories.includes(acc) ? x.accessories.filter((v) => v !== acc) : [...x.accessories, acc].slice(0, 4) }));
  const swatches = (key: 'skin' | 'hair' | 'outfit' | 'bottom', label: string) => (
    <fieldset className="swatches"><legend>{label}</legend>
      {APPEARANCE_OPTIONS[key].map((c) => <button key={c} type="button" className={`sw ${a[key] === c ? 'on' : ''}`} style={{ background: c }} aria-label={`${label} ${c}`} aria-pressed={a[key] === c} onClick={() => set({ [key]: c } as Partial<Appearance>)} />)}
    </fieldset>
  );
  const chips = (key: 'body' | 'face' | 'hairStyle' | 'top', label: string) => (
    <fieldset className="chips"><legend>{label}</legend>
      {APPEARANCE_OPTIONS[key].map((v) => <button key={v} type="button" className={`chip ${a[key] === v ? 'on' : ''}`} aria-pressed={a[key] === v} onClick={() => set({ [key]: v } as Partial<Appearance>)}>{LABELS[v] ?? v}</button>)}
    </fieldset>
  );
  return (
    <Sheet title="Your character" onClose={onClose ?? (() => undefined)} wide>
      <div className="creator">
        <div className="creator-preview">
          <Preview3D appearance={a} />
          <p className="fine">Drag to turn your character.</p>
          <div className="nameplate-preview" aria-label="Name tag preview">{nameplate === 'username' ? `@${username}` : displayName}</div>
        </div>
        <div className="creator-options">
          <fieldset className="chips"><legend>Start from</legend>
            {APPEARANCE_OPTIONS.preset.filter((p) => p !== 'custom').map((p) => <button key={p} type="button" className={`chip ${a.preset === p ? 'on' : ''}`} onClick={() => setA(presetAppearance(p))}>{LABELS[p]}</button>)}
          </fieldset>
          {chips('body', 'Body')}
          {chips('face', 'Face')}
          {swatches('skin', 'Skin tone')}
          {chips('hairStyle', 'Hair')}
          {swatches('hair', 'Hair colour')}
          {chips('top', 'Top')}
          {swatches('outfit', 'Outfit colour')}
          {swatches('bottom', 'Trousers or skirt')}
          <fieldset className="chips"><legend>Accessories (up to 4)</legend>
            {APPEARANCE_OPTIONS.accessories.map((v) => <button key={v} type="button" className={`chip ${a.accessories.includes(v) ? 'on' : ''}`} aria-pressed={a.accessories.includes(v)} onClick={() => toggle(v)}>{LABELS[v]}</button>)}
          </fieldset>
          <fieldset className="chips"><legend>Name above your character</legend>
            <button type="button" className={`chip ${nameplate === 'display' ? 'on' : ''}`} aria-pressed={nameplate === 'display'} onClick={() => setNameplate('display')}>Display name: {displayName}</button>
            <button type="button" className={`chip ${nameplate === 'username' ? 'on' : ''}`} aria-pressed={nameplate === 'username'} onClick={() => setNameplate('username')}>Username: @{username}</button>
            <p className="fine">Shown in the city, lobby, chat, cars and results. Your email is never shown.</p>
          </fieldset>
          <p className="fine">Every choice here is free. You can change your character any time.</p>
          <div className="row end">
            {onClose && <button className="btn ghost" onClick={onClose}>Cancel</button>}
            <button className="btn primary" disabled={saving} onClick={() => onSave(a, nameplate)}>{saving ? 'Saving…' : 'Save character'}</button>
          </div>
        </div>
      </div>
    </Sheet>
  );
}

function Preview3D({ appearance }: { appearance: Appearance }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const yaw = useRef(0.5);
  const look = useMemo(() => lookFromAppearance(appearance), [appearance]);
  const [flat, setFlat] = useState(!webgl2Available());
  useEffect(() => {
    if (flat || !canvas.current) return;
    let r: Renderer;
    try { r = new Renderer(canvas.current, { shadows: false, maxPixelRatio: 2 }); } catch { setFlat(true); return; }
    const root = new Node();
    const rig = buildMentor(r, look);
    root.add(rig.root);
    const env = makeEnv({ sunElev: 0.8, sunAz: 0.7, sun: '#fff4e4', sunPower: 2.6, sky: '#d8e6f4', ground: '#9a8f7a', horizon: '#eef1f4', zenith: '#a6c6e8', fog: 0, cloud: 0, radius: 4 });
    let raf = 0;
    const loop = (t: number) => {
      raf = requestAnimationFrame(loop);
      r.resize();
      rig.root.rotation = [0, yaw.current, 0];
      rig.animate(t / 1000, { reduced: false });
      const eye: [number, number, number] = [0, look.height * 0.62, 3.1];
      const target: [number, number, number] = [0, look.height * 0.55, 0];
      const view = lookAt(eye, target);
      const proj = perspective(0.6, r.width / Math.max(1, r.height), 0.1, 50);
      r.render([], root, env, { view, proj, viewProj: mul(proj, view), position: eye }, t / 1000);
    };
    raf = requestAnimationFrame(loop);
    let drag: number | null = null;
    const el = canvas.current;
    const down = (e: PointerEvent) => { drag = e.clientX; try { el.setPointerCapture(e.pointerId); } catch { /* gone */ } };
    const move = (e: PointerEvent) => { if (drag === null) return; yaw.current += (e.clientX - drag) * 0.012; drag = e.clientX; };
    const up = () => { drag = null; };
    el.addEventListener('pointerdown', down); el.addEventListener('pointermove', move); el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
    return () => { cancelAnimationFrame(raf); el.removeEventListener('pointerdown', down); el.removeEventListener('pointermove', move); el.removeEventListener('pointerup', up); el.removeEventListener('pointercancel', up); r.dispose(); };
  }, [look, flat]);
  if (flat) return <div className="creator-flat"><Avatar2D appearance={appearance} size={180} /></div>;
  // A fresh canvas per rebuild: a disposed renderer releases its WebGL context.
  return <canvas key={JSON.stringify(look)} ref={canvas} className="creator-canvas" aria-label="Your character, drag to turn" />;
}
