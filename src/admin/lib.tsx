// Ilm 1600 admin: API client, hash router and shared UI pieces.
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';

// ------------------------------------------------------------------ API
export type Perm = 'content.edit' | 'content.import' | 'content.publish' | 'release.rollback' | 'reports.review' | 'players.view' | 'players.manage' | 'players.sensitive' | 'staff.manage' | 'rules.edit' | 'audit.view';
export interface Me { user: { id: string; username: string; displayName: string; mustChangePassword?: boolean }; role: 'owner' | 'admin' | 'editor'; perms: Perm[] }
export class ApiError extends Error { constructor(message: string, public status: number, public data: Record<string, unknown>) { super(message); } }

export async function api<T = Record<string, unknown>>(path: string, opts: { method?: string; body?: unknown } = {}): Promise<T> {
  const r = await fetch(`/api${path}`, {
    method: opts.method ?? (opts.body !== undefined ? 'POST' : 'GET'),
    credentials: 'same-origin',
    headers: opts.body !== undefined ? { 'content-type': 'application/json', 'x-ilm': '1' } : {},
    body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
  });
  const data = (await r.json().catch(() => ({}))) as Record<string, unknown>;
  if (!r.ok) throw new ApiError(String(data.error ?? `Request failed (${r.status})`), r.status, data);
  return data as T;
}

/** Loads data for a page; `reload` refetches. */
export function useLoad<T>(path: string | null, deps: unknown[] = []) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const seq = useRef(0);
  const reload = useCallback(async () => {
    if (!path) return;
    const n = ++seq.current;
    setLoading(true);
    try { const d = await api<T>(path); if (n === seq.current) { setData(d); setError(null); } }
    catch (e) { if (n === seq.current) setError((e as Error).message); }
    finally { if (n === seq.current) setLoading(false); }
  }, [path]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { reload(); }, [reload, ...deps]); // eslint-disable-line react-hooks/exhaustive-deps
  return { data, error, loading, reload, setData };
}

// ------------------------------------------------------------------ router
export interface Route { path: string; parts: string[]; params: URLSearchParams }
function parse(): Route {
  const h = location.hash.replace(/^#/, '') || '/overview';
  const [p, q = ''] = h.split('?');
  return { path: p, parts: p.split('/').filter(Boolean), params: new URLSearchParams(q) };
}
export function useRoute(): Route {
  const [r, setR] = useState(parse);
  useEffect(() => { const on = () => setR(parse()); window.addEventListener('hashchange', on); return () => window.removeEventListener('hashchange', on); }, []);
  return r;
}
export function go(path: string, params?: Record<string, string | number | undefined | null> | URLSearchParams) {
  const q = params instanceof URLSearchParams ? params : new URLSearchParams(Object.entries(params ?? {}).filter(([, v]) => v !== undefined && v !== null && v !== '').map(([k, v]) => [k, String(v)]));
  const s = q.toString();
  location.hash = `${path}${s ? `?${s}` : ''}`;
}
/** Lists remember their filters: opening a record and coming back restores them. */
export function rememberList(key: string) { try { sessionStorage.setItem(`ilm-admin-list:${key}`, location.hash); } catch { /* private mode */ } }
export function backToList(key: string, fallback: string) {
  let h: string | null = null;
  try { h = sessionStorage.getItem(`ilm-admin-list:${key}`); } catch { h = null; }
  location.hash = h ?? fallback;
}
export function setParam(r: Route, key: string, value: string | null) {
  const p = new URLSearchParams(r.params);
  if (value) p.set(key, value); else p.delete(key);
  if (key !== 'page') p.delete('page');
  go(r.path, p);
}

// ------------------------------------------------------------------ toasts
let pushToast: (t: { text: string; kind: 'ok' | 'err' }) => void = () => undefined;
export const notify = (text: string, kind: 'ok' | 'err' = 'ok') => pushToast({ text, kind });
export function Toasts() {
  const [list, setList] = useState<{ id: number; text: string; kind: 'ok' | 'err' }[]>([]);
  useEffect(() => {
    pushToast = (t) => { const id = Date.now() + Math.random(); setList((l) => [...l, { ...t, id }]); setTimeout(() => setList((l) => l.filter((x) => x.id !== id)), t.kind === 'err' ? 7000 : 3500); };
  }, []);
  return <div className="adm-toasts" role="status" aria-live="polite">{list.map((t) => <button key={t.id} className={`adm-toast ${t.kind}`} onClick={() => setList((l) => l.filter((x) => x.id !== t.id))} title="Dismiss">{t.text}</button>)}</div>;
}

// ------------------------------------------------------------------ UI pieces
export const fmtDate = (t?: number | null) => (t ? new Date(t).toLocaleString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '—');
export const fmtDay = (t?: number | null) => (t ? new Date(t).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : '—');
export const n = (x: number) => x.toLocaleString('en-US');

export function Page({ title, sub, actions, children }: { title: string; sub?: ReactNode; actions?: ReactNode; children: ReactNode }) {
  useEffect(() => { document.title = `${title} · Ilm 1600 Admin`; }, [title]);
  return (
    <main className="page">
      <header className="page-head"><div><h1>{title}</h1>{sub && <p className="sub">{sub}</p>}</div>{actions && <div className="actions">{actions}</div>}</header>
      {children}
    </main>
  );
}
export function Panel({ title, actions, children, className = '' }: { title?: ReactNode; actions?: ReactNode; children: ReactNode; className?: string }) {
  return <section className={`panel ${className}`}>{(title || actions) && <header className="panel-head">{title && <h2>{title}</h2>}{actions}</header>}{children}</section>;
}
export function Badge({ kind, children }: { kind: string; children: ReactNode }) { return <span className={`badge b-${kind}`}>{children}</span>; }
export const STATUS_LABEL: Record<string, string> = { draft: 'Draft', published: 'Published', changed: 'Changed', archived: 'Archived', withdrawing: 'Withdrawing', new: 'New', unchanged: 'Unchanged', conflict: 'Conflict', invalid: 'Invalid', created: 'Created', updated: 'Updated', rejected: 'Rejected', skipped: 'Skipped', 'conflict-skipped': 'Conflict skipped' };
export function Status({ s }: { s: string }) { return <Badge kind={s}>{STATUS_LABEL[s] ?? s}</Badge>; }

export function Select({ label, value, onChange, options, empty, className = '' }: { label?: string; value: string; onChange: (v: string) => void; options: [string, string][]; empty?: string; className?: string }) {
  const el = <select value={value} onChange={(e) => onChange(e.target.value)} aria-label={label}>{empty !== undefined && <option value="">{empty}</option>}{options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>;
  return label ? <label className={`field ${className}`}><span>{label}</span>{el}</label> : el;
}
export function Text({ label, value, onChange, placeholder, area, rows = 3, className = '', type = 'text', required, hint }: { label: string; value: string; onChange: (v: string) => void; placeholder?: string; area?: boolean; rows?: number; className?: string; type?: string; required?: boolean; hint?: ReactNode }) {
  return (
    <label className={`field ${className}`}>
      <span>{label}{required && <i className="req" aria-label="required">*</i>}</span>
      {area ? <textarea rows={rows} value={value} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} /> : <input type={type} value={value} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} />}
      {hint && <small className="hint">{hint}</small>}
    </label>
  );
}

