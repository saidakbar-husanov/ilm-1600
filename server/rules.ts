// Owner-editable game rules: versioned, with an effective date, simulated before they apply.
import type { DatabaseSync } from 'node:sqlite';
import { applyRules, currentRules, DEFAULT_RULES, validateRules, type GameRules } from '../src/engine/config';
import { trialGate } from '../src/engine/game';
import { overallLevel, sectionStatus } from '../src/engine/levels';
import { firstDayInCity, simulateLearner, type LearnerProfile } from '../src/engine/simulate';
import type { PlayerState } from '../src/engine/types';

export function createRules(db: DatabaseSync) {
  db.exec(`CREATE TABLE IF NOT EXISTS rules_versions (
    id INTEGER PRIMARY KEY AUTOINCREMENT, rules TEXT NOT NULL, effective_at INTEGER NOT NULL, note TEXT NOT NULL DEFAULT '', by TEXT NOT NULL, at INTEGER NOT NULL
  )`);
  let applied = -1;
  let checked = 0;
  /** Applies the newest version whose effective date has passed (defaults when there is none). */
  function refresh(force = false) {
    const t = Date.now();
    if (!force && t - checked < 15000) return;
    checked = t;
    const row = db.prepare('SELECT id, rules FROM rules_versions WHERE effective_at <= ? ORDER BY effective_at DESC, id DESC LIMIT 1').get(t) as { id: number; rules: string } | undefined;
    const id = row?.id ?? 0;
    if (id === applied) return;
    applyRules(row ? (JSON.parse(row.rules) as GameRules) : DEFAULT_RULES);
    applied = id;
  }
  function list() {
    return (db.prepare('SELECT id, rules, effective_at, note, by, at FROM rules_versions ORDER BY id DESC LIMIT 100').all() as { id: number; rules: string; effective_at: number; note: string; by: string; at: number }[])
      .map((r) => ({ ...r, rules: JSON.parse(r.rules) as GameRules, active: r.id === applied, pending: r.effective_at > Date.now() }));
  }
  function save(rules: GameRules, effectiveAt: number, note: string, by: string) {
    const problems = validateRules(rules);
    if (problems.length) return { ok: false as const, problems };
    const r = db.prepare('INSERT INTO rules_versions(rules, effective_at, note, by, at) VALUES(?,?,?,?,?)').run(JSON.stringify(rules), effectiveAt, note, by, Date.now());
    refresh(true);
    return { ok: true as const, id: Number(r.lastInsertRowid) };
  }
  /** Runs candidate rules through the live engine functions, then restores the live rules. */
  function simulate(candidate: GameRules, states: PlayerState[]) {
    const problems = validateRules(candidate);
    if (problems.length) return { ok: false as const, problems };
    const live = currentRules();
    const measure = (s: PlayerState) => ({ math: sectionStatus(s, 'math').level, english: sectionStatus(s, 'rw').level, journey: overallLevel(s), mathTrial: trialGate(s, 'math').unlocked, englishTrial: trialGate(s, 'rw').unlocked });
    const learners = (['easy-only', 'mixed', 'hard-heavy'] as LearnerProfile[]);
    const runLearners = () => learners.map((p) => { const rows = simulateLearner(p, { days: 62 }); const last = rows[rows.length - 1]; return { profile: p, day60: rows[Math.min(59, rows.length - 1)], final: last, cityDays: firstDayInCity(rows) }; });
    try {
      const before = states.map(measure);
      const learnersBefore = runLearners();
      applyRules(candidate);
      const after = states.map(measure);
      const learnersAfter = runLearners();
      const changed = after.map((a, i) => ({ a, b: before[i] })).filter(({ a, b }) => JSON.stringify(a) !== JSON.stringify(b));
      return {
        ok: true as const,
        players: { total: states.length, affected: changed.length, levelUp: changed.filter(({ a, b }) => a.journey > b.journey).length, levelDown: changed.filter(({ a, b }) => a.journey < b.journey).length, trialEligibilityChanged: changed.filter(({ a, b }) => a.mathTrial !== b.mathTrial || a.englishTrial !== b.englishTrial).length },
        learners: learners.map((p, i) => ({ profile: p, before: learnersBefore[i], after: learnersAfter[i] })),
      };
    } finally {
      applyRules(live);
    }
  }
  refresh(true);
  return { refresh, list, save, simulate, current: currentRules, defaults: DEFAULT_RULES, validate: validateRules, appliedId: () => applied };
}
export type Rules = ReturnType<typeof createRules>;
