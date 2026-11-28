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
import { VOCAB, type VocabItem } from '../src/content/vocab';
import type { GameContext, QuestionBank } from '../src/engine/game';
import { validateImport } from '../src/engine/importer';
import { poolMatch } from '../src/engine/missions';
import { toPublic, type MissionDef, type PlayerState, type Question, type StepDef } from '../src/engine/types';

export type Snapshot = { q: Record<string, number>; m: Record<string, number>; v?: Record<string, number> };
export interface LiveRelease { id: number; bank: QuestionBank & { all: Question[] }; missions: MissionDef[]; vocab: VocabItem[]; publicJson: string }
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
    CREATE TABLE IF NOT EXISTS vocab (
      id TEXT PRIMARY KEY, draft_version INTEGER NOT NULL, live_version INTEGER, archived INTEGER NOT NULL DEFAULT 0,
      term TEXT NOT NULL, kind TEXT NOT NULL, city TEXT NOT NULL, topic TEXT NOT NULL DEFAULT '', review TEXT NOT NULL DEFAULT '{}',
      rev INTEGER NOT NULL DEFAULT 1, updated_at INTEGER NOT NULL, updated_by TEXT
    );
    CREATE TABLE IF NOT EXISTS vocab_versions (vocab_id TEXT NOT NULL, version INTEGER NOT NULL, item TEXT NOT NULL, at INTEGER NOT NULL, by TEXT, PRIMARY KEY (vocab_id, version));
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
  // Re-entrant: an inner tx() joins the outer transaction (coins spent inside a rental, say).
  let txDepth = 0;
  const tx = <T>(fn: () => T): T => {
    if (txDepth > 0) { txDepth++; try { return fn(); } finally { txDepth--; } }
    db.exec('BEGIN IMMEDIATE');
    txDepth = 1;
    try { const r = fn(); txDepth = 0; db.exec('COMMIT'); return r; } catch (e) { txDepth = 0; db.exec('ROLLBACK'); throw e; }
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

  // ---------------------------------------------------------------- vocabulary (one row per sense)
  function vocabVersion(id: string, version: number): VocabItem | undefined {
    const r = db.prepare('SELECT item FROM vocab_versions WHERE vocab_id = ? AND version = ?').get(id, version) as { item: string } | undefined;
    return r ? (JSON.parse(r.item) as VocabItem) : undefined;
  }
  function vocabRow(id: string) { return db.prepare('SELECT * FROM vocab WHERE id = ?').get(id) as VocabRow | undefined; }
  function saveVocab(v: VocabItem & { topic?: string }, opts: { actor: Actor | null; expectRev?: number; review?: Record<string, string> }) {
    const row = vocabRow(v.id);
    if (row && opts.expectRev !== undefined && row.rev !== opts.expectRev) throw Object.assign(new Error(`Someone else saved “${v.term}” after you opened it. Reload before saving.`), { status: 409 });
    const item = JSON.stringify(v);
    if (row && (db.prepare('SELECT item FROM vocab_versions WHERE vocab_id = ? AND version = ?').get(v.id, row.draft_version) as { item: string }).item === item) return { version: row.draft_version, rev: row.rev, unchanged: true };
    const version = row ? row.draft_version + 1 : 1;
    const t = now();
    db.prepare('INSERT INTO vocab_versions(vocab_id, version, item, at, by) VALUES(?,?,?,?,?)').run(v.id, version, item, t, opts.actor?.name ?? null);
    // Editing a translation sends it back to review in that language.
    const prev = row ? vocabVersion(v.id, row.draft_version) : undefined;
    const review = { ...(row ? JSON.parse(row.review) : {}), ...(opts.review ?? {}) } as Record<string, string>;
    if (prev && prev.uz !== v.uz && !opts.review?.uz) review.uz = 'pending';
    if (prev && prev.ru !== v.ru && !opts.review?.ru) review.ru = 'pending';
    if (row) db.prepare('UPDATE vocab SET draft_version = ?, term = ?, kind = ?, city = ?, topic = ?, review = ?, rev = rev + 1, updated_at = ?, updated_by = ? WHERE id = ?').run(version, v.term, v.kind, v.city, v.topic ?? '', JSON.stringify(review), t, opts.actor?.name ?? null, v.id);
    else db.prepare('INSERT INTO vocab(id, draft_version, live_version, term, kind, city, topic, review, updated_at, updated_by) VALUES(?,?,NULL,?,?,?,?,?,?,?)').run(v.id, version, v.term, v.kind, v.city, v.topic ?? '', JSON.stringify(review), t, opts.actor?.name ?? null);
    return { version, rev: (row?.rev ?? 0) + 1, unchanged: false };
  }
  function validateVocab(v: VocabItem, review: Record<string, string> = {}): Problem[] {
    const out: Problem[] = [];
    const err = (message: string) => out.push({ kind: 'vocab', id: v.id, level: 'error', message });
    if (!v.term?.trim() || !v.sense?.trim()) err('Needs the English term and its specific meaning.');
    if (!v.example?.trim()) err('Needs an example sentence.');
    if (!v.uz?.trim()) err('Missing the Uzbek translation (EN–UZ exercises would break).');
    if (!v.ru?.trim()) err('Missing the Russian translation (EN–RU exercises would break).');
    if (v.uz && /[а-яё]/i.test(v.uz)) err('Uzbek must be in Latin script.');
    if (v.ru && !/[а-яё]/i.test(v.ru)) err('Russian must be in Cyrillic.');
    if ((v.wrongUz?.length ?? 0) < 2 || (v.wrongRu?.length ?? 0) < 2 || (v.wrongEn?.length ?? 0) < 2) err('Needs at least two distractors in English, Uzbek and Russian.');
    for (const l of ['uz', 'ru']) if (review[l] !== 'approved') out.push({ kind: 'vocab', id: v.id, level: 'warning', message: `The ${l === 'uz' ? 'Uzbek' : 'Russian'} translation hasn't been reviewed.` });
    return out;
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
    const vocab = snap.v ? Object.entries(snap.v).map(([vid, v]) => vocabVersion(vid, v)).filter((x): x is VocabItem => !!x) : VOCAB;
    const rel: LiveRelease = {
      id, missions, vocab,
      bank: { all, get: (qid) => byId.get(qid), list: () => all },
      publicJson: JSON.stringify({ release: id, questions: all.map(toPublic), missions, vocab }),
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
    db.exec('UPDATE vocab SET live_version = NULL;');
    const uv = db.prepare('UPDATE vocab SET live_version = ? WHERE id = ?');
    for (const [vid, v] of Object.entries(snap.v ?? {})) uv.run(v, vid);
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

  /**
   * Existing installs: built-in questions and missions added to the code after the database was created
   * (an update) join the live release. Only ids the database has never had are added, so anything staff
   * edited, archived or removed stays as they left it.
   */
  function migrateBuiltinAdditions() {
    const active = activeId();
    if (!active) return;
    const hasQ = db.prepare('SELECT 1 FROM questions WHERE id = ?'), hasM = db.prepare('SELECT 1 FROM missions WHERE id = ?');
    const newQ = buildBank().all.filter((q) => !hasQ.get(q.id));
    const newM = MISSIONS.filter((m) => !hasM.get(m.id));
    if (!newQ.length && !newM.length) return;
    tx(() => {
      const base = snapshotOf(active);
      const snap: Snapshot = { ...base, q: { ...base.q }, m: { ...base.m } };
      for (const q of newQ) snap.q[q.id] = saveQuestion(q, { actor: null, kind: 'migrated', reason: 'Built-in content added in an update' }).version;
      for (const m of newM) snap.m[m.id] = saveMission(m, { actor: null }).version;
      writeRelease(snap, 'migration', `Built-in content added in an update (${newQ.length} questions, ${newM.length} missions)`, null, { questions: newQ.map((q) => q.id), missions: newM.map((m) => m.id) }, active);
      audit(null, 'release.builtins', { type: 'release' }, { questions: newQ.map((q) => q.id), missions: newM.map((m) => m.id) });
    });
  }

  /** Existing installs: the built-in vocabulary joins the database in its own release. */
  function migrateVocab() {
    if ((db.prepare('SELECT COUNT(*) AS n FROM vocab').get() as { n: number }).n > 0) return;
    tx(() => {
      const base = snapshotOf(activeId());
      const v: Record<string, number> = {};
      for (const item of VOCAB) v[item.id] = saveVocab(item, { actor: null, review: { uz: 'approved', ru: 'approved' } }).version;
      writeRelease({ ...base, v }, 'migration', 'Built-in vocabulary (moved into the database)', null, { vocab: VOCAB.length }, activeId());
    });
  }

  // ---------------------------------------------------------------- validation
  type Problem = { kind: 'question' | 'mission' | 'vocab'; id: string; level: 'error' | 'warning'; message: string };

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
  function planPublish(sel: { questions?: string[]; missions?: string[]; vocab?: string[] }) {
    const base: Snapshot = activeId() ? snapshotOf(activeId()) : { q: {}, m: {} };
    const next: Snapshot = { q: { ...base.q }, m: { ...base.m }, ...(base.v ? { v: { ...base.v } } : {}) };
    const changes = { questionsAdded: [] as string[], questionsUpdated: [] as string[], questionsWithdrawn: [] as string[], missionsAdded: [] as string[], missionsUpdated: [] as string[], missionsWithdrawn: [] as string[], vocabChanged: [] as string[], vocabWithdrawn: [] as string[] };
    const vocabProblems: Problem[] = [];
    for (const id of sel.vocab ?? []) {
      const row = vocabRow(id);
      if (!row) continue;
      next.v ??= {};
      if (row.archived) { if (next.v[id] !== undefined) { delete next.v[id]; changes.vocabWithdrawn.push(id); } continue; }
      if (next.v[id] === row.draft_version) continue;
      next.v[id] = row.draft_version;
      changes.vocabChanged.push(id);
      vocabProblems.push(...validateVocab(vocabVersion(id, row.draft_version)!, JSON.parse(row.review)));
    }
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
    const problems: Problem[] = [...vocabProblems];
    for (const id of [...changes.questionsAdded, ...changes.questionsUpdated]) { const q = byId.get(id); if (q) problems.push(...validateQuestion(q)); }
    problems.push(...validateMissions(missions, bank));
    // Vocabulary steps must use words that are live in this release.
    const liveWords = new Set(next.v ? Object.keys(next.v) : VOCAB.map((x) => x.id));
    for (const m of missions) for (const st of m.steps ?? []) if (st.kind === 'vocab') for (const w of st.items) if (!liveWords.has(w)) problems.push({ kind: 'mission', id: m.id, level: 'error', message: `Vocabulary step uses “${w}”, which isn't published.` });
    // A withdrawn question still used by a live mission blocks the release.
    for (const id of changes.questionsWithdrawn) for (const m of missions) if (m.steps?.some((s) => s.kind === 'question' && s.qid === id)) problems.push({ kind: 'question', id, level: 'error', message: `Mission "${m.title}" still uses it; take it out of that mission first.` });
    const empty = !Object.values(changes).some((l) => l.length);
    return { next, changes, problems, ok: !empty && !problems.some((p) => p.level === 'error'), empty };
  }

  function publish(sel: { questions?: string[]; missions?: string[]; vocab?: string[] }, note: string, actor: Actor) {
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
  migrateVocab();
  migrateBuiltinAdditions();
  activate();

  return {
    db, meta, tx, audit, sha,
    get live() { return live; },
    activeId, buildRelease, snapshotOf, activate, ctxFor,
    questionRow, questionVersion, saveQuestion, validateQuestion,
    missionRow, missionVersion, saveMission, validateMissions, eligibleCount,
    vocabRow, vocabVersion, saveVocab, validateVocab,
    planPublish, publish, rollback,
  };
}

export type Content = ReturnType<typeof createContent>;

export interface QuestionRow {
  id: string; draft_version: number; live_version: number | null; archived: number; section: string; domain: string; skill: string;
  difficulty: string; type: string; pool: string; langs: string; batch_id: number | null; search: string; tags: string; rev: number;
  created_at: number; updated_at: number; updated_by: string | null;
}
export interface VocabRow { id: string; draft_version: number; live_version: number | null; archived: number; term: string; kind: string; city: string; topic: string; review: string; rev: number; updated_at: number; updated_by: string | null }
export interface MissionRow { id: string; draft_version: number; live_version: number | null; archived: number; city: string; title: string; rev: number; created_at: number; updated_at: number; updated_by: string | null }

export type { StepDef };
