// Ilm 1600 admin API (/api/admin/*). Every endpoint checks the caller's role on the server.
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { CITIES } from '../src/content/cities';
import { convertFnf, isFnfExport } from '../src/engine/fnf-convert';
import { trialGate } from '../src/engine/game';
import { IMPORT_FORMAT, validateImport } from '../src/engine/importer';
import { CITY_BANDS, isCityUnlocked, overallLevel, sectionStatus } from '../src/engine/levels';
import { buildMissionSteps, poolMatch } from '../src/engine/missions';
import { newId } from '../src/engine/rules';
import { DOMAINS_BY_SECTION, type CityId, type Domain, type MissionDef, type PlayerState, type Question, type Section } from '../src/engine/types';
import { hashPassword, publicUser, setPassword, temporaryPassword, validateSignup } from './auth';
import type { Actor, Content } from './content';
import { createAdminMore } from './admin-more';
import type { Rules } from './rules';
import type { Multiplayer, MpConfig } from './mp';
import type { GameRules } from '../src/engine/config';
import type { Db, Role, UserRow } from './db';
import TEMPLATE from '../templates/question-import-template.json';

export type Perm =
  | 'content.edit' | 'content.import' | 'content.publish' | 'release.rollback' | 'reports.review'
  | 'players.view' | 'players.manage' | 'players.sensitive' | 'staff.manage' | 'rules.edit' | 'audit.view';
const RANK: Record<Role, number> = { player: 0, editor: 1, admin: 2, owner: 3 };
const NEED: Record<Perm, Role> = {
  'content.edit': 'editor', 'content.import': 'editor', 'reports.review': 'editor',
  'content.publish': 'admin', 'players.view': 'admin', 'players.manage': 'admin', 'audit.view': 'admin',
  'release.rollback': 'owner', 'players.sensitive': 'owner', 'staff.manage': 'owner', 'rules.edit': 'owner',
};
export const can = (role: Role, p: Perm) => RANK[role] >= RANK[NEED[p]];
export const permsOf = (role: Role) => (Object.keys(NEED) as Perm[]).filter((p) => can(role, p));

type Json = Record<string, unknown>;
type Res = { status: number; body: unknown; headers?: Record<string, string> };
const ok = (body: unknown): Res => ({ status: 200, body });
const bad = (status: number, error: string, extra: Json = {}): Res => ({ status, body: { error, ...extra } });
const str = (v: unknown, max = 500) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const ids = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string').slice(0, 5000) : []);

export interface AdminDeps {
  db: Db;
  content: Content;
  rules: Rules;
  loadState: (userId: string) => PlayerState;
  saveState: (userId: string, s: PlayerState) => void;
  serial: <T>(userId: string, fn: () => T | Promise<T>) => Promise<T>;
  mediaDir: string;
  setupCode: () => string | null;
  clearSetupCode: () => void;
  /** Multiplayer staff controls (created after the admin API). */
  mp?: () => Multiplayer | null;
}

