import { useSyncExternalStore } from 'react';
import { buildBank } from '../content/bank';
import { MISSIONS } from '../content/cities';
import { applyAction, createInitialState, normalizeState, type Action, type ActionResult, type GameContext } from '../engine/game';
import { newId } from '../engine/rules';
import type { MissionDef } from '../engine/types';
import type { PlayerState, PublicQuestion, Question } from '../engine/types';
import { toPublic } from '../engine/types';

export const STORAGE_KEY = 'ilm1600.v1';
export type StoreMode = 'device' | 'account' | 'sandbox';
export type SaveStatus = 'saved' | 'saving' | 'offline' | 'unavailable';

interface AppConfig {
  /** Base URL of the Ilm 1600 API. Defaults to the same server that serves the game. */
  apiBase?: string;
  /** Optional time zone to use for new accounts. */
  timeZone?: string;
}

const config: AppConfig = (globalThis as { ILM1600_CONFIG?: AppConfig }).ILM1600_CONFIG ?? {};
export const API = config.apiBase ?? '/api';
export const bank = buildBank();

export function publicQuestion(id: string): PublicQuestion | undefined {
  const q = bank.get(id);
  return q ? toPublic(q) : undefined;
}

// ---------------------------------------------------------------------------
// Accounts

export interface User { id: string; username: string; displayName: string; email: string | null; createdAt: number; mustChangePassword?: boolean; role?: string }
type AuthReply = { ok: true; user: User } | { ok: false; error: string; field?: string };

async function call(path: string, init: RequestInit = {}): Promise<Response> {
  return fetch(`${API}${path}`, {
    credentials: 'same-origin',
    ...init,
    headers: { ...(init.method === 'POST' ? { 'content-type': 'application/json', 'x-ilm': '1' } : {}), ...previewHeader(), ...(init.headers ?? {}) },
  });
}

/** True when the Ilm 1600 server is reachable (accounts available). */
export async function serverAvailable(): Promise<boolean> {
  try {
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), 4000);
    const r = await call('/health', { signal: ctl.signal });
    clearTimeout(t);
    if (!r.ok) return false;
    const j = (await r.json()) as { app?: string };
    return j.app === 'Ilm 1600';
  } catch {
    return false;
  }
}

/** Student reports and journey events (account mode only; previews and demos never send them). */
export async function report(b: Record<string, unknown>): Promise<{ ok: true } | { ok: false; error: string }> {
  try {
    const r = await call('/journey/report', { method: 'POST', body: JSON.stringify(b) });
    if (r.ok) return { ok: true };
    return { ok: false, error: ((await r.json().catch(() => ({}))) as { error?: string }).error ?? 'Could not send the report.' };
  } catch { return { ok: false, error: 'You seem to be offline. Try again in a moment.' }; }
}
export function trackEvent(b: { kind: 'city_enter' | 'mission_view' | 'asset_error' | 'step_view'; city?: string; missionId?: string; step?: string; device?: string; lang?: string; detail?: string }) {
  call('/journey/event', { method: 'POST', body: JSON.stringify(b) }).catch(() => undefined);
}

export const auth = {
  async changePassword(current: string, next: string): Promise<AuthReply> {
    return reply(await call('/auth/password', { method: 'POST', body: JSON.stringify({ current, next }) }));
  },
  async me(): Promise<User | null> {
    try {
      const r = await call('/auth/me');
      return r.ok ? ((await r.json()) as { user: User }).user : null;
    } catch {
      return null;
    }
  },
  async signIn(username: string, password: string): Promise<AuthReply> {
    return reply(await call('/auth/signin', { method: 'POST', body: JSON.stringify({ username, password }) }));
  },
  async signUp(b: { username: string; password: string; displayName: string; email?: string; language: string }): Promise<AuthReply> {
    const timeZone = config.timeZone ?? Intl.DateTimeFormat().resolvedOptions().timeZone;
    return reply(await call('/auth/signup', { method: 'POST', body: JSON.stringify({ ...b, timeZone }) }));
  },
  async signOut() {
    await call('/auth/signout', { method: 'POST' }).catch(() => undefined);
  },
};

async function reply(r: Response): Promise<AuthReply> {
  try {
    const j = (await r.json()) as { user?: User; error?: string; field?: string };
    if (r.ok && j.user) return { ok: true, user: j.user };
    return { ok: false, error: j.error ?? `Something went wrong (${r.status}).`, field: j.field };
  } catch {
    return { ok: false, error: 'Could not reach the server.' };
  }
}

// ---------------------------------------------------------------------------
// Game state store

export class JourneyStore {
  private state: PlayerState;
  private listeners = new Set<() => void>();
  status: SaveStatus = 'saved';
  private queue: Promise<unknown> = Promise.resolve();
  onSignedOut?: () => void;

  /** Admin previews run draft missions on an isolated test player: nothing reaches the server. */
  public missionsOverride?: MissionDef[];
  constructor(public mode: StoreMode, initial: PlayerState, private extra: Question[] = []) {
    this.state = initial;
  }