export function Dialog({ title, onClose, children, wide }: { title: string; onClose: () => void; children: ReactNode; wide?: boolean }) {
  useEffect(() => { const k = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); }; window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k); }, [onClose]);
  return (
    <div className="dlg-scrim" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className={`dlg ${wide ? 'wide' : ''}`} role="dialog" aria-modal="true" aria-label={title}>
        <header><h2>{title}</h2><button className="x" onClick={onClose} aria-label="Close">×</button></header>
        <div className="dlg-body">{children}</div>
      </div>
    </div>
  );
}

/** Asks for a reason (and optionally a typed confirmation) before a sensitive action. */
export function ReasonDialog({ title, body, confirmLabel, confirmWord, onSubmit, onClose, danger }: { title: string; body?: ReactNode; confirmLabel: string; confirmWord?: string; danger?: boolean; onSubmit: (reason: string, typed: string) => Promise<void>; onClose: () => void }) {
  const [reason, setReason] = useState('');
  const [typed, setTyped] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const okToGo = reason.trim().length >= 3 && (!confirmWord || typed.trim().toLowerCase() === confirmWord.toLowerCase());
  return (
    <Dialog title={title} onClose={onClose}>
      {body}
      <Text label="Reason (kept in the audit log)" value={reason} onChange={setReason} area rows={2} required />
      {confirmWord && <Text label={`Type ${confirmWord} to confirm`} value={typed} onChange={setTyped} required />}
      {err && <p className="err" role="alert">{err}</p>}
      <div className="row">
        <button className={`btn ${danger ? 'danger' : 'primary'}`} disabled={!okToGo || busy} onClick={async () => { setBusy(true); setErr(null); try { await onSubmit(reason.trim(), typed.trim()); onClose(); } catch (e) { setErr((e as Error).message); } finally { setBusy(false); } }}>{busy ? 'Working…' : confirmLabel}</button>
        <button className="btn" onClick={onClose}>Cancel</button>
      </div>
    </Dialog>
  );
}

export function Pager({ page, size, total, onPage }: { page: number; size: number; total: number; onPage: (p: number) => void }) {
  const pages = Math.max(1, Math.ceil(total / size));
  if (pages <= 1) return null;
  return <nav className="pager" aria-label="Pages"><button className="btn sm" disabled={page <= 0} onClick={() => onPage(page - 1)}>Previous</button><span>Page {page + 1} of {pages}</span><button className="btn sm" disabled={page >= pages - 1} onClick={() => onPage(page + 1)}>Next</button></nav>;
}

export function Empty({ children }: { children: ReactNode }) { return <p className="empty">{children}</p>; }
export function Loading() { return <p className="loading-line">Loading…</p>; }
export function ErrorLine({ error }: { error: string | null }) { return error ? <p className="err" role="alert">{error}</p> : null; }

export function download(name: string, data: unknown) {
  const blob = new Blob([typeof data === 'string' ? data : JSON.stringify(data, null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
}

export const SECTION_LABEL: Record<string, string> = { math: 'Math', rw: 'English' };
export const DOMAINS: Record<string, [string, string][]> = {
  math: [['algebra', 'Algebra'], ['advanced-math', 'Advanced Math'], ['psda', 'Problem-Solving & Data'], ['geometry-trig', 'Geometry & Trigonometry']],
  rw: [['information-ideas', 'Information & Ideas'], ['craft-structure', 'Craft & Structure'], ['expression-ideas', 'Expression of Ideas'], ['conventions', 'Standard English Conventions']],
};
export const DOMAIN_LABEL: Record<string, string> = Object.fromEntries([...DOMAINS.math, ...DOMAINS.rw]);
export const CITY_LABEL: Record<string, string> = { tashkent: 'Tashkent', astana: 'Astana', dubai: 'Dubai', london: 'London', newyork: 'New York' };
