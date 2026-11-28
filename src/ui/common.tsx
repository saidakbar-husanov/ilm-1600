import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { MentorProfile } from '../content/mentors';
import type { Lang } from '../engine/types';

export const ICONS: Record<string, string> = {
  map: 'M3 6l6-3 6 3 6-3v15l-6 3-6-3-6 3zM9 3v15M15 6v15',
  today: 'M4 5h16v15H4zM4 9h16M9 3v4M15 3v4M8 13h3v3H8z',
  missions: 'M12 3l2.6 5.4 5.9.8-4.3 4.1 1 5.9L12 16.4 6.8 19.2l1-5.9L3.5 9.2l5.9-.8z',
  words: 'M4 5h7v14H4zM13 5h7v14h-7M7 9h1M16 9h1M7 13h1',
  me: 'M12 12a4 4 0 100-8 4 4 0 000 8zM4 21c0-4 3.6-6 8-6s8 2 8 6',
  close: 'M6 6l12 12M18 6L6 18',
  flag: 'M5 21V4M5 4h11l-2 4 2 4H5',
  back: 'M15 5l-7 7 7 7',
  calc: 'M6 3h12v18H6zM9 7h6M9 11h1M12 11h1M15 11h1M9 14h1M12 14h1M15 14h1M9 17h1M12 17h4',
  bolt: 'M13 2L4 14h7l-1 8 9-12h-7z',
  flame: 'M12 22c4 0 7-3 7-7 0-4-3-6-4-10-2 2-3 4-3 6-1-1-2-2-2-4-3 3-5 5-5 8 0 4 3 7 7 7z',
  check: 'M5 12l5 5 9-10',
  lock: 'M6 11h12v10H6zM8 11V7a4 4 0 018 0v4',
  play: 'M7 4l13 8-13 8z',
  replay: 'M4 12a8 8 0 108-8H7M7 1L4 4l3 3',
  layers: 'M12 3l9 5-9 5-9-5zM3 13l9 5 9-5',
  filter: 'M4 5h16l-6 8v6l-4-2v-4z',
  photo: 'M3 7h4l2-3h6l2 3h4v13H3zM12 17a4 4 0 100-8 4 4 0 000 8z',
  friends: 'M9 11a3.5 3.5 0 100-7 3.5 3.5 0 000 7zM2 20c0-3.5 3.1-5.5 7-5.5s7 2 7 5.5M16.5 4.3a3.5 3.5 0 010 6.4M18.5 14.8c2 .7 3.5 2.4 3.5 5.2',
  coin: 'M12 3a9 9 0 100 18 9 9 0 000-18zM12 7v10M9.5 9.5c0-1 1-1.8 2.5-1.8s2.5.7 2.5 1.8-1 1.5-2.5 1.8-2.5.8-2.5 1.9 1 1.8 2.5 1.8 2.5-.7 2.5-1.8',
  chat: 'M4 5h16v11H9l-5 4z',
  send: 'M4 12l16-8-6 16-2-7z',
  car: 'M3 14l2-5h14l2 5v4H3zM6 18v2M18 18v2M7 14h.01M17 14h.01',
  blaster: 'M3 10h12l3-3h3v6h-3l-3-3M6 10v6h3v-6',
  next: 'M9 5l7 7-7 7',
  globe: 'M12 3a9 9 0 100 18 9 9 0 000-18zM3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18',
};

export function Icon({ name, size = 20, label }: { name: string; size?: number; label?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden={label ? undefined : true} role={label ? 'img' : undefined} aria-label={label}>
      <path d={ICONS[name] ?? ''} />
    </svg>
  );
}

export function Sheet({ title, onClose, children, wide, id }: { title: string; onClose: () => void; children: ReactNode; wide?: boolean; id?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null;
    ref.current?.focus();
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', key);
    return () => { window.removeEventListener('keydown', key); prev?.focus?.(); };
  }, [onClose]);
  return (
    <div className="scrim" onClick={onClose}>
      <div className={`sheet ${wide ? 'wide' : ''}`} role="dialog" aria-modal="true" aria-label={title} tabIndex={-1} ref={ref} onClick={(e) => e.stopPropagation()} id={id}>
        <header className="sheet-head">
          <h2>{title}</h2>
          <button className="icon-btn" onClick={onClose} aria-label="Close"><Icon name="close" /></button>
        </header>
        <div className="sheet-body">{children}</div>
      </div>
    </div>
  );
}

export interface Toast { id: number; text: string; tone: 'xp' | 'level' | 'city' | 'info' | 'comeback' }
let toastSeq = 0;
const toastListeners = new Set<(t: Toast) => void>();
export function toast(text: string, tone: Toast['tone'] = 'info') {
  const t = { id: ++toastSeq, text, tone };
  for (const l of toastListeners) l(t);
}
export function Toasts() {
  const [items, setItems] = useState<Toast[]>([]);
  useEffect(() => {
    const on = (t: Toast) => {
      setItems((x) => [...x.slice(-2), t]);
      setTimeout(() => setItems((x) => x.filter((y) => y.id !== t.id)), 3800);
    };
    toastListeners.add(on);
    return () => { toastListeners.delete(on); };
  }, []);
  return (
    <div className="toasts" role="status" aria-live="polite">
      {items.map((t) => <div key={t.id} className={`toast ${t.tone}`}>{t.text}</div>)}
    </div>
  );
}