  ctx(): GameContext {
    return { bank: this.extra.length ? buildBank(this.extra) : bank, missions: this.missionsOverride ?? MISSIONS, now: Date.now() };
  }

  getState = () => this.state;
  subscribe = (fn: () => void) => { this.listeners.add(fn); return () => this.listeners.delete(fn); };
  private emit() { for (const l of this.listeners) l(); }

  /** Actions are applied one at a time, in order. */
  dispatch(action: Action): Promise<ActionResult> {
    const run = this.queue.then(() => (this.mode === 'account' ? this.remote(action) : this.local(action)));
    this.queue = run.catch(() => undefined);
    return run;
  }

  private local(action: Action): ActionResult {
    const { state, result } = applyAction(this.state, action, this.ctx());
    if (state !== this.state) {
      this.state = state;
      if (this.mode === 'device') this.persist();
      this.emit();
    }
    return result;
  }

  private async remote(action: Action): Promise<ActionResult> {
    this.status = 'saving';
    this.emit();
    // Retries reuse the same action (same attempt id); the server answers duplicates with the stored result.
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        const res = await call('/journey/action', { method: 'POST', body: JSON.stringify({ action }) });
        if (res.status === 401) { this.onSignedOut?.(); return { ok: false, error: 'Please sign in again.' }; }
        if (!res.ok && res.status < 500) { const j = await res.json().catch(() => ({})); return { ok: false, error: (j as { error?: string }).error ?? `Error ${res.status}` }; }
        if (!res.ok) throw new Error(String(res.status));
        const body = (await res.json()) as { state: PlayerState; result: ActionResult };
        this.state = body.state;
        this.status = 'saved';
        this.emit();
        return body.result;
      } catch {
        await new Promise((r) => setTimeout(r, 400 * (attempt + 1)));
      }
    }
    this.status = 'offline';
    this.emit();
    return { ok: false, error: 'Could not reach the server. Your answer was not lost — try again.' };
  }

  private persist() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(this.state));
      this.status = 'saved';
    } catch {
      this.status = 'unavailable';
    }
  }

  /** Reload the saved journey (account mode): the server changed it, e.g. a team answer was applied. */
  async refresh() {
    if (this.mode !== 'account') return;
    const run = this.queue.then(async () => {
      const r = await call('/journey/state');
      if (!r.ok) return;
      const s = normalizeState(await r.json(), Date.now());
      if (s) { this.state = s; this.emit(); }
    });
    this.queue = run.catch(() => undefined);
    return run;
  }

  /** Replace the whole state (sandbox presets only). */
  replace(s: PlayerState) {
    if (this.mode !== 'sandbox') return;
    this.state = s;
    this.emit();
  }
}

/** Signed-in student: progress lives in the server database, scored server-side. */
export async function createAccountStore(): Promise<JourneyStore> {
  const mod = (await import('../content/bank')) as { loadPublicBank?: (base: string) => Promise<void>; pinRelease?: (base: string, release: number, qids: string[]) => Promise<void> };
  if (mod.loadPublicBank) await mod.loadPublicBank(API);
  const r = await call('/journey/state');
  if (!r.ok) throw new Error(r.status === 401 ? 'signed-out' : r.status === 403 ? 'password' : 'state');
  const s = normalizeState(await r.json(), Date.now());
  if (!s) throw new Error('state');
  // An unfinished mission keeps the content version it started with.
  const run = s.activeRunId ? s.runs[s.activeRunId] : undefined;
  const { liveRelease } = await import('../content/live');
  if (run?.release && run.release !== liveRelease() && mod.pinRelease) {
    await mod.pinRelease(API, run.release, run.steps.filter((x) => x.kind === 'question').map((x) => (x as { qid: string }).qid)).catch(() => undefined);
  }
  return new JourneyStore('account', s);
}

/** Demo without a server: progress is saved in this browser only. */
export function createDeviceStore(): JourneyStore {
  const now = Date.now();
  let saved: PlayerState | null = null;
  let status: SaveStatus = 'saved';
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    saved = raw ? normalizeState(JSON.parse(raw), now) : null;
  } catch {
    status = 'unavailable';
  }
  const store = new JourneyStore('device', saved ?? createInitialState(newId('player'), now, config.timeZone));
  store.status = status;
  return store;
}

export function useJourney(store: JourneyStore): PlayerState {
  return useSyncExternalStore(store.subscribe, store.getState, store.getState);
}

/** Staff preview (opened from Admin → Multiplayer): nothing is charged or saved. Set by `?preview=1`. */
export function previewMode(): boolean {
  try {
    if (typeof location !== 'undefined' && new URLSearchParams(location.search).get('preview') === '1') sessionStorage.setItem('ilm-preview', '1');
    return sessionStorage.getItem('ilm-preview') === '1';
  } catch { return false; }
}
export const previewHeader = (): Record<string, string> => (previewMode() ? { 'x-ilm-preview': '1' } : {});
