import type { GameContext } from './game';
import { BASE_XP, shuffle } from './rules';
import type { Difficulty, Domain, MissionDef, PlayerState, Question, Section, StepDef } from './types';

const DIFF_ORDER: Record<Difficulty, number> = { easy: 0, medium: 1, hard: 2 };

/** Questions referenced by scripted missions are reserved for those missions. */
export function reservedQids(ctx: GameContext): Set<string> {
  const s = new Set<string>();
  for (const m of ctx.missions) {
    for (const st of m.steps ?? []) if (st.kind === 'question') s.add(st.qid);
    if (m.schedulesTransfer) s.add(m.schedulesTransfer.qid);
  }
  return s;
}

export function freshQuestions(d: PlayerState, ctx: GameContext, filter: (q: Question) => boolean = () => true): Question[] {
  const reserved = reservedQids(ctx);
  return ctx.bank.list().filter((q) => q.pool === 'practice' && !d.questions[q.id] && !reserved.has(q.id) && filter(q));
}

export interface BuiltMission { steps: StepDef[]; practiceOnly: boolean; emptyReason?: string }

function qStep(q: Question, extra: Partial<Extract<StepDef, { kind: 'question' }>> = {}): StepDef {
  return { kind: 'question', id: `q-${q.id}`, qid: q.id, ...extra };
}

function pick(pool: Question[], n: number, rand: () => number, d: PlayerState, prefer?: (q: Question) => number): Question[] {
  const shuffled = shuffle(pool, rand);
  if (prefer) shuffled.sort((a, b) => prefer(b) - prefer(a));
  return shuffled.slice(0, n).sort((a, b) => DIFF_ORDER[a.difficulty] - DIFF_ORDER[b.difficulty]);
}

/** Prepends a pending transfer check (e.g. after the x^2 = 2x mentor challenge). */
function transferSteps(d: PlayerState, ctx: GameContext, section?: Section): StepDef[] {
  const out: StepDef[] = [];
  for (const t of d.pendingTransfers) {
    const q = ctx.bank.get(t.qid);
    if (!q || d.questions[q.id]) continue;
    if (section && q.section !== section) continue;
    out.push(qStep(q, { transferOf: t.skill }));
  }
  return out.slice(0, 1);
}

/** Rule-based mission pools: which practice questions a mission may draw from. */
export function poolMatch(m: MissionDef, q: Question): boolean {
  if (q.pool !== 'practice') return false;
  const p = m.pool;
  if (p?.questionIds?.length) return p.questionIds.includes(q.id);
  const section = m.focus?.section ?? (m.section === 'math' || m.section === 'rw' ? m.section : undefined);
  if (section && q.section !== section) return false;
  const doms = p?.domains?.length ? p.domains : m.focus?.domains;
  if (doms?.length && !doms.includes(q.domain)) return false;
  if (p?.skills?.length && !p.skills.some((s) => s.toLowerCase() === q.skill.toLowerCase())) return false;
  if (p?.difficulties?.length && !p.difficulties.includes(q.difficulty)) return false;
  return true;
}

