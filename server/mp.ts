// Multiplayer: private groups with chat, co-op missions, synced avatars, Ilm Coins, the shop,
// rental cars and the opt-in blaster arena. Every rule that matters is enforced here, on the server.
import { randomBytes, randomUUID } from 'node:crypto';
import type { IncomingMessage } from 'node:http';
import type { Duplex } from 'node:stream';
import { APPEARANCE_OPTIONS, type Appearance } from '../src/content/appearance';
import { assignRoles, ROLE_PLANS, roleSteps, togetherSteps, type CoopPattern } from '../src/content/coop';
import { applyAction, validateResponse, type Action } from '../src/engine/game';
import { isCityUnlocked } from '../src/engine/levels';
import { buildMissionSteps } from '../src/engine/missions';
import { rng } from '../src/engine/rules';
import type { CityId, MissionRun, PlayerState, StepDef } from '../src/engine/types';
import type { Actor, Content } from './content';
import type { Db, UserRow } from './db';
import { acceptWebSocket, type WsConn } from './ws';
import { TASHKENT, brakingQuestions, inBox, inCourse, plausibleRun, show1, type HandlingPreset } from '../src/content/drive';
import { ARENA, BLASTER, rayCircle, rayCover, type Team } from '../src/content/arena-layout';

// ------------------------------------------------------------------ configuration
export interface ShopItem { id: string; kind: 'blaster'; name: string; price: number; color: string; effect: 'plain' | 'trail' | 'sparkle'; enabled: boolean }
export interface CarType { id: string; name: string; seats: number; price: number; color: string; enabled: boolean }
export interface MpConfig {
  /** rentals = city driving; course = the closed course with car-to-car contact. */
  features: { coop: boolean; chat: boolean; rentals: boolean; police: boolean; arena: boolean; course: boolean };
  groupSize: number;
  inviteHours: number;
  chatRetentionDays: number;
  chatPerMinute: number;
  hostTimeoutSec: number;
  coins: { easy: number; medium: number; hard: number; missionBonus: number; coopBonus: number; comeback: number; minScored: number };
  shop: ShopItem[];
  cars: CarType[];
  rentalMinutes: number;
  arena: { roundSeconds: number; respawnSeconds: number; maxPlayers: number; scoreLimit: number };
  drive: { handling: HandlingPreset; intensity: number; courseCarMinutes: number; graphicsDefault: 'auto' | 'low' | 'high' };
}
export const DEFAULT_MP_CONFIG: MpConfig = {
  // Co-op and chat can go live first; the optional activities stay off until the Owner turns them on.
  features: { coop: true, chat: true, rentals: false, police: false, arena: false, course: false },
  groupSize: 4,
  inviteHours: 24,
  chatRetentionDays: 30,
  chatPerMinute: 12,
  hostTimeoutSec: 60,
  coins: { easy: 3, medium: 5, hard: 8, missionBonus: 10, coopBonus: 10, comeback: 15, minScored: 2 },
  shop: [
    { id: 'blaster-splash', kind: 'blaster', name: 'Splash blaster', price: 10, color: '#2f9bff', effect: 'plain', enabled: true },
    { id: 'blaster-comet', kind: 'blaster', name: 'Comet blaster', price: 25, color: '#ff7a2f', effect: 'trail', enabled: true },
    { id: 'blaster-aurora', kind: 'blaster', name: 'Aurora blaster', price: 40, color: '#a55cff', effect: 'sparkle', enabled: true },
  ],
  // One convincing rental sedan first (driver plus three passengers).
  cars: [{ id: 'sedan', name: 'Rental sedan', seats: 4, price: 15, color: '#d7263d', enabled: true }],
  rentalMinutes: 10,
  arena: { roundSeconds: 120, respawnSeconds: 2, maxPlayers: 8, scoreLimit: 10 },
  drive: { handling: 'standard', intensity: 1, courseCarMinutes: 15, graphicsDefault: 'auto' },
};

export const QUICK_MESSAGES: Record<string, string> = {
  ready: 'I’m ready',
  station: 'Meet at the station',
  explain: 'Can you explain that step?',
  wait: 'Wait for me, please',
  thanks: 'Thanks!',
  done: 'My part is done',
};

const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const APPEARANCE = APPEARANCE_OPTIONS;

function cleanAppearance(a: unknown): Appearance | null {
  if (!a || typeof a !== 'object') return null;
  const x = a as Record<string, unknown>;
  const pick = <K extends keyof typeof APPEARANCE>(k: K) => { const v = x[k]; return typeof v === 'string' && (APPEARANCE[k] as readonly string[]).includes(v) ? v : null; };
  const fields = ['preset', 'body', 'face', 'skin', 'hairStyle', 'hair', 'outfit', 'top', 'bottom'] as const;
  const out: Record<string, unknown> = {};
  for (const f of fields) { const v = pick(f); if (!v) return null; out[f] = v; }
  const acc = Array.isArray(x.accessories) ? [...new Set(x.accessories.filter((v): v is string => typeof v === 'string' && (APPEARANCE.accessories as readonly string[]).includes(v)))] : [];
  out.accessories = acc.slice(0, 4);
  return out as unknown as Appearance;
}

// ------------------------------------------------------------------ types
interface Pos { city: string; x: number; z: number; h: number; s: number; at: number; arena?: boolean }
interface Conn { ws: WsConn; uid: string; groupId: string | null; pos?: Pos; lastPos: number; lastFire: number }
interface TogetherState { qid: string; phase: 'answering' | 'discuss' | 'done'; answers: Record<string, string>; votes: Record<string, string>; agreed?: string; firstAt?: number; skipped: string[]; results?: Record<string, { initialCorrect: boolean; credited: boolean; assisted: boolean }> }
interface GateState { reached: string[]; open: boolean; firstAt?: number; skipped: string[] }
export interface Session {
  id: string; groupId: string; missionId: string; title: string; city: CityId; pattern: CoopPattern; startedAt: number;
  status: 'active' | 'complete' | 'ended';
  participants: string[]; roles: Record<string, string>; runIds: Record<string, string>; dropped: string[];
  together: Record<string, TogetherState>; gates: Record<string, GateState>;
  progress: Record<string, { step: number; of: number }>; completed: string[];
}
interface Damage { front: number; rear: number; left: number; right: number }
interface CarLive { rentalId: string; ownerId: string; type: string; name: string; color: string; seats: (string | null)[]; city: string; x: number; z: number; h: number; s: number; st: number; f: number; endsAt: number; groupId: string | null; kind: 'rental' | 'course'; damage: Damage; lastImpactAt: number; lastRecoverAt: number; impacts: { by: string; other?: string; at: number; id: string }[]; emptySince?: number }
interface ArenaPlayer { x: number; z: number; h: number; alive: boolean; respawnAt: number; tags: number; tagged: number; blaster: string; color: string; team: Team; energy: number; lastE: number; lastShot: number; sids: Set<string>; away: number; practice: number }
interface ArenaLive { id: string; groupId: string; state: 'waiting' | 'playing' | 'ended'; startsAt: number; endsAt: number; players: Map<string, ArenaPlayer>; score: Record<Team, number>; winner: Team | 'draw' | null }
interface Live {
  id: string; code: string; hostId: string; maxSize: number; inviteExpiresAt: number;
  members: string[]; ready: Set<string>;
  select: { city: CityId; missionId: string; pattern: CoopPattern } | null;
  eligible: Record<string, { ok: boolean; reason?: string }>;
  session: Session | null;
  arena: ArenaLive | null;
  hostAwayTimer: NodeJS.Timeout | null;
}
type Res = { status: number; body: unknown };

export interface MpDeps {
  db: Db;
  content: Content;
  loadState: (uid: string, now: number) => PlayerState;
  saveState: (uid: string, s: PlayerState, now: number) => void;
  serial: <T>(key: string, fn: () => Promise<T> | T) => Promise<T>;
  userForRequest: (req: IncomingMessage) => UserRow | null;
}

