// Ilm 1600 content service: questions, missions and releases in the game database.
//
// Every edit to a question or mission writes a new immutable *version*. A *release*
// is a snapshot that names which version of each item is live. Publishing creates a
// new release in one transaction; rollback re-activates an older snapshot as a new
// release. Students' credit is keyed by the stable question id, so a new version,
// a translation fix or moving a question to another mission never creates a second
// "distinct correct" answer. A mission run records the release it started with and
// is graded against that release until it ends.
import { createHash } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import { buildBank } from '../src/content/bank';
import { CITIES, MISSIONS } from '../src/content/cities';
import type { GameContext, QuestionBank } from '../src/engine/game';
import { validateImport } from '../src/engine/importer';
import { poolMatch } from '../src/engine/missions';
import { toPublic, type MissionDef, type PlayerState, type Question, type StepDef } from '../src/engine/types';

export type Snapshot = { q: Record<string, number>; m: Record<string, number> };
export interface LiveRelease { id: number; bank: QuestionBank & { all: Question[] }; missions: MissionDef[]; publicJson: string }
export interface Actor { id: string; name: string; role: string }

const sha = (s: string) => createHash('sha256').update(s).digest('hex').slice(0, 24);
const now = () => Date.now();
export const LANDMARKS = new Map(CITIES.flatMap((c) => c.landmarks.map((l) => [`${c.id}/${l.id}`, l] as const)));

const langs = (q: Question) => ['en', q.explanation.uz ? 'uz' : '', q.explanation.ru ? 'ru' : ''].filter(Boolean).join(',');
const searchText = (q: Question) => `${q.id} ${q.skill} ${q.stem} ${q.passage ?? ''} ${(q.choices ?? []).map((c) => c.text).join(' ')}`.toLowerCase().slice(0, 4000);