export function buildMissionSteps(
  def: MissionDef, d: PlayerState, ctx: GameContext, rand: () => number,
  options?: { section?: Section; domains?: Domain[] },
): BuiltMission {
  if (def.steps) return { steps: def.steps, practiceOnly: false };
  const section = options?.section ?? def.focus?.section;
  const domains = options?.domains ?? def.focus?.domains;
  const inFocus = def.pool
    ? (q: Question) => poolMatch(def, q) && (!options?.section || q.section === options.section) && (!options?.domains || options.domains.includes(q.domain))
    : (q: Question) => (!section || q.section === section) && (!domains || domains.includes(q.domain));
  const cityPref = (q: Question) => (q.city === def.city ? 1 : 0);
  const review: StepDef = { kind: 'review', id: 'review' };

  switch (def.kind) {
    case 'vocab-hunt':
      return { steps: [{ kind: 'vocab', id: 'vocab', items: [] }], practiceOnly: false };

    case 'review': {
      const open = Object.values(d.reviews)
        .filter((r) => r.status === 'open' && d.runs[r.createdInRun]?.completedAt && r.createdInRun !== d.activeRunId)
        .sort((a, b) => a.dueAt - b.dueAt)
        .slice(0, 3);
      const steps: StepDef[] = [];
      const used = new Set<string>();
      for (const rv of open) {
        for (const qid of rv.missedQids.slice(0, 2)) {
          const q = ctx.bank.get(qid);
          if (q && d.questions[qid]?.status !== 'credited') { steps.push(qStep(q, { reviewFor: rv.id })); used.add(qid); }
        }
        const fresh = freshQuestions(d, ctx, (q) => q.skill === rv.skill && !used.has(q.id));
        const fallback = fresh.length ? fresh : freshQuestions(d, ctx, (q) => q.domain === rv.domain && !used.has(q.id));
        const f = pick(fallback, 1, rand, d)[0];
        if (f) { steps.push(qStep(f, { reviewFor: rv.id })); used.add(f.id); }
      }
      steps.unshift(...transferSteps(d, ctx).filter((s) => s.kind === 'question' && !used.has(s.qid)));
      // Top up so a review session can still count as an active day.
      const need = Math.max(0, 5 - steps.length);
      if (need && steps.length) {
        const weakest = open[0]?.domain;
        const extra = pick(freshQuestions(d, ctx, (q) => !used.has(q.id) && (!weakest || q.domain === weakest)), need, rand, d);
        const extra2 = extra.length < need ? pick(freshQuestions(d, ctx, (q) => !used.has(q.id) && !extra.includes(q)), need - extra.length, rand, d) : [];
        steps.push(...[...extra, ...extra2].map((q) => qStep(q)));
      }
      if (!steps.length) return { steps: [], practiceOnly: false, emptyReason: 'Nothing is due for review. Mistakes from finished missions appear here.' };
      return { steps: [...steps, review], practiceOnly: false };
    }

    case 'targeted': {
      const rem = section ? d.trials[section].remediation : undefined;
      const doms = rem?.domains ?? domains;
      const pool = freshQuestions(d, ctx, (q) => (!section || q.section === section) && (!doms || doms.includes(q.domain)));
      let qs = pick(pool, 10, rand, d);
      let practiceOnly = false;
      if (qs.length < 10) {
        const replay = ctx.bank.list().filter((q) => q.pool === 'practice' && (!section || q.section === section) && (!doms || doms.includes(q.domain)) && !qs.includes(q));
        qs = qs.concat(pick(replay, 10 - qs.length, rand, d));
        practiceOnly = qs.every((q) => d.questions[q.id]);
      }
      return { steps: [...qs.map((q) => qStep(q)), review], practiceOnly };
    }

    default: {
      const counts: Record<string, { n: number; sections?: [Section, number][] }> = {
        'skill-quest': { n: 5 },
        'evidence-duel': { n: 5 },
        mixed: { n: 6, sections: [['math', 3], ['rw', 3]] },
        boss: { n: 8, sections: [['math', 4], ['rw', 4]] },
        timed: { n: 5 },
      };
      const base = counts[def.kind] ?? { n: 5 };
      const spec = def.pool?.count ? { n: Math.max(1, Math.min(30, def.pool.count)) } : base;
      const prefer = (q: Question) =>
        cityPref(q) +
        (def.kind === 'boss' ? DIFF_ORDER[q.difficulty] * 0.6 : 0) +
        (def.kind === 'evidence-duel' && (q.presentation?.kind === 'evidence-duel' || q.presentation?.kind === 'debate') ? 2 : 0) +
        (def.kind === 'evidence-duel' && q.domain === 'information-ideas' ? 1 : 0) +
        rand() * 0.5;
      const transfers = transferSteps(d, ctx, section);
      const usedT = new Set(transfers.map((s) => (s as { qid: string }).qid));
      let qs: Question[] = [];
      if (spec.sections && !section) {
        for (const [sec, n] of spec.sections) qs.push(...pick(freshQuestions(d, ctx, (q) => q.section === sec && !usedT.has(q.id)), n, rand, d, prefer));
      } else {
        const filter = def.kind === 'evidence-duel' ? (q: Question) => q.section === 'rw' && inFocus(q) : inFocus;
        qs = pick(freshQuestions(d, ctx, (q) => filter(q) && !usedT.has(q.id)), spec.n - transfers.length, rand, d, prefer);
      }
      if (qs.length + transfers.length === 0) {
        // Out of fresh material: offer a clearly labelled practice-only replay.
        const replay = ctx.bank.list().filter((q) => q.pool === 'practice' && inFocus(q) && (def.kind !== 'evidence-duel' || q.section === 'rw'));
        const r = pick(replay, spec.n, rand, d, prefer);
        if (!r.length) return { steps: [], practiceOnly: false, emptyReason: 'No questions match this mission.' };
        return { steps: [...r.map((q) => qStep(q)), review], practiceOnly: true };
      }
      return { steps: [...transfers, ...qs.map((q) => qStep(q)), review], practiceOnly: false };
    }
  }
}

// ---------------------------------------------------------------------------
// Previews

export interface MissionPreview {
  def: MissionDef;
  questionCount: number;
  freshAvailable: number;
  xpEstimate: number;
  countsAsDay: boolean;
  completed: boolean;
  status: 'new' | 'done' | 'replay' | 'empty';
}

export function previewMission(def: MissionDef, d: PlayerState, ctx: GameContext): MissionPreview {
  const completed = d.completedMissions.includes(def.id);
  let qids: string[] = [];
  let fresh = 0;
  if (def.steps) {
    qids = def.steps.filter((s) => s.kind === 'question').map((s) => (s as { qid: string }).qid);
    fresh = qids.filter((id) => !d.questions[id]).length;
  } else if (def.kind === 'vocab-hunt') {
    return { def, questionCount: 0, freshAvailable: 0, xpEstimate: 0, countsAsDay: false, completed, status: 'new' };
  } else {
    const section = def.focus?.section;
    const doms = def.focus?.domains;
    const n = def.kind === 'boss' ? 8 : def.kind === 'mixed' ? 6 : 5;
    if (def.kind === 'review') {
      const open = Object.values(d.reviews).filter((r) => r.status === 'open' && d.runs[r.createdInRun]?.completedAt).length;
      fresh = Math.min(open * 2, 9);
    } else {
      fresh = Math.min(n, freshQuestions(d, ctx, (q) => (!section || q.section === section) && (!doms || doms.includes(q.domain)) && (def.kind !== 'evidence-duel' || q.section === 'rw')).length);
    }
    qids = new Array(Math.max(fresh, n)).fill('');
  }
  const qCount = qids.length;
  const avg = def.difficulty === 'hard' ? BASE_XP.hard : def.difficulty === 'medium' ? BASE_XP.medium : BASE_XP.easy;
  const status: MissionPreview['status'] = def.steps ? (completed ? 'replay' : 'new') : fresh === 0 ? (def.kind === 'review' ? 'empty' : 'replay') : 'new';
  return {
    def,
    questionCount: qCount,
    freshAvailable: fresh,
    xpEstimate: status === 'replay' ? 0 : Math.round(avg * Math.min(fresh, qCount) * 1.25),
    countsAsDay: status !== 'replay' && Math.min(fresh, qCount) >= 5,
    completed,
    status,
  };
}