export function createAdmin(deps: AdminDeps) {
  const { db, content } = deps;
  const raw = content.db;
  const actorOf = (u: UserRow): Actor => ({ id: u.id, name: u.username, role: u.role });
  const more = createAdminMore({
    content, loadState: deps.loadState, saveState: deps.saveState, serial: deps.serial,
    players: () => raw.prepare("SELECT u.id, u.username, u.is_test, p.state FROM users u LEFT JOIN progress p ON p.user_id = u.id WHERE u.role = 'player'").all() as never,
    draftOf: (id) => { const r = content.questionRow(id); return r ? content.questionVersion(id, r.draft_version) : undefined; },
  });

  // ------------------------------------------------------------------ helpers
  const contentKey = (q: Question) => `${q.passage ?? ''}|${q.stem}|${(q.choices ?? []).map((c) => c.text).join('|')}`.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
  /** Key-order-independent JSON, so the same question always compares equal. */
  const canon = (v: unknown): string => (Array.isArray(v) ? `[${v.map(canon).join(',')}]` : v && typeof v === 'object' ? `{${Object.keys(v as Json).filter((k) => (v as Json)[k] !== undefined).sort().map((k) => `${JSON.stringify(k)}:${canon((v as Json)[k])}`).join(',')}}` : JSON.stringify(v ?? null));
  const normalized = (q: Question) => validateImport([q]).questions[0] ?? q;
  function draftOf(id: string): Question | undefined { const r = content.questionRow(id); return r ? content.questionVersion(id, r.draft_version) : undefined; }
  function statusOf(r: { archived: number; live_version: number | null; draft_version: number }) {
    if (r.archived) return r.live_version ? 'withdrawing' : 'archived';
    if (r.live_version === null) return 'draft';
    return r.live_version === r.draft_version ? 'published' : 'changed';
  }
  function missionDefs(which: 'draft' | 'live'): MissionDef[] {
    const rows = raw.prepare('SELECT id, draft_version, live_version, archived FROM missions').all() as { id: string; draft_version: number; live_version: number | null; archived: number }[];
    return rows.map((r) => (which === 'draft' ? (r.archived ? undefined : content.missionVersion(r.id, r.draft_version)) : r.live_version ? content.missionVersion(r.id, r.live_version) : undefined)).filter((m): m is MissionDef => !!m);
  }
  function usedBy(qid: string) {
    const out: { id: string; title: string; where: 'live' | 'draft'; how: 'step' | 'pool' }[] = [];
    const q = draftOf(qid);
    for (const where of ['live', 'draft'] as const) {
      for (const m of missionDefs(where)) {
        if (m.steps?.some((s) => s.kind === 'question' && s.qid === qid)) out.push({ id: m.id, title: m.title, where, how: 'step' });
        else if (!m.steps && m.pool && q && poolMatch(m, q)) out.push({ id: m.id, title: m.title, where, how: 'pool' });
      }
    }
    return out;
  }
  const playerStates = () => raw.prepare(`SELECT u.id, u.username, u.display_name, u.email, u.status, u.role, u.is_test, u.created_at, u.last_login, p.state, p.updated_at
    FROM users u LEFT JOIN progress p ON p.user_id = u.id WHERE u.role = 'player'`).all() as unknown as (Json & { id: string; state: string | null; is_test: number; updated_at: number | null })[];

  // ------------------------------------------------------------------ import
  type RowOutcome = 'new' | 'unchanged' | 'conflict' | 'invalid';
  interface ClassifiedRow { row: number; id: string; outcome: RowOutcome; problems: { field: string; message: string }[]; warnings: string[]; duplicateOf?: string; changedFields?: string[]; question?: Question }
  const FIELD: Record<string, string> = { 'missing-id': 'id', section: 'section', domain: 'domain', difficulty: 'difficulty', skill: 'skill', stem: 'stem', choices: 'choices', 'missing-answer': 'answer', answer: 'answer', explanation: 'explanation.en', figure: 'figure', 'figure-broken': 'figure', 'duplicate-id': 'id' };
  const PLAIN: Record<string, string> = { 'fnf-choice-images': 'choices', 'fnf-image-missing': 'figure', 'fnf-retired': 'status' };

  function saveDataFigure(q: Question): string | null {
    if (q.figure?.kind !== 'image' || !q.figure.src.startsWith('data:')) return null;
    const m = /^data:(image\/(png|jpeg|jpg|gif|webp|svg\+xml))(;base64)?,(.*)$/is.exec(q.figure.src);
    if (!m) return 'Picture type is not supported (use PNG, JPG, GIF, WebP or SVG).';
    const bytes = m[3] ? Buffer.from(m[4], 'base64') : Buffer.from(decodeURIComponent(m[4]), 'utf8');
    if (bytes.length > 3 * 1024 * 1024) return 'Picture is larger than 3 MB.';
    const ext = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/jpg': 'jpg', 'image/gif': 'gif', 'image/webp': 'webp', 'image/svg+xml': 'svg' }[m[1].toLowerCase()]!;
    const name = `${createHash('sha1').update(bytes).digest('hex').slice(0, 20)}.${ext}`;
    mkdirSync(deps.mediaDir, { recursive: true });
    const file = join(deps.mediaDir, name);
    if (!existsSync(file)) writeFileSync(file, bytes);
    q.figure.src = `/media/${name}`;
    return null;
  }

  function classify(text: string, defaults: Json, overrides: Record<string, Json>) {
    let input: unknown;
    try { input = JSON.parse(text); } catch (e) { return { error: `This is not valid JSON: ${(e as Error).message}` }; }
    const notes: { id: string; message: string; code: string; level: string }[] = [];
    let list: Json[];
    // Row numbers always refer to the uploaded file, even when conversion skips rows.
    const rowOf = new Map<string, number>();
    if (isFnfExport(input)) {
      const c = convertFnf(input);
      list = c.items as Json[];
      for (const n of c.notes) notes.push({ id: n.id, message: n.message, code: n.code, level: n.level });
      const src = (Array.isArray(input) ? input : (input as Json).questions) as { id: unknown }[];
      src.forEach((r, i) => rowOf.set(`fnf-${r?.id}`, i + 1));
    } else {
      list = (Array.isArray(input) ? input : Array.isArray((input as Json)?.questions) ? (input as Json).questions : []) as Json[];
    }
    if (!list.length) return { error: 'No questions found in this file. Expected { "format": "ilm1600-question-import@1", "questions": [ … ] }.' };
    if (list.length > 5000) return { error: `This file has ${list.length} questions; import at most 5,000 at a time.` };
    // Existing content, for unchanged / conflict / likely-duplicate checks.
    const existing = new Map<string, { cur: Question; key: string }>();
    const keyToId = new Map<string, string>();
    for (const r of raw.prepare('SELECT q.id, v.content FROM questions q JOIN question_versions v ON v.question_id = q.id AND v.version = q.draft_version').all() as { id: string; content: string }[]) {
      const q = JSON.parse(r.content) as Question;
      const key = contentKey(q);
      existing.set(r.id, { cur: q, key });
      keyToId.set(key, r.id);
    }
    const seenIds = new Map<string, number>();
    const seenKeys = new Map<string, string>();
    const rows: ClassifiedRow[] = list.map((item, i) => {
      const r: Json = { ...(item && typeof item === 'object' ? item : {}) };
      const id = str(r.id, 200) || `(row ${i + 1})`;
      // Shared metadata: file-wide defaults, then per-row values keyed by the file's row number.
      const rowNo = rowOf.get(id) ?? i + 1;
      for (const [k, v] of Object.entries(defaults)) if (v !== undefined && v !== '') r[k] = v;
      for (const [k, v] of Object.entries(overrides[String(rowNo)] ?? {})) if (v !== undefined && v !== '') r[k] = v;
      if ((defaults.domain || overrides[String(rowNo)]?.domain) && !defaults.section && !overrides[String(rowNo)]?.section) {
        const d = String(overrides[String(rowNo)]?.domain ?? defaults.domain);
        r.section = DOMAINS_BY_SECTION.math.includes(d as Domain) ? 'math' : 'rw';
      }
      const { questions, report } = validateImport([r]);
      const problems = report.issues.filter((x) => x.level === 'error').map((x) => ({ field: FIELD[x.code] ?? x.code, message: x.message }));
      const warnings = report.issues.filter((x) => x.level === 'warning').map((x) => x.message);
      for (const n of notes.filter((x) => x.id === id)) warnings.push(n.message);
      if (seenIds.has(id) && str(r.id)) problems.push({ field: 'id', message: `The same id is also used on row ${seenIds.get(id)! + 1} of this file.` });
      seenIds.set(id, i);
      const q = questions[0];
      if (problems.length || !q) return { row: rowNo, id, outcome: 'invalid', problems, warnings };
      const key = contentKey(q);
      const dupInFile = seenKeys.get(key);
      seenKeys.set(key, id);
      const ex = existing.get(q.id);
      const dupOf = keyToId.get(key);
      const duplicateOf = dupInFile && dupInFile !== id ? dupInFile : dupOf && dupOf !== q.id ? dupOf : undefined;
      if (!ex) return { row: rowNo, id: q.id, outcome: 'new', problems, warnings, duplicateOf, question: q };
      // Both sides go through the same normalisation, so field order or defaults never look like a change.
      const cur = normalized(ex.cur);
      const fields = ['section', 'domain', 'skill', 'difficulty', 'type', 'passage', 'stem', 'choices', 'answer', 'explanation', 'figure', 'pool', 'presentation', 'city'] as const;
      const changedFields = fields.filter((f) => canon(cur[f]) !== canon(q[f]));
      if (!changedFields.length) return { row: rowNo, id: q.id, outcome: 'unchanged', problems, warnings, question: q };
      return { row: rowNo, id: q.id, outcome: 'conflict', problems, warnings, duplicateOf, changedFields, question: q };
    });
    // Rows the F&F conversion had to skip (picture answer choices, missing pictures) are invalid rows too.
    const listed = new Set(rows.map((r) => r.id));
    for (const n of notes) if (n.level === 'error' && !listed.has(n.id)) rows.push({ row: rowOf.get(n.id) ?? 0, id: n.id, outcome: 'invalid', problems: [{ field: PLAIN[n.code] ?? 'content', message: n.message }], warnings: [] });
    rows.sort((a, b) => a.row - b.row);
    const counts = { total: rows.length, new: 0, unchanged: 0, conflict: 0, invalid: 0, duplicates: rows.filter((r) => r.duplicateOf).length };
    for (const r of rows) counts[r.outcome]++;
    return { rows, counts };
  }

  // ------------------------------------------------------------------ players
  function playerSummary(u: { id: string; username: string; display_name: string; email: string | null; status: string; is_test: number; last_login: number | null; created_at: number }, s: PlayerState | null, updatedAt: number | null) {
    const m = s ? sectionStatus(s, 'math') : null;
    const e = s ? sectionStatus(s, 'rw') : null;
    const run = s?.activeRunId ? s.runs[s.activeRunId] : undefined;
    return {
      id: u.id, username: u.username, displayName: u.display_name, email: u.email, status: u.status, isTest: !!u.is_test,
      createdAt: u.created_at, lastLogin: u.last_login, lastActivity: updatedAt,
      language: s?.language ?? null, city: s?.location.city ?? null, character: s?.settings.character ?? null,
      levels: s ? { math: m!.level, english: e!.level, journey: overallLevel(s) } : null,
      distinct: s ? { math: m!.counts.distinct, english: e!.counts.distinct } : null,
      activeDays: s?.activeDays.length ?? 0, xp: s?.xp ?? 0, streak: s?.streak ?? 0,
      activeRun: run && !run.completedAt ? { id: run.id, missionId: run.missionId, title: run.title, step: run.stepIndex + 1, of: run.steps.length, startedAt: run.startedAt, release: run.release ?? null } : null,
    };
  }

  function whyLocked(s: PlayerState, kind: string, id: string) {
    const live = content.live;
    if (kind === 'city') {
      const band = CITY_BANDS.find((b) => b.city === id);
      if (!band) return { locked: false, player: [], game: [`Unknown city ${id}.`] };
      const lvl = overallLevel(s);
      const unlocked = isCityUnlocked(s, id as CityId);
      const name = CITIES.find((c) => c.id === id)?.name ?? id;
      return { locked: !unlocked, player: unlocked ? [] : [`${name} opens at Journey Level ${band.min}. This player is at ${lvl} (Math ${sectionStatus(s, 'math').level} + English ${sectionStatus(s, 'rw').level}) and needs ${band.min - lvl} more.`], game: [] };
    }
    if (kind === 'mission') {
      const def = live.missions.find((m) => m.id === id);
      if (!def) return { locked: true, player: [], game: [`Mission ${id} is not in the live release (it may be a draft or withdrawn).`] };
      const player: string[] = [];
      const game: string[] = [];
      if (!isCityUnlocked(s, def.city)) player.push(...whyLocked(s, 'city', def.city).player);
      for (const p of def.prerequisites ?? []) if (!s.completedMissions.includes(p)) player.push(`Needs “${live.missions.find((m) => m.id === p)?.title ?? p}” completed first.`);
      const copy = structuredClone(s);
      const built = buildMissionSteps(def, copy, { bank: live.bank, missions: live.missions, now: Date.now() }, () => 0.5);
      if (!built.steps.some((x) => x.kind === 'question' || x.kind === 'vocab')) game.push(built.emptyReason ?? 'No questions are available for this mission.');
      else if (built.practiceOnly) game.push('This player has seen every matching question; the mission runs as practice only (no new credit). Publish more questions for its pool.');
      return { locked: player.length > 0 || game.length > 0 && !built.steps.length, player, game };
    }
    if (kind === 'trial') {
      const section = (id === 'english' ? 'rw' : id) as Section;
      const gate = trialGate(s, section);
      const label = section === 'math' ? 'Math' : 'English';
      const st = sectionStatus(s, section);
      const player = gate.reasons;
      const detail: string[] = [];
      const R = deps.rules.current();
      const fmt = (x: number) => x.toLocaleString('en-US');
      if (s.activeDays.length < R.requiredDays) detail.push(`${label} trial requires ${R.requiredDays} active study days. This player has ${s.activeDays.length} and needs ${R.requiredDays - s.activeDays.length} more.`);
      if (st.counts.distinct < R.requiredDistinct) detail.push(`${label} trial requires ${fmt(R.requiredDistinct)} distinct correct ${label} answers. This player has ${fmt(st.counts.distinct)} and needs ${fmt(R.requiredDistinct - st.counts.distinct)} more.`);
      if (s.trials[section].remediation) detail.push(...player.filter((r) => r.startsWith('targeted')).map((r) => `Before a retry: ${r}.`));
      if (s.trials[section].passed) detail.push(`${label} trial already passed.`);
      const pool = trialPool(section, s);
      const game = pool.limiting ? [`Not enough fresh final-trial questions for this player: ${pool.limiting}.`] : [];
      return { locked: !gate.unlocked || game.length > 0, player: detail, game, pool };
    }
    return { locked: false, player: [], game: [`Unknown kind ${kind}.`] };
  }

  /** Final-trial reserve: capacity per domain, and unseen items for one player. */
  function trialPool(section: Section, s?: PlayerState) {
    const live = content.live;
    const items = live.bank.all.filter((q) => q.pool === 'trial' && q.section === section);
    const seen = new Set<string>();
    if (s) { for (const qid of Object.keys(s.questions)) seen.add(qid); for (const tr of Object.values(s.trialRuns)) for (const qid of tr.qids ?? []) seen.add(qid); }
    const domains = DOMAINS_BY_SECTION[section].map((d) => {
      const all = items.filter((q) => q.domain === d);
      return { domain: d, total: all.length, unseen: s ? all.filter((q) => !seen.has(q.id)).length : all.length };
    });
    const perAttempt = 5;
    const short = domains.filter((d) => (s ? d.unseen : d.total) < perAttempt);
    const limitingDomain = domains.slice().sort((a, b) => (s ? a.unseen - b.unseen : a.total - b.total))[0];
    return {
      section, total: items.length, target: 40, perAttempt, domains,
      attemptsSupported: Math.min(...domains.map((d) => Math.floor(d.total / perAttempt))),
      limitingDomain: limitingDomain?.domain,
      limiting: short.length ? short.map((d) => `${d.domain} has ${s ? d.unseen : d.total} ${s ? 'unseen ' : ''}item${(s ? d.unseen : d.total) === 1 ? '' : 's'}, needs ${perAttempt}`).join('; ') : null,
    };
  }

  // ------------------------------------------------------------------ routes
  async function handle(method: string, path: string, url: URL, b: Json, user: UserRow | undefined, ip: string): Promise<Res> {
    // First-Owner setup: only while no Owner exists, and only with the one-time code from the server log.
    if (path === '/api/admin/setup') {
      const needed = db.countRole('owner') === 0;
      if (method === 'GET') return ok({ needed });
      if (!needed) return bad(409, 'Setup is already complete. Sign in instead.');
      const code = deps.setupCode();
      const given = str(b.code, 100);
      if (!code || !given || given.length !== code.length || !timingSafeEqual(Buffer.from(given), Buffer.from(code))) return bad(403, 'That setup code is not correct. Find it in the server log.');
      const username = str(b.username, 24);
      let target = db.userByName(username);
      if (target) {
        const check = await hashPassword(String(b.password ?? ''), target.pass_salt);
        if (check !== target.pass_hash) return bad(401, 'That account exists; enter its current password to make it the Owner.');
      } else {
        const v = validateSignup({ username, password: b.password, displayName: b.displayName, email: b.email || undefined });
        if (v) return bad(400, v.error, { field: v.field });
        const { signUp } = await import('./auth');
        const r = await signUp(db, { username, password: String(b.password), displayName: String(b.displayName), email: b.email ? String(b.email) : undefined }, Date.now());
        if (!r.ok) return bad(r.status, r.error, { field: r.field });
        target = db.userByName(username)!;
      }
      db.setRole(target.id, 'owner');
      deps.clearSetupCode();
      content.audit({ id: target.id, name: target.username, role: 'owner' }, 'staff.first-owner', { type: 'user', id: target.id }, { ip });
      return ok({ ok: true });
    }

    if (!user) return bad(401, 'Please sign in.');
    const role = user.role ?? 'player';
    if (RANK[role] < RANK.editor) return bad(403, 'This account does not have staff access.');
    if (user.must_change_password && path !== '/api/admin/me') return bad(403, 'Choose a new password first.', { mustChangePassword: true });
    const actor = actorOf(user);
    const need = (p: Perm): Res | null => (can(role, p) ? null : bad(403, `Your role (${role}) can't do this. It needs ${NEED[p] === 'owner' ? 'the Owner' : `an ${NEED[p] === 'admin' ? 'Admin' : 'Editor'} or above`}.`));
    const seg = path.split('/').slice(3); // after /api/admin
    const [area, id, sub] = seg;

    if (area === 'me') return ok({ user: publicUser(user), role, perms: permsOf(role) });

    // ---------------------------------------------------------------- overview
    if (area === 'overview') {
      const days = Math.min(90, Math.max(1, Number(url.searchParams.get('days') ?? 7)));
      const since = Date.now() - days * 86400000;
      const players = playerStates().filter((p) => !p.is_test);
      const states = players.map((p) => ({ p, s: p.state ? (JSON.parse(p.state) as PlayerState) : null }));
      const active = states.filter(({ p }) => (p.updated_at ?? 0) >= since).length;
      const byCity: Record<string, number> = Object.fromEntries(CITIES.map((c) => [c.id, 0]));
      for (const { s } of states) if (s) byCity[s.location.city] = (byCity[s.location.city] ?? 0) + 1;
      const testIds = new Set(playerStates().filter((p) => p.is_test).map((p) => p.id));
      const completions = (raw.prepare("SELECT user_id FROM events WHERE kind = 'mission_complete' AND at >= ?").all(since) as { user_id: string }[]).filter((r) => !testIds.has(r.user_id)).length;
      const pending = raw.prepare('SELECT COUNT(*) AS n FROM questions WHERE archived = 0 AND (live_version IS NULL OR live_version != draft_version)').get() as { n: number };
      const openReports = (raw.prepare("SELECT COUNT(*) AS n FROM reports WHERE status IN ('open','investigating')").get() as { n: number }).n;
      const trial = (['math', 'rw'] as Section[]).map((sec) => trialPool(sec));
      const alerts: { level: 'warn' | 'info'; text: string; link: string }[] = [];
      if (pending.n) alerts.push({ level: 'info', text: `${pending.n} question${pending.n === 1 ? '' : 's'} changed but not yet published`, link: '#/questions?status=pending' });
      if (openReports) alerts.push({ level: 'warn', text: `${openReports} open student report${openReports === 1 ? '' : 's'}`, link: '#/reports?status=open' });
      for (const t of trial) if (t.limiting || t.total < t.target) alerts.push({ level: 'warn', text: `${t.section === 'math' ? 'Math' : 'English'} final-trial pool: ${t.total}/${t.target}${t.limiting ? ` (${t.limiting})` : ''}`, link: `#/trials?section=${t.section}` });
      const missionShort = content.live.missions.filter((m) => !m.steps && m.pool && content.eligibleCount(m, content.live.bank) < (m.pool.count ?? 5));
      if (missionShort.length) alerts.push({ level: 'warn', text: `${missionShort.length} mission${missionShort.length === 1 ? '' : 's'} short of questions`, link: '#/missions?short=1' });
      return ok({
        period: { days, from: since, to: Date.now(), label: `Last ${days} days` },
        players: { total: players.length, active }, completions, byCity, pendingQuestions: pending.n, openReports, trial,
        release: content.activeId(), alerts,
      });
    }

    // ---------------------------------------------------------------- questions
    if (area === 'questions') {
      if (method === 'GET' && !id) {
        const p = url.searchParams;
        const where: string[] = [];
        const args: (string | number)[] = [];
        for (const f of ['section', 'domain', 'difficulty', 'type', 'pool'] as const) { const v = p.get(f); if (v) { where.push(`${f} = ?`); args.push(v); } }
        const skill = p.get('skill'); if (skill) { where.push('skill = ? COLLATE NOCASE'); args.push(skill); }
        const batch = p.get('batch'); if (batch) { where.push('(batch_id = ? OR id IN (SELECT value FROM import_batches, json_each(import_batches.item_ids) WHERE import_batches.id = ?))'); args.push(Number(batch), Number(batch)); }
        const lang = p.get('lang');
        if (lang === 'missing') where.push("langs NOT LIKE '%uz%' OR langs NOT LIKE '%ru%'");
        else if (lang === 'uz' || lang === 'ru') { where.push('langs LIKE ?'); args.push(`%${lang}%`); }
        const st = p.get('status');
        if (st === 'draft') where.push('archived = 0 AND live_version IS NULL');
        else if (st === 'published') where.push('archived = 0 AND live_version = draft_version');
        else if (st === 'changed') where.push('archived = 0 AND live_version IS NOT NULL AND live_version != draft_version');
        else if (st === 'pending') where.push('((archived = 0 AND (live_version IS NULL OR live_version != draft_version)) OR (archived = 1 AND live_version IS NOT NULL))');
        else if (st === 'archived') where.push('archived = 1');
        else if (st !== 'all') where.push('archived = 0');
        const qtext = (p.get('q') ?? '').trim().toLowerCase();
        if (qtext) { where.push('(id LIKE ? OR search LIKE ?)'); args.push(`%${qtext}%`, `%${qtext}%`); }
        const tag = p.get('tag'); if (tag) { where.push("(',' || tags || ',') LIKE ?"); args.push(`%,${tag},%`); }
        const sql = where.length ? `WHERE ${where.join(' AND ')}` : '';
        const total = (raw.prepare(`SELECT COUNT(*) AS n FROM questions ${sql}`).get(...args) as { n: number }).n;
        const page = Math.max(0, Number(p.get('page') ?? 0));
        const size = Math.min(200, Math.max(10, Number(p.get('size') ?? 50)));
        const rows = raw.prepare(`SELECT * FROM questions ${sql} ORDER BY updated_at DESC, id LIMIT ? OFFSET ?`).all(...args, size, page * size) as unknown as Json[];
        return ok({
          total, page, size,
          items: rows.map((r) => {
            const q = content.questionVersion(String(r.id), Number(r.draft_version));
            return { ...r, search: undefined, status: statusOf(r as never), stem: q?.stem.slice(0, 160) ?? '', tags: String(r.tags || '').split(',').filter(Boolean) };
          }),
        });
      }
      if (method === 'GET' && id === 'export') {
        const rows = raw.prepare('SELECT id, draft_version FROM questions WHERE archived = 0 ORDER BY id').all() as { id: string; draft_version: number }[];
        const want = new Set(url.searchParams.get('ids')?.split(',').filter(Boolean));
        const qs = rows.filter((r) => !want.size || want.has(r.id)).map((r) => content.questionVersion(r.id, r.draft_version));
        return { status: 200, body: { format: IMPORT_FORMAT, source: 'Ilm 1600 export', exportedAt: new Date().toISOString(), questions: qs }, headers: { 'content-disposition': `attachment; filename="ilm1600-questions-${new Date().toISOString().slice(0, 10)}.json"` } };
      }
      if (method === 'POST' && id === 'bulk') {
        const deny = need('content.edit'); if (deny) return deny;
        const list = ids(b.ids);
        const action = str(b.action, 20);
        const set = (b.set ?? {}) as Json;
        if (!list.length) return bad(400, 'Select at least one question.');
        if ((action === 'archive' || action === 'restore') && list.some((q) => content.questionRow(q)?.live_version) && !can(role, 'content.publish')) return bad(403, 'Withdrawing published questions needs an Admin or the Owner.');
        // Impact first: edited since import, used by missions, live in the current release.
        const impact = list.map((qid) => {
          const r = content.questionRow(qid);
          if (!r) return { id: qid, missing: true };
          const firstImport = raw.prepare("SELECT MIN(version) AS v FROM question_versions WHERE question_id = ? AND kind LIKE 'import%'").get(qid) as { v: number | null };
          const editedSince = !!firstImport.v && (raw.prepare("SELECT COUNT(*) AS n FROM question_versions WHERE question_id = ? AND version > ? AND kind NOT LIKE 'import%'").get(qid, firstImport.v) as { n: number }).n > 0;
          return { id: qid, status: statusOf(r), live: r.live_version !== null, editedSince, usedBy: usedBy(qid) };
        });
        if (b.preview) return ok({ impact, action, set });
        const reason = str(b.reason, 300);
        let changed = 0;
        content.tx(() => {
          for (const qid of list) {
            const r = content.questionRow(qid);
            if (!r) continue;
            if (action === 'archive') { raw.prepare('UPDATE questions SET archived = 1, rev = rev + 1, updated_at = ?, updated_by = ? WHERE id = ?').run(Date.now(), actor.name, qid); changed++; continue; }
            if (action === 'restore') { raw.prepare('UPDATE questions SET archived = 0, rev = rev + 1, updated_at = ?, updated_by = ? WHERE id = ?').run(Date.now(), actor.name, qid); changed++; continue; }
            if (action === 'tag') {
              const tags = new Set(String(r.tags || '').split(',').filter(Boolean));
              for (const t of ids(b.add)) tags.add(t.replace(/[^\p{L}\p{N} _-]/gu, '').slice(0, 40));
              for (const t of ids(b.remove)) tags.delete(t);
              raw.prepare('UPDATE questions SET tags = ?, rev = rev + 1, updated_at = ? WHERE id = ?').run([...tags].filter(Boolean).join(','), Date.now(), qid);
              changed++; continue;
            }
            if (action === 'set') {
              const q = draftOf(qid)!;
              const next = { ...q } as Question;
              if (set.difficulty) next.difficulty = set.difficulty as Question['difficulty'];
              if (set.domain) next.domain = set.domain as Domain;
              if (set.skill) next.skill = String(set.skill);
              if (set.pool) next.pool = set.pool as Question['pool'];
              const v = validateImport([next]).report.issues.filter((i) => i.level === 'error');
              if (v.length) throw Object.assign(new Error(`${qid}: ${v[0].message}`), { status: 400 });
              if (!content.saveQuestion(next, { actor, kind: 'metadata', reason }).unchanged) changed++;
            }
          }
          content.audit(actor, `questions.bulk-${action}`, { type: 'questions', id: list.slice(0, 20).join(',') }, { count: list.length, changed, set, add: b.add, remove: b.remove }, reason);
        });
        return ok({ changed, impact });
      }
      if (method === 'POST' && !id) {
        const deny = need('content.edit'); if (deny) return deny;
        const q = b.question as Question;
        if (!q?.id || !/^[A-Za-z0-9._:-]{2,120}$/.test(q.id)) return bad(400, 'Give the question an id: 2–120 letters, digits or . _ : -');
        if (content.questionRow(q.id)) return bad(409, `A question with id ${q.id} already exists.`);
        const figErr = saveDataFigure(q); if (figErr) return bad(400, figErr);
        const problems = content.validateQuestion(q);
        const r = content.saveQuestion(q, { actor, kind: 'created', reason: str(b.reason, 300) || undefined });
        content.audit(actor, 'question.create', { type: 'question', id: q.id });
        return ok({ id: q.id, version: r.version, rev: r.rev, problems });
      }
      if (id) {
        const row = content.questionRow(id);
        if (!row) return bad(404, `No question with id ${id}.`);
        if (method === 'GET' && !sub) {
          const versions = raw.prepare('SELECT version, kind, reason, at, by, hash FROM question_versions WHERE question_id = ? ORDER BY version DESC').all(id);
          const draft = content.questionVersion(id, row.draft_version);
          const live = row.live_version ? content.questionVersion(id, row.live_version) : null;
          const batch = row.batch_id ? raw.prepare('SELECT id, filename, at, uploader FROM import_batches WHERE id = ?').get(row.batch_id) : null;
          const attempts = attemptStats(id);
          return ok({ row: { ...row, search: undefined, status: statusOf(row), tags: row.tags.split(',').filter(Boolean) }, draft, live, versions, usedBy: usedBy(id), batch, problems: draft ? content.validateQuestion(draft) : [], attempts });
        }
        if (method === 'GET' && sub === 'version') {
          const v = Number(url.searchParams.get('v'));
          const q = content.questionVersion(id, v);
          return q ? ok({ question: q }) : bad(404, 'No such version.');
        }
        if (method === 'PUT' && !sub) {
          const deny = need('content.edit'); if (deny) return deny;
          const q = { ...(b.question as Question), id };
          const figErr = saveDataFigure(q); if (figErr) return bad(400, figErr);
          const cur = content.questionVersion(id, row.draft_version)!;
          const keyChanged = JSON.stringify(cur.answer) !== JSON.stringify(q.answer);
          if (keyChanged && row.live_version && !can(role, 'content.publish')) return bad(403, 'Changing the answer key of a published question needs an Admin or the Owner (use Answer-key correction).');
          const kind = keyChanged ? 'key' : JSON.stringify({ ...cur, explanation: null }) === JSON.stringify({ ...q, explanation: null }) ? 'translation' : 'edit';
          const r = content.saveQuestion(q, { actor, kind, reason: str(b.reason, 300) || undefined, expectRev: Number(b.rev) });
          if (!r.unchanged) content.audit(actor, `question.${kind}`, { type: 'question', id }, { version: r.version }, str(b.reason, 300) || undefined);
          return ok({ version: r.version, rev: r.rev, unchanged: r.unchanged, problems: content.validateQuestion(q) });
        }
        if (method === 'POST' && sub === 'duplicate') {
          const deny = need('content.edit'); if (deny) return deny;
          const src = content.questionVersion(id, row.draft_version)!;
          let n = 2; let nid = `${id}-copy`;
          while (content.questionRow(nid)) nid = `${id}-copy${n++}`;
          const q = { ...src, id: nid, source: { ...(src.source ?? { origin: 'ilm1600' }), ref: `duplicate of ${id}` } };
          const r = content.saveQuestion(q, { actor, kind: 'created', reason: `Duplicated from ${id}` });
          content.audit(actor, 'question.duplicate', { type: 'question', id: nid }, { from: id });
          return ok({ id: nid, version: r.version });
        }
      }
    }

    // ---------------------------------------------------------------- imports & batches
    if (area === 'import' && method === 'GET' && id === 'template') return { status: 200, body: TEMPLATE, headers: { 'content-disposition': 'attachment; filename="question-import-template.json"' } };
    if (area === 'import' && method === 'POST') {
      const deny = need('content.import'); if (deny) return deny;
      const text = typeof b.text === 'string' ? b.text : '';
      const filename = str(b.filename, 200) || 'pasted.json';
      const defaults = (b.defaults ?? {}) as Json;
      const overrides = (b.overrides ?? {}) as Record<string, Json>;
      const c = classify(text, defaults, overrides);
      if ('error' in c) return bad(400, c.error as string);
      if (id === 'validate') return ok({ filename, counts: c.counts, rows: c.rows.map(({ question, ...r }) => ({ ...r, preview: question ? { section: question.section, domain: question.domain, skill: question.skill, difficulty: question.difficulty, type: question.type, pool: question.pool, stem: question.stem.slice(0, 140) } : null })) });
      if (id === 'apply') {
        const update = new Set(ids(b.updateIds));
        const skip = new Set(ids(b.skipIds));
        const fileHash = content.sha(text);
        const outcomes: { row: number; id: string; outcome: string; version?: number; problems?: { field: string; message: string }[] }[] = [];
        let batchId = 0;
        content.tx(() => {
          const r = raw.prepare('INSERT INTO import_batches(filename, file_hash, uploader, at, counts, rows, item_ids) VALUES(?,?,?,?,?,?,?)').run(filename, fileHash, actor.name, Date.now(), '{}', '[]', '[]');
          batchId = Number(r.lastInsertRowid);
          for (const row of c.rows) {
            if (row.outcome === 'invalid') { outcomes.push({ row: row.row, id: row.id, outcome: 'rejected', problems: row.problems }); continue; }
            if (skip.has(row.id)) { outcomes.push({ row: row.row, id: row.id, outcome: 'skipped' }); continue; }
            const q = row.question!;
            const figErr = saveDataFigure(q);
            if (figErr) { outcomes.push({ row: row.row, id: row.id, outcome: 'rejected', problems: [{ field: 'figure', message: figErr }] }); continue; }
            if (row.outcome === 'unchanged') { outcomes.push({ row: row.row, id: row.id, outcome: 'unchanged', version: content.questionRow(q.id)!.draft_version }); continue; }
            if (row.outcome === 'conflict' && !update.has(row.id)) { outcomes.push({ row: row.row, id: row.id, outcome: 'conflict-skipped' }); continue; }
            const saved = content.saveQuestion(q, { actor, kind: row.outcome === 'conflict' ? 'import-update' : 'import', reason: `Import batch ${batchId} (${filename})`, batchId });
            outcomes.push({ row: row.row, id: row.id, outcome: row.outcome === 'conflict' ? 'updated' : 'created', version: saved.version });
          }
          const counts: Record<string, number> = { rows: c.rows.length };
          for (const o of outcomes) counts[o.outcome] = (counts[o.outcome] ?? 0) + 1;
          const itemIds = outcomes.filter((o) => ['created', 'updated', 'unchanged'].includes(o.outcome)).map((o) => o.id);
          raw.prepare('UPDATE import_batches SET counts = ?, rows = ?, item_ids = ? WHERE id = ?').run(JSON.stringify(counts), JSON.stringify(outcomes), JSON.stringify(itemIds), batchId);
          content.audit(actor, 'import.apply', { type: 'batch', id: String(batchId) }, { filename, counts });
        });
        return ok({ batch: batchId, outcomes, rejected: outcomes.filter((o) => o.outcome === 'rejected') });
      }
    }
    if (area === 'batches') {
      if (method === 'GET' && !id) {
        const qtext = `%${(url.searchParams.get('q') ?? '').toLowerCase()}%`;
        const rows = raw.prepare('SELECT id, filename, uploader, at, counts FROM import_batches WHERE lower(filename) LIKE ? OR lower(uploader) LIKE ? OR id IN (SELECT import_batches.id FROM import_batches, json_each(item_ids) WHERE lower(value) LIKE ?) ORDER BY id DESC LIMIT 200').all(qtext, qtext, qtext) as Json[];
        return ok({ items: rows.map((r) => ({ ...r, counts: JSON.parse(String(r.counts)) })) });
      }
      if (method === 'GET' && id) {
        const r = raw.prepare('SELECT * FROM import_batches WHERE id = ?').get(Number(id)) as Json | undefined;
        if (!r) return bad(404, 'No such batch.');
        const outcomes = JSON.parse(String(r.rows)) as { id: string; outcome: string; version?: number; problems?: unknown[] }[];
        const items = outcomes.filter((o) => o.version).map((o) => {
          const row = content.questionRow(o.id);
          return { id: o.id, outcome: o.outcome, importedVersion: o.version, currentVersion: row?.draft_version, status: row ? statusOf(row) : 'deleted', editedSince: !!row && row.draft_version > (o.version ?? 0), skill: row?.skill, difficulty: row?.difficulty, domain: row?.domain, usedBy: usedBy(o.id) };
        });
        const missions = [...new Map(items.flatMap((i) => i.usedBy).map((m) => [m.id, m])).values()];
        return ok({ batch: { ...r, rows: undefined, item_ids: undefined, counts: JSON.parse(String(r.counts)) }, items, rejected: outcomes.filter((o) => o.outcome === 'rejected'), missions });
      }
    }

    // ---------------------------------------------------------------- missions
    if (area === 'missions') {
      if (method === 'GET' && !id) {
        const rows = raw.prepare('SELECT * FROM missions ORDER BY city, created_at').all() as Json[];
        const liveBank = content.live.bank;
        return ok({
          items: rows.map((r) => {
            const def = content.missionVersion(String(r.id), Number(r.draft_version))!;
            const eligible = !def.steps && def.pool ? content.eligibleCount(def, liveBank) : null;
            return { ...r, status: statusOf(r as never), kind: def.kind, landmark: def.landmark, steps: def.steps?.length ?? null, pool: def.pool ?? null, eligible, short: eligible !== null && eligible < (def.pool?.count ?? 5), prerequisites: def.prerequisites ?? [] };
          }),
          cities: CITIES.map((c) => ({ id: c.id, name: c.name, landmarks: c.landmarks.map((l) => ({ id: l.id, name: l.name })), band: CITY_BANDS.find((b) => b.city === c.id) })),
        });
      }
      if (method === 'POST' && !id) {
        const deny = need('content.edit'); if (deny) return deny;
        const def = b.mission as MissionDef;
        if (!def?.title || !def.city) return bad(400, 'Give the mission a title and a city.');
        const slug = `${def.city.slice(0, 2)}-${def.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 30)}`;
        let mid = slug; let n = 2;
        while (content.missionRow(mid)) mid = `${slug}-${n++}`;
        const r = content.saveMission({ ...def, id: mid }, { actor });
        content.audit(actor, 'mission.create', { type: 'mission', id: mid });
        return ok({ id: mid, version: r.version, rev: r.rev });
      }
      if (id) {
        const row = content.missionRow(id);
        if (!row) return bad(404, `No mission ${id}.`);
        if (method === 'GET' && !sub) {
          const draft = content.missionVersion(id, row.draft_version)!;
          const live = row.live_version ? content.missionVersion(id, row.live_version) : null;
          // Validate the draft against the live release with this draft in it.
          const others = content.live.missions.filter((m) => m.id !== id);
          const problems = content.validateMissions([...others, draft], content.live.bank).filter((p) => p.id === id);
          const eligible = !draft.steps && draft.pool ? content.eligibleCount(draft, content.live.bank) : null;
          const qids = draft.steps?.filter((s) => s.kind === 'question').map((s) => (s as { qid: string }).qid) ?? draft.pool?.questionIds ?? [];
          const questions = qids.map((q) => { const r = content.questionRow(q); return { id: q, status: r ? statusOf(r) : 'missing', stem: draftOf(q)?.stem.slice(0, 100) ?? '' }; });
          return ok({ row: { ...row, status: statusOf(row) }, draft, live, problems, eligible, questions });
        }
        if (method === 'PUT' && !sub) {
          const deny = need('content.edit'); if (deny) return deny;
          const def = { ...(b.mission as MissionDef), id };
          const r = content.saveMission(def, { actor, expectRev: Number(b.rev) });
          if (!r.unchanged) content.audit(actor, 'mission.edit', { type: 'mission', id }, { version: r.version });
          return ok({ version: r.version, rev: r.rev, unchanged: r.unchanged });
        }
        if (method === 'POST' && (sub === 'archive' || sub === 'restore')) {
          const deny = need(row.live_version ? 'content.publish' : 'content.edit'); if (deny) return deny;
          raw.prepare('UPDATE missions SET archived = ?, rev = rev + 1, updated_at = ?, updated_by = ? WHERE id = ?').run(sub === 'archive' ? 1 : 0, Date.now(), actor.name, id);
          content.audit(actor, `mission.${sub}`, { type: 'mission', id }, {}, str(b.reason, 300) || undefined);
          return ok({ ok: true });
        }
      }
    }

    // Preview data: full questions (drafts included) for the student renderer. Staff only.
    if (area === 'preview' && method === 'GET') {
      const want = (url.searchParams.get('ids') ?? '').split(',').filter(Boolean).slice(0, 500);
      const missionId = url.searchParams.get('mission');
      let def: MissionDef | undefined;
      if (missionId) { const r = content.missionRow(missionId); if (r) def = content.missionVersion(missionId, r.draft_version); }
      const qids = new Set(want);
      if (def?.steps) for (const s of def.steps) if (s.kind === 'question') qids.add(s.qid);
      const pool: Question[] = [];
      if (def && !def.steps) {
        const rows = raw.prepare('SELECT id, draft_version FROM questions WHERE archived = 0 AND pool = ?').all('practice') as { id: string; draft_version: number }[];
        for (const r of rows) { const q = content.questionVersion(r.id, r.draft_version); if (q && poolMatch(def, q)) pool.push(q); }
      }
      const questions = [...[...qids].map(draftOf).filter((q): q is Question => !!q), ...pool];
      const missions = missionDefs('draft');
      return ok({ questions, mission: def ?? null, missions });
    }

    // ---------------------------------------------------------------- releases
    if (area === 'releases') {
      if (method === 'GET' && !id) {
        const pendingQ = raw.prepare('SELECT id, draft_version, live_version, archived, section, domain, skill, updated_at, updated_by FROM questions WHERE (archived = 0 AND (live_version IS NULL OR live_version != draft_version)) OR (archived = 1 AND live_version IS NOT NULL) ORDER BY updated_at DESC LIMIT 2000').all() as Json[];
        const pendingM = raw.prepare('SELECT id, draft_version, live_version, archived, city, title, updated_at, updated_by FROM missions WHERE (archived = 0 AND (live_version IS NULL OR live_version != draft_version)) OR (archived = 1 AND live_version IS NOT NULL) ORDER BY updated_at DESC').all() as Json[];
        const pendingV = raw.prepare('SELECT id, draft_version, live_version, archived, term, city, updated_at, updated_by FROM vocab WHERE (archived = 0 AND (live_version IS NULL OR live_version != draft_version)) OR (archived = 1 AND live_version IS NOT NULL) ORDER BY updated_at DESC').all() as Json[];
        const history = raw.prepare('SELECT id, at, by, kind, note, changes, based_on FROM releases ORDER BY id DESC LIMIT 100').all() as Json[];
        return ok({
          active: content.activeId(),
          pending: { questions: pendingQ.map((r) => ({ ...r, status: statusOf(r as never) })), missions: pendingM.map((r) => ({ ...r, status: statusOf(r as never) })), vocab: pendingV.map((r) => ({ ...r, status: statusOf(r as never) })) },
          history: history.map((h) => ({ ...h, changes: JSON.parse(String(h.changes)) })),
        });
      }
      if (method === 'POST' && id === 'plan') {
        const deny = need('content.edit'); if (deny) return deny;
        return ok(content.planPublish({ questions: ids(b.questions), missions: ids(b.missions), vocab: ids(b.vocab) }));
      }
      if (method === 'POST' && id === 'publish') {
        const deny = need('content.publish'); if (deny) return deny;
        const r = content.publish({ questions: ids(b.questions), missions: ids(b.missions), vocab: ids(b.vocab) }, str(b.note, 300), actor);
        if (!r.ok) return bad(422, r.plan.empty ? 'Nothing to publish in this selection.' : 'This release can’t go live yet. Fix the problems listed.', { plan: r.plan });
        return ok({ release: r.release, changes: r.plan.changes });
      }
      if (method === 'POST' && id && sub === 'rollback') {
        const deny = need('release.rollback'); if (deny) return deny;
        const reason = str(b.reason, 300);
        if (!reason) return bad(400, 'Give a reason for the rollback.');
        return ok({ release: content.rollback(Number(id), actor, reason) });
      }
      if (method === 'GET' && id) {
        const r = raw.prepare('SELECT * FROM releases WHERE id = ?').get(Number(id)) as Json | undefined;
        if (!r) return bad(404, 'No such release.');
        const snap = JSON.parse(String(r.snapshot));
        return ok({ ...r, snapshot: undefined, changes: JSON.parse(String(r.changes)), questions: Object.keys(snap.q).length, missions: Object.keys(snap.m).length });
      }
    }

    // ---------------------------------------------------------------- trials
    if (area === 'trials' && method === 'GET') { const r = deps.rules.current(); return ok({ pools: (['math', 'rw'] as Section[]).map((s) => trialPool(s)), rules: { trialSize: r.trialSize, trialPerDomain: r.trialPerDomain, trialPass: r.trialPass, remediationRequired: r.remediationRequired, requiredDistinct: r.requiredDistinct } }); }

    // ---------------------------------------------------------------- players
    if (area === 'players') {
      const deny = need('players.view'); if (deny) return deny;
      if (method === 'GET' && !id) {
        const qtext = (url.searchParams.get('q') ?? '').trim().toLowerCase();
        const city = url.searchParams.get('city');
        const rows = playerStates().filter((p) => !qtext || String(p.username).toLowerCase().includes(qtext) || p.id.toLowerCase() === qtext || String(p.email ?? '').toLowerCase().includes(qtext) || String(p.display_name).toLowerCase().includes(qtext));
        const items = rows.map((p) => playerSummary(p as never, p.state ? JSON.parse(p.state) : null, p.updated_at)).filter((s) => !city || s.city === city)
          .sort((a, b) => (b.lastActivity ?? 0) - (a.lastActivity ?? 0)).slice(0, 200);
        return ok({ items, total: rows.length });
      }
      const u = id ? db.userById(id) : undefined;
      if (!u || u.role !== 'player') return bad(404, 'No such player.');
      if (method === 'GET' && !sub) {
        const s = deps.loadState(u.id);
        const summary = playerSummary(u, s, (raw.prepare('SELECT updated_at FROM progress WHERE user_id = ?').get(u.id) as { updated_at: number } | undefined)?.updated_at ?? null);
        const bySkill: Record<string, { section: Section; domain: string; attempts: number; correct: number; credited: number }> = {};
        for (const a of Object.values(s.attempts)) {
          const q = content.live.bank.get(a.qid);
          const k = q?.skill ?? 'unknown';
          bySkill[k] ??= { section: q?.section ?? 'math', domain: q?.domain ?? '', attempts: 0, correct: 0, credited: 0 };
          bySkill[k].attempts++;
          if (a.correct) bySkill[k].correct++;
        }
        for (const [qid] of Object.entries(s.credits)) { const q = content.live.bank.get(qid); if (q && bySkill[q.skill]) bySkill[q.skill].credited++; }
        const runs = Object.values(s.runs).sort((a, b) => b.startedAt - a.startedAt).slice(0, 30).map((r) => ({ id: r.id, missionId: r.missionId, title: r.title, startedAt: r.startedAt, completedAt: r.completedAt ?? null, abandonedAt: r.abandonedAt ?? null, step: r.stepIndex + 1, of: r.steps.length, release: r.release ?? null, practiceOnly: r.practiceOnly }));
        const trials = (['math', 'rw'] as Section[]).map((sec) => ({ section: sec, gate: trialGate(s, sec), state: s.trials[sec], runs: Object.values(s.trialRuns).filter((t) => t.section === sec).map((t) => ({ id: t.id, startedAt: t.startedAt, finishedAt: t.finishedAt ?? null, score: t.score ?? null, passed: t.passed ?? null })) }));
        const events = raw.prepare('SELECT at, kind, city, mission_id, device, lang, step FROM events WHERE user_id = ? ORDER BY id DESC LIMIT 50').all(u.id);
        const audit = raw.prepare("SELECT at, actor_name, action, reason, details FROM audit WHERE target_type = 'user' AND target_id = ? ORDER BY id DESC LIMIT 50").all(u.id);
        return ok({ summary, skills: bySkill, runs, trials, events, audit, completedMissions: s.completedMissions, unlocks: s.unlocks, activeDays: s.activeDays.slice(-90), timeZone: s.timeZone });
      }
      if (method === 'GET' && sub === 'why') {
        return ok(whyLocked(deps.loadState(u.id), url.searchParams.get('kind') ?? '', url.searchParams.get('id') ?? ''));
      }
      if (method === 'POST') {
        const reason = str(b.reason, 500);
        const managed = need('players.manage'); if (managed) return managed;
        if (sub === 'status') {
          const status = b.status === 'suspended' ? 'suspended' : 'active';
          if (!reason) return bad(400, 'Give a reason.');
          db.setStatus(u.id, status);
          if (status === 'suspended') db.dropSessions(u.id);
          content.audit(actor, `player.${status === 'suspended' ? 'suspend' : 'reactivate'}`, { type: 'user', id: u.id }, { before: u.status, after: status }, reason);
          return ok({ status });
        }
        if (sub === 'test-account') {
          db.setTest(u.id, !!b.isTest);
          content.audit(actor, 'player.test-flag', { type: 'user', id: u.id }, { before: !!u.is_test, after: !!b.isTest }, reason || undefined);
          return ok({ isTest: !!b.isTest });
        }
        if (sub === 'temp-password') {
          if (!reason) return bad(400, 'Say why (for example "student lost their password, confirmed in class").');
          const pass = temporaryPassword();
          await setPassword(db, u.id, pass, { temporary: true, now: Date.now() });
          // The password itself is never logged.
          content.audit(actor, 'player.temp-password', { type: 'user', id: u.id }, { expiresInHours: 24 }, reason);
          return ok({ temporaryPassword: pass, expiresInHours: 24 });
        }
        if (sub === 'restart-mission') {
          if (!reason) return bad(400, 'Give a reason.');
          const runId = str(b.runId, 80);
          const out = await deps.serial(u.id, () => {
            const s = deps.loadState(u.id);
            const run = s.runs[runId];
            if (!run || run.completedAt) return bad(400, 'That mission run is not in progress.');
            const before = { activeRunId: s.activeRunId, step: run.stepIndex + 1, xp: s.xp, credits: Object.keys(s.credits).length, activeDays: s.activeDays.length };
            run.abandonedAt = Date.now();
            run.stepState = { ...run.stepState, restartedBy: actor.name };
            if (s.activeRunId === runId) s.activeRunId = null;
            deps.saveState(u.id, s);
            const after = { activeRunId: s.activeRunId, step: null, xp: s.xp, credits: Object.keys(s.credits).length, activeDays: s.activeDays.length };
            content.audit(actor, 'player.restart-mission', { type: 'user', id: u.id }, { runId, mission: run.missionId, before, after }, reason);
            return ok({ before, after });
          });
          return out;
        }
        if (sub === 'correct') {
          if (!reason) return bad(400, 'Corrections need a reason.');
          const kind = str(b.kind, 40);
          const qid = str(b.qid, 120);
          const out = await deps.serial(u.id, () => {
            const s = deps.loadState(u.id);
            const before = { credits: Object.keys(s.credits).length, credited: !!s.credits[qid], activeDays: s.activeDays.length };
            if (kind === 'grant-credit') {
              const q = content.live.bank.get(qid);
              if (!q || q.pool !== 'practice') return bad(400, 'Unknown practice question.');
              if (s.credits[qid]) return bad(400, 'This player already has credit for that question.');
              s.credits[qid] = { section: q.section, difficulty: q.difficulty, at: Date.now(), via: 'review' };
              s.questions[qid] = { ...(s.questions[qid] ?? { qid, firstSeenAt: Date.now(), attempts: [] }), status: 'credited' } as never;
            } else if (kind === 'remove-credit') {
              if (!can(role, 'players.sensitive')) return bad(403, 'Removing credit needs the Owner.');
              if (!s.credits[qid]) return bad(400, 'No credit to remove.');
              delete s.credits[qid];
            } else if (kind === 'add-day') {
              const day = str(b.day, 10);
              if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return bad(400, 'Give the date as YYYY-MM-DD.');
              if (!s.activeDays.includes(day)) s.activeDays = [...s.activeDays, day].sort();
            } else return bad(400, 'Unknown correction.');
            deps.saveState(u.id, s);
            const after = { credits: Object.keys(s.credits).length, credited: !!s.credits[qid], activeDays: s.activeDays.length };
            content.audit(actor, `player.correct.${kind}`, { type: 'user', id: u.id }, { qid: qid || undefined, day: b.day, before, after }, reason);
            return ok({ before, after });
          });
          return out;
        }
        if (sub === 'reset') {
          const deny = need('players.sensitive'); if (deny) return deny;
          if (str(b.confirmUsername, 40).toLowerCase() !== u.username.toLowerCase()) return bad(400, `Type the player's username (${u.username}) to confirm.`);
          if (!reason) return bad(400, 'Give a reason.');
          const old = deps.loadState(u.id);
          const { createInitialState } = await import('../src/engine/game');
          const fresh = createInitialState(u.id, Date.now(), old.timeZone);
          fresh.language = old.language;
          fresh.settings = old.settings;
          await deps.serial(u.id, () => deps.saveState(u.id, fresh));
          content.audit(actor, 'player.reset', { type: 'user', id: u.id }, { before: { xp: old.xp, credits: Object.keys(old.credits).length, activeDays: old.activeDays.length }, after: { xp: 0, credits: 0, activeDays: 0 } }, reason);
          return ok({ ok: true });
        }
      }
    }

    // ---------------------------------------------------------------- staff
    if (area === 'staff') {
      if (method === 'GET') return ok({ items: db.staff().map((u) => ({ id: u.id, username: u.username, displayName: u.display_name, role: u.role, status: u.status, lastLogin: u.last_login })) });
      if (method === 'POST' && id === 'role') {
        const deny = need('staff.manage'); if (deny) return deny;
        const target = db.userByName(str(b.username, 40));
        const next = str(b.role, 10) as Role;
        if (!target) return bad(404, 'No account with that username. They need to sign up in the game first.');
        if (!['player', 'editor', 'admin', 'owner'].includes(next)) return bad(400, 'Unknown role.');
        if (target.role === 'owner' && next !== 'owner' && db.countRole('owner') <= 1) return bad(409, 'This is the last Owner. Make someone else Owner first.');
        db.setRole(target.id, next);
        content.audit(actor, 'staff.role', { type: 'user', id: target.id }, { username: target.username, before: target.role, after: next }, str(b.reason, 300) || undefined);
        return ok({ ok: true });
      }
    }

    // ---------------------------------------------------------------- game rules
    if (area === 'rules') {
      const R = deps.rules;
      if (method === 'GET') return ok({ current: R.current(), defaults: R.defaults, versions: R.list(), appliedId: R.appliedId() });
      const deny = need('rules.edit'); if (deny) return deny;
      const candidate = b.rules as GameRules;
      const states = playerStates().filter((p) => p.state && !p.is_test).map((p) => JSON.parse(p.state!) as PlayerState);
      if (method === 'POST' && id === 'simulate') {
        const r = R.simulate(candidate, states);
        return r.ok ? ok(r) : bad(400, 'These rules are inconsistent.', { problems: r.problems });
      }
      if (method === 'POST' && !id) {
        const note = str(b.note, 500);
        if (!note) return bad(400, 'Explain the change (it goes into the version history).');
        const effectiveAt = Number(b.effectiveAt) || Date.now();
        const before = R.current();
        const sim = R.simulate(candidate, states);
        if (!sim.ok) return bad(400, 'These rules are inconsistent.', { problems: sim.problems });
        const r = R.save(candidate, effectiveAt, note, actor.name);
        if (!r.ok) return bad(400, 'These rules are inconsistent.', { problems: r.problems });
        content.audit(actor, 'rules.change', { type: 'rules', id: String(r.id) }, { effectiveAt, before, after: candidate, playersAffected: sim.players }, note);
        return ok({ id: r.id, effectiveAt, players: sim.players });
      }
    }

    // ---------------------------------------------------------------- audit
    if (area === 'audit' && method === 'GET') {
      const deny = need('audit.view'); if (deny) return deny;
      const p = url.searchParams;
      const qtext = `%${(p.get('q') ?? '').toLowerCase()}%`;
      const action = p.get('action');
      const rows = raw.prepare(`SELECT * FROM audit WHERE (lower(action) LIKE ? OR lower(coalesce(target_id,'')) LIKE ? OR lower(coalesce(actor_name,'')) LIKE ? OR lower(coalesce(reason,'')) LIKE ?) ${action ? 'AND action LIKE ?' : ''} ORDER BY id DESC LIMIT 300`)
        .all(...[qtext, qtext, qtext, qtext, ...(action ? [`${action}%`] : [])]) as Json[];
      return ok({ items: rows.map((r) => ({ ...r, details: JSON.parse(String(r.details || '{}')) })) });
    }

    // ---------------------------------------------------------------- multiplayer
    const mpx = deps.mp?.();
    if (area === 'mp' && mpx) {
      const M = mpx.admin;
      const deny = need('players.view'); if (deny) return deny;
      if (method === 'GET' && !id) return ok({ config: M.config(), groups: M.groups(), reports: M.reports('open'), economy: M.economy(), canFeatures: role === 'owner' });
      if (method === 'POST' && (id === 'config' || id === 'preview')) {
        const deny2 = need('players.manage'); if (deny2) return deny2;
        const next = b.config as MpConfig;
        const cur = M.config();
        if (!next || typeof next !== 'object' || !next.features || !next.coins || !Array.isArray(next.shop) || !Array.isArray(next.cars)) return bad(400, 'Send the whole settings object.');
        // Feature switches and chat retention are the Owner's (a staff preview may try any combination).
        if (id === 'config' && role !== 'owner' && (JSON.stringify(next.features) !== JSON.stringify(cur.features) || next.chatRetentionDays !== cur.chatRetentionDays)) return bad(403, 'Only the Owner can switch features on or off or change chat retention.');
        const num = (v: unknown, lo: number, hi: number) => Number.isFinite(Number(v)) && Number(v) >= lo && Number(v) <= hi;
        const problems: string[] = [];
        if (!num(next.groupSize, 2, 6)) problems.push('Group size must be 2–6.');
        if (!num(next.inviteHours, 1, 24 * 14)) problems.push('Invite expiry must be 1 hour to 14 days.');
        if (!num(next.chatRetentionDays, 1, 365)) problems.push('Chat retention must be 1–365 days.');
        if (!num(next.chatPerMinute, 2, 60)) problems.push('Chat rate limit must be 2–60 messages a minute.');
        if (!num(next.hostTimeoutSec, 15, 600)) problems.push('Waiting time before the host can continue must be 15–600 seconds.');
        if (!num(next.rentalMinutes, 2, 60)) problems.push('Rental time must be 2–60 minutes.');
        for (const k of ['easy', 'medium', 'hard', 'missionBonus', 'coopBonus', 'comeback'] as const) if (!num(next.coins[k], 0, 500)) problems.push(`Coin reward “${k}” must be 0–500.`);
        for (const it of [...next.shop, ...next.cars]) if (!it.id || !it.name || !num(it.price, 0, 10_000)) problems.push(`Check the name and price of “${it.name || it.id}”.`);
        for (const c of next.cars) if (!num(c.seats, 1, 6)) problems.push(`${c.name}: seats must be 1–6.`);
        if (!num(next.arena?.roundSeconds, 30, 900) || !num(next.arena?.respawnSeconds, 1, 20)) problems.push('Arena round must be 30–900 s and respawn 1–20 s.');
        if (!num(next.arena?.scoreLimit, 3, 50)) problems.push('Arena score limit must be 3–50 tags.');
        if (!next.drive || !['gentle', 'standard', 'sporty'].includes(next.drive.handling)) problems.push('Choose a handling preset: gentle, standard or sporty.');
        if (!num(next.drive?.intensity, 0.5, 1.5)) problems.push('Collision intensity must be 0.5–1.5.');
        if (!num(next.drive?.courseCarMinutes, 5, 60)) problems.push('Course-car time must be 5–60 minutes.');
        if (!['auto', 'low', 'high'].includes(next.drive?.graphicsDefault)) problems.push('Graphics default must be auto, low or high.');
        if (problems.length) return bad(400, problems[0], { problems });
        const clean = { ...next, arena: { ...next.arena, scoreLimit: Number(next.arena.scoreLimit), roundSeconds: Number(next.arena.roundSeconds), respawnSeconds: Number(next.arena.respawnSeconds) }, drive: { ...next.drive, intensity: Number(next.drive.intensity), courseCarMinutes: Number(next.drive.courseCarMinutes) } };
        if (id === 'preview') {
          // Only this staff member's preview uses these settings; students and coins are untouched.
          M.setPreview(actor.id, clean);
          return ok({ ok: true, url: '/?preview=1' });
        }
        M.saveConfig({ ...clean, groupSize: Number(next.groupSize), inviteHours: Number(next.inviteHours), chatRetentionDays: Number(next.chatRetentionDays), chatPerMinute: Number(next.chatPerMinute), hostTimeoutSec: Number(next.hostTimeoutSec), rentalMinutes: Number(next.rentalMinutes) }, actor);
        return ok({ ok: true, config: M.config() });
      }
      if (id === 'reports' && method === 'GET') return ok({ items: M.reports(url.searchParams.get('status') ?? 'open') });
      if (id === 'reports' && method === 'POST' && sub) {
        const deny2 = need('players.manage'); if (deny2) return deny2;
        const action = String(b.action ?? '');
        if (!['dismiss', 'hide-message', 'remove-member'].includes(action)) return bad(400, 'Choose an action.');
        const r = M.handleReport(Number(sub), action, str(b.note, 500), actor);
        return { status: r.status, body: r.body };
      }
      if (id === 'coins' && method === 'GET') { const uid = url.searchParams.get('userId') ?? ''; return ok(M.coins(uid)); }
      if (id === 'coins' && method === 'POST') {
        const deny2 = need('players.manage'); if (deny2) return deny2;
        const r = M.correct(str(b.userId, 80), Number(b.delta), str(b.reason, 300), actor);
        return { status: r.status, body: r.body };
      }
    }

    const extra = await more.handle(method, path, url, b, actor, (p) => can(role, p as Perm));
    if (extra) return extra;
    return bad(404, 'Not found');
  }

  /** First-attempt answer distribution for a question across real players. */
  function attemptStats(qid: string) {
    const dist: Record<string, number> = {};
    let first = 0, retries = 0, correctFirst = 0;
    for (const p of playerStates()) {
      if (p.is_test || !p.state) continue;
      const s = JSON.parse(p.state) as PlayerState;
      const list = Object.values(s.attempts).filter((a) => a.qid === qid).sort((a, b) => a.at - b.at);
      list.forEach((a, i) => {
        if (i === 0) { first++; dist[a.response] = (dist[a.response] ?? 0) + 1; if (a.correct) correctFirst++; } else retries++;
      });
    }
    return { firstAttempts: first, retries, correctFirst, distribution: dist };
  }

  return { handle, can, permsOf };
}

/** A one-time code that lets the first Owner set up the panel; shown only in the server log. */
export function makeSetupCode() { return randomBytes(9).toString('base64url'); }
export { newId };
