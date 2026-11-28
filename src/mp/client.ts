// Live connection to the Ilm 1600 multiplayer server: group, chat, team missions, cars and the arena.
import type { Appearance } from '../content/appearance';
import { previewHeader, previewMode } from '../ui/store';

export interface MpMember { id: string; name: string; appearance: Appearance | null; online: boolean; ready: boolean; host: boolean; eligible: { ok: boolean; reason?: string } | null; role: string | null }
export interface TogetherView { qid: string; phase: 'answering' | 'discuss' | 'done'; firstAt: number | null; skipped: string[]; submitted: string[]; answers: Record<string, string>; votes: Record<string, string>; agreed: string | null; results: Record<string, { initialCorrect: boolean; credited: boolean; assisted: boolean }> }
export interface SessionView {
  id: string; missionId: string; title: string; city: string; pattern: 'together' | 'roles'; status: string; startedAt: number;
  participants: string[]; roles: Record<string, string>; dropped: string[];
  together: Record<string, TogetherView>; gates: Record<string, { reached: string[]; open: boolean; firstAt?: number; skipped: string[] }>;
  progress: Record<string, { step: number; of: number }>; completed: string[]; hostTimeoutSec: number;
}
export interface CarView { rentalId: string; ownerId: string; ownerName: string; type: string; name: string; color: string; seats: ({ id: string; name: string } | null)[]; city: string; x: number; z: number; h: number; endsAt: number; kind?: 'rental' | 'course'; damage?: { front: number; rear: number; left: number; right: number }; parked?: boolean }
export interface ArenaView { id: string; state: 'waiting' | 'playing' | 'ended'; startsAt: number; endsAt: number; score: { A: number; B: number }; scoreLimit: number; winner: 'A' | 'B' | 'draw' | null; players: { id: string; name: string; alive: boolean; away?: boolean; tags: number; tagged: number; blaster: string; color: string; team: 'A' | 'B' }[] }
export interface MpGroup { id: string; code: string; inviteExpiresAt: number; maxSize: number; hostId: string; you: string; members: MpMember[]; select: { city: string; missionId: string; pattern: 'together' | 'roles' } | null; session: SessionView | null; cars: CarView[]; arena: ArenaView | null }
export interface ChatMsg { id: number; uid: string | null; name: string | null; kind: 'text' | 'quick' | 'system'; text: string; at: number }
export interface Features { coop: boolean; chat: boolean; rentals: boolean; police: boolean; arena: boolean; course?: boolean; quick: Record<string, string>; groupSize: number; handling?: 'gentle' | 'standard' | 'sporty'; intensity?: number; graphicsDefault?: 'auto' | 'low' | 'high'; preview?: boolean }
export interface RemotePos { uid: string; city: string; x: number; z: number; h: number; s: number; at: number }
export interface Shot { sid: string; from: string; x: number; z: number; h: number; color: string; effect: string; hit: string | null; target: string | null; dist: number; impact: { x: number; z: number; kind: string }; team: 'A' | 'B'; at: number }

type Reply = { ok: true } | { ok: false; error: string };

