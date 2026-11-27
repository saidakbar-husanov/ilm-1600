// Ilm 1600 admin, part 2: student reports, teacher review queue, answer-key corrections,
// journey analytics and the world (cities, landmarks, mentors) checks.
import type { DatabaseSync } from 'node:sqlite';
import { CITIES } from '../src/content/cities';
import { activePack, MISTAKE_SCRIPTS } from '../src/content/mentors';
import { CITY_BANDS } from '../src/engine/levels';
import { isCorrect } from '../src/engine/rules';
import type { AnswerKey, MissionDef, PlayerState, Question } from '../src/engine/types';
import type { VocabItem } from '../src/content/vocab';
import type { Actor, Content } from './content';

type Json = Record<string, unknown>;
type Res = { status: number; body: unknown; headers?: Record<string, string> };
const ok = (body: unknown): Res => ({ status: 200, body });
const bad = (status: number, error: string, extra: Json = {}): Res => ({ status, body: { error, ...extra } });
const str = (v: unknown, max = 500) => (typeof v === 'string' ? v.trim().slice(0, max) : '');

export function ensureMoreSchema(db: DatabaseSync) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS question_reviews (
      question_id TEXT PRIMARY KEY, status TEXT NOT NULL, note TEXT, by TEXT, at INTEGER NOT NULL, history TEXT NOT NULL DEFAULT '[]'
    );
    CREATE TABLE IF NOT EXISTS key_corrections (
      id INTEGER PRIMARY KEY AUTOINCREMENT, question_id TEXT NOT NULL, old_answer TEXT NOT NULL, new_answer TEXT NOT NULL,
      new_version INTEGER NOT NULL, release INTEGER, reason TEXT NOT NULL, by TEXT NOT NULL, at INTEGER NOT NULL, impact TEXT NOT NULL
    );
  `);
}

export interface MoreDeps {
  content: Content;
  players: () => { id: string; username: string; is_test: number; state: string | null }[];
  loadState: (userId: string) => PlayerState;
  saveState: (userId: string, s: PlayerState) => void;
  serial: <T>(userId: string, fn: () => T | Promise<T>) => Promise<T>;
  draftOf: (id: string) => Question | undefined;
}

export function createAdminMore(d: MoreDeps) {
  const { content } = d;
  const raw = content.db;
  ensureMoreSchema(raw);

  // ------------------------------------------------------------------ answer statistics
  function stats(qid: string, key?: AnswerKey) {
    const dist: Record<string, number> = {};
    const retryDist: Record<string, number> = {};
    let first = 0, retries = 0, correctFirst = 0;
    for (const p of d.players()) {
      if (p.is_test || !p.state) continue;
      const s = JSON.parse(p.state) as PlayerState;
      const list = Object.values(s.attempts).filter((a) => a.qid === qid && a.mode !== 'practice').sort((a, b) => a.at - b.at);
      list.forEach((a, i) => {
        const r = a.response.trim().toUpperCase();
        if (i === 0) { first++; dist[r] = (dist[r] ?? 0) + 1; if (key ? isCorrect(key, a.response) : a.correct) correctFirst++; }
        else { retries++; retryDist[r] = (retryDist[r] ?? 0) + 1; }
      });
    }
    const top = Object.entries(dist).sort((a, b) => b[1] - a[1])[0];
    return { firstAttempts: first, retries, correctFirst, distribution: dist, retryDistribution: retryDist, topAnswer: top?.[0] ?? null, topShare: top && first ? top[1] / first : 0 };
  }

  // ------------------------------------------------------------------ key correction
  /** What a new answer key would change, per student. Never changes anything itself. */
  function keyImpact(qid: string, newKey: AnswerKey) {
    const affected: { userId: string; username: string; attempts: { attemptId: string; at: number; response: string; mode: string; was: boolean; now: boolean }[]; credit: { before: boolean; after: boolean }; trialAttempts: number }[] = [];
    for (const p of d.players()) {
      if (!p.state) continue;
      const s = JSON.parse(p.state) as PlayerState;
      const list = Object.values(s.attempts).filter((a) => a.qid === qid).sort((a, b) => a.at - b.at);
      if (!list.length) continue;
      const changes = list.map((a) => ({ attemptId: a.attemptId, at: a.at, response: a.response, mode: a.mode, was: a.correct, now: isCorrect(newKey, a.response) })).filter((c) => c.was !== c.now);
      if (!changes.length) continue;
      const before = !!s.credits[qid];
      const scoredCorrect = list.filter((a) => a.mode === 'scored' && isCorrect(newKey, a.response));
      const after = scoredCorrect.length > 0;
      affected.push({ userId: p.id, username: p.username, attempts: changes, credit: { before, after }, trialAttempts: changes.filter((c) => c.mode === 'trial').length });
    }
    const versions = raw.prepare('SELECT version, kind, at, by, content FROM question_versions WHERE question_id = ? ORDER BY version').all(qid) as { version: number; kind: string; at: number; by: string | null; content: string }[];
    return {
      students: affected.length,
      attempts: affected.reduce((n, a) => n + a.attempts.length, 0),
      creditsGained: affected.filter((a) => !a.credit.before && a.credit.after).length,
      creditsLost: affected.filter((a) => a.credit.before && !a.credit.after).length,
      trialAttempts: affected.reduce((n, a) => n + a.trialAttempts, 0),
      versions: versions.map((v) => ({ version: v.version, kind: v.kind, at: v.at, by: v.by, answer: (JSON.parse(v.content) as Question).answer })),
      affected: affected.slice(0, 500),
    };
  }

  async function applyKeyCorrection(qid: string, newKey: AnswerKey, reason: string, actor: Actor) {
    const cur = d.draftOf(qid);
    if (!cur) return bad(404, 'No such question.');
    const impact = keyImpact(qid, newKey);
    const next = { ...cur, answer: newKey } as Question;
    const v = content.validateQuestion(next).filter((p) => p.level === 'error');
    if (v.length) return bad(400, v[0].message);
    const saved = content.saveQuestion(next, { actor, kind: 'key', reason });
    // The corrected key goes live on its own release so new sessions score with it.
    const pub = content.publish({ questions: [qid] }, `Answer-key correction for ${qid}`, actor);
    if (!pub.ok) return bad(422, 'The corrected question can’t go live: ' + pub.plan.problems.map((p) => p.message).join('; '));
    const adjustments: { userId: string; username: string; creditBefore: boolean; creditAfter: boolean; attempts: number }[] = [];
    for (const a of impact.affected) {
      await d.serial(a.userId, () => {
        const s = d.loadState(a.userId);
        const list = Object.values(s.attempts).filter((x) => x.qid === qid).sort((x, y) => x.at - y.at);
        for (const att of list) {
          const now = isCorrect(newKey, att.response);
          if (now !== att.correct) { (att as unknown as Json).regraded = { from: att.correct, to: now, at: Date.now(), reason, version: saved.version }; att.correct = now; }
        }
        const before = !!s.credits[qid];
        const scored = list.filter((x) => x.mode === 'scored');
        const earning = scored.find((x) => x.correct);
        if (!before && earning) {
          s.credits[qid] = { section: cur.section, difficulty: cur.difficulty, at: earning.at, via: scored.indexOf(earning) === 0 ? 'first' : 'review' };
          earning.credited = true;
          if (s.questions[qid]) s.questions[qid].status = 'credited';
        } else if (before && !earning) {
          delete s.credits[qid];
          for (const x of list) x.credited = false;
          if (s.questions[qid]) s.questions[qid].status = 'missed';
        }
        d.saveState(a.userId, s);
        adjustments.push({ userId: a.userId, username: a.username, creditBefore: before, creditAfter: !!s.credits[qid], attempts: a.attempts.length });
      });
    }
    const summary = { students: impact.students, attempts: impact.attempts, creditsGained: adjustments.filter((x) => !x.creditBefore && x.creditAfter).length, creditsLost: adjustments.filter((x) => x.creditBefore && !x.creditAfter).length, trialAttemptsNotRescored: impact.trialAttempts, xp: 'unchanged' };
    raw.prepare('INSERT INTO key_corrections(question_id, old_answer, new_answer, new_version, release, reason, by, at, impact) VALUES(?,?,?,?,?,?,?,?,?)')
      .run(qid, JSON.stringify(cur.answer), JSON.stringify(newKey), saved.version, pub.release, reason, actor.name, Date.now(), JSON.stringify({ summary, adjustments }));
    content.audit(actor, 'question.key-correction', { type: 'question', id: qid }, { oldAnswer: cur.answer, newAnswer: newKey, version: saved.version, release: pub.release, ...summary }, reason);
    return ok({ version: saved.version, release: pub.release, summary, adjustments });
  }

  // ------------------------------------------------------------------ analytics
  function analytics(url: URL) {
    const p = url.searchParams;
    const from = Number(p.get('from') ?? Date.now() - 30 * 86400000);
    const to = Number(p.get('to') ?? Date.now());
    const where = ['at >= ?', 'at <= ?'];
    const args: (string | number)[] = [from, to];
    for (const [k, col] of [['city', 'city'], ['device', 'device'], ['lang', 'lang'], ['release', 'release'], ['mission', 'mission_id']] as const) { const v = p.get(k); if (v) { where.push(`${col} = ?`); args.push(k === 'release' ? Number(v) : v); } }
    const W = where.join(' AND ');
    const firstEvent = (raw.prepare('SELECT MIN(at) AS t FROM events').get() as { t: number | null }).t;
    const count = (kind: string, groupBy: 'mission_id' | 'city') => Object.fromEntries((raw.prepare(`SELECT ${groupBy} AS k, COUNT(DISTINCT user_id) AS n FROM events WHERE kind = ? AND ${W} GROUP BY ${groupBy}`).all(kind, ...args) as { k: string; n: number }[]).map((r) => [r.k, r.n]));
    const viewed = count('mission_view', 'mission_id');
    const started = count('mission_start', 'mission_id');
    const completed = count('mission_complete', 'mission_id');
    const unlocked = count('unlock', 'mission_id');
    const cities = count('city_enter', 'city');
    const missions = content.live.missions.filter((m) => !p.get('city') || m.city === p.get('city')).map((m) => ({
      id: m.id, title: m.title, city: m.city, entered: viewed[m.id] ?? 0, started: started[m.id] ?? 0, completed: completed[m.id] ?? 0, unlockedNext: unlocked[m.id] ?? 0,
    }));
    return {
      from, to, trackingSince: firstEvent, noData: !firstEvent || firstEvent > to,
      definitions: {
        entered: 'Distinct players who opened the mission screen (mission_view).',
        started: 'Distinct players who started the mission (server-recorded mission_start).',
        completed: 'Distinct players who finished it (server-recorded mission_complete).',
        unlockedNext: 'Distinct players who earned an unlock from it.',
        rates: 'Each percentage uses the previous column as its denominator. Admin previews and test accounts are never recorded.',
      },
      cities: CITIES.map((c) => ({ id: c.id, name: c.name, entered: cities[c.id] ?? 0 })),
      missions,
    };
  }
  function dropoff(missionId: string, url: URL) {
    const p = url.searchParams;
    const from = Number(p.get('from') ?? Date.now() - 30 * 86400000);
    const args: (string | number)[] = [missionId, from];
    let extra = '';
    if (p.get('device')) { extra += ' AND device = ?'; args.push(p.get('device')!); }
    if (p.get('lang')) { extra += ' AND lang = ?'; args.push(p.get('lang')!); }
    const steps = raw.prepare(`SELECT step, COUNT(DISTINCT user_id) AS n FROM events WHERE kind IN ('mission_view','step_view') AND mission_id = ? AND at >= ? ${extra} GROUP BY step`).all(...args) as { step: string | null; n: number }[];
    const errors = raw.prepare(`SELECT step, device, meta, COUNT(*) AS n FROM events WHERE kind = 'asset_error' AND (mission_id = ? OR mission_id IS NULL) AND at >= ? ${extra} GROUP BY step, device, meta ORDER BY n DESC LIMIT 50`).all(...args) as Json[];
    return { missionId, steps: steps.filter((s) => s.step).sort((a, b) => parseInt(String(a.step)) - parseInt(String(b.step))), errors };
  }

  // ------------------------------------------------------------------ world checks
  function world() {
    const live = content.live.missions;
    const drafts = (raw.prepare('SELECT id, draft_version FROM missions WHERE archived = 0').all() as { id: string; draft_version: number }[]).map((r) => content.missionVersion(r.id, r.draft_version)).filter((m): m is MissionDef => !!m);
    const problems: { level: 'error' | 'warning'; text: string; link?: string }[] = [];
    const bands = [...CITY_BANDS].sort((a, b) => a.min - b.min);
    for (let i = 1; i < bands.length; i++) {
      const gap = bands[i].min - bands[i - 1].max;
      if (gap > 10) problems.push({ level: 'error', text: `Levels ${bands[i - 1].max + 10}–${bands[i].min - 10} belong to no city.` });
      if (gap <= 0) problems.push({ level: 'error', text: `${bands[i - 1].city} and ${bands[i].city} overlap at level ${bands[i].min}.` });
    }
    const ids = new Set(live.map((m) => m.id));
    for (const m of live) {
      const city = CITIES.find((c) => c.id === m.city);
      if (!city?.landmarks.some((l) => l.id === m.landmark)) problems.push({ level: 'error', text: `“${m.title}” points to a missing landmark (${m.landmark}).`, link: `#/missions/${m.id}` });
      for (const p of m.prerequisites ?? []) {
        if (!ids.has(p)) problems.push({ level: 'error', text: `“${m.title}” needs ${p}, which isn't live — players can never reach it.`, link: `#/missions/${m.id}` });
        const pm = live.find((x) => x.id === p);
        const ci = (c: string) => CITY_BANDS.findIndex((b) => b.city === c);
        if (pm && ci(pm.city) > ci(m.city)) problems.push({ level: 'warning', text: `“${m.title}” (${m.city}) needs “${pm.title}” from a later city (${pm.city}).`, link: `#/missions/${m.id}` });
      }
    }
    for (const p of content.validateMissions(live, content.live.bank)) if (p.message.startsWith('Circular')) problems.push({ level: 'error', text: p.message, link: `#/missions/${p.id}` });
    for (const sc of Object.values(MISTAKE_SCRIPTS)) if (!sc.reasoning.some((r) => r.faulty)) problems.push({ level: 'error', text: `Mentor script “${sc.title}” has no faulty step to catch.` });
    const pack = activePack();
    return {
      cities: CITIES.map((c) => ({
        id: c.id, name: c.name, country: c.country, band: CITY_BANDS.find((b) => b.city === c.id), hub: c.hub, unlock: c.unlock,
        landmarks: c.landmarks.map((l) => ({ id: l.id, name: l.name, blurb: l.blurb, live: live.filter((m) => m.city === c.id && m.landmark === l.id).map((m) => ({ id: m.id, title: m.title, kind: m.kind, prerequisites: m.prerequisites ?? [] })), drafts: drafts.filter((m) => m.city === c.id && m.landmark === l.id && !ids.has(m.id)).map((m) => ({ id: m.id, title: m.title })) })),
      })),
      travel: CITIES.map((c, i) => ({ from: c.id, to: CITIES[i + 1]?.id ?? null, at: CITY_BANDS.find((b) => b.city === CITIES[i + 1]?.id)?.min ?? null })).filter((t) => t.to),
      mentors: (['sage', 'spark', 'challenger'] as const).map((r) => ({ role: r, name: pack.mentors[r].name, title: pack.mentors[r].title, intro: pack.mentors[r].intro })),
      packId: pack.id,
      scripts: Object.values(MISTAKE_SCRIPTS).map((s) => ({ id: s.id, title: s.title, wrong: s.wrong, steps: s.reasoning.length, claim: s.claim })),
      problems,
    };
  }

  // ------------------------------------------------------------------ routes
  async function handle(method: string, path: string, url: URL, b: Json, actor: Actor, allowed: (perm: string) => boolean): Promise<Res | null> {
    const [area, id, sub] = path.split('/').slice(3);
    const need = (perm: string, label: string) => (allowed(perm) ? null : bad(403, `This needs ${label}.`));

    if (area === 'reports') {
      const deny = need('reports.review', 'a Content Editor or above'); if (deny) return deny;
      if (method === 'GET' && !id) {
        const status = url.searchParams.get('status') ?? 'open';
        const kind = url.searchParams.get('kind');
        const qtext = `%${(url.searchParams.get('q') ?? '').toLowerCase()}%`;
        const rows = raw.prepare(`SELECT r.*, u.username FROM reports r LEFT JOIN users u ON u.id = r.user_id
          WHERE (? = 'all' OR (? = 'open' AND r.status IN ('open','investigating')) OR r.status = ?) ${kind ? 'AND r.kind = ?' : ''}
          AND (lower(coalesce(r.question_id,'')) LIKE ? OR lower(coalesce(r.mission_id,'')) LIKE ? OR lower(r.message) LIKE ?) ORDER BY r.at DESC LIMIT 1000`)
          .all(...[status, status, status, ...(kind ? [kind] : []), qtext, qtext, qtext]) as Json[];
        const groups = new Map<string, Json & { reports: Json[] }>();
        for (const r of rows) {
          const g = groups.get(String(r.group_key)) ?? { key: r.group_key, kind: r.kind, questionId: r.question_id, questionVersion: r.question_version, missionId: r.mission_id, status: r.status, assignee: r.assignee, lastAt: r.at, reports: [] };
          g.reports.push({ id: r.id, at: r.at, username: r.username, message: r.message, lang: r.lang, device: r.device, city: r.city, step: r.step_index, status: r.status });
          groups.set(String(r.group_key), g);
        }
        return ok({ groups: [...groups.values()].map((g) => ({ ...g, count: g.reports.length })) });
      }
      if (method === 'GET' && id) {
        const r = raw.prepare('SELECT r.*, u.username FROM reports r LEFT JOIN users u ON u.id = r.user_id WHERE r.id = ?').get(Number(id)) as Json | undefined;
        if (!r) return bad(404, 'No such report.');
        const question = r.question_id && r.question_version ? content.questionVersion(String(r.question_id), Number(r.question_version)) : r.question_id ? d.draftOf(String(r.question_id)) : null;
        let mission: MissionDef | null = null;
        if (r.mission_id && r.release) { try { const v = content.snapshotOf(Number(r.release)).m[String(r.mission_id)]; if (v) mission = content.missionVersion(String(r.mission_id), v) ?? null; } catch { mission = null; } }
        const group = raw.prepare('SELECT id, at, message, lang, device, status FROM reports WHERE group_key = ? ORDER BY at DESC').all(String(r.group_key));
        const current = r.question_id ? content.questionRow(String(r.question_id)) : undefined;
        return ok({ report: { ...r, notes: JSON.parse(String(r.notes)) }, question, mission, group, currentVersion: current?.live_version ?? null, stats: r.question_id ? stats(String(r.question_id)) : null });
      }
      if (method === 'POST' && id) {
        const r = raw.prepare('SELECT * FROM reports WHERE id = ?').get(Number(id)) as Json | undefined;
        if (!r) return bad(404, 'No such report.');
        const scope = b.wholeGroup ? 'group_key = ?' : 'id = ?';
        const key = b.wholeGroup ? String(r.group_key) : Number(id);
        const status = str(b.status, 20);
        if (status && !['open', 'investigating', 'resolved', 'wont-fix'].includes(status)) return bad(400, 'Unknown status.');
        if (status) raw.prepare(`UPDATE reports SET status = ? WHERE ${scope}`).run(status, key);
        if (b.assignee !== undefined) raw.prepare(`UPDATE reports SET assignee = ? WHERE ${scope}`).run(str(b.assignee, 40) || null, key);
        if (b.fixRelease !== undefined) raw.prepare(`UPDATE reports SET fix_release = ? WHERE ${scope}`).run(Number(b.fixRelease) || null, key);
        if (str(b.note, 1000)) {
          for (const row of raw.prepare(`SELECT id, notes FROM reports WHERE ${scope}`).all(key) as { id: number; notes: string }[]) {
            const notes = JSON.parse(row.notes) as Json[];
            notes.push({ at: Date.now(), by: actor.name, text: str(b.note, 1000) });
            raw.prepare('UPDATE reports SET notes = ? WHERE id = ?').run(JSON.stringify(notes), row.id);
          }
        }
        content.audit(actor, 'report.update', { type: 'report', id: String(id) }, { status: status || undefined, assignee: b.assignee, fixRelease: b.fixRelease, wholeGroup: !!b.wholeGroup });
        return ok({ ok: true });
      }
    }

    if (area === 'review') {
      const deny = need('reports.review', 'a Content Editor or above'); if (deny) return deny;
      if (method === 'GET' && !id) {
        // Student reports + performance signals, one row per question. Keys never change automatically.
        const reported = raw.prepare("SELECT question_id AS q, COUNT(*) AS n, GROUP_CONCAT(DISTINCT kind) AS kinds FROM reports WHERE question_id IS NOT NULL AND status IN ('open','investigating') GROUP BY question_id").all() as { q: string; n: number; kinds: string }[];
        const byQ = new Map<string, { reports: number; kinds: string[]; signals: string[] }>();
        for (const r of reported) byQ.set(r.q, { reports: r.n, kinds: r.kinds.split(','), signals: [] });
        const attempted = new Set<string>();
        for (const p of d.players()) { if (p.is_test || !p.state) continue; for (const a of Object.values((JSON.parse(p.state) as PlayerState).attempts)) attempted.add(a.qid); }
        const minSample = Math.max(5, Number(url.searchParams.get('min') ?? 10));
        for (const qid of attempted) {
          const q = content.live.bank.get(qid);
          if (!q) continue;
          const st = stats(qid);
          if (st.firstAttempts < minSample) continue;
          const key = q.answer.kind === 'choice' ? q.answer.correct : null;
          const sig: string[] = [];
          if (key && st.topAnswer && st.topAnswer !== key && st.topShare >= 0.5) sig.push(`${Math.round(st.topShare * st.firstAttempts)} of ${st.firstAttempts} first attempts chose ${st.topAnswer}; the key is ${key}`);
          if (st.correctFirst / st.firstAttempts < 0.25) sig.push(`only ${Math.round((st.correctFirst / st.firstAttempts) * 100)}% correct on first attempts`);
          if (sig.length) byQ.set(qid, { ...(byQ.get(qid) ?? { reports: 0, kinds: [] }), signals: sig });
        }
        const reviews = new Map((raw.prepare('SELECT * FROM question_reviews').all() as Json[]).map((r) => [String(r.question_id), r]));
        const statusFilter = url.searchParams.get('status');
        const items = [...byQ.entries()].map(([qid, v]) => {
          const q = content.live.bank.get(qid) ?? d.draftOf(qid);
          const rv = reviews.get(qid);
          return { id: qid, stem: q?.stem.slice(0, 140) ?? '', key: q?.answer, reports: v.reports, kinds: v.kinds, signals: v.signals, source: v.reports && v.signals.length ? 'reports + performance' : v.reports ? 'student reports' : 'performance', review: rv ? { status: rv.status, by: rv.by, at: rv.at, note: rv.note } : null };
        }).filter((i) => !statusFilter || (statusFilter === 'unreviewed' ? !i.review : i.review?.status === statusFilter));
        return ok({ items, minSample });
      }
      if (method === 'GET' && id) {
        const q = content.live.bank.get(id) ?? d.draftOf(id);
        if (!q) return bad(404, 'No such question.');
        const rv = raw.prepare('SELECT * FROM question_reviews WHERE question_id = ?').get(id) as Json | undefined;
        const reports = raw.prepare('SELECT id, at, kind, message, lang, device, status FROM reports WHERE question_id = ? ORDER BY at DESC LIMIT 100').all(id);
        return ok({ question: q, stats: stats(id), reports, review: rv ? { ...rv, history: JSON.parse(String(rv.history)) } : null, corrections: raw.prepare('SELECT * FROM key_corrections WHERE question_id = ? ORDER BY id DESC').all(id) });
      }
      if (method === 'POST' && id) {
        const status = str(b.status, 30);
        if (!['verified', 'needs-revision', 'recommend-withdrawal'].includes(status)) return bad(400, 'Choose Verified, Needs revision or Recommend withdrawal.');
        const cur = raw.prepare('SELECT history FROM question_reviews WHERE question_id = ?').get(id) as { history: string } | undefined;
        const history = cur ? (JSON.parse(cur.history) as Json[]) : [];
        history.push({ status, note: str(b.note, 1000), by: actor.name, at: Date.now() });
        raw.prepare('INSERT INTO question_reviews(question_id, status, note, by, at, history) VALUES(?,?,?,?,?,?) ON CONFLICT(question_id) DO UPDATE SET status = excluded.status, note = excluded.note, by = excluded.by, at = excluded.at, history = excluded.history')
          .run(id, status, str(b.note, 1000), actor.name, Date.now(), JSON.stringify(history));
        content.audit(actor, `review.${status}`, { type: 'question', id }, {}, str(b.note, 300) || undefined);
        return ok({ ok: true });
      }
    }

    if (area === 'questions' && id && (sub === 'key-impact' || sub === 'key-correct') && method === 'POST') {
      const key = b.answer as AnswerKey;
      if (!key || (key.kind !== 'choice' && key.kind !== 'numeric')) return bad(400, 'Give the corrected answer.');
      if (sub === 'key-impact') return ok(keyImpact(decodeURIComponent(id), key));
      const deny = need('content.publish', 'an Admin or the Owner'); if (deny) return deny;
      const reason = str(b.reason, 500);
      if (!reason) return bad(400, 'Give the reason for the correction.');
      return applyKeyCorrection(decodeURIComponent(id), key, reason, actor);
    }

    if (area === 'vocab') {
      const statusOf = (r: { archived: number; live_version: number | null; draft_version: number }) => (r.archived ? (r.live_version ? 'withdrawing' : 'archived') : r.live_version === null ? 'draft' : r.live_version === r.draft_version ? 'published' : 'changed');
      const usedBy = (wid: string) => content.live.missions.filter((m) => m.steps?.some((st) => st.kind === 'vocab' && st.items.includes(wid))).map((m) => ({ id: m.id, title: m.title }));
      if (method === 'GET' && !id) {
        const p = url.searchParams;
        const rows = raw.prepare('SELECT * FROM vocab ORDER BY city, term').all() as Json[];
        const qtext = (p.get('q') ?? '').toLowerCase();
        const items = rows.map((r) => {
          const v = content.vocabVersion(String(r.id), Number(r.draft_version))!;
          const review = JSON.parse(String(r.review)) as Record<string, string>;
          const missing = [!v.uz?.trim() && 'uz', !v.ru?.trim() && 'ru'].filter(Boolean) as string[];
          return { id: r.id, term: v.term, sense: v.sense, kind: v.kind, city: v.city, topic: r.topic, uz: v.uz, ru: v.ru, review, missing, status: statusOf(r as never) };
        }).filter((i) => (!qtext || `${i.id} ${i.term} ${i.sense} ${i.uz} ${i.ru}`.toLowerCase().includes(qtext))
          && (!p.get('kind') || i.kind === p.get('kind')) && (!p.get('city') || i.city === p.get('city'))
          && (!p.get('review') || (p.get('review') === 'missing' ? i.missing.length > 0 : p.get('review') === 'pending' ? i.review.uz !== 'approved' || i.review.ru !== 'approved' : i.review.uz === 'approved' && i.review.ru === 'approved')));
        return ok({ items });
      }
      if (method === 'GET' && id === 'export') {
        const rows = raw.prepare('SELECT id, draft_version FROM vocab WHERE archived = 0 ORDER BY id').all() as { id: string; draft_version: number }[];
        return { status: 200, body: { format: 'ilm1600-vocab@1', items: rows.map((r) => content.vocabVersion(r.id, r.draft_version)) }, headers: { 'content-disposition': 'attachment; filename="ilm1600-vocabulary.json"' } };
      }
      const deny = method !== 'GET' ? need('content.edit', 'a Content Editor or above') : null; if (deny) return deny;
      if (method === 'POST' && id === 'import') {
        let input: unknown;
        try { input = JSON.parse(String(b.text ?? '')); } catch (e) { return bad(400, `Not valid JSON: ${(e as Error).message}`); }
        const list = (Array.isArray(input) ? input : (input as Json)?.items) as Json[] | undefined;
        if (!Array.isArray(list) || !list.length) return bad(400, 'Expected { "format": "ilm1600-vocab@1", "items": [ … ] }.');
        const out = { created: 0, updated: 0, unchanged: 0, invalid: [] as { row: number; id: string; problems: string[] }[] };
        content.tx(() => list.forEach((item, i) => {
          const v = item as unknown as VocabItem;
          const problems = content.validateVocab(v, { uz: 'approved', ru: 'approved' }).filter((p) => p.level === 'error').map((p) => p.message);
          if (!v?.id || !/^[a-z0-9._-]{2,80}$/i.test(String(v.id))) problems.unshift('Needs an id (letters, digits, . _ -).');
          if (!['academic', 'math'].includes(v?.kind)) problems.push('kind must be "academic" or "math".');
          if (problems.length) { out.invalid.push({ row: i + 1, id: String(v?.id ?? ''), problems }); return; }
          const existed = !!content.vocabRow(v.id);
          const r = content.saveVocab({ ...v, wrongUz: v.wrongUz ?? [], wrongRu: v.wrongRu ?? [], wrongEn: v.wrongEn ?? [] }, { actor });
          if (r.unchanged) out.unchanged++; else if (existed) out.updated++; else out.created++;
        }));
        content.audit(actor, 'vocab.import', { type: 'vocab' }, { ...out, invalid: out.invalid.length });
        return ok(out);
      }
      if (method === 'POST' && !id) {
        const v = b.item as VocabItem;
        if (!v?.id || !/^[a-z0-9._-]{2,80}$/i.test(v.id)) return bad(400, 'Give the word sense an id, e.g. qualify-claim.');
        if (content.vocabRow(v.id)) return bad(409, 'That id already exists.');
        content.saveVocab(v, { actor });
        content.audit(actor, 'vocab.create', { type: 'vocab', id: v.id });
        return ok({ id: v.id });
      }
      if (id) {
        const row = content.vocabRow(id);
        if (!row) return bad(404, 'No such word sense.');
        const review = JSON.parse(row.review) as Record<string, string>;
        if (method === 'GET') {
          const draft = content.vocabVersion(id, row.draft_version)!;
          return ok({ row: { ...row, review, status: statusOf(row) }, draft, live: row.live_version ? content.vocabVersion(id, row.live_version) : null, problems: content.validateVocab(draft, review), usedBy: usedBy(id) });
        }
        if (method === 'PUT') {
          const r = content.saveVocab({ ...(b.item as VocabItem), id }, { actor, expectRev: Number(b.rev) });
          if (!r.unchanged) content.audit(actor, 'vocab.edit', { type: 'vocab', id }, { version: r.version });
          return ok(r);
        }
        if (method === 'POST' && sub === 'review') {
          const lang = str(b.lang, 2);
          const status = str(b.status, 20);
          if (!['uz', 'ru'].includes(lang) || !['approved', 'pending', 'needs-fix'].includes(status)) return bad(400, 'Choose a language (uz or ru) and a status.');
          review[lang] = status;
          raw.prepare('UPDATE vocab SET review = ?, rev = rev + 1 WHERE id = ?').run(JSON.stringify(review), id);
          content.audit(actor, `vocab.review.${status}`, { type: 'vocab', id }, { lang });
          return ok({ review });
        }
        if (method === 'POST' && (sub === 'archive' || sub === 'restore')) {
          raw.prepare('UPDATE vocab SET archived = ?, rev = rev + 1 WHERE id = ?').run(sub === 'archive' ? 1 : 0, id);
          content.audit(actor, `vocab.${sub}`, { type: 'vocab', id });
          return ok({ ok: true });
        }
      }
    }

    if (area === 'analytics' && method === 'GET') {
      const deny = need('players.view', 'an Admin or the Owner'); if (deny) return deny;
      if (id) return ok(dropoff(decodeURIComponent(id), url));
      return ok(analytics(url));
    }
    if (area === 'world' && method === 'GET') return ok(world());
    return null;
  }

  return { handle, stats };
}