export function ensureContentSchema(db: DatabaseSync) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS questions (
      id TEXT PRIMARY KEY, draft_version INTEGER NOT NULL, live_version INTEGER, archived INTEGER NOT NULL DEFAULT 0,
      section TEXT NOT NULL, domain TEXT NOT NULL, skill TEXT NOT NULL, difficulty TEXT NOT NULL, type TEXT NOT NULL, pool TEXT NOT NULL,
      langs TEXT NOT NULL DEFAULT 'en', batch_id INTEGER, search TEXT NOT NULL DEFAULT '', tags TEXT NOT NULL DEFAULT '',
      rev INTEGER NOT NULL DEFAULT 1, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL, updated_by TEXT
    );
    CREATE INDEX IF NOT EXISTS questions_filter ON questions(section, domain, difficulty, pool);
    CREATE INDEX IF NOT EXISTS questions_batch ON questions(batch_id);
    CREATE TABLE IF NOT EXISTS question_versions (
      question_id TEXT NOT NULL, version INTEGER NOT NULL, content TEXT NOT NULL, hash TEXT NOT NULL,
      kind TEXT NOT NULL, reason TEXT, at INTEGER NOT NULL, by TEXT, PRIMARY KEY (question_id, version)
    );
    CREATE TABLE IF NOT EXISTS import_batches (
      id INTEGER PRIMARY KEY AUTOINCREMENT, filename TEXT NOT NULL, file_hash TEXT NOT NULL, uploader TEXT NOT NULL,
      at INTEGER NOT NULL, counts TEXT NOT NULL, rows TEXT NOT NULL, item_ids TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS missions (
      id TEXT PRIMARY KEY, draft_version INTEGER NOT NULL, live_version INTEGER, archived INTEGER NOT NULL DEFAULT 0,
      city TEXT NOT NULL, title TEXT NOT NULL, rev INTEGER NOT NULL DEFAULT 1, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL, updated_by TEXT
    );
    CREATE TABLE IF NOT EXISTS mission_versions (
      mission_id TEXT NOT NULL, version INTEGER NOT NULL, def TEXT NOT NULL, at INTEGER NOT NULL, by TEXT, PRIMARY KEY (mission_id, version)
    );
    CREATE TABLE IF NOT EXISTS releases (
      id INTEGER PRIMARY KEY AUTOINCREMENT, at INTEGER NOT NULL, by TEXT, kind TEXT NOT NULL, note TEXT NOT NULL DEFAULT '',
      snapshot TEXT NOT NULL, changes TEXT NOT NULL DEFAULT '{}', based_on INTEGER
    );
    CREATE TABLE IF NOT EXISTS audit (
      id INTEGER PRIMARY KEY AUTOINCREMENT, at INTEGER NOT NULL, actor_id TEXT, actor_name TEXT, actor_role TEXT,
      action TEXT NOT NULL, target_type TEXT, target_id TEXT, reason TEXT, details TEXT NOT NULL DEFAULT '{}'
    );
    CREATE INDEX IF NOT EXISTS audit_at ON audit(at);
    CREATE TABLE IF NOT EXISTS events (
      id INTEGER PRIMARY KEY AUTOINCREMENT, at INTEGER NOT NULL, user_id TEXT NOT NULL, kind TEXT NOT NULL, city TEXT, mission_id TEXT,
      release INTEGER, device TEXT, lang TEXT, step TEXT, meta TEXT NOT NULL DEFAULT '{}'
    );
    CREATE INDEX IF NOT EXISTS events_kind ON events(kind, at);
    CREATE INDEX IF NOT EXISTS events_mission ON events(mission_id, kind);
    CREATE TABLE IF NOT EXISTS reports (
      id INTEGER PRIMARY KEY AUTOINCREMENT, at INTEGER NOT NULL, user_id TEXT NOT NULL, kind TEXT NOT NULL, message TEXT NOT NULL DEFAULT '',
      question_id TEXT, question_version INTEGER, mission_id TEXT, run_id TEXT, step_id TEXT, step_index INTEGER,
      city TEXT, lang TEXT, device TEXT, release INTEGER, group_key TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'open', assignee TEXT, notes TEXT NOT NULL DEFAULT '[]', fix_release INTEGER, resolution TEXT
    );
    CREATE INDEX IF NOT EXISTS reports_group ON reports(group_key, status);
  `);
}

export function createContent(db: DatabaseSync) {
  ensureContentSchema(db);
  const meta = {
    get: (k: string) => (db.prepare('SELECT value FROM meta WHERE key = ?').get(k) as { value: string } | undefined)?.value,
    set: (k: string, v: string) => db.prepare('INSERT INTO meta(key, value) VALUES(?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').run(k, v),
  };
  const tx = <T>(fn: () => T): T => {
    db.exec('BEGIN IMMEDIATE');
    try { const r = fn(); db.exec('COMMIT'); return r; } catch (e) { db.exec('ROLLBACK'); throw e; }
  };

  function audit(actor: Actor | null, action: string, target: { type?: string; id?: string } = {}, details: Record<string, unknown> = {}, reason?: string) {
    db.prepare('INSERT INTO audit(at, actor_id, actor_name, actor_role, action, target_type, target_id, reason, details) VALUES(?,?,?,?,?,?,?,?,?)')
      .run(now(), actor?.id ?? null, actor?.name ?? 'system', actor?.role ?? 'system', action, target.type ?? null, target.id ?? null, reason ?? null, JSON.stringify(details));
  }

  // ---------------------------------------------------------------- questions
  function questionVersion(id: string, version: number): Question | undefined {
    const r = db.prepare('SELECT content FROM question_versions WHERE question_id = ? AND version = ?').get(id, version) as { content: string } | undefined;
    return r ? (JSON.parse(r.content) as Question) : undefined;
  }
  function questionRow(id: string) {
    return db.prepare('SELECT * FROM questions WHERE id = ?').get(id) as QuestionRow | undefined;
  }
  /** Writes a new version of a question (or the first one). Returns the version number. */
  function saveQuestion(q: Question, opts: { actor: Actor | null; kind: string; reason?: string; batchId?: number | null; expectRev?: number }): { version: number; rev: number; unchanged: boolean } {
    const content = JSON.stringify(q);
    const hash = sha(content);
    const row = questionRow(q.id);
    if (row && opts.expectRev !== undefined && row.rev !== opts.expectRev) throw Object.assign(new Error(`Someone else saved ${q.id} after you opened it. Reload to see their changes before saving.`), { status: 409, code: 'conflict' });
    const cur = row ? (db.prepare('SELECT hash FROM question_versions WHERE question_id = ? AND version = ?').get(q.id, row.draft_version) as { hash: string }) : undefined;
    if (row && cur?.hash === hash) return { version: row.draft_version, rev: row.rev, unchanged: true };
    const version = row ? row.draft_version + 1 : 1;
    const t = now();
    db.prepare('INSERT INTO question_versions(question_id, version, content, hash, kind, reason, at, by) VALUES(?,?,?,?,?,?,?,?)')
      .run(q.id, version, content, hash, opts.kind, opts.reason ?? null, t, opts.actor?.name ?? null);
    if (row) {
      db.prepare(`UPDATE questions SET draft_version = ?, section = ?, domain = ?, skill = ?, difficulty = ?, type = ?, pool = ?, langs = ?, search = ?,
        rev = rev + 1, updated_at = ?, updated_by = ?${opts.batchId !== undefined ? ', batch_id = ?' : ''} WHERE id = ?`)
        .run(...([version, q.section, q.domain, q.skill, q.difficulty, q.type, q.pool, langs(q), searchText(q), t, opts.actor?.name ?? null, ...(opts.batchId !== undefined ? [opts.batchId] : []), q.id] as (string | number | null)[]));
    } else {
      db.prepare(`INSERT INTO questions(id, draft_version, live_version, section, domain, skill, difficulty, type, pool, langs, batch_id, search, created_at, updated_at, updated_by)
        VALUES(?,?,NULL,?,?,?,?,?,?,?,?,?,?,?,?)`)
        .run(q.id, version, q.section, q.domain, q.skill, q.difficulty, q.type, q.pool, langs(q), opts.batchId ?? null, searchText(q), t, t, opts.actor?.name ?? null);
    }
    return { version, rev: (row?.rev ?? 0) + 1, unchanged: false };
  }

  // ---------------------------------------------------------------- missions
  function missionVersion(id: string, version: number): MissionDef | undefined {
    const r = db.prepare('SELECT def FROM mission_versions WHERE mission_id = ? AND version = ?').get(id, version) as { def: string } | undefined;
    return r ? (JSON.parse(r.def) as MissionDef) : undefined;
  }
  function missionRow(id: string) {
    return db.prepare('SELECT * FROM missions WHERE id = ?').get(id) as MissionRow | undefined;
  }
  function saveMission(m: MissionDef, opts: { actor: Actor | null; expectRev?: number }): { version: number; rev: number; unchanged: boolean } {
    const row = missionRow(m.id);
    if (row && opts.expectRev !== undefined && row.rev !== opts.expectRev) throw Object.assign(new Error(`Someone else saved mission ${m.id} after you opened it. Reload before saving.`), { status: 409, code: 'conflict' });
    const def = JSON.stringify(m);
    if (row && (db.prepare('SELECT def FROM mission_versions WHERE mission_id = ? AND version = ?').get(m.id, row.draft_version) as { def: string }).def === def)
      return { version: row.draft_version, rev: row.rev, unchanged: true };
    const version = row ? row.draft_version + 1 : 1;
    const t = now();
    db.prepare('INSERT INTO mission_versions(mission_id, version, def, at, by) VALUES(?,?,?,?,?)').run(m.id, version, def, t, opts.actor?.name ?? null);
    if (row) db.prepare('UPDATE missions SET draft_version = ?, city = ?, title = ?, rev = rev + 1, updated_at = ?, updated_by = ? WHERE id = ?').run(version, m.city, m.title, t, opts.actor?.name ?? null, m.id);
    else db.prepare('INSERT INTO missions(id, draft_version, live_version, city, title, created_at, updated_at, updated_by) VALUES(?,?,NULL,?,?,?,?,?)').run(m.id, version, m.city, m.title, t, t, opts.actor?.name ?? null);
    return { version, rev: (row?.rev ?? 0) + 1, unchanged: false };
  }

  // ---------------------------------------------------------------- releases
  const snapshotOf = (id: number) => JSON.parse((db.prepare('SELECT snapshot FROM releases WHERE id = ?').get(id) as { snapshot: string }).snapshot) as Snapshot;
  const activeId = () => Number(meta.get('active_release') ?? 0);
  const cache = new Map<number, LiveRelease>();

  function buildRelease(id: number): LiveRelease {
    const hit = cache.get(id);
    if (hit) return hit;
    const snap = snapshotOf(id);
    const all: Question[] = [];
    for (const [qid, v] of Object.entries(snap.q)) { const q = questionVersion(qid, v); if (q) all.push(q); }
    const byId = new Map(all.map((q) => [q.id, q]));
    // Keep the original mission order (static order first, then by creation).
    const order = new Map(MISSIONS.map((m, i) => [m.id, i]));
    const missions = Object.entries(snap.m).map(([mid, v]) => missionVersion(mid, v)).filter((m): m is MissionDef => !!m)
      .sort((a, b) => (order.get(a.id) ?? 1e6) - (order.get(b.id) ?? 1e6));
    const rel: LiveRelease = {
      id, missions,
      bank: { all, get: (qid) => byId.get(qid), list: () => all },
      publicJson: JSON.stringify({ release: id, questions: all.map(toPublic), missions }),
    };
    cache.set(id, rel);
    if (cache.size > 4) for (const k of cache.keys()) { if (k !== activeId() && k !== id) { cache.delete(k); break; } }
    return rel;
  }

  function writeRelease(snap: Snapshot, kind: string, note: string, actor: Actor | null, changes: Record<string, unknown>, basedOn: number | null): number {
    const r = db.prepare('INSERT INTO releases(at, by, kind, note, snapshot, changes, based_on) VALUES(?,?,?,?,?,?,?)')
      .run(now(), actor?.name ?? 'system', kind, note, JSON.stringify(snap), JSON.stringify(changes), basedOn);
    const id = Number(r.lastInsertRowid);
    // live_version mirrors the active snapshot, for fast "what's pending" queries.
    db.exec('UPDATE questions SET live_version = NULL; UPDATE missions SET live_version = NULL;');
    const uq = db.prepare('UPDATE questions SET live_version = ? WHERE id = ?');
    for (const [qid, v] of Object.entries(snap.q)) uq.run(v, qid);
    const um = db.prepare('UPDATE missions SET live_version = ? WHERE id = ?');
    for (const [mid, v] of Object.entries(snap.m)) um.run(v, mid);
    meta.set('active_release', String(id));
    return id;
  }

  /** First start: every built-in and imported question and mission becomes release 1. */
  function migrateStatic() {
    if (activeId()) return false;
    tx(() => {
      const snap: Snapshot = { q: {}, m: {} };
      for (const q of buildBank().all) snap.q[q.id] = saveQuestion(q, { actor: null, kind: 'migrated', reason: 'Built-in content at first start' }).version;
      for (const m of MISSIONS) snap.m[m.id] = saveMission(m, { actor: null }).version;
      writeRelease(snap, 'migration', 'Built-in questions and missions (moved into the database)', null, { questions: Object.keys(snap.q).length, missions: Object.keys(snap.m).length }, null);
      audit(null, 'release.migrated', { type: 'release', id: '1' }, { questions: Object.keys(snap.q).length, missions: Object.keys(snap.m).length });
    });
    return true;
  }

  // ---------------------------------------------------------------- validation
  type Problem = { kind: 'question' | 'mission'; id: string; level: 'error' | 'warning'; message: string };

  function validateQuestion(q: Question): Problem[] {
    const { report } = validateImport([q]);
    return report.issues.filter((i) => i.level === 'error' || i.code === 'figure-alt').map((i) => ({ kind: 'question', id: q.id, level: i.level, message: i.message }));
  }

  /** Prerequisite cycles, missing landmarks, missing or reserved questions, pool shortages. */
  function validateMissions(missions: MissionDef[], bank: QuestionBank): Problem[] {
    const out: Problem[] = [];
    const ids = new Set(missions.map((m) => m.id));
    for (const m of missions) {
      const err = (message: string) => out.push({ kind: 'mission', id: m.id, level: 'error', message });
      const city = CITIES.find((c) => c.id === m.city);
      if (!city) err(`Unknown city "${m.city}".`);
      else if (!city.landmarks.some((l) => l.id === m.landmark)) err(`Landmark "${m.landmark}" is not in ${city.name}.`);
      for (const p of m.prerequisites ?? []) if (!ids.has(p)) err(`Prerequisite "${p}" is not a published mission.`);
      for (const s of m.steps ?? []) {
        if (s.kind !== 'question') continue;
        const q = bank.get(s.qid);
        if (!q) err(`Step ${s.id} uses question ${s.qid}, which is not published.`);
        else if (q.pool === 'trial') err(`Step ${s.id} uses ${s.qid}, a reserved final-trial question.`);
      }
      if (!m.steps && m.pool) {
        const n = eligibleCount(m, bank);
        const need = m.pool.count ?? 5;
        if (n < need) err(`Needs ${need} questions but only ${n} published questions match its pool.`);
      }
    }
    // Circular prerequisites
    const byId = new Map(missions.map((m) => [m.id, m]));
    const state = new Map<string, number>();
    const visit = (id: string, path: string[]): void => {
      if (state.get(id) === 2) return;
      if (state.get(id) === 1) { out.push({ kind: 'mission', id, level: 'error', message: `Circular prerequisites: ${[...path, id].join(' → ')}.` }); return; }
      state.set(id, 1);
      for (const p of byId.get(id)?.prerequisites ?? []) if (byId.has(p)) visit(p, [...path, id]);
      state.set(id, 2);
    };
    for (const m of missions) visit(m.id, []);
    return out;
  }

  function eligibleCount(m: MissionDef, bank: QuestionBank) {
    return bank.list().filter((q) => poolMatch(m, q)).length;
  }

  /** What a publish would change, and whether it can go live. */
  function planPublish(sel: { questions?: string[]; missions?: string[] }) {
    const base = activeId() ? snapshotOf(activeId()) : { q: {}, m: {} };
    const next: Snapshot = { q: { ...base.q }, m: { ...base.m } };
    const changes = { questionsAdded: [] as string[], questionsUpdated: [] as string[], questionsWithdrawn: [] as string[], missionsAdded: [] as string[], missionsUpdated: [] as string[], missionsWithdrawn: [] as string[] };
    for (const id of sel.questions ?? []) {
      const row = questionRow(id);
      if (!row) continue;
      if (row.archived) { if (next.q[id] !== undefined) { delete next.q[id]; changes.questionsWithdrawn.push(id); } continue; }
      if (next.q[id] === row.draft_version) continue;
      (next.q[id] === undefined ? changes.questionsAdded : changes.questionsUpdated).push(id);
      next.q[id] = row.draft_version;
    }
    for (const id of sel.missions ?? []) {
      const row = missionRow(id);
      if (!row) continue;
      if (row.archived) { if (next.m[id] !== undefined) { delete next.m[id]; changes.missionsWithdrawn.push(id); } continue; }
      if (next.m[id] === row.draft_version) continue;
      (next.m[id] === undefined ? changes.missionsAdded : changes.missionsUpdated).push(id);
      next.m[id] = row.draft_version;
    }
    // Validate the whole resulting release, not just the changed items.
    const qs = Object.entries(next.q).map(([qid, v]) => questionVersion(qid, v)).filter((q): q is Question => !!q);
    const byId = new Map(qs.map((q) => [q.id, q]));
    const bank: QuestionBank = { get: (qid) => byId.get(qid), list: () => qs };
    const missions = Object.entries(next.m).map(([mid, v]) => missionVersion(mid, v)).filter((m): m is MissionDef => !!m);
    const problems: Problem[] = [];
    for (const id of [...changes.questionsAdded, ...changes.questionsUpdated]) { const q = byId.get(id); if (q) problems.push(...validateQuestion(q)); }
    problems.push(...validateMissions(missions, bank));
    // A withdrawn question still used by a live mission blocks the release.
    for (const id of changes.questionsWithdrawn) for (const m of missions) if (m.steps?.some((s) => s.kind === 'question' && s.qid === id)) problems.push({ kind: 'question', id, level: 'error', message: `Mission "${m.title}" still uses it; take it out of that mission first.` });
    const empty = !Object.values(changes).some((l) => l.length);
    return { next, changes, problems, ok: !empty && !problems.some((p) => p.level === 'error'), empty };
  }

  function publish(sel: { questions?: string[]; missions?: string[] }, note: string, actor: Actor) {
    const plan = planPublish(sel);
    if (!plan.ok) return { ok: false as const, plan };
    // One transaction: if anything fails, the last working release stays active.
    const id = tx(() => {
      const rid = writeRelease(plan.next, 'publish', note || 'Published changes', actor, plan.changes, activeId() || null);
      audit(actor, 'release.publish', { type: 'release', id: String(rid) }, plan.changes, note);
      return rid;
    });
    activate();
    return { ok: true as const, release: id, plan };
  }

  function rollback(to: number, actor: Actor, reason: string) {
    const r = db.prepare('SELECT id FROM releases WHERE id = ?').get(to) as { id: number } | undefined;
    if (!r) throw Object.assign(new Error('That release does not exist.'), { status: 404 });
    const snap = snapshotOf(to);
    const id = tx(() => {
      const rid = writeRelease(snap, 'rollback', `Rolled back to release ${to}`, actor, { restoredFrom: to }, activeId() || null);
      audit(actor, 'release.rollback', { type: 'release', id: String(rid) }, { restoredFrom: to }, reason);
      return rid;
    });
    activate();
    return id;
  }

  let live: LiveRelease;
  function activate() { live = buildRelease(activeId()); return live; }

  /** The bank a player's action is graded against: the release their run started with. */
  function ctxFor(state: PlayerState, action: { type: string; runId?: string }, t: number): GameContext {
    const runRelease = action.runId ? state.runs[action.runId]?.release : undefined;
    const rel = runRelease && runRelease !== live.id ? safeRelease(runRelease) : live;
    return { bank: rel.bank, missions: live.missions, now: t, release: live.id };
  }
  function safeRelease(id: number) { try { return buildRelease(id); } catch { return live; } }

  migrateStatic();
  activate();

  return {
    db, meta, tx, audit, sha,
    get live() { return live; },
    activeId, buildRelease, snapshotOf, activate, ctxFor,
    questionRow, questionVersion, saveQuestion, validateQuestion,
    missionRow, missionVersion, saveMission, validateMissions, eligibleCount,
    planPublish, publish, rollback,
  };
}

export type Content = ReturnType<typeof createContent>;

export interface QuestionRow {
  id: string; draft_version: number; live_version: number | null; archived: number; section: string; domain: string; skill: string;
  difficulty: string; type: string; pool: string; langs: string; batch_id: number | null; search: string; tags: string; rev: number;
  created_at: number; updated_at: number; updated_by: string | null;
}
export interface MissionRow { id: string; draft_version: number; live_version: number | null; archived: number; city: string; title: string; rev: number; created_at: number; updated_at: number; updated_by: string | null }

export type { StepDef };