/** Flat portrait used in lite mode and as a fallback when WebGL is unavailable. */
export function MentorFace({ m, size = 56, talking }: { m: MentorProfile; size?: number; talking?: boolean }) {
  if (m.portraits?.neutral) return <img src={talking && m.portraits.talk ? m.portraits.talk : m.portraits.neutral} alt={m.name} width={size} height={size} className="mentor-img" />;
  const L = m.look;
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" role="img" aria-label={m.name} className={`mentor-face ${talking ? 'talking' : ''}`}>
      <circle cx="32" cy="32" r="32" fill="var(--face-bg)" />
      <path d="M10 64c2-13 11-18 22-18s20 5 22 18z" fill={L.outfit} />
      <path d="M26 46h12l-6 7z" fill={L.accent} />
      <ellipse cx="32" cy="29" rx="12" ry="14" fill={L.skin} />
      {L.hairStyle === 'curls' && <g fill={L.hair}>{[0, 1, 2, 3, 4, 5, 6].map((i) => <circle key={i} cx={21 + i * 3.7} cy={17 + (i % 2) * 2} r="5" />)}</g>}
      {L.hairStyle === 'ponytail' && <g fill={L.hair}><path d="M19 28c0-11 6-15 13-15s13 4 13 15c-2-6-7-9-13-9s-11 3-13 9z" /><path d="M42 16c6 2 8 9 6 18-1 4-3 6-5 7 1-6 1-12-3-18z" /></g>}
      {L.hairStyle === 'bun' && <g fill={L.hair}><path d="M19 27c0-10 6-14 13-14s13 4 13 14c-3-5-8-7-13-7s-10 2-13 7z" /><circle cx="32" cy="12" r="5" /></g>}
      {L.hairStyle === 'cap' && <path d="M20 24c1-8 6-11 12-11s11 3 12 11c-4-3-8-4-12-4s-8 1-12 4z" fill={L.hair} />}
      {L.hairStyle === 'short' && <path d="M20 25c0-9 6-12 12-12s12 3 12 12c-3-4-7-6-12-6s-9 2-12 6z" fill={L.hair} />}
      {L.hairStyle === 'short' && L.cap && <g fill={L.cap}><path d="M19 22c0-8 6-11 13-11s13 3 13 11z" /><rect x="28" y="20" width="20" height="3" rx="1.5" /></g>}
      {L.hairStyle === 'long' && <path d="M18 44V26c0-10 6-14 14-14s14 4 14 14v18h-5V27c-3-4-6-6-9-6s-6 2-9 6v17z" fill={L.hair} />}
      {L.hairStyle === 'scarf' && <path d="M16 46c0-6 1-24 4-28 3-5 7-7 12-7s9 2 12 7c3 4 4 22 4 28-4 3-9 4-16 4s-12-1-16-4zM22 28c1 7 5 12 10 12s9-5 10-12c0-6-4-10-10-10s-10 4-10 10z" fill={L.scarf ?? '#6b4a8a'} fillRule="evenodd" />}
      {L.hat === 'doppi' && <g><rect x="21" y="11" width="22" height="8" rx="2" fill="#1d1d1f" /><path d="M24 15h3M30 15h4M37 15h3" stroke="#f3f0e6" strokeWidth="1.5" /></g>}
      {L.beard && <path d="M22 33c2 9 6 12 10 12s8-3 10-12c-3 3-6 4-10 4s-7-1-10-4z" fill={L.hair} />}
      {L.young && <g fill="#f0a3a0" opacity="0.45"><ellipse cx="24" cy="34" rx="3" ry="1.8" /><ellipse cx="40" cy="34" rx="3" ry="1.8" /></g>}
      <circle cx="27" cy="29" r={L.young ? 1.9 : 1.6} fill="#1c1c1c" />
      <circle cx="37" cy="29" r={L.young ? 1.9 : 1.6} fill="#1c1c1c" />
      {L.young && <g fill="#fff"><circle cx="27.6" cy="28.4" r="0.55" /><circle cx="37.6" cy="28.4" r="0.55" /></g>}
      {L.glasses && <g fill="none" stroke="#202428" strokeWidth="1.4"><circle cx="27" cy="29" r="4" /><circle cx="37" cy="29" r="4" /><path d="M31 29h2" /></g>}
      <path className="mouth" d={talking ? 'M28 36q4 4 8 0' : 'M28 36q4 2 8 0'} stroke="#7a3b2e" strokeWidth="1.6" fill="none" strokeLinecap="round" />
    </svg>
  );
}

/** English label with a small translated line underneath. */
export function Bi({ en, tr, lang }: { en: string; tr?: string; lang: Lang }) {
  return <span className="bi"><span>{en}</span>{tr && tr !== en && <small lang={lang}>{tr}</small>}</span>;
}

export function useReducedMotion(setting: 'auto' | 'on' | 'off'): boolean {
  const [sys, setSys] = useState(() => typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches);
  useEffect(() => {
    if (typeof matchMedia === 'undefined') return;
    const mq = matchMedia('(prefers-reduced-motion: reduce)');
    const on = () => setSys(mq.matches);
    mq.addEventListener?.('change', on);
    return () => mq.removeEventListener?.('change', on);
  }, []);
  return setting === 'on' ? true : setting === 'off' ? false : sys;
}

/** Splits a passage into tokens so the player can select exact words. */
export function tokenize(text: string): { t: string; start: number; end: number; word: boolean }[] {
  const out: { t: string; start: number; end: number; word: boolean }[] = [];
  const re = /(\s+|[^\s]+)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) out.push({ t: m[0], start: m.index, end: m.index + m[0].length, word: !/^\s+$/.test(m[0]) });
  return out;
}

/** Renders passage text with [[underline]] markers and line breaks. */
export function RichText({ text }: { text: string }) {
  const parts = text.split(/(\[\[[^\]]+\]\])/g);
  return (
    <>
      {parts.map((p, i) => p.startsWith('[[') ? <u key={i}>{p.slice(2, -2)}</u> : p.split('\n').map((line, j, arr) => <span key={`${i}-${j}`}>{line}{j < arr.length - 1 && <br />}</span>))}
    </>
  );
}