export function createMultiplayer(deps: MpDeps) {
  const { content } = deps;
  const raw = content.db;
  raw.exec(`
    CREATE TABLE IF NOT EXISTS mp_profiles (user_id TEXT PRIMARY KEY, appearance TEXT, nameplate TEXT NOT NULL DEFAULT 'display', updated_at INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS brake_tests (key TEXT PRIMARY KEY, data TEXT NOT NULL, updated_at INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS mp_generated (key TEXT PRIMARY KEY, user_id TEXT NOT NULL, qid TEXT NOT NULL, stem TEXT NOT NULL, answer TEXT NOT NULL, accepted TEXT NOT NULL, work TEXT NOT NULL, created_at INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS mp_groups (id TEXT PRIMARY KEY, code TEXT NOT NULL, host_id TEXT NOT NULL, max_size INTEGER NOT NULL, created_at INTEGER NOT NULL, invite_expires_at INTEGER NOT NULL, closed_at INTEGER, session TEXT);
    CREATE UNIQUE INDEX IF NOT EXISTS mp_groups_code ON mp_groups(code) WHERE closed_at IS NULL;
    CREATE TABLE IF NOT EXISTS mp_members (group_id TEXT NOT NULL, user_id TEXT NOT NULL, joined_at INTEGER NOT NULL, left_at INTEGER, removed_by TEXT, PRIMARY KEY (group_id, user_id, joined_at));
    CREATE INDEX IF NOT EXISTS mp_members_user ON mp_members(user_id, left_at);
    CREATE TABLE IF NOT EXISTS mp_messages (id INTEGER PRIMARY KEY AUTOINCREMENT, group_id TEXT NOT NULL, user_id TEXT, kind TEXT NOT NULL, text TEXT NOT NULL, at INTEGER NOT NULL, hidden INTEGER NOT NULL DEFAULT 0);
    CREATE INDEX IF NOT EXISTS mp_messages_group ON mp_messages(group_id, id);
    CREATE TABLE IF NOT EXISTS mp_mutes (user_id TEXT NOT NULL, muted_id TEXT NOT NULL, PRIMARY KEY (user_id, muted_id));
    CREATE TABLE IF NOT EXISTS mp_reports (id INTEGER PRIMARY KEY AUTOINCREMENT, group_id TEXT NOT NULL, message_id INTEGER NOT NULL, reporter_id TEXT NOT NULL, reported_id TEXT, reason TEXT NOT NULL, context TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'open', at INTEGER NOT NULL, handled_by TEXT, handled_at INTEGER, note TEXT);
    CREATE TABLE IF NOT EXISTS mp_roles (user_id TEXT NOT NULL, mission_id TEXT NOT NULL, role TEXT NOT NULL, session_id TEXT NOT NULL, at INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS mp_coop_results (session_id TEXT NOT NULL, user_id TEXT NOT NULL, step_id TEXT NOT NULL, qid TEXT NOT NULL, initial TEXT, team TEXT, initial_correct INTEGER, credited INTEGER, assisted INTEGER, at INTEGER NOT NULL, PRIMARY KEY (session_id, user_id, step_id));
    CREATE TABLE IF NOT EXISTS coin_balance (user_id TEXT PRIMARY KEY, balance INTEGER NOT NULL DEFAULT 0);
    CREATE TABLE IF NOT EXISTS coin_ledger (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id TEXT NOT NULL, delta INTEGER NOT NULL, balance_after INTEGER NOT NULL, kind TEXT NOT NULL, ref TEXT NOT NULL UNIQUE, detail TEXT NOT NULL DEFAULT '{}', at INTEGER NOT NULL, by TEXT);
    CREATE INDEX IF NOT EXISTS coin_ledger_user ON coin_ledger(user_id, id);
    CREATE TABLE IF NOT EXISTS coin_inventory (user_id TEXT NOT NULL, item_id TEXT NOT NULL, acquired_at INTEGER NOT NULL, ref TEXT NOT NULL, PRIMARY KEY (user_id, item_id));
    CREATE TABLE IF NOT EXISTS mp_rentals (id TEXT PRIMARY KEY, user_id TEXT NOT NULL, group_id TEXT, car_type TEXT NOT NULL, city TEXT NOT NULL, started_at INTEGER NOT NULL, ends_at INTEGER NOT NULL, ended_at INTEGER, ref TEXT NOT NULL UNIQUE, price INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS mp_arena_results (id TEXT PRIMARY KEY, group_id TEXT NOT NULL, ended_at INTEGER NOT NULL, scores TEXT NOT NULL);
  `);
  const tx = <T,>(fn: () => T): T => content.tx(fn);
  const now = () => Date.now();

  // ---------------------------------------------------------------- config
  let config: MpConfig = loadConfig();
  function loadConfig(): MpConfig {
    const r = raw.prepare("SELECT value AS v FROM meta WHERE key = 'mp_config'").get() as { v: string } | undefined;
    if (!r) return structuredClone(DEFAULT_MP_CONFIG);
    try {
      const c = JSON.parse(r.v) as Partial<MpConfig>;
      const out = { ...structuredClone(DEFAULT_MP_CONFIG), ...c, features: { ...DEFAULT_MP_CONFIG.features, ...c.features }, coins: { ...DEFAULT_MP_CONFIG.coins, ...c.coins }, arena: { ...DEFAULT_MP_CONFIG.arena, ...c.arena }, drive: { ...DEFAULT_MP_CONFIG.drive, ...c.drive } };
      // The first fleet (compact and van) is replaced by the rental sedan unless staff have edited it.
      if (out.cars.every((x) => ['compact', 'van'].includes(x.id))) out.cars = structuredClone(DEFAULT_MP_CONFIG.cars);
      return out;
    } catch { return structuredClone(DEFAULT_MP_CONFIG); }
  }
  function saveConfig(c: MpConfig) {
    raw.prepare("INSERT INTO meta(key, value) VALUES('mp_config', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").run(JSON.stringify(c));
    config = c;
    // Switching a feature off takes effect for everyone at once.
    if (!c.features.arena) for (const g of live.values()) if (g.arena) endArena(g, 'The arena was closed.');
    if (!c.features.rentals) for (const car of [...cars.values()]) {
      endCar(car, 'Car rentals were switched off. You are back on foot, and your coins are back.');
      const r = raw.prepare('SELECT price FROM mp_rentals WHERE id = ?').get(car.rentalId) as { price: number } | undefined;
      if (r && r.price > 0) ledger(car.ownerId, r.price, 'shop.refund', `refund:${car.rentalId}`, { rentalId: car.rentalId, carId: car.type, reason: 'Car rentals were switched off.' });
    }
    for (const c0 of conns.values()) c0.ws.send({ t: 'features', features: publicFeatures(cfgFor(c0.uid), previewUsers.has(c0.uid)) });
  }
  // Staff preview: an Admin or Owner tries draft settings on their own connection. Nothing they rent or
  // buy touches coins, and their preview group is closed to students (and vice versa).
  const previewUsers = new Set<string>();
  const previewCfg = new Map<string, MpConfig>();
  const cfgFor = (uid: string) => (previewUsers.has(uid) ? previewCfg.get(uid) ?? config : config);
  const publicFeatures = (c: MpConfig = config, preview = false) => ({ ...c.features, quick: QUICK_MESSAGES, groupSize: c.groupSize, handling: c.drive.handling, intensity: c.drive.intensity, graphicsDefault: c.drive.graphicsDefault, scoreLimit: c.arena.scoreLimit, preview });

  // ---------------------------------------------------------------- identity
  const userCache = new Map<string, { at: number; u: UserRow | undefined }>();
  const userOf = (id: string) => {
    const c = userCache.get(id);
    if (c && now() - c.at < 10_000) return c.u;
    const u = deps.db.userById(id);
    userCache.set(id, { at: now(), u });
    return u;
  };
  function profileOf(uid: string): { appearance: Appearance | null; nameplate: 'display' | 'username' } {
    const r = raw.prepare('SELECT appearance, nameplate FROM mp_profiles WHERE user_id = ?').get(uid) as { appearance: string | null; nameplate: string } | undefined;
    return { appearance: r?.appearance ? (JSON.parse(r.appearance) as Appearance) : null, nameplate: r?.nameplate === 'username' ? 'username' : 'display' };
  }
  /** What appears above an avatar and in chat: the chosen display name or username — never an email or id. */
  function nameOf(uid: string): string {
    const u = userOf(uid);
    if (!u) return 'Student';
    return profileOf(uid).nameplate === 'username' ? `@${u.username}` : u.display_name;
  }
  const memberInfo = (g: Live, uid: string) => ({
    id: uid, name: nameOf(uid), appearance: profileOf(uid).appearance,
    online: online(uid), ready: g.ready.has(uid) || g.hostId === uid, host: g.hostId === uid,
    eligible: g.eligible[uid] ?? null, role: g.session?.roles[uid] ?? null,
  });

  // ---------------------------------------------------------------- coins
  const balanceOf = (uid: string) => (raw.prepare('SELECT balance FROM coin_balance WHERE user_id = ?').get(uid) as { balance: number } | undefined)?.balance ?? 0;
  /** Adds or spends coins once per ref; a repeated ref returns the original entry and changes nothing. */
  function ledger(uid: string, delta: number, kind: string, ref: string, detail: Record<string, unknown>, by: string | null = null): { ok: true; balance: number; entry: { id: number; delta: number; detail: Record<string, unknown> }; repeated: boolean } | { ok: false; error: string; balance: number } {
    return tx(() => {
      const prev = raw.prepare('SELECT id, delta, detail, user_id FROM coin_ledger WHERE ref = ?').get(ref) as { id: number; delta: number; detail: string; user_id: string } | undefined;
      if (prev) return { ok: true as const, balance: balanceOf(uid), entry: { id: prev.id, delta: prev.delta, detail: JSON.parse(prev.detail) }, repeated: true };
      const bal = balanceOf(uid);
      if (bal + delta < 0) return { ok: false as const, error: `Not enough Ilm Coins: this costs ${-delta} and you have ${bal}.`, balance: bal };
      raw.prepare('INSERT INTO coin_balance(user_id, balance) VALUES(?, ?) ON CONFLICT(user_id) DO UPDATE SET balance = excluded.balance').run(uid, bal + delta);
      const r = raw.prepare('INSERT INTO coin_ledger(user_id, delta, balance_after, kind, ref, detail, at, by) VALUES(?,?,?,?,?,?,?,?)').run(uid, delta, bal + delta, kind, ref, JSON.stringify(detail), now(), by);
      sendUser(uid, { t: 'coins', coins: bal + delta });
      return { ok: true as const, balance: bal + delta, entry: { id: Number(r.lastInsertRowid), delta, detail }, repeated: false };
    });
  }
  /** Coins for a finished mission: newly credited answers, recovering a missed skill, and taking part. */
  function awardForMission(uid: string, s: PlayerState, run: MissionRun) {
    const ref = `mission:${uid}:${run.id}`;
    const prev = raw.prepare('SELECT detail FROM coin_ledger WHERE ref = ?').get(ref) as { detail: string } | undefined;
    if (prev) return { ...(JSON.parse(prev.detail) as { lines: { label: string; coins: number }[]; total: number }), balance: balanceOf(uid), repeated: true };
    const c = config.coins;
    const attempts = Object.values(s.attempts).filter((a) => a.runId === run.id);
    const lines: { label: string; coins: number }[] = [];
    const byDiff: Record<string, number> = { easy: 0, medium: 0, hard: 0 };
    for (const a of attempts) if (a.credited) { const q = content.live.bank.get(a.qid); byDiff[q?.difficulty ?? 'easy']++; }
    for (const d of ['easy', 'medium', 'hard'] as const) if (byDiff[d]) lines.push({ label: `${byDiff[d]} new correct ${d} answer${byDiff[d] === 1 ? '' : 's'}`, coins: byDiff[d] * c[d] });
    const comebacks = attempts.filter((a) => a.comeback).length;
    if (comebacks) lines.push({ label: `Recovered a missed skill${comebacks > 1 ? ` ×${comebacks}` : ''}`, coins: comebacks * c.comeback });
    const scored = attempts.filter((a) => a.mode === 'scored').length;
    if (scored >= c.minScored) lines.push({ label: 'Mission completed', coins: c.missionBonus });
    if (run.coop && scored >= 1) lines.push({ label: 'Teamwork', coins: c.coopBonus });
    const total = lines.reduce((n, l) => n + l.coins, 0);
    if (!total) return { lines, total: 0, balance: balanceOf(uid), repeated: false };
    const r = ledger(uid, total, run.coop ? 'reward.coop' : 'reward.mission', ref, { lines, total, missionId: run.missionId, runId: run.id });
    return { lines, total, balance: r.balance, repeated: false };
  }

  // ---------------------------------------------------------------- live state
  const conns = new Map<number, Conn>();
  const byUser = new Map<string, Set<Conn>>();
  const live = new Map<string, Live>();
  const cars = new Map<string, CarLive>();
  const online = (uid: string) => (byUser.get(uid)?.size ?? 0) > 0;
  const sendUser = (uid: string, msg: unknown) => { for (const c of byUser.get(uid) ?? []) c.ws.send(msg); };
  const toGroup = (g: Live, msg: unknown, except?: string) => { for (const uid of g.members) if (uid !== except) for (const c of byUser.get(uid) ?? []) if (c.groupId === g.id) c.ws.send(msg); };

  function activeGroupOf(uid: string): string | null {
    const r = raw.prepare('SELECT m.group_id FROM mp_members m JOIN mp_groups g ON g.id = m.group_id WHERE m.user_id = ? AND m.left_at IS NULL AND g.closed_at IS NULL ORDER BY m.joined_at DESC LIMIT 1').get(uid) as { group_id: string } | undefined;
    return r?.group_id ?? null;
  }
  const isMember = (groupId: string, uid: string) => !!raw.prepare('SELECT 1 FROM mp_members WHERE group_id = ? AND user_id = ? AND left_at IS NULL').get(groupId, uid);
  function getLive(groupId: string): Live | null {
    const have = live.get(groupId);
    if (have) return have;
    const r = raw.prepare('SELECT * FROM mp_groups WHERE id = ? AND closed_at IS NULL').get(groupId) as { id: string; code: string; host_id: string; max_size: number; invite_expires_at: number; session: string | null } | undefined;
    if (!r) return null;
    const members = (raw.prepare('SELECT user_id FROM mp_members WHERE group_id = ? AND left_at IS NULL ORDER BY joined_at').all(groupId) as { user_id: string }[]).map((m) => m.user_id);
    const g: Live = { id: r.id, code: r.code, hostId: r.host_id, maxSize: r.max_size, inviteExpiresAt: r.invite_expires_at, members, ready: new Set(), select: null, eligible: {}, session: r.session ? (JSON.parse(r.session) as Session) : null, arena: null, hostAwayTimer: null };
    if (g.session && g.session.status !== 'active') g.session = null;
    live.set(groupId, g);
    return g;
  }
  const persistSession = (g: Live) => raw.prepare('UPDATE mp_groups SET session = ? WHERE id = ?').run(g.session ? JSON.stringify(g.session) : null, g.id);

  function snapshot(g: Live, forUid: string) {
    return {
      id: g.id, code: g.code, inviteExpiresAt: g.inviteExpiresAt, maxSize: g.maxSize, hostId: g.hostId, you: forUid,
      members: g.members.map((uid) => memberInfo(g, uid)),
      select: g.select, session: g.session ? sessionView(g.session, forUid) : null,
      cars: [...cars.values()].filter((c) => c.groupId === g.id).map(carView),
      arena: g.arena ? arenaView(g.arena) : null,
    };
  }
  const pushGroup = (g: Live) => { for (const uid of g.members) for (const c of byUser.get(uid) ?? []) if (c.groupId === g.id) c.ws.send({ t: 'group', group: snapshot(g, uid) }); };

  // ---------------------------------------------------------------- chat
  const chatTimes = new Map<string, number[]>();
  const muted = (uid: string) => new Set((raw.prepare('SELECT muted_id FROM mp_mutes WHERE user_id = ?').all(uid) as { muted_id: string }[]).map((r) => r.muted_id));
  const msgView = (m: { id: number; user_id: string | null; kind: string; text: string; at: number }) => ({ id: m.id, uid: m.user_id, name: m.user_id ? nameOf(m.user_id) : null, kind: m.kind, text: m.text, at: m.at });
  function postMessage(g: Live, uid: string | null, kind: 'text' | 'quick' | 'system', text: string) {
    const at = now();
    const r = raw.prepare('INSERT INTO mp_messages(group_id, user_id, kind, text, at) VALUES(?,?,?,?,?)').run(g.id, uid, kind, text, at);
    const msg = msgView({ id: Number(r.lastInsertRowid), user_id: uid, kind, text, at });
    for (const m of g.members) {
      if (uid && muted(m).has(uid)) continue;
      for (const c of byUser.get(m) ?? []) if (c.groupId === g.id) c.ws.send({ t: 'chat', msg });
    }
    return msg;
  }
  function history(groupId: string, uid: string, before?: number) {
    const since = now() - config.chatRetentionDays * 86_400_000;
    const rows = raw.prepare(`SELECT id, user_id, kind, text, at FROM mp_messages WHERE group_id = ? AND hidden = 0 AND at >= ? ${before ? 'AND id < ?' : ''} ORDER BY id DESC LIMIT 60`)
      .all(...(before ? [groupId, since, before] : [groupId, since])) as { id: number; user_id: string | null; kind: string; text: string; at: number }[];
    const m = muted(uid);
    return rows.reverse().filter((r) => !r.user_id || !m.has(r.user_id)).map(msgView);
  }
  // Retention: old messages are deleted (a report keeps its own copy of the context).
  setInterval(() => { raw.prepare('DELETE FROM mp_messages WHERE at < ?').run(now() - config.chatRetentionDays * 86_400_000); }, 3600_000).unref();

  // ---------------------------------------------------------------- groups
  function makeCode() { let s = ''; const b = randomBytes(6); for (let i = 0; i < 6; i++) s += CODE_ALPHABET[b[i] % CODE_ALPHABET.length]; return s; }
  function leaveGroup(uid: string, groupId: string, removedBy: string | null) {
    const g = getLive(groupId);
    raw.prepare('UPDATE mp_members SET left_at = ?, removed_by = ? WHERE group_id = ? AND user_id = ? AND left_at IS NULL').run(now(), removedBy, groupId, uid);
    if (!g) return;
    g.members = g.members.filter((m) => m !== uid);
    g.ready.delete(uid);
    // Their live connection to the group (and so to its chat) ends immediately.
    for (const c of byUser.get(uid) ?? []) if (c.groupId === groupId) { c.groupId = null; c.ws.send({ t: removedBy ? 'removed' : 'left', groupId }); }
    if (g.session && g.session.participants.includes(uid) && !g.session.dropped.includes(uid)) { g.session.dropped.push(uid); advanceSession(g); }
    if (g.arena) { g.arena.players.delete(uid); if (g.arena.players.size === 0) endArena(g); }
    for (const car of cars.values()) if (car.groupId === groupId) { const i = car.seats.indexOf(uid); if (i >= 0 && car.ownerId !== uid) { car.seats[i] = null; } }
    for (const car of [...cars.values()]) if (car.ownerId === uid && car.groupId === groupId) car.groupId = null;
    if (!g.members.length) { raw.prepare('UPDATE mp_groups SET closed_at = ? WHERE id = ?').run(now(), groupId); live.delete(groupId); return; }
    if (g.hostId === uid) setHost(g, g.members.find(online) ?? g.members[0]);
    postMessage(g, null, 'system', `${nameOf(uid)} ${removedBy ? 'was removed from' : 'left'} the group.`);
    // A removed student saw the invite code in the lobby: change it, so they can't simply rejoin.
    if (removedBy) { rotateCode(g); postMessage(g, null, 'system', `The invite code changed to ${g.code}.`); }
    pushGroup(g);
  }
  function rotateCode(g: Live) {
    let code = makeCode();
    while (raw.prepare('SELECT 1 FROM mp_groups WHERE code = ? AND closed_at IS NULL').get(code)) code = makeCode();
    g.code = code; g.inviteExpiresAt = now() + config.inviteHours * 3600_000;
    raw.prepare('UPDATE mp_groups SET code = ?, invite_expires_at = ? WHERE id = ?').run(code, g.inviteExpiresAt, g.id);
  }
  function setHost(g: Live, uid: string) {
    g.hostId = uid;
    raw.prepare('UPDATE mp_groups SET host_id = ? WHERE id = ?').run(uid, g.id);
    postMessage(g, null, 'system', `${nameOf(uid)} is now the host.`);
  }
  function createGroup(uid: string): Res {
    const prev = activeGroupOf(uid);
    if (prev) leaveGroup(uid, prev, null);
    const id = randomUUID(), t = now();
    let code = makeCode();
    while (raw.prepare('SELECT 1 FROM mp_groups WHERE code = ? AND closed_at IS NULL').get(code)) code = makeCode();
    tx(() => {
      raw.prepare('INSERT INTO mp_groups(id, code, host_id, max_size, created_at, invite_expires_at) VALUES(?,?,?,?,?,?)').run(id, code, uid, config.groupSize, t, t + config.inviteHours * 3600_000);
      raw.prepare('INSERT INTO mp_members(group_id, user_id, joined_at) VALUES(?,?,?)').run(id, uid, t);
    });
    const g = getLive(id)!;
    attachConns(uid, g);
    postMessage(g, null, 'system', `${nameOf(uid)} created the group. Share the code ${code} with friends.`);
    pushGroup(g);
    return { status: 200, body: { groupId: id, code } };
  }
  function joinGroup(uid: string, codeIn: string): Res {
    if (previewUsers.has(uid)) return { status: 403, body: { error: 'A staff preview can’t join student groups — create a group in the preview instead.' } };
    const code = codeIn.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
    const r = raw.prepare('SELECT id, invite_expires_at FROM mp_groups WHERE code = ? AND closed_at IS NULL').get(code) as { id: string; invite_expires_at: number } | undefined;
    if (!r) return { status: 404, body: { error: 'That invite code doesn’t match an open group. Check it with your friend.' } };
    if (r.invite_expires_at < now()) return { status: 410, body: { error: 'This invite has expired. Ask the host for a new code.' } };
    const g = getLive(r.id)!;
    if (previewUsers.has(g.hostId)) return { status: 403, body: { error: 'That is a staff preview group.' } };
    if (g.members.includes(uid)) { attachConns(uid, g); pushGroup(g); return { status: 200, body: { groupId: g.id, code: g.code } }; }
    if (g.members.length >= g.maxSize) return { status: 409, body: { error: `This group is full (${g.maxSize} students).` } };
    const prev = activeGroupOf(uid);
    if (prev) leaveGroup(uid, prev, null);
    raw.prepare('INSERT INTO mp_members(group_id, user_id, joined_at) VALUES(?,?,?)').run(g.id, uid, now());
    g.members.push(uid);
    if (g.select) refreshEligibility(g);
    attachConns(uid, g);
    postMessage(g, null, 'system', `${nameOf(uid)} joined.`);
    pushGroup(g);
    return { status: 200, body: { groupId: g.id, code: g.code } };
  }
  function attachConns(uid: string, g: Live) {
    for (const c of byUser.get(uid) ?? []) {
      c.groupId = g.id;
      c.ws.send({ t: 'group', group: snapshot(g, uid) });
      c.ws.send({ t: 'history', groupId: g.id, messages: history(g.id, uid) });
    }
  }
  function refreshEligibility(g: Live) {
    if (!g.select) { g.eligible = {}; return; }
    const def = content.live.missions.find((m) => m.id === g.select!.missionId);
    for (const uid of g.members) {
      const s = deps.loadState(uid, now());
      if (!def) { g.eligible[uid] = { ok: false, reason: 'This mission is not available.' }; continue; }
      if (!isCityUnlocked(s, def.city)) { g.eligible[uid] = { ok: false, reason: `${def.city[0].toUpperCase()}${def.city.slice(1)} is not unlocked yet for this student.` }; continue; }
      const missing = (def.prerequisites ?? []).filter((p) => !s.completedMissions.includes(p));
      if (missing.length) { g.eligible[uid] = { ok: false, reason: `Needs “${content.live.missions.find((m) => m.id === missing[0])?.title ?? missing[0]}” first.` }; continue; }
      g.eligible[uid] = { ok: true, ...(s.completedMissions.includes(def.id) && def.steps ? { reason: 'Already completed: plays as practice.' } : {}) };
    }
  }

  // ---------------------------------------------------------------- co-op sessions
  function sessionView(s: Session, uid: string) {
    const tog: Record<string, unknown> = {};
    for (const [sid, t] of Object.entries(s.together)) {
      tog[sid] = {
        qid: t.qid, phase: t.phase, firstAt: t.firstAt ?? null, skipped: t.skipped,
        submitted: Object.keys(t.answers),
        // Individual choices stay private until everyone has answered.
        answers: t.phase === 'answering' ? (t.answers[uid] ? { [uid]: t.answers[uid] } : {}) : t.answers,
        votes: t.phase === 'answering' ? {} : t.votes,
        agreed: t.agreed ?? null,
        results: t.phase === 'done' ? t.results ?? {} : {},
      };
    }
    return { id: s.id, missionId: s.missionId, title: s.title, city: s.city, pattern: s.pattern, status: s.status, startedAt: s.startedAt, participants: s.participants, roles: s.roles, dropped: s.dropped, together: tog, gates: s.gates, progress: s.progress, completed: s.completed, hostTimeoutSec: config.hostTimeoutSec };
  }
  const pending = (s: Session, list: string[], skipped: string[]) => s.participants.filter((p) => !s.dropped.includes(p) && !skipped.includes(p) && !list.includes(p));

  async function startSession(g: Live, uid: string): Promise<Res> {
    if (!config.features.coop) return { status: 403, body: { error: 'Team missions are switched off right now.' } };
    if (g.hostId !== uid) return { status: 403, body: { error: 'Only the host can start the mission.' } };
    if (!g.select) return { status: 400, body: { error: 'Choose a mission first.' } };
    if (g.session && g.session.status === 'active') return { status: 409, body: { error: 'A team mission is already running.' } };
    refreshEligibility(g);
    const participants = g.members.filter((m) => online(m) && (g.ready.has(m) || m === g.hostId) && g.eligible[m]?.ok);
    if (participants.length < 2) return { status: 400, body: { error: 'At least two ready, eligible students need to be online to start.' } };
    const def = content.live.missions.find((m) => m.id === g.select!.missionId)!;
    const sid = randomUUID();
    const pattern: CoopPattern = g.select.pattern === 'roles' && ROLE_PLANS[def.id] ? 'roles' : 'together';
    const steps: Record<string, StepDef[]> = {};
    const roles: Record<string, string> = {};
    if (pattern === 'roles') {
      const plan = ROLE_PLANS[def.id];
      const hist: Record<string, Record<string, number>> = {};
      for (const p of participants) for (const r of raw.prepare('SELECT role, COUNT(*) AS n FROM mp_roles WHERE user_id = ? AND mission_id = ? GROUP BY role').all(p, def.id) as { role: string; n: number }[]) (hist[p] ??= {})[r.role] = r.n;
      const offset = (raw.prepare("SELECT COUNT(*) AS n FROM mp_roles WHERE session_id IN (SELECT DISTINCT session_id FROM mp_roles WHERE user_id = ?)").get(g.hostId) as { n: number }).n;
      Object.assign(roles, assignRoles(plan, participants, hist, offset));
      const tail = (def.steps ?? []).filter((x) => x.kind === 'unlock');
      for (const p of participants) steps[p] = roleSteps(plan, roles[p], tail);
    } else {
      const host = deps.loadState(g.hostId, now());
      const base = def.steps ?? buildMissionSteps(def, host, { bank: content.live.bank, missions: content.live.missions, now: now() }, rng(sid)).steps;
      const s = togetherSteps(def, base);
      for (const p of participants) steps[p] = s;
    }
    const session: Session = {
      id: sid, groupId: g.id, missionId: def.id, title: def.title, city: def.city, pattern, startedAt: now(), status: 'active',
      participants, roles, runIds: {}, dropped: [], together: {}, gates: {}, progress: {}, completed: [],
    };
    for (const p of participants) for (const st of steps[p]) {
      if (st.kind === 'question' && st.together) session.together[st.id] ??= { qid: st.qid, phase: 'answering', answers: {}, votes: {}, skipped: [] };
      if (st.kind === 'team') session.gates[st.id] ??= { reached: [], open: false, skipped: [] };
    }
    const failures: string[] = [];
    for (const p of participants) {
      const runId = `coop-${sid.slice(0, 8)}-${p.slice(-6)}`;
      const r = await deps.serial(p, () => {
        const t = now();
        const s = deps.loadState(p, t);
        const action: Action = { type: 'startMission', missionId: def.id, runId, steps: steps[p], coop: { session: sid, group: g.id, pattern, ...(roles[p] ? { role: roles[p] } : {}) } };
        const out = applyAction(s, action, content.ctxFor(s, action as { type: string }, t));
        if (out.result.ok) deps.saveState(p, out.state, t);
        return out.result;
      });
      if (!r.ok) failures.push(`${nameOf(p)}: ${r.error}`);
      else { session.runIds[p] = runId; session.progress[p] = { step: 0, of: steps[p].length }; }
    }
    if (failures.length) return { status: 400, body: { error: `Could not start for everyone — ${failures.join('; ')}` } };
    for (const p of participants) if (roles[p]) raw.prepare('INSERT INTO mp_roles(user_id, mission_id, role, session_id, at) VALUES(?,?,?,?,?)').run(p, def.id, roles[p], sid, now());
    g.session = session;
    g.ready.clear();
    persistSession(g);
    postMessage(g, null, 'system', `Team mission started: ${def.title}${pattern === 'roles' ? ` — ${participants.map((p) => `${nameOf(p)} (${ROLE_PLANS[def.id].roles.find((r) => r.id === roles[p])?.title})`).join(', ')}` : ' — answer each question on your own first, then agree together'}.`);
    for (const p of participants) sendUser(p, { t: 'state' });
    pushGroup(g);
    return { status: 200, body: { sessionId: sid } };
  }

  /** Applies each student's own private answer (credit is theirs alone), then records any assisted correction as practice. */
  async function finalizeTogether(g: Live, s: Session, stepId: string) {
    const t = s.together[stepId];
    if (!t || t.phase === 'done') return;
    const counts: Record<string, number> = {};
    for (const v of Object.values(t.votes)) counts[v] = (counts[v] ?? 0) + 1;
    const hostVote = t.votes[g.hostId];
    const top = Object.entries(counts).sort((a, b) => b[1] - a[1] || (a[0] === hostVote ? -1 : b[0] === hostVote ? 1 : 0))[0];
    t.agreed = top ? top[0] : Object.values(t.answers)[0];
    t.phase = 'done';
    t.results = {};
    for (const uid of Object.keys(t.answers)) {
      const runId = s.runIds[uid];
      const res = await deps.serial(uid, () => {
        const tt = now();
        let st = deps.loadState(uid, tt);
        const a1: Action = { type: 'submitAnswer', attemptId: `${runId}:${stepId}`, runId, stepId, qid: t.qid, response: t.answers[uid] };
        const r1 = applyAction(st, a1, content.ctxFor(st, a1 as { type: string; runId?: string }, tt));
        st = r1.state;
        let assisted = false;
        if (r1.result.ok && r1.result.kind === 'feedback' && !r1.result.feedback.attempt.correct && t.agreed && t.agreed !== t.answers[uid]) {
          // The team's answer, tried after the reveal: recorded as practice, never as credit.
          const a2: Action = { type: 'submitAnswer', attemptId: `${runId}:${stepId}:r1`, runId, stepId, qid: t.qid, response: t.agreed };
          const r2 = applyAction(st, a2, content.ctxFor(st, a2 as { type: string; runId?: string }, tt));
          st = r2.state;
          assisted = r2.result.ok && r2.result.kind === 'feedback' && r2.result.feedback.attempt.correct;
        }
        deps.saveState(uid, st, tt);
        const fb = r1.result.ok && r1.result.kind === 'feedback' ? r1.result.feedback.attempt : null;
        return { initialCorrect: !!fb?.correct, credited: !!fb?.credited, assisted };
      });
      t.results[uid] = res;
      raw.prepare('INSERT OR REPLACE INTO mp_coop_results(session_id, user_id, step_id, qid, initial, team, initial_correct, credited, assisted, at) VALUES(?,?,?,?,?,?,?,?,?,?)')
        .run(s.id, uid, stepId, t.qid, t.answers[uid], t.agreed ?? null, res.initialCorrect ? 1 : 0, res.credited ? 1 : 0, res.assisted ? 1 : 0, now());
      sendUser(uid, { t: 'state' });
    }
    persistSession(g);
    pushGroup(g);
  }
  function advanceSession(g: Live) {
    const s = g.session;
    if (!s) return;
    for (const [sid, t] of Object.entries(s.together)) {
      if (t.phase === 'answering' && Object.keys(t.answers).length && !pending(s, Object.keys(t.answers), t.skipped).length) t.phase = 'discuss';
      if (t.phase === 'discuss') {
        const voters = s.participants.filter((p) => t.answers[p] && !s.dropped.includes(p));
        const vals = voters.map((v) => t.votes[v]);
        if (voters.length && vals.every((v) => v && v === vals[0])) void finalizeTogether(g, s, sid);
      }
    }
    for (const gt of Object.values(s.gates)) if (!gt.open && gt.reached.length && !pending(s, gt.reached, gt.skipped).length) gt.open = true;
    const active = s.participants.filter((p) => !s.dropped.includes(p));
    if (s.status === 'active' && (active.length === 0 || active.every((p) => s.completed.includes(p)))) {
      s.status = 'complete';
      if (active.length) postMessage(g, null, 'system', `Team mission complete: ${s.title}. Well done, everyone!`);
    }
    persistSession(g);
    pushGroup(g);
    if (s.status !== 'active') { g.session = null; persistSession(g); }
  }
  async function sessionMessage(g: Live, uid: string, m: Record<string, unknown>) {
    const s = g.session;
    if (!s || s.status !== 'active' || !s.participants.includes(uid) || s.dropped.includes(uid)) return { error: 'You are not in this team mission.' };
    const stepId = String(m.stepId ?? '');
    const isHost = g.hostId === uid;
    const timedOut = (since?: number, waitingFor: string[] = []) => (since !== undefined && now() - since >= config.hostTimeoutSec * 1000) || (waitingFor.length > 0 && waitingFor.every((p) => !online(p)));
    switch (m.t) {
      case 'progress': {
        const step = Number(m.step), of = Number(m.of);
        if (Number.isFinite(step) && Number.isFinite(of)) s.progress[uid] = { step, of };
        pushGroup(g);
        return {};
      }
      case 'tg.submit': {
        const t = s.together[stepId];
        if (!t) return { error: 'No such team question.' };
        if (t.answers[uid]) return { error: 'Your answer is already locked in.' };
        const q = content.live.bank.get(t.qid);
        const response = String(m.response ?? '').trim().slice(0, 40);
        if (!q) return { error: 'Unknown question.' };
        const bad = validateResponse(q, response);
        if (bad) return { error: bad };
        if (t.phase !== 'answering' || t.skipped.includes(uid)) {
          // The team moved on without this student: their answer is graded on its own, as in solo play.
          t.answers[uid] = response;
          await finalizeLate(g, s, stepId, uid);
          return {};
        }
        t.answers[uid] = response;
        t.firstAt ??= now();
        advanceSession(g);
        return {};
      }
      case 'tg.vote': {
        const t = s.together[stepId];
        if (!t || t.phase !== 'discuss') return { error: 'Voting isn’t open for this question.' };
        if (!t.answers[uid]) return { error: 'Answer first, then vote.' };
        const q = content.live.bank.get(t.qid);
        const response = String(m.response ?? '').trim().slice(0, 40);
        if (!q || validateResponse(q, response)) return { error: 'Choose one of the answers.' };
        t.votes[uid] = response;
        advanceSession(g);
        return {};
      }
      case 'tg.lock': {
        const t = s.together[stepId];
        if (!t || t.phase !== 'discuss') return { error: 'Nothing to lock in yet.' };
        if (!isHost) return { error: 'Only the host can lock in the team answer.' };
        const waiting = s.participants.filter((p) => t.answers[p] && !t.votes[p] && !s.dropped.includes(p));
        if (!Object.keys(t.votes).length) return { error: 'At least one vote is needed.' };
        if (waiting.length && !timedOut(t.firstAt, waiting)) return { error: `Waiting for ${waiting.map(nameOf).join(', ')} to vote.` };
        await finalizeTogether(g, s, stepId);
        return {};
      }
      case 'tg.continue': {
        const t = s.together[stepId];
        if (!t || t.phase !== 'answering') return { error: 'Nothing to skip.' };
        if (!isHost) return { error: 'Only the host can continue.' };
        const waiting = pending(s, Object.keys(t.answers), t.skipped);
        if (!Object.keys(t.answers).length) return { error: 'At least one answer is needed.' };
        if (!timedOut(t.firstAt, waiting)) return { error: `Give ${waiting.map(nameOf).join(', ')} a little longer (up to ${config.hostTimeoutSec} s).` };
        t.skipped.push(...waiting);
        postMessage(g, null, 'system', `The team continued without ${waiting.map(nameOf).join(', ')} on this question; they can still answer it on their own.`);
        advanceSession(g);
        return {};
      }
      case 'gate.reach': {
        const gt = s.gates[stepId];
        if (!gt) return { error: 'No such meeting point.' };
        // Checked against the saved run: the student really is at this step.
        const st = deps.loadState(uid, now());
        const run = st.runs[s.runIds[uid]];
        if (!run || run.steps[run.stepIndex]?.id !== stepId) return { error: 'Finish your part first.' };
        if (!gt.reached.includes(uid)) gt.reached.push(uid);
        gt.firstAt ??= now();
        advanceSession(g);
        return {};
      }
      case 'gate.continue': {
        const gt = s.gates[stepId];
        if (!gt || gt.open) return { error: 'Nothing to skip.' };
        if (!isHost) return { error: 'Only the host can continue.' };
        const waiting = pending(s, gt.reached, gt.skipped);
        if (!timedOut(gt.firstAt, waiting)) return { error: `Give ${waiting.map(nameOf).join(', ')} a little longer (up to ${config.hostTimeoutSec} s).` };
        gt.skipped.push(...waiting);
        gt.open = true;
        postMessage(g, null, 'system', `The team continued without ${waiting.map(nameOf).join(', ')}; they can finish their part later.`);
        advanceSession(g);
        return {};
      }
      default:
        return { error: 'Unknown team action.' };
    }
  }
  async function finalizeLate(g: Live, s: Session, stepId: string, uid: string) {
    const t = s.together[stepId];
    const runId = s.runIds[uid];
    const res = await deps.serial(uid, () => {
      const tt = now();
      const st = deps.loadState(uid, tt);
      const a: Action = { type: 'submitAnswer', attemptId: `${runId}:${stepId}`, runId, stepId, qid: t.qid, response: t.answers[uid] };
      const r = applyAction(st, a, content.ctxFor(st, a as { type: string; runId?: string }, tt));
      deps.saveState(uid, r.state, tt);
      const fb = r.result.ok && r.result.kind === 'feedback' ? r.result.feedback.attempt : null;
      return { initialCorrect: !!fb?.correct, credited: !!fb?.credited, assisted: false };
    });
    (t.results ??= {})[uid] = res;
    raw.prepare('INSERT OR REPLACE INTO mp_coop_results(session_id, user_id, step_id, qid, initial, team, initial_correct, credited, assisted, at) VALUES(?,?,?,?,?,?,?,?,?,?)').run(s.id, uid, stepId, t.qid, t.answers[uid], null, res.initialCorrect ? 1 : 0, res.credited ? 1 : 0, 0, now());
    sendUser(uid, { t: 'state' });
    persistSession(g);
    pushGroup(g);
  }

  // ---------------------------------------------------------------- journey hooks (called by the main server)
  function sessionFor(run: MissionRun): { g: Live; s: Session } | null {
    if (!run.coop) return null;
    const g = getLive(run.coop.group);
    if (!g?.session || g.session.id !== run.coop.session) return null;
    return { g, s: g.session };
  }
  /** Blocks client actions that would skip the team: answering a shared question early, or finishing before the gates open. */
  // ---------------------------------------------------------------- the braking test
  interface BrakeRec { driver: string; driverName: string; speedKmh: number; distanceM: number; durationS: number; at: number }
  interface BrakeTest { key: string; participants: string[]; drivers: [string, string]; runIds: Record<string, string>; runs: BrakeRec[]; pending: BrakeRec | null; done: boolean }
  function brakeTest(uid: string, s: PlayerState, runId: string): BrakeTest | null {
    const run = s.runs[runId];
    if (!run || run.missionId !== 'tk-brake' || !run.steps.some((x) => x.kind === 'braking')) return null;
    const key = run.coop ? `session:${run.coop.session}` : `solo:${uid}:${runId}`;
    const row = raw.prepare('SELECT data FROM brake_tests WHERE key = ?').get(key) as { data: string } | undefined;
    if (row) return JSON.parse(row.data) as BrakeTest;
    // A team takes turns (first participant drives first); a student alone does both runs.
    let participants = [uid], runIds: Record<string, string> = { [uid]: runId };
    if (run.coop) {
      const g = getLive(run.coop.group);
      const sess = g?.session?.id === run.coop.session ? g.session : null;
      if (sess) { participants = sess.participants.filter((p) => !sess.dropped.includes(p)); runIds = { ...sess.runIds }; }
    }
    const t: BrakeTest = { key, participants, drivers: participants.length >= 2 ? [participants[0], participants[1]] : [uid, uid], runIds, runs: [], pending: null, done: false };
    saveBrake(t);
    return t;
  }
  const saveBrake = (t: BrakeTest) => raw.prepare('INSERT INTO brake_tests(key, data, updated_at) VALUES(?,?,?) ON CONFLICT(key) DO UPDATE SET data = excluded.data, updated_at = excluded.updated_at').run(t.key, JSON.stringify(t), now());
  const brakeView = (t: BrakeTest) => ({ key: t.key, participants: t.participants.map((p) => ({ id: p, name: nameOf(p) })), drivers: t.drivers, runs: t.runs.map((r) => ({ ...r, speed: show1(r.speedKmh), distance: show1(r.distanceM) })), pending: t.pending ? { ...t.pending, speed: show1(t.pending.speedKmh), distance: show1(t.pending.distanceM) } : null, done: t.done });
  const pushBrake = (t: BrakeTest) => { for (const p of t.participants) sendUser(p, { t: 'brake.state', runId: t.runIds[p], state: brakeView(t) }); };
  function brakeMessage(uid: string, m: Record<string, unknown>) {
    const s = deps.loadState(uid, now());
    const t = brakeTest(uid, s, String(m.runId ?? ''));
    if (!t) return { error: 'This is not a braking-test mission.' };
    const i = t.runs.length;
    switch (m.t) {
      case 'brake.get': sendUser(uid, { t: 'brake.state', runId: t.runIds[uid], state: brakeView(t) }); return {};
      case 'brake.run': {
        if (t.done) return {};
        if (t.drivers[i] !== uid) return { error: `${nameOf(t.drivers[i])} drives this run.` };
        // The run must come from a course car this student is driving, on the course.
        const car = [...cars.values()].find((c) => c.seats[0] === uid);
        if (!car || car.kind !== 'course' || !inCourse(car.x, car.z)) return { error: 'Drive a course car on the braking strip.' };
        const speedKmh = Number(m.speedKmh), distanceM = Number(m.distanceM), durationS = Number(m.durationS);
        const bad = plausibleRun(speedKmh, distanceM, durationS);
        if (bad) return { error: bad };
        t.pending = { driver: uid, driverName: nameOf(uid), speedKmh, distanceM, durationS, at: now() };
        saveBrake(t); pushBrake(t);
        return {};
      }
      case 'brake.record': {
        // The recorder (the other student; or the driver when alone) writes the reading into the table.
        const recorder = t.participants.length >= 2 ? t.participants.find((p) => p !== t.drivers[i]) : uid;
        if (recorder !== uid) return { error: `${nameOf(recorder ?? '')} records this run.` };
        if (!t.pending) return { error: 'No run to record yet.' };
        t.runs.push(t.pending); t.pending = null;
        if (t.runs.length >= 2) {
          t.done = true;
          // Questions name drivers by display name (never an account id).
          const qs = brakingQuestions({ ...t.runs[0], driver: t.runs[0].driverName }, { ...t.runs[1], driver: t.runs[1].driverName });
          for (const p of t.participants) {
            const rid = t.runIds[p];
            if (!rid) continue;
            for (const q of qs) raw.prepare('INSERT OR REPLACE INTO mp_generated(key, user_id, qid, stem, answer, accepted, work, created_at) VALUES(?,?,?,?,?,?,?,?)').run(`${p}:${rid}:q-${q.qid}`, p, q.qid, q.stem, q.answer, JSON.stringify(q.accepted), q.work, now());
          }
        }
        saveBrake(t); pushBrake(t);
        return {};
      }
      case 'brake.retry': if (t.participants.includes(uid)) { t.pending = null; saveBrake(t); pushBrake(t); } return {};
      default: return { error: 'Unknown braking-test action.' };
    }
  }
  const generatedFor = (uid: string, runId: string, stepId: string) => raw.prepare('SELECT qid, stem, answer, accepted, work FROM mp_generated WHERE key = ?').get(`${uid}:${runId}:${stepId}`) as { qid: string; stem: string; answer: string; accepted: string; work: string } | undefined;
  /** Grading context for a generated question: the same bank, with this student's own stem and key. */
  function gradeCtx<C extends { bank: { get(id: string): unknown; list(): unknown[] } }>(uid: string, s: PlayerState, action: Action, ctx: C): C {
    if (action.type !== 'submitAnswer' && action.type !== 'revealSolution') return ctx;
    const run = s.runs[action.runId];
    const step = run?.steps.find((x) => x.id === action.stepId);
    if (!run || step?.kind !== 'question' || !step.generated) return ctx;
    const g = generatedFor(uid, run.id, step.id);
    const base = ctx.bank.get(step.qid) as Record<string, unknown> | undefined;
    if (!g || !base) return ctx;
    const q = { ...base, stem: g.stem, answer: { kind: 'numeric', accepted: JSON.parse(g.accepted) }, explanation: { ...(base.explanation as Record<string, string>), en: `${g.work} ${(base.explanation as Record<string, string>).en}` } };
    const bank = ctx.bank;
    return { ...ctx, bank: { ...bank, get: (id: string) => (id === step.qid ? q : bank.get(id)), list: () => bank.list() } };
  }

  function checkAction(uid: string, s: PlayerState, action: Action): string | null {
    // Braking test: the measured runs come first, and generated questions need their numbers.
    if (action.type === 'saveStep' || action.type === 'completeMission' || action.type === 'submitAnswer') {
      const run = s.runs[action.runId];
      const bi = run?.steps.findIndex((x) => x.kind === 'braking') ?? -1;
      if (run && bi >= 0) {
        const t = brakeTest(uid, s, run.id);
        const past = action.type === 'saveStep' ? action.stepIndex > bi : true;
        if (past && !t?.done) return 'Record both braking runs first.';
        if (action.type === 'submitAnswer') { const st = run.steps.find((x) => x.id === action.stepId); if (st?.kind === 'question' && st.generated && !generatedFor(uid, run.id, st.id)) return 'Record both braking runs first.'; }
      }
    }
    if (action.type === 'startMission' && ('steps' in action || 'coop' in action)) return 'Team missions are started from the group lobby.';
    if (action.type !== 'submitAnswer' && action.type !== 'completeMission' && action.type !== 'revealSolution') return null;
    const run = s.runs[action.runId];
    if (!run?.coop) return null;
    const found = sessionFor(run);
    if (action.type === 'submitAnswer' || action.type === 'revealSolution') {
      const step = run.steps.find((x) => x.id === action.stepId);
      if (step?.kind === 'question' && step.together && !run.attempts[step.id]) {
        // Shared questions are answered through the team (private first, then revealed).
        if (found && found.s.status === 'active' && !found.s.dropped.includes(uid)) return 'Answer this one with your team.';
      }
      return null;
    }
    if (!found || found.s.status !== 'active' || found.s.dropped.includes(uid)) return null;
    for (const st of run.steps) if (st.kind === 'team' && !found.s.gates[st.id]?.open) return 'Your team’s results aren’t all in yet.';
    return null;
  }
  function afterAction(uid: string, s: PlayerState, action: Action, result: { ok: boolean; kind?: string }) {
    if (!result.ok) return undefined;
    if (action.type === 'saveStep') {
      const run = s.runs[action.runId];
      const f = run && sessionFor(run);
      if (f) { f.s.progress[uid] = { step: run.stepIndex, of: run.steps.length }; pushGroup(f.g); }
      return undefined;
    }
    if (action.type !== 'completeMission') return undefined;
    const run = s.runs[action.runId];
    if (!run?.completedAt) return undefined;
    const f = sessionFor(run);
    if (f && !f.s.completed.includes(uid)) { f.s.completed.push(uid); f.s.progress[uid] = { step: run.steps.length, of: run.steps.length }; advanceSession(f.g); }
    return awardForMission(uid, s, run);
  }

  // ---------------------------------------------------------------- shop, rentals, cars
  const inventory = (uid: string) => (raw.prepare('SELECT item_id, acquired_at FROM coin_inventory WHERE user_id = ?').all(uid) as { item_id: string; acquired_at: number }[]);
  const activeRental = (uid: string) => raw.prepare('SELECT * FROM mp_rentals WHERE user_id = ? AND ended_at IS NULL AND ends_at > ?').get(uid, now()) as { id: string; car_type: string; ends_at: number; city: string } | undefined;
  const carView = (c: CarLive) => ({ rentalId: c.rentalId, ownerId: c.ownerId, ownerName: nameOf(c.ownerId), type: c.type, name: c.name, color: c.color, seats: c.seats.map((u) => (u ? { id: u, name: nameOf(u) } : null)), city: c.city, x: c.x, z: c.z, h: c.h, endsAt: c.endsAt, kind: c.kind, damage: c.damage, parked: !c.seats[0] });
  function carAudience(c: CarLive): string[] { if (c.groupId) { const g = getLive(c.groupId); if (g) return g.members; } return [c.ownerId]; }
  const pushCar = (c: CarLive) => { for (const uid of carAudience(c)) sendUser(uid, { t: 'car', car: carView(c) }); };
  function endCar(c: CarLive, reason: string) {
    cars.delete(c.rentalId);
    raw.prepare('UPDATE mp_rentals SET ended_at = ? WHERE id = ? AND ended_at IS NULL').run(now(), c.rentalId);
    for (const uid of carAudience(c)) sendUser(uid, { t: 'car.end', rentalId: c.rentalId, reason, occupants: c.seats.filter(Boolean) });
  }
  setInterval(() => {
    for (const c of [...cars.values()]) {
      if (c.endsAt <= now()) { endCar(c, 'The rental time is up — everyone is back on foot at a safe spot.'); continue; }
      // An empty course car is returned after 20 seconds, so it never blocks the strip or the slalom.
      if (c.kind === 'course') { if (c.seats.some(Boolean)) c.emptySince = 0; else if (!c.emptySince) c.emptySince = now(); else if (now() - c.emptySince > 20_000) endCar(c, 'The empty course car went back to the bays.'); }
    }
  }, 2000).unref();
  // Cars live in memory. If the server restarted (an update, say) while a rental was running, the car is gone:
  // close the rental so the student can rent again, and give the coins back once if time was left.
  for (const r of raw.prepare('SELECT id, user_id, ends_at, price, car_type FROM mp_rentals WHERE ended_at IS NULL').all() as { id: string; user_id: string; ends_at: number; price: number; car_type: string }[]) {
    raw.prepare('UPDATE mp_rentals SET ended_at = ? WHERE id = ? AND ended_at IS NULL').run(now(), r.id);
    if (r.ends_at > now() && r.price > 0) ledger(r.user_id, r.price, 'shop.refund', `refund:${r.id}`, { rentalId: r.id, carId: r.car_type, reason: 'The game was updated while your car was out.' });
  }

  function buy(uid: string, itemId: string, requestId: string, preview = false): Res {
    const cf = cfgFor(uid);
    if (!cf.features.arena) return { status: 403, body: { error: 'The blaster shop is closed right now.' } };
    const item = cf.shop.find((i) => i.id === itemId && i.enabled);
    if (!item) return { status: 404, body: { error: 'That item isn’t in the shop.' } };
    if (preview || previewUsers.has(uid)) return { status: 200, body: { ok: true, balance: balanceOf(uid), repeated: false, item, preview: true } };
    if (!/^[\w-]{8,64}$/.test(requestId)) return { status: 400, body: { error: 'Bad request id.' } };
    const ref = `buy:${uid}:${requestId}`;
    const prev = raw.prepare('SELECT 1 FROM coin_ledger WHERE ref = ?').get(ref);
    if (!prev && inventory(uid).some((i) => i.item_id === itemId)) return { status: 409, body: { error: `You already own the ${item.name}.` } };
    const out = tx(() => {
      const r = ledger(uid, -item.price, 'shop.buy', ref, { itemId, name: item.name, price: item.price });
      if (!r.ok) return r;
      if (!r.repeated) raw.prepare('INSERT OR IGNORE INTO coin_inventory(user_id, item_id, acquired_at, ref) VALUES(?,?,?,?)').run(uid, itemId, now(), ref);
      return r;
    });
    if (!out.ok) return { status: 402, body: { error: out.error, balance: out.balance } };
    return { status: 200, body: { ok: true, balance: out.balance, repeated: out.repeated, item } };
  }
  function rent(uid: string, carId: string, requestId: string, city: string, preview = false): Res {
    const cf = cfgFor(uid);
    const free = preview || previewUsers.has(uid);
    if (!cf.features.rentals) return { status: 403, body: { error: 'Car rentals are switched off right now.' } };
    const type = cf.cars.find((c) => c.id === carId && c.enabled);
    if (!type) return { status: 404, body: { error: 'That car isn’t available.' } };
    if (!/^[\w-]{8,64}$/.test(requestId)) return { status: 400, body: { error: 'Bad request id.' } };
    const ref = `rent:${uid}:${requestId}`;
    const existing = raw.prepare('SELECT id FROM mp_rentals WHERE ref = ?').get(ref) as { id: string } | undefined;
    if (existing) { const c = cars.get(existing.id); return { status: 200, body: { ok: true, repeated: true, balance: balanceOf(uid), car: c ? carView(c) : null } }; }
    if (activeRental(uid)) return { status: 409, body: { error: 'You already have a car out. Return it first.' } };
    const id = randomUUID(), t = now(), ends = t + cf.rentalMinutes * 60_000;
    if (free && [...cars.values()].some((c) => c.ownerId === uid && c.kind === 'rental')) return { status: 409, body: { error: 'You already have a car out. Return it first.' } };
    const out = free ? { ok: true as const, balance: balanceOf(uid), repeated: false } : tx(() => {
      const r = ledger(uid, -type.price, 'shop.rent', ref, { carId, name: type.name, price: type.price, minutes: config.rentalMinutes });
      if (!r.ok) return r;
      raw.prepare('INSERT INTO mp_rentals(id, user_id, group_id, car_type, city, started_at, ends_at, ref, price) VALUES(?,?,?,?,?,?,?,?,?)').run(id, uid, activeGroupOf(uid), carId, city, t, ends, ref, type.price);
      return r;
    });
    if (!out.ok) return { status: 402, body: { error: out.error, balance: out.balance } };
    const me = [...(byUser.get(uid) ?? [])].find((c) => c.pos)?.pos;
    // In Tashkent the car waits in a free bay at the rental point by the metro; elsewhere, next to the student.
    const bay = city === 'tashkent' ? freeSpot(TASHKENT.rentalBays, city) : null;
    const car: CarLive = { rentalId: id, ownerId: uid, type: carId, name: type.name, color: type.color, seats: Array(type.seats).fill(null), city, x: bay?.x ?? (me?.x ?? 0) + 3, z: bay?.z ?? (me?.z ?? 0) + 3, h: bay?.h ?? me?.h ?? 0, s: 0, st: 0, f: 0, endsAt: ends, groupId: activeGroupOf(uid), kind: 'rental', damage: { front: 0, rear: 0, left: 0, right: 0 }, lastImpactAt: 0, lastRecoverAt: 0, impacts: [] };
    car.seats[0] = uid;
    cars.set(id, car);
    pushCar(car);
    return { status: 200, body: { ok: true, balance: out.balance, car: carView(car) } };
  }
  const freeSpot = (spots: { x: number; z: number; h: number }[], city: string) => spots.find((sp) => ![...cars.values()].some((c) => c.city === city && Math.hypot(c.x - sp.x, c.z - sp.z) < 3)) ?? null;
  /** A free car for the closed course (no coins): one per student, it stays on the course. */
  function courseCar(uid: string): { error?: string; car?: ReturnType<typeof carView> } {
    if (!cfgFor(uid).features.course) return { error: 'The driving course is closed right now.' };
    const mine = [...cars.values()].find((c) => c.kind === 'course' && c.ownerId === uid);
    if (mine) return { car: carView(mine) };
    if ([...cars.values()].some((c) => c.seats.includes(uid))) return { error: 'Get out of the car you are in first.' };
    const spot = freeSpot(TASHKENT.course.spawns, 'tashkent');
    if (!spot) return { error: 'All course cars are out. Try again in a moment.' };
    const t = now();
    const car: CarLive = { rentalId: `course-${randomUUID()}`, ownerId: uid, type: 'sedan', name: 'Course car', color: '#f2a516', seats: [null, null, null, null], city: 'tashkent', x: spot.x, z: spot.z, h: spot.h, s: 0, st: 0, f: 0, endsAt: t + config.drive.courseCarMinutes * 60_000, groupId: activeGroupOf(uid), kind: 'course', damage: { front: 0, rear: 0, left: 0, right: 0 }, lastImpactAt: 0, lastRecoverAt: 0, impacts: [] };
    car.seats[0] = uid;
    cars.set(car.rentalId, car);
    pushCar(car);
    return { car: carView(car) };
  }
  // Cosmetic damage fades: one level every 45 s without a new knock.
  setInterval(() => {
    for (const c of cars.values()) {
      if (now() - c.lastImpactAt < 45_000) continue;
      const d = c.damage;
      if (d.front + d.rear + d.left + d.right === 0) continue;
      for (const k of ['front', 'rear', 'left', 'right'] as const) d[k] = Math.max(0, d[k] - 1);
      c.lastImpactAt = now() - 30_000;
      pushCar(c);
    }
  }, 5000).unref();
  /** Which side of car c faces the point (x, z). */
  const sideToward = (c: CarLive, x: number, z: number): keyof Damage => {
    const dx = x - c.x, dz = z - c.z, s0 = Math.sin(c.h), c0 = Math.cos(c.h);
    const lf = dx * s0 + dz * c0, lr = dx * c0 - dz * s0;
    return Math.abs(lf) / 2.3 > Math.abs(lr) / 0.92 ? (lf > 0 ? 'front' : 'rear') : (lr > 0 ? 'right' : 'left');
  };
  function carMessage(uid: string, m: Record<string, unknown>) {
    if (m.t === 'car.course') return courseCar(uid);
    const c = cars.get(String(m.rentalId ?? ''));
    if (!c) return { error: 'That car is no longer here.' };
    const inGroup = c.groupId ? isMember(c.groupId, uid) : c.ownerId === uid;
    if (!inGroup) return { error: 'Only your group can use this car.' };
    switch (m.t) {
      case 'car.pose': {
        if (c.seats[0] !== uid) return { error: 'Only the driver steers.' };
        const x = Number(m.x), z = Number(m.z), h = Number(m.h), s = Number(m.s), st = Number(m.st) || 0, f = (Number(m.f) || 0) & 7;
        if (![x, z, h, s].every(Number.isFinite)) return {};
        Object.assign(c, { x, z, h, s, st, f, city: String(m.city ?? c.city) });
        for (const u of carAudience(c)) if (u !== uid) sendUser(u, { t: 'car.pose', rentalId: c.rentalId, x, z, h, s, st, f });
        // Course cars stay inside the course: driving out through the gate hands the car back.
        if (c.kind === 'course' && !inBox({ ...TASHKENT.course.bounds, hw: TASHKENT.course.bounds.hw + 2, hd: TASHKENT.course.bounds.hd + 6 }, x, z)) endCar(c, 'Course cars stay on the course — you’re back on foot at the gate.');
        return {};
      }
      case 'car.enter': {
        if (c.seats.includes(uid)) return {};
        const free = c.seats.findIndex((v, i) => i > 0 && !v);
        if (free < 0) return { error: 'The car is full.' };
        c.seats[free] = uid;
        pushCar(c);
        return {};
      }
      case 'car.exit': {
        const i = c.seats.indexOf(uid);
        if (i >= 0) c.seats[i] = null;
        pushCar(c);
        return {};
      }
      case 'car.drive': {
        // One driver at a time: whoever's request arrives first gets the seat. The renter can take a free
        // wheel; a passenger can when the renter is offline (a dropped driver) or it's a course car.
        if (c.seats[0] && c.seats[0] !== uid) return { error: `${nameOf(c.seats[0])} is driving.` };
        if (c.ownerId !== uid && !c.seats.includes(uid)) return { error: 'Get in first.' };
        if (c.ownerId !== uid && c.kind === 'rental' && online(c.ownerId) && c.seats.includes(c.ownerId)) return { error: `${nameOf(c.ownerId)} rented this car; ask them to hand over the wheel.` };
        const i = c.seats.indexOf(uid);
        if (i > 0) c.seats[i] = null;
        c.seats[0] = uid;
        pushCar(c);
        return {};
      }
      case 'car.handover': {
        const to = String(m.to ?? '');
        if (c.seats[0] !== uid) return { error: 'Only the driver can hand over.' };
        const i = c.seats.indexOf(to);
        if (i <= 0) return { error: 'They need to be in the car.' };
        c.seats[i] = uid;
        c.seats[0] = to;
        pushCar(c);
        return {};
      }
      case 'car.return': {
        if (c.ownerId !== uid) return { error: 'Only the renter can return the car.' };
        endCar(c, `${nameOf(uid)} returned the car.`);
        return {};
      }
      case 'car.recover': {
        // Anyone in the car can ask; the server picks the clear spot so everyone sees the same result.
        if (!c.seats.includes(uid)) return { error: 'Only people in the car can move it.' };
        if (c.seats[0] && c.seats[0] !== uid && online(c.seats[0])) return { error: `${nameOf(c.seats[0])} is driving — ask them.` };
        if (now() - c.lastRecoverAt < 4000) return { error: 'One moment — the car was just moved.' };
        const taken = (q: { x: number; z: number }) => [...cars.values()].some((o) => o !== c && o.city === c.city && Math.hypot(o.x - q.x, o.z - q.z) < 5);
        let spot: { x: number; z: number; h: number } | null = null;
        const A = TASHKENT.area;
        if (c.city === 'tashkent' && c.x > A.minX - 60 && c.x < A.maxX + 60 && c.z > A.minZ - 60 && c.z < A.maxZ + 60) {
          const list = (c.kind === 'course' || inCourse(c.x, c.z) ? TASHKENT.course.spawns : TASHKENT.recovery).filter((q) => !taken(q));
          spot = list.sort((p1, p2) => Math.hypot(p1.x - c.x, p1.z - c.z) - Math.hypot(p2.x - c.x, p2.z - c.z))[0] ?? null;
        } else {
          const x = Number(m.x), z = Number(m.z), h = Number(m.h);
          if ([x, z, h].every(Number.isFinite) && Math.hypot(x - c.x, z - c.z) < 150 && !taken({ x, z })) spot = { x, z, h };
        }
        if (!spot) return { error: 'No clear spot nearby — try moving a little first.' };
        c.lastRecoverAt = now();
        Object.assign(c, { x: spot.x, z: spot.z, h: spot.h, s: 0, f: 0 });
        for (const u of carAudience(c)) sendUser(u, { t: 'car.recovered', rentalId: c.rentalId, x: spot.x, z: spot.z, h: spot.h });
        return {};
      }
      case 'car.impact': {
        // The driver's physics reports a knock; the server decides the shared outcome (damage) once per contact.
        if (c.seats[0] !== uid) return {};
        const strength = Math.max(0, Math.min(1, Number(m.strength) || 0));
        const side = (['front', 'rear', 'left', 'right'] as const).find((k) => k === m.side) ?? 'front';
        const other = typeof m.other === 'string' ? cars.get(m.other) : undefined;
        const t = now();
        // Both drivers report a car-to-car hit: the second report within 700 ms is the same contact.
        if (other) {
          const dup = c.impacts.find((e) => e.other === other.rentalId && t - e.at < 700) ?? other.impacts.find((e) => e.other === c.rentalId && t - e.at < 700);
          if (dup) return {};
        } else if (c.impacts.some((e) => !e.other && t - e.at < 350)) return {};
        const id = randomUUID().slice(0, 8);
        c.impacts = [...c.impacts.filter((e) => t - e.at < 5000), { by: uid, other: other?.rentalId, at: t, id }];
        const level = strength >= 0.55 ? 2 : strength >= 0.3 ? 1 : 0;
        const hits: [CarLive, keyof Damage][] = [[c, side]];
        if (other && inCourse(c.x, c.z) && config.features.course) hits.push([other, sideToward(other, c.x, c.z)]);
        const x = Number(m.x) || c.x, z = Number(m.z) || c.z, mat = other ? 'car' : String(m.mat ?? 'concrete').slice(0, 12);
        for (const [car, sd] of hits) {
          if (level) { car.damage = { ...car.damage, [sd]: Math.max(car.damage[sd], level) }; car.lastImpactAt = t; }
          const ev = { t: 'car.impact', id, rentalId: car.rentalId, strength, mat, x, z, damage: car.damage, side: sd, by: uid, with: car === c ? other?.rentalId : c.rentalId };
          for (const u of carAudience(car)) sendUser(u, ev);
        }
        return {};
      }
      default: return { error: 'Unknown car action.' };
    }
  }

  // ---------------------------------------------------------------- arena
  try { raw.exec('ALTER TABLE mp_profiles ADD COLUMN arena_practice INTEGER NOT NULL DEFAULT 0'); } catch { /* already there */ }
  const practiceOf = (uid: string) => (raw.prepare('SELECT arena_practice AS n FROM mp_profiles WHERE user_id = ?').get(uid) as { n: number } | undefined)?.n ?? 0;
  const arenaView = (a: ArenaLive) => ({ id: a.id, state: a.state, startsAt: a.startsAt, endsAt: a.endsAt, score: a.score, scoreLimit: config.arena.scoreLimit, winner: a.winner, players: [...a.players.entries()].map(([id, p]) => ({ id, name: nameOf(id), alive: p.alive && !p.away, away: !!p.away, tags: p.tags, tagged: p.tagged, blaster: p.blaster, color: p.color, team: p.team })) });
  const toArena = (a: ArenaLive, msg: unknown, except?: string) => { for (const uid of a.players.keys()) if (uid !== except) sendUser(uid, msg); };
  const spawnFor = (a: ArenaLive, team: Team) => { const list = ARENA.spawns[team]; const used = [...a.players.values()].filter((q) => q.team === team).length; return list[used % list.length]; };
  function startRound(a: ArenaLive) {
    a.state = 'playing'; a.startsAt = now(); a.endsAt = now() + config.arena.roundSeconds * 1000; a.score = { A: 0, B: 0 }; a.winner = null;
    for (const [id, p] of a.players) { p.tags = 0; p.tagged = 0; p.alive = true; p.energy = BLASTER.energyMax; const sp = spawnFor(a, p.team); p.x = sp[0]; p.z = sp[1]; sendUser(id, { t: 'arena.respawn', uid: id, x: sp[0], z: sp[1] }); }
  }
  function finishRound(g: Live, a: ArenaLive) {
    a.state = 'ended';
    a.winner = a.score.A === a.score.B ? 'draw' : a.score.A > a.score.B ? 'A' : 'B';
    raw.prepare('INSERT OR REPLACE INTO mp_arena_results(id, group_id, ended_at, scores) VALUES(?,?,?,?)').run(a.id, g.id, now(), JSON.stringify(arenaView(a)));
    toArena(a, { t: 'arena', arena: arenaView(a) });
  }
  function endArena(g: Live, reason = 'The match ended.') {
    const a = g.arena;
    if (!a) return;
    raw.prepare('INSERT OR REPLACE INTO mp_arena_results(id, group_id, ended_at, scores) VALUES(?,?,?,?)').run(a.id, g.id, now(), JSON.stringify(arenaView(a)));
    toArena(a, { t: 'arena.closed', reason, final: arenaView(a) });
    g.arena = null;
    pushGroup(g);
  }
  function arenaMessage(g: Live, uid: string, m: Record<string, unknown>) {
    if (!cfgFor(uid).features.arena) return { error: 'The arena is closed right now.' };
    const a = g.arena;
    switch (m.t) {
      case 'arena.join': {
        const owned = previewUsers.has(uid) ? config.shop.map((i) => i.id) : inventory(uid).map((i) => i.item_id);
        const pick = config.shop.find((i) => i.id === m.blaster && owned.includes(i.id)) ?? config.shop.find((i) => owned.includes(i.id));
        if (!pick) return { error: 'Buy a blaster in the shop first (with coins you earned).' };
        const arena = a ?? (g.arena = { id: randomUUID(), groupId: g.id, state: 'waiting', startsAt: 0, endsAt: 0, players: new Map(), score: { A: 0, B: 0 }, winner: null });
        if (arena.players.has(uid)) return {};
        if (arena.players.size >= config.arena.maxPlayers) return { error: 'The arena is full.' };
        // Teams stay even: join the smaller side.
        const nA = [...arena.players.values()].filter((q) => q.team === 'A').length;
        const team: Team = nA <= arena.players.size - nA ? 'A' : 'B';
        const sp = spawnFor(arena, team);
        arena.players.set(uid, { x: sp[0], z: sp[1], h: team === 'A' ? Math.PI / 2 : -Math.PI / 2, alive: true, respawnAt: 0, tags: 0, tagged: 0, blaster: pick.id, color: pick.color, team, energy: BLASTER.energyMax, lastE: now(), lastShot: 0, sids: new Set(), away: 0, practice: practiceOf(uid) });
        const teams = new Set([...arena.players.values()].map((q) => q.team));
        if (arena.state !== 'playing' && teams.size === 2) startRound(arena);
        sendUser(uid, { t: 'arena.joined', spawn: { x: sp[0], z: sp[1] }, team, practice: practiceOf(uid) });
        toArena(arena, { t: 'arena', arena: arenaView(arena) });
        pushGroup(g);
        return {};
      }
      case 'arena.resume': {
        // Back after a dropped connection during a round: same team and score, a fresh spawn.
        const p = a?.players.get(uid);
        if (!a || !p) return { error: 'You are not in the arena any more.' };
        p.away = 0; p.alive = true;
        const sp = spawnFor(a, p.team); p.x = sp[0]; p.z = sp[1];
        sendUser(uid, { t: 'arena.joined', spawn: { x: sp[0], z: sp[1] }, team: p.team, practice: p.practice, resumed: true });
        toArena(a, { t: 'arena', arena: arenaView(a) });
        return {};
      }
      case 'arena.leave': {
        // Always answer, even if the round already ended (or a dropped connection already took them out).
        if (!a || !a.players.has(uid)) { sendUser(uid, { t: 'arena.closed', reason: 'You left the arena.' }); return {}; }
        a.players.delete(uid);
        sendUser(uid, { t: 'arena.closed', reason: 'You left the arena.' });
        if (a.players.size === 0) endArena(g); else { if (new Set([...a.players.values()].map((q) => q.team)).size < 2 && a.state === 'playing') finishRound(g, a); toArena(a, { t: 'arena', arena: arenaView(a) }); pushGroup(g); }
        return {};
      }
      case 'arena.again': {
        if (!a || a.state === 'playing' || new Set([...a.players.values()].map((q) => q.team)).size < 2) return { error: 'A new round needs a player on each team.' };
        startRound(a);
        toArena(a, { t: 'arena', arena: arenaView(a) });
        return {};
      }
      case 'arena.pos': {
        const p = a?.players.get(uid);
        if (!a || !p) return {};
        const x = Number(m.x), z = Number(m.z), h = Number(m.h);
        if (![x, z, h].every(Number.isFinite) || Math.abs(x) > ARENA.half || Math.abs(z) > ARENA.half) return {};
        p.x = x; p.z = z; p.h = h;
        toArena(a, { t: 'arena.pos', uid, x, z, h, s: Number(m.s) || 0 }, uid);
        return {};
      }
      case 'arena.fire': {
        const p = a?.players.get(uid);
        if (!a || !p || !p.alive || p.away) return {};
        // Each pulse carries an id from the shooter: a resent pulse is never counted twice.
        const sid = String(m.sid ?? '').slice(0, 64);
        if (!sid || p.sids.has(sid)) return {};
        p.sids.add(sid);
        if (p.sids.size > 120) p.sids = new Set([...p.sids].slice(-60));
        const t = now();
        p.energy = Math.min(BLASTER.energyMax, p.energy + ((t - p.lastE) / 1000) * BLASTER.regen); p.lastE = t;
        if (p.energy < BLASTER.cost || t - p.lastShot < BLASTER.minGap * 1000) { sendUser(uid, { t: 'arena.denied', sid, energy: Math.floor(p.energy) }); return {}; }
        p.energy -= BLASTER.cost; p.lastShot = t;
        const h = Number(m.h);
        if (!Number.isFinite(h)) return {};
        // What the pulse meets first: cover (all materials stop it), an opposing player, or a training target.
        const wall = rayCover(p.x, p.z, h, BLASTER.range);
        let dist = wall?.dist ?? BLASTER.range, kind: string = wall?.mat ?? 'none', hit: string | null = null, target: string | null = null;
        if (a.state === 'playing') for (const [id, q] of a.players) {
          if (id === uid || q.team === p.team || !q.alive || q.away) continue;
          const d = rayCircle(p.x, p.z, h, q.x, q.z, BLASTER.playerR, BLASTER.range);
          if (d !== null && d < dist) { dist = d; kind = 'player'; hit = id; target = null; }
        }
        for (const tg of ARENA.targets) {
          const d = rayCircle(p.x, p.z, h, tg.x, tg.z, BLASTER.targetR, BLASTER.range);
          if (d !== null && d < dist) { dist = d; kind = 'target'; target = tg.id; hit = null; }
        }
        const impact = { x: p.x + Math.sin(h) * dist, z: p.z + Math.cos(h) * dist, kind };
        toArena(a, { t: 'arena.shot', sid, from: uid, x: p.x, z: p.z, h, dist, hit, target, impact, team: p.team, color: p.color, effect: config.shop.find((i) => i.id === p.blaster)?.effect ?? 'plain', energy: Math.floor(p.energy) });
        if (hit) {
          const q = a.players.get(hit)!;
          q.alive = false; q.respawnAt = t + config.arena.respawnSeconds * 1000; q.tagged++; p.tags++;
          a.score[p.team]++;
          if (a.score[p.team] >= config.arena.scoreLimit) finishRound(g, a);
          else toArena(a, { t: 'arena', arena: arenaView(a) });
        }
        if (target) {
          p.practice++;
          raw.prepare('UPDATE mp_profiles SET arena_practice = arena_practice + 1 WHERE user_id = ?').run(uid);
          sendUser(uid, { t: 'arena.practice', count: p.practice });
        }
        return {};
      }
      default: return { error: 'Unknown arena action.' };
    }
  }
  setInterval(() => {
    for (const g of live.values()) {
      const a = g.arena;
      if (!a) continue;
      for (const [id, p] of a.players) {
        // A dropped connection keeps its place for 20 seconds, then leaves the arena.
        if (p.away && now() - p.away > 20_000) {
          a.players.delete(id);
          if (!a.players.size) { endArena(g); break; }
          if (a.state === 'playing' && new Set([...a.players.values()].map((q) => q.team)).size < 2) finishRound(g, a);
          toArena(a, { t: 'arena', arena: arenaView(a) });
          continue;
        }
        if (!p.alive && !p.away && p.respawnAt <= now()) {
          const sp = spawnFor(a, p.team);
          p.alive = true; p.x = sp[0]; p.z = sp[1];
          toArena(a, { t: 'arena.respawn', uid: id, x: sp[0], z: sp[1] });
          toArena(a, { t: 'arena', arena: arenaView(a) });
        }
      }
      if (g.arena && a.state === 'playing' && a.endsAt <= now()) finishRound(g, a);
    }
  }, 500).unref();

  // ---------------------------------------------------------------- websocket
  function onUpgrade(req: IncomingMessage, socket: Duplex, head: Buffer) {
    // Only pages from this site may open a live connection with the student's cookie.
    const origin = req.headers.origin;
    if (origin) { try { if (new URL(origin).host !== req.headers.host) { socket.end('HTTP/1.1 403 Forbidden\r\n\r\n'); return; } } catch { socket.end('HTTP/1.1 403 Forbidden\r\n\r\n'); return; } }
    const user = deps.userForRequest(req);
    if (!user || user.must_change_password) { socket.end('HTTP/1.1 401 Unauthorized\r\n\r\n'); return; }
    const ws = acceptWebSocket(req, socket, head);
    if (!ws) return;
    const wantPreview = new URL(req.url ?? '/', 'http://local').searchParams.get('preview') === '1' && (user.role === 'admin' || user.role === 'owner');
    if (wantPreview) previewUsers.add(user.id);
    const conn: Conn = { ws, uid: user.id, groupId: null, lastPos: 0, lastFire: 0 };
    conns.set(ws.id, conn);
    let set = byUser.get(user.id);
    if (!set) byUser.set(user.id, (set = new Set()));
    set.add(conn);
    const gid = activeGroupOf(user.id);
    const g = gid ? getLive(gid) : null;
    const gw = activeGroupOf(user.id) ? live.get(activeGroupOf(user.id)!) : null;
    ws.send({ t: 'welcome', you: user.id, features: publicFeatures(cfgFor(user.id), previewUsers.has(user.id)), coins: balanceOf(user.id), inArena: !!gw?.arena?.players.has(user.id) });
    if (g) {
      if (g.hostAwayTimer && g.hostId === user.id) { clearTimeout(g.hostAwayTimer); g.hostAwayTimer = null; }
      attachConns(user.id, g);
      pushGroup(g);
      for (const c of cars.values()) if (c.groupId === g.id && c.seats.includes(user.id)) ws.send({ t: 'car', car: carView(c) });
    } else ws.send({ t: 'group', group: null });
    for (const c of cars.values()) if (!c.groupId && c.ownerId === user.id) ws.send({ t: 'car', car: carView(c) });
    const chatLimit = (uid: string) => { const list = (chatTimes.get(uid) ?? []).filter((t) => now() - t < 60_000); if (list.length >= config.chatPerMinute) return false; list.push(now()); chatTimes.set(uid, list); return true; };
    ws.onMessage(async (data) => {
      if (!data || typeof data !== 'object') return;
      const m = data as Record<string, unknown>;
      const reply = (out: { error?: string }) => { if (m.rid) ws.send({ t: 'ack', rid: m.rid, ...(out.error ? { error: out.error } : { ok: true }) }); else if (out.error) ws.send({ t: 'error', error: out.error }); };
      const uid = conn.uid;
      const gNow = conn.groupId ? getLive(conn.groupId) : null;
      // Membership is re-checked on every message: a removed student can no longer act or read.
      const memberOk = !!gNow && gNow.members.includes(uid) && isMember(gNow.id, uid);
      if (typeof m.t !== 'string') return;
      if (m.t === 'pos') {
        const t = now();
        if (t - conn.lastPos < 80) return;
        conn.lastPos = t;
        const x = Number(m.x), z = Number(m.z), h = Number(m.h), s = Number(m.s);
        if (![x, z, h, s].every(Number.isFinite)) return;
        conn.pos = { city: String(m.city ?? ''), x, z, h, s, at: t };
        if (memberOk) toGroup(gNow!, { t: 'pos', uid, city: conn.pos.city, x, z, h, s: Math.round(s * 10) / 10 }, uid);
        return;
      }
      if (m.t.startsWith('car.')) return reply(carMessage(uid, m));
      if (m.t.startsWith('brake.')) return reply(brakeMessage(uid, m));
      if (!memberOk) return reply({ error: 'You are not in a group.' });
      const gg = gNow!;
      switch (m.t) {
        case 'chat': {
          if (!config.features.chat) return reply({ error: 'Chat is switched off right now.' });
          const quick = typeof m.quick === 'string' && QUICK_MESSAGES[m.quick] ? m.quick : null;
          const text = quick ?? String(m.text ?? '').replace(/[\u0000-\u0008\u000B-\u001F\u007F]/g, '').trim().slice(0, 500);
          if (!text) return reply({ error: 'Type a message first.' });
          if (!chatLimit(uid)) return reply({ error: 'You’re sending messages very fast. Wait a moment.' });
          postMessage(gg, uid, quick ? 'quick' : 'text', text);
          return reply({});
        }
        case 'history': return ws.send({ t: 'history', groupId: gg.id, messages: history(gg.id, uid, Number(m.before) || undefined), older: true });
        case 'mute': {
          const who = String(m.userId ?? '');
          if (m.muted) raw.prepare('INSERT OR IGNORE INTO mp_mutes(user_id, muted_id) VALUES(?,?)').run(uid, who); else raw.prepare('DELETE FROM mp_mutes WHERE user_id = ? AND muted_id = ?').run(uid, who);
          ws.send({ t: 'history', groupId: gg.id, messages: history(gg.id, uid) });
          return reply({});
        }
        case 'report': {
          const id = Number(m.messageId);
          const msg = raw.prepare('SELECT * FROM mp_messages WHERE id = ? AND group_id = ?').get(id, gg.id) as { id: number; user_id: string | null; text: string; at: number } | undefined;
          if (!msg) return reply({ error: 'That message isn’t in your group chat.' });
          const ctxRows = raw.prepare('SELECT id, user_id, kind, text, at FROM mp_messages WHERE group_id = ? AND id BETWEEN ? AND ? ORDER BY id').all(gg.id, id - 8, id + 4) as { id: number; user_id: string | null; kind: string; text: string; at: number }[];
          const context = { message: msgView(msg as never), around: ctxRows.map(msgView), members: gg.members.map((u) => ({ id: u, name: nameOf(u), username: userOf(u)?.username })) };
          raw.prepare('INSERT INTO mp_reports(group_id, message_id, reporter_id, reported_id, reason, context, at) VALUES(?,?,?,?,?,?,?)').run(gg.id, id, uid, msg.user_id, String(m.reason ?? 'other').slice(0, 40), JSON.stringify(context), now());
          return reply({});
        }
        case 'ready': gg.ready[m.ready ? 'add' : 'delete'](uid); pushGroup(gg); return reply({});
        case 'select': {
          if (gg.hostId !== uid) return reply({ error: 'Only the host chooses the mission.' });
          const def = content.live.missions.find((x) => x.id === m.missionId);
          if (!def) return reply({ error: 'Unknown mission.' });
          gg.select = { city: def.city, missionId: def.id, pattern: m.pattern === 'roles' && ROLE_PLANS[def.id] ? 'roles' : ROLE_PLANS[def.id] && m.pattern !== 'together' ? 'roles' : 'together' };
          gg.ready.clear();
          refreshEligibility(gg);
          pushGroup(gg);
          return reply({});
        }
        case 'start': return reply(await startSession(gg, uid).then((r) => (r.status === 200 ? {} : { error: (r.body as { error: string }).error })));
        case 'remove': {
          const who = String(m.userId ?? '');
          if (gg.hostId !== uid) return reply({ error: 'Only the host can remove someone.' });
          if (who === uid || !gg.members.includes(who)) return reply({ error: 'They are not in this group.' });
          leaveGroup(who, gg.id, uid);
          content.audit({ id: uid, name: userOf(uid)?.username ?? uid, role: 'player' }, 'mp.member.removed', { type: 'group', id: gg.id }, { removed: who });
          return reply({});
        }
        case 'leave': leaveGroup(uid, gg.id, null); return reply({});
        case 'newcode': {
          if (gg.hostId !== uid) return reply({ error: 'Only the host can make a new invite.' });
          rotateCode(gg);
          pushGroup(gg);
          return reply({});
        }
        case 'end-session': {
          if (gg.hostId !== uid || !gg.session) return reply({ error: 'Only the host can end the team mission.' });
          gg.session.status = 'ended';
          postMessage(gg, null, 'system', 'The host ended the team mission. Everyone can finish their own run solo.');
          advanceSession(gg);
          return reply({});
        }
      }
      if (m.t.startsWith('arena.')) return reply(arenaMessage(gg, uid, m));
      if (['progress', 'tg.submit', 'tg.vote', 'tg.lock', 'tg.continue', 'gate.reach', 'gate.continue'].includes(m.t)) return reply(await sessionMessage(gg, uid, m));
      return reply({ error: 'Unknown message.' });
    });
    ws.onClose(() => {
      conns.delete(ws.id);
      set!.delete(conn);
      if (set!.size) return;
      byUser.delete(user.id);
      previewUsers.delete(user.id);
      const gid2 = activeGroupOf(user.id);
      const g2 = gid2 ? live.get(gid2) : null;
      if (g2) {
        pushGroup(g2);
        // Host away: hand over after a short grace period so a quick reconnect keeps the host.
        if (g2.hostId === user.id && !g2.hostAwayTimer) g2.hostAwayTimer = setTimeout(() => {
          g2.hostAwayTimer = null;
          const next = g2.members.find((m2) => m2 !== user.id && online(m2));
          if (!online(user.id) && next) { setHost(g2, next); pushGroup(g2); }
        }, 15_000);
        // In the arena: keep the place (and team score) for a short while in case they reconnect.
        const ap = g2.arena?.players.get(user.id);
        if (g2.arena && ap) { ap.away = now(); ap.alive = false; toArena(g2.arena, { t: 'arena', arena: arenaView(g2.arena) }); }
      }
      // A driver who drops out: the car stops where it is and the passengers stay aboard. They can take the
      // wheel, return to the road or get out; the rental time keeps running as normal.
      setTimeout(() => {
        if (online(user.id)) return;
        for (const c of cars.values()) if (c.seats[0] === user.id) {
          c.seats[0] = null; c.s = 0; c.f = 0;
          for (const u of carAudience(c)) { sendUser(u, { t: 'car.pose', rentalId: c.rentalId, x: c.x, z: c.z, h: c.h, s: 0, st: 0, f: 0 }); if (c.seats.includes(u)) sendUser(u, { t: 'toast', text: `${nameOf(user.id)} lost connection. The car has stopped — you can take the wheel, return to the road or get out.` }); }
          pushCar(c);
        }
      }, 6_000);
    });
  }

  // ---------------------------------------------------------------- HTTP (game)
  async function handle(method: string, path: string, user: UserRow, b: Record<string, unknown>, preview = false): Promise<Res | null> {
    if (!path.startsWith('/api/mp/')) return null;
    const uid = user.id;
    if (path === '/api/mp/profile' && method === 'GET') {
      const p = profileOf(uid);
      return { status: 200, body: { ...p, displayName: user.display_name, username: user.username, coins: balanceOf(uid), inventory: inventory(uid).map((i) => i.item_id), features: publicFeatures() } };
    }
    if (path === '/api/mp/profile' && method === 'POST') {
      const a = cleanAppearance(b.appearance);
      if (!a) return { status: 400, body: { error: 'Choose every part of your character.' } };
      const nameplate = b.nameplate === 'username' ? 'username' : 'display';
      raw.prepare('INSERT INTO mp_profiles(user_id, appearance, nameplate, updated_at) VALUES(?,?,?,?) ON CONFLICT(user_id) DO UPDATE SET appearance = excluded.appearance, nameplate = excluded.nameplate, updated_at = excluded.updated_at').run(uid, JSON.stringify(a), nameplate, now());
      const gid = activeGroupOf(uid);
      const g = gid ? getLive(gid) : null;
      if (g) pushGroup(g);
      return { status: 200, body: { ok: true, appearance: a, nameplate } };
    }
    if (path === '/api/mp/groups' && method === 'POST') return createGroup(uid);
    if (path === '/api/mp/join' && method === 'POST') {
      const list = (joinTimes.get(uid) ?? []).filter((t) => now() - t < 600_000);
      if (list.length >= 20) return { status: 429, body: { error: 'Too many tries. Wait a few minutes.' } };
      list.push(now()); joinTimes.set(uid, list);
      return joinGroup(uid, String(b.code ?? ''));
    }
    const m = /^\/api\/mp\/groups\/([\w-]+)\/messages$/.exec(path);
    if (m && method === 'GET') {
      // History is only for current members; a removed student gets nothing.
      if (!isMember(m[1], uid)) return { status: 403, body: { error: 'You are not in this group.' } };
      return { status: 200, body: { messages: history(m[1], uid) } };
    }
    if (path === '/api/mp/shop' && method === 'GET') {
      const r = activeRental(uid);
      return { status: 200, body: { coins: balanceOf(uid), items: config.features.arena ? config.shop.filter((i) => i.enabled) : [], cars: config.features.rentals ? config.cars.filter((c) => c.enabled) : [], rentalMinutes: config.rentalMinutes, owned: inventory(uid).map((i) => i.item_id), rental: r ? { id: r.id, carType: r.car_type, endsAt: r.ends_at } : null, features: publicFeatures() } };
    }
    if (path === '/api/mp/shop/buy' && method === 'POST') return buy(uid, String(b.itemId ?? ''), String(b.requestId ?? ''), preview);
    if (path === '/api/mp/shop/rent' && method === 'POST') return rent(uid, String(b.carId ?? ''), String(b.requestId ?? ''), String(b.city ?? 'tashkent'), preview);
    if (path === '/api/mp/generated' && method === 'GET') {
      const g = generatedFor(user.id, String(b.runId ?? ''), String(b.stepId ?? ''));
      if (!g) return { status: 404, body: { error: 'Record both braking runs first.' } };
      return { status: 200, body: { qid: g.qid, stem: g.stem } };
    }
    if (path === '/api/mp/ledger' && method === 'GET') {
      const rows = raw.prepare('SELECT id, delta, balance_after, kind, detail, at FROM coin_ledger WHERE user_id = ? ORDER BY id DESC LIMIT 100').all(uid) as { id: number; delta: number; balance_after: number; kind: string; detail: string; at: number }[];
      return { status: 200, body: { coins: balanceOf(uid), entries: rows.map((r) => ({ ...r, detail: JSON.parse(r.detail) })) } };
    }
    return { status: 404, body: { error: 'Not found' } };
  }
  const joinTimes = new Map<string, number[]>();

  // ---------------------------------------------------------------- staff
  function adminAudit(actor: Actor, action: string, target: { type?: string; id?: string }, details: Record<string, unknown>, reason?: string) { content.audit(actor, action, target, details, reason); }
  const admin = {
    config: () => config,
    setPreview: (staffId: string, c: MpConfig) => { previewCfg.set(staffId, c); },
    saveConfig: (c: MpConfig, actor: Actor) => { const before = config; saveConfig(c); adminAudit(actor, 'mp.config', { type: 'mp' }, { before, after: c }); },
    reports: (status: string) => (raw.prepare(`SELECT * FROM mp_reports ${status === 'all' ? '' : 'WHERE status = ?'} ORDER BY id DESC LIMIT 200`).all(...(status === 'all' ? [] : [status])) as Record<string, unknown>[]).map((r) => ({ ...r, context: JSON.parse(String(r.context)), reporterName: nameOf(String(r.reporter_id)), reportedName: r.reported_id ? nameOf(String(r.reported_id)) : null })),
    handleReport(id: number, action: string, note: string, actor: Actor): Res {
      const r = raw.prepare('SELECT * FROM mp_reports WHERE id = ?').get(id) as { id: number; group_id: string; message_id: number; reported_id: string | null } | undefined;
      if (!r) return { status: 404, body: { error: 'No such report.' } };
      if (action === 'hide-message') {
        raw.prepare('UPDATE mp_messages SET hidden = 1 WHERE id = ?').run(r.message_id);
        const g = live.get(r.group_id);
        if (g) toGroup(g, { t: 'chat.hidden', id: r.message_id });
      }
      if (action === 'remove-member' && r.reported_id) leaveGroup(r.reported_id, r.group_id, actor.id);
      raw.prepare('UPDATE mp_reports SET status = ?, handled_by = ?, handled_at = ?, note = ? WHERE id = ?').run(action === 'dismiss' ? 'dismissed' : 'actioned', actor.name, now(), note, id);
      adminAudit(actor, `mp.report.${action}`, { type: 'mp-report', id: String(id) }, { groupId: r.group_id, messageId: r.message_id, reported: r.reported_id }, note);
      return { status: 200, body: { ok: true } };
    },
    groups: () => (raw.prepare('SELECT g.id, g.code, g.host_id, g.created_at, g.invite_expires_at, (SELECT COUNT(*) FROM mp_members m WHERE m.group_id = g.id AND m.left_at IS NULL) AS members, (SELECT COUNT(*) FROM mp_messages x WHERE x.group_id = g.id) AS messages FROM mp_groups g WHERE g.closed_at IS NULL ORDER BY g.created_at DESC LIMIT 200').all() as Record<string, unknown>[])
      .map((g) => ({ ...g, hostName: nameOf(String(g.host_id)), online: live.get(String(g.id))?.members.filter(online).length ?? 0, session: live.get(String(g.id))?.session ? { title: live.get(String(g.id))!.session!.title, pattern: live.get(String(g.id))!.session!.pattern } : null })),
    coins(userId: string) { return { balance: balanceOf(userId), entries: raw.prepare('SELECT id, delta, balance_after, kind, detail, at, by FROM coin_ledger WHERE user_id = ? ORDER BY id DESC LIMIT 100').all(userId) }; },
    correct(userId: string, delta: number, reason: string, actor: Actor): Res {
      if (!Number.isInteger(delta) || delta === 0 || Math.abs(delta) > 100_000) return { status: 400, body: { error: 'Enter a whole number of coins (positive to add, negative to remove).' } };
      if (!reason.trim()) return { status: 400, body: { error: 'A reason is required.' } };
      const r = ledger(userId, delta, 'correction', `correction:${randomUUID()}`, { reason }, actor.name);
      if (!r.ok) return { status: 400, body: { error: r.error } };
      adminAudit(actor, 'mp.coins.correct', { type: 'user', id: userId }, { delta, balance: r.balance }, reason);
      return { status: 200, body: { ok: true, balance: r.balance } };
    },
    economy: () => raw.prepare("SELECT kind, COUNT(*) AS n, SUM(delta) AS total FROM coin_ledger l JOIN users u ON u.id = l.user_id WHERE u.is_test = 0 AND u.role = 'player' GROUP BY kind").all(),
  };

  return { onUpgrade, handle, checkAction, afterAction, gradeCtx, admin, features: () => config.features };
}
export type Multiplayer = ReturnType<typeof createMultiplayer>;