async function api<T>(path: string, body?: unknown): Promise<T> {
  const res = await fetch(`/api${path}`, { method: body === undefined ? 'GET' : 'POST', credentials: 'same-origin', headers: { ...(body === undefined ? {} : { 'content-type': 'application/json', 'x-ilm': '1' }), ...previewHeader() }, body: body === undefined ? undefined : JSON.stringify(body) });
  const j = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) throw Object.assign(new Error(j.error ?? `Error ${res.status}`), { status: res.status, data: j });
  return j;
}
export const newRequestId = () => (crypto.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`).replace(/[^\w-]/g, '');

export class MpClient {
  ws: WebSocket | null = null;
  connected = false;
  you = '';
  features: Features = { coop: false, chat: false, rentals: false, police: false, arena: false, quick: {}, groupSize: 4 };
  group: MpGroup | null = null;
  messages: ChatMsg[] = [];
  unread = 0;
  chatOpen = false;
  coins = 0;
  positions = new Map<string, RemotePos>();
  carPoses = new Map<string, { x: number; z: number; h: number; s: number; st?: number; f?: number; at: number }>();
  onCarRecovered?: (e: { rentalId: string; x: number; z: number; h: number }) => void;
  /** Shared impact outcomes the server confirmed (same id and damage for everyone involved). */
  impacts: { id: string; rentalId: string; strength: number; side: string; damage: CarView['damage']; at: number }[] = [];
  onCarImpact?: (e: { rentalId: string; strength: number; mat: string; x: number; z: number; by: string }) => void;
  soloCars: CarView[] = [];
  arena: ArenaView | null = null;
  arenaJoined = false;
  /** The braking test this student is in (table, whose turn, pending reading). */
  brake: { runId: string; state: unknown } | null = null;
  arenaTeam: 'A' | 'B' = 'A';
  arenaSpawnAt = 0;
  /** Training-target hits so far (the warm-up asks for three). */
  practice = 0;
  denied: { sid: string; at: number } | null = null;
  /** Blaster energy as the server last reported it. */
  energy = 100;
  arenaSpawn: { x: number; z: number } | null = null;
  shots: Shot[] = [];
  respawns: { uid: string; x: number; z: number; at: number }[] = [];
  notice: string | null = null;
  /** Server asked the game to reload the journey (team answers applied, mission started). */
  onState?: () => void;
  onToast?: (text: string) => void;
  onCarEnd?: (e: { rentalId: string; reason: string; occupants: string[] }) => void;
  private listeners = new Set<() => void>();
  private version = 0;
  private pending = new Map<string, (r: Reply) => void>();
  private rid = 0;
  private retry = 0;
  private closed = false;
  private lastPos = 0;

  subscribe = (fn: () => void) => { this.listeners.add(fn); return () => { this.listeners.delete(fn); }; };
  getVersion = () => this.version;
  private emit() { this.version++; for (const l of this.listeners) l(); }
  /** Leaves the arena on this device straight away, even if the server can't be reached. */
  leaveArenaHere() { if (!this.arenaJoined) return; this.arenaJoined = false; this.arena = null; this.emit(); }

  connect() {
    this.closed = false;
    const proto = location.protocol === 'https:' ? 'wss' : 'ws';
    const ws = new WebSocket(`${proto}://${location.host}/api/mp/ws${previewMode() ? '?preview=1' : ''}`);
    this.ws = ws;
    ws.onopen = () => { this.connected = true; this.retry = 0; this.emit(); };
    ws.onmessage = (e) => { try { this.onMessage(JSON.parse(String(e.data))); } catch { /* ignore bad frames */ } };
    ws.onclose = () => {
      this.connected = false;
      for (const [, res] of this.pending) res({ ok: false, error: 'Connection lost — reconnecting.' });
      this.pending.clear();
      this.emit();
      if (this.closed) return;
      // Brief disconnects: come back to the same group, chat and mission step.
      const wait = Math.min(10_000, 800 * 2 ** this.retry++);
      setTimeout(() => { if (!this.closed) this.connect(); }, wait);
    };
  }
  close() { this.closed = true; this.ws?.close(); }

  private onMessage(m: Record<string, unknown>) {
    switch (m.t) {
      case 'welcome':
        this.you = String(m.you); this.features = m.features as Features; this.coins = Number(m.coins) || 0;
        // A dropped connection takes a player out of the arena on the server; follow it after reconnecting.
        if (!m.inArena && this.arenaJoined) { this.arenaJoined = false; this.arena = null; this.notice = 'You were disconnected, so you left the arena.'; }
        // Back within the grace period: rejoin the same round, team and score.
        if (m.inArena) setTimeout(() => this.send({ t: 'arena.resume' }), 0);
        break;
      case 'features': this.features = m.features as Features; break;
      case 'coins': this.coins = Number(m.coins) || 0; break;
      case 'group': {
        const g = m.group as MpGroup | null;
        if (g && this.group?.id !== g.id) { this.messages = []; this.unread = 0; }
        this.group = g;
        if (!g) { this.messages = []; this.positions.clear(); }
        break;
      }
      case 'history': {
        const list = m.messages as ChatMsg[];
        if (m.older) this.messages = [...list.filter((x) => !this.messages.some((y) => y.id === x.id)), ...this.messages];
        else this.messages = list;
        break;
      }
      case 'chat': {
        const msg = m.msg as ChatMsg;
        if (!this.messages.some((x) => x.id === msg.id)) this.messages = [...this.messages, msg].slice(-300);
        if (!this.chatOpen && msg.uid !== this.you) this.unread++;
        break;
      }
      case 'chat.hidden': this.messages = this.messages.filter((x) => x.id !== Number(m.id)); break;
      case 'removed': case 'left':
        this.group = null; this.messages = []; this.positions.clear(); this.unread = 0;
        this.notice = m.t === 'removed' ? 'You were removed from the group. Its chat is no longer available to you.' : null;
        if (m.t === 'removed') this.onToast?.('You were removed from the group.');
        break;
      case 'pos': {
        this.positions.set(String(m.uid), { uid: String(m.uid), city: String(m.city), x: Number(m.x), z: Number(m.z), h: Number(m.h), s: Number(m.s), at: performance.now() });
        return; // high-frequency: read by the 3D loop, no re-render
      }
      case 'state': this.onState?.(); return;
      case 'car': {
        const car = m.car as CarView;
        if (this.group?.cars) this.group = { ...this.group, cars: [...this.group.cars.filter((c) => c.rentalId !== car.rentalId), car] };
        this.soloCars = [...this.soloCars.filter((c) => c.rentalId !== car.rentalId), car];
        this.carPoses.set(car.rentalId, { x: car.x, z: car.z, h: car.h, s: 0, at: performance.now() });
        break;
      }
      case 'car.pose': this.carPoses.set(String(m.rentalId), { x: Number(m.x), z: Number(m.z), h: Number(m.h), s: Number(m.s), st: Number(m.st) || 0, f: Number(m.f) || 0, at: performance.now() }); return;
      case 'car.recovered': {
        const e = { rentalId: String(m.rentalId), x: Number(m.x), z: Number(m.z), h: Number(m.h) };
        this.carPoses.set(e.rentalId, { x: e.x, z: e.z, h: e.h, s: 0, at: performance.now() });
        this.onCarRecovered?.(e);
        return;
      }
      case 'car.impact': {
        const id = String(m.rentalId), dmg = m.damage as CarView['damage'];
        const patch = (c: CarView) => (c.rentalId === id ? { ...c, damage: dmg } : c);
        this.soloCars = this.soloCars.map(patch);
        if (this.group) this.group = { ...this.group, cars: this.group.cars.map(patch) };
        this.impacts.push({ id: String(m.id), rentalId: id, strength: Number(m.strength), side: String(m.side), damage: dmg, at: performance.now() });
        if (this.impacts.length > 30) this.impacts.shift();
        this.onCarImpact?.({ rentalId: id, strength: Number(m.strength), mat: String(m.mat), x: Number(m.x), z: Number(m.z), by: String(m.by ?? '') });
        break;
      }
      case 'car.end': {
        const id = String(m.rentalId);
        if (!m.parked) {
          this.soloCars = this.soloCars.filter((c) => c.rentalId !== id);
          if (this.group) this.group = { ...this.group, cars: this.group.cars.filter((c) => c.rentalId !== id) };
        }
        this.onCarEnd?.({ rentalId: id, reason: String(m.reason), occupants: (m.occupants as string[]) ?? [] });
        break;
      }
      case 'arena': this.arena = m.arena as ArenaView; break;
      case 'arena.joined': this.arenaJoined = true; this.arenaSpawn = m.spawn as { x: number; z: number }; this.arenaTeam = m.team === 'B' ? 'B' : 'A'; this.practice = Number(m.practice) || 0; this.arenaSpawnAt = performance.now(); break;
      case 'arena.practice': this.practice = Number(m.count) || 0; break;
      case 'arena.denied': this.denied = { sid: String(m.sid), at: performance.now() }; this.energy = Number(m.energy) || 0; break;
      case 'arena.closed': this.arenaJoined = false; this.arena = null; this.notice = String(m.reason ?? ''); break;
      case 'arena.pos': this.positions.set(`arena:${m.uid}`, { uid: String(m.uid), city: 'arena', x: Number(m.x), z: Number(m.z), h: Number(m.h), s: Number(m.s), at: performance.now() }); return;
      case 'arena.shot': this.shots.push({ ...(m as unknown as Shot), at: performance.now() }); if (this.shots.length > 40) this.shots.shift(); return;
      case 'arena.respawn': this.respawns.push({ uid: String(m.uid), x: Number(m.x), z: Number(m.z), at: performance.now() }); return;
      case 'ack': { const r = this.pending.get(String(m.rid)); if (r) { this.pending.delete(String(m.rid)); r(m.error ? { ok: false, error: String(m.error) } : { ok: true }); } return; }
      case 'error': this.onToast?.(String(m.error)); return;
      case 'toast': this.onToast?.(String(m.text)); return;
      case 'brake.state': this.brake = { runId: String(m.runId), state: m.state }; break;
      default: return;
    }
    this.emit();
  }

  /** Sends a message and waits for the server's answer. */
  request(m: Record<string, unknown>, timeoutMs = 8000): Promise<Reply> {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return Promise.resolve({ ok: false, error: 'Not connected yet — trying again.' });
    const rid = `r${++this.rid}`;
    return new Promise((resolve) => {
      this.pending.set(rid, resolve);
      this.ws!.send(JSON.stringify({ ...m, rid }));
      setTimeout(() => { if (this.pending.delete(rid)) resolve({ ok: false, error: 'No answer from the server. Try again.' }); }, timeoutMs);
    });
  }
  send(m: Record<string, unknown>) { if (this.ws?.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify(m)); }

  setChatOpen(open: boolean) { this.chatOpen = open; if (open) this.unread = 0; this.emit(); }
  dismissNotice() { this.notice = null; this.emit(); }

  sendPos(city: string, x: number, z: number, h: number, s: number, arena = false) {
    const t = performance.now();
    if (t - this.lastPos < 110) return;
    this.lastPos = t;
    this.send({ t: arena ? 'arena.pos' : 'pos', city, x: Math.round(x * 100) / 100, z: Math.round(z * 100) / 100, h: Math.round(h * 1000) / 1000, s: Math.round(s * 10) / 10 });
  }

  // ---- HTTP calls
  createGroup() { return api<{ groupId: string; code: string }>('/mp/groups', {}); }
  join(code: string) { return api<{ groupId: string; code: string }>('/mp/join', { code }); }
  profile() { return api<{ appearance: Appearance | null; nameplate: 'display' | 'username'; displayName: string; username: string; coins: number; inventory: string[]; features: Features }>('/mp/profile'); }
  saveProfile(appearance: Appearance, nameplate: 'display' | 'username') { return api<{ ok: true }>('/mp/profile', { appearance, nameplate }); }
  shop() { return api<{ coins: number; items: { id: string; name: string; price: number; color: string; effect: string }[]; cars: { id: string; name: string; seats: number; price: number; color: string }[]; rentalMinutes: number; owned: string[]; rental: { id: string; carType: string; endsAt: number } | null }>('/mp/shop'); }
  buy(itemId: string, requestId: string) { return api<{ ok: true; balance: number; repeated: boolean }>('/mp/shop/buy', { itemId, requestId }); }
  rent(carId: string, requestId: string, city: string) { return api<{ ok: true; balance: number; car: CarView | null }>('/mp/shop/rent', { carId, requestId, city }); }
  ledger() { return api<{ coins: number; entries: { id: number; delta: number; balance_after: number; kind: string; detail: Record<string, unknown>; at: number }[] }>('/mp/ledger'); }
  history(groupId: string) { return api<{ messages: ChatMsg[] }>(`/mp/groups/${groupId}/messages`); }

  get isHost() { return !!this.group && this.group.hostId === this.you; }
  memberName(uid: string) { return this.group?.members.find((m) => m.id === uid)?.name ?? 'Teammate'; }
  allCars(): CarView[] { const list = [...(this.group?.cars ?? []), ...this.soloCars]; return list.filter((c, i) => list.findIndex((x) => x.rentalId === c.rentalId) === i); }
}
