import { CITY_BANDS, REQUIRED_DAYS, REQUIRED_DISTINCT, countsBoth, countsFromCredits, levelFor } from './levels';
import { COMEBACK_XP, dateKey, defaultTimeZone, isCorrect, isValidTimeZone, parseNumeric, rng, shuffle, streakMultiplier, xpFor } from './rules';
import { buildMissionSteps } from './missions';
import type {
  AttemptRecord, CityId, Domain, Lang, MissionDef, MissionRun, PlayerState, Question, ReviewAssignment,
  Section, Settings, StepDef, TrialRun, VocabMode,
} from './types';
import { DOMAINS_BY_SECTION } from './types';

export interface QuestionBank {
  get(id: string): Question | undefined;
  list(): Question[];
}

export interface GameContext {
  bank: QuestionBank;
  missions: MissionDef[];
  now: number;
  /** Active content release (server); recorded on new mission runs. */
  release?: number;
}

// Live, Owner-editable rule values (see engine/config.ts). Defaults are the specification's.
export let TRIAL_SIZE = 20;
export let TRIAL_PER_DOMAIN = 5;
export let TRIAL_PASS = 0.8;
export let REMEDIATION_REQUIRED = 10;
export let MIN_SCORED_FOR_DAY = 5;
export function setGameRules(r: { trialSize: number; trialPerDomain: number; trialPass: number; remediationRequired: number; minScoredForDay: number }) {
  TRIAL_SIZE = r.trialSize; TRIAL_PER_DOMAIN = r.trialPerDomain; TRIAL_PASS = r.trialPass; REMEDIATION_REQUIRED = r.remediationRequired; MIN_SCORED_FOR_DAY = r.minScoredForDay;
}
const REVIEW_DELAY_MS = 20 * 3600 * 1000;
const VOCAB_INTERVALS_H = [0, 0.15, 24, 72, 168, 504];

export function createInitialState(playerId: string, now: number, timeZone = defaultTimeZone()): PlayerState {
  return {
    version: 1,
    playerId,
    createdAt: now,
    timeZone: isValidTimeZone(timeZone) ? timeZone : 'UTC',
    language: 'uz',
    settings: { reducedMotion: 'auto', liteMode: 'auto', captions: true, textScale: 1, routeFocus: 'mixed', avatar: '#2350d8', character: '', device: 'auto' },
    onboarding: { seenIntro: false, seenLevelNote: false },
    location: { city: 'tashkent', landmark: 'amir-timur-square' },
    xp: 0,
    streak: 0,
    bestStreak: 0,
    questions: {},
    credits: {},
    attempts: {},
    reviews: {},
    runs: {},
    activeRunId: null,
    activeDays: [],
    dayLog: {},
    completedMissions: [],
    unlocks: [],
    pendingTransfers: [],
    trials: { math: { passed: false, runs: [], usedQids: [] }, rw: { passed: false, runs: [], usedQids: [] } },
    trialRuns: {},
    vocab: {},
    vocabAttempts: {},
    vocabPoints: 0,
    comebacks: [],
  };
}

/** Fills fields added in later builds so older saves keep working. */
export function normalizeState(raw: unknown, now: number): PlayerState | null {
  if (!raw || typeof raw !== 'object') return null;
  const s = raw as Partial<PlayerState>;
  if (s.version !== 1 || typeof s.playerId !== 'string') return null;
  const base = createInitialState(s.playerId, s.createdAt ?? now, s.timeZone);
  return {
    ...base,
    ...s,
    settings: { ...base.settings, ...(s.settings ?? {}) },
    onboarding: { ...base.onboarding, ...(s.onboarding ?? {}) },
    trials: { math: { ...base.trials.math, ...(s.trials?.math ?? {}) }, rw: { ...base.trials.rw, ...(s.trials?.rw ?? {}) } },
  } as PlayerState;
}

// ---------------------------------------------------------------------------
// Actions

export type Action =
  | { type: 'setLanguage'; lang: Lang }
  | { type: 'setSettings'; patch: Partial<Settings> }
  | { type: 'setTimeZone'; timeZone: string }
  | { type: 'setLocation'; city: CityId; landmark: string; pos?: { x: number; z: number; heading: number } }
  | { type: 'markOnboarding'; key: keyof PlayerState['onboarding'] }
  | { type: 'startMission'; missionId: string; runId: string; options?: { section?: Section; domains?: Domain[] }; steps?: StepDef[]; coop?: MissionRun['coop'] }
  | { type: 'saveStep'; runId: string; stepIndex: number; patch?: Record<string, unknown> }
  | { type: 'revealSolution'; runId: string; stepId: string }
  | { type: 'submitAnswer'; attemptId: string; runId: string; stepId: string; qid: string; response: string }
  | { type: 'reviewMistake'; runId: string; attemptId: string }
  | { type: 'completeMission'; runId: string }
  | { type: 'abandonMission'; runId: string }
  | { type: 'vocabAnswer'; attemptId: string; itemId: string; mode: VocabMode; correct: boolean }
  | { type: 'startTrial'; section: Section; trialRunId: string }
  | { type: 'submitTrialAnswer'; attemptId: string; trialRunId: string; qid: string; response: string }
  | { type: 'finishTrial'; trialRunId: string };

export interface Feedback {
  attempt: AttemptRecord;
  duplicate: boolean;
  correctAnswer: string;
  explanation: Question['explanation'];
}

export interface CompleteResult {
  scoredCount: number;
  dayCounted: boolean;
  newActiveDay: boolean;
  day: string;
  unlock?: string;
  activeDays: number;
  /** Ilm Coins earned (added by the server; never part of academic progress). */
  coins?: { lines: { label: string; coins: number }[]; total: number; balance: number; repeated?: boolean };
}

export interface TrialResult {
  run: TrialRun;
  perQuestion: { qid: string; correct: boolean; response: string; correctAnswer: string; explanation: Question['explanation'] }[];
}

export type ActionResult =
  | { ok: true; kind: 'none' }
  | { ok: true; kind: 'started'; runId: string; existing: boolean }
  | { ok: true; kind: 'feedback'; feedback: Feedback }
  | { ok: true; kind: 'revealed'; correctAnswer: string; explanation: Question['explanation'] }
  | { ok: true; kind: 'completed'; complete: CompleteResult }
  | { ok: true; kind: 'trialStarted'; trialRunId: string; existing: boolean }
  | { ok: true; kind: 'trialAnswer'; duplicate: boolean }
  | { ok: true; kind: 'trialFinished'; trial: TrialResult }
  | { ok: false; error: string; validation?: boolean };

const fail = (error: string, validation = false): ActionResult => ({ ok: false, error, validation });

/**
 * Applies one action and returns a new state. The input state is never mutated.
 * Pass `mutate: true` only for simulations that own their state object.
 */
export function applyAction(state: PlayerState, action: Action, ctx: GameContext, mutate = false): { state: PlayerState; result: ActionResult } {
  const d = mutate ? state : (structuredClone(state) as PlayerState);
  const result = reduce(d, action, ctx);
  if (!result.ok) return { state, result };
  return { state: d, result };
}

function reduce(d: PlayerState, a: Action, ctx: GameContext): ActionResult {
  const now = ctx.now;
  switch (a.type) {
    case 'setLanguage':
      if (a.lang !== 'uz' && a.lang !== 'ru') return fail('Unknown language');
      d.language = a.lang;
      return { ok: true, kind: 'none' };
    case 'setSettings': {
      const allowed: (keyof Settings)[] = ['reducedMotion', 'liteMode', 'captions', 'textScale', 'routeFocus', 'avatar', 'character', 'device', 'graphics', 'reducedCamera', 'reducedFlash', 'showFps', 'volVehicles', 'volArena', 'volAmbience', 'volUi'];
      const patch: Partial<Settings> = {};
      for (const k of allowed) if (k in a.patch) (patch as Record<string, unknown>)[k] = a.patch[k];
      if (patch.graphics !== undefined && !['auto', 'low', 'high'].includes(String(patch.graphics))) return fail('Bad graphics level', true);
      for (const k of ['reducedCamera', 'reducedFlash', 'showFps'] as const) if (patch[k] !== undefined && typeof patch[k] !== 'boolean') return fail('Bad setting', true);
      for (const k of ['volVehicles', 'volArena', 'volAmbience', 'volUi'] as const) if (patch[k] !== undefined && !(Number.isInteger(patch[k]) && (patch[k] as number) >= 0 && (patch[k] as number) <= 100)) return fail('Bad volume', true);
      if (patch.avatar !== undefined && !/^#[0-9a-fA-F]{6}$/.test(String(patch.avatar))) return fail('Bad colour', true);
      if (patch.character !== undefined && !/^[a-z]{0,20}$/.test(String(patch.character))) return fail('Bad character', true);
      d.settings = { ...d.settings, ...patch };
      return { ok: true, kind: 'none' };
    }
    case 'setTimeZone':
      if (!isValidTimeZone(a.timeZone)) return fail('Unknown time zone', true);
      d.timeZone = a.timeZone;
      return { ok: true, kind: 'none' };
    case 'setLocation':
      d.location = { city: a.city, landmark: a.landmark };
      if (a.pos && [a.pos.x, a.pos.z, a.pos.heading].every((n) => Number.isFinite(n) && Math.abs(n) < 1e5)) d.worldPos = { city: a.city, x: a.pos.x, z: a.pos.z, heading: a.pos.heading };
      return { ok: true, kind: 'none' };
    case 'markOnboarding':
      d.onboarding[a.key] = true;
      return { ok: true, kind: 'none' };
    case 'startMission':
      return startMission(d, a, ctx);
    case 'saveStep': {
      const run = d.runs[a.runId];
      if (!run || run.completedAt || run.abandonedAt) return fail('Mission is not active');
      if (a.stepIndex < 0 || a.stepIndex >= run.steps.length) return fail('Bad step');
      // Never skip past an unanswered question.
      for (let i = 0; i < a.stepIndex; i++) {
        const s = run.steps[i];
        if (s.kind === 'question' && !run.attempts[s.id]) return fail('Answer this question before moving on');
      }
      run.stepIndex = a.stepIndex;
      if (a.patch) Object.assign(run.stepState, a.patch);
      return { ok: true, kind: 'none' };
    }
    case 'revealSolution': {
      // The only way a solution reaches the client before an answer: the step
      // is marked revealed, so any answer to it is practice-only.
      const run = d.runs[a.runId];
      if (!run) return fail('No such mission');
      const step = run.steps.find((s) => s.id === a.stepId);
      if (!step || step.kind !== 'question') return fail('Not a question step');
      const q = ctx.bank.get(step.qid);
      if (!q || q.pool === 'trial') return fail('Unknown question');
      if (!run.attempts[a.stepId]) run.stepState[`reveal:${a.stepId}`] = true;
      return { ok: true, kind: 'revealed', correctAnswer: correctAnswerText(q), explanation: q.explanation };
    }
    case 'submitAnswer':
      return submitAnswer(d, a, ctx);
    case 'reviewMistake': {
      const run = d.runs[a.runId];
      if (!run) return fail('No such mission');
      if (!run.reviewed.includes(a.attemptId)) run.reviewed.push(a.attemptId);
      return { ok: true, kind: 'none' };
    }
    case 'completeMission':
      return completeMission(d, a.runId, ctx);
    case 'abandonMission': {
      const run = d.runs[a.runId];
      if (run && !run.completedAt) run.abandonedAt = now;
      if (d.activeRunId === a.runId) d.activeRunId = null;
      return { ok: true, kind: 'none' };
    }
    case 'vocabAnswer': {
      if (d.vocabAttempts[a.attemptId] !== undefined) return { ok: true, kind: 'none' };
      d.vocabAttempts[a.attemptId] = a.correct;
      const p = d.vocab[a.itemId] ?? { box: 0, dueAt: now, correct: 0, wrong: 0, lastAt: now };
      if (a.correct) {
        p.box = Math.min(5, p.box + 1);
        p.correct++;
        d.vocabPoints += a.mode === 'context' || a.mode === 'recall' ? 7 : 5;
      } else {
        p.box = 1;
        p.wrong++;
      }
      p.dueAt = now + VOCAB_INTERVALS_H[p.box] * 3600 * 1000;
      p.lastAt = now;
      d.vocab[a.itemId] = p;
      return { ok: true, kind: 'none' };
    }
    case 'startTrial':
      return startTrial(d, a.section, a.trialRunId, ctx);
    case 'submitTrialAnswer':
      return submitTrialAnswer(d, a, ctx);
    case 'finishTrial':
      return finishTrial(d, a.trialRunId, ctx);
  }
}

// ---------------------------------------------------------------------------
// Missions

function startMission(d: PlayerState, a: Extract<Action, { type: 'startMission' }>, ctx: GameContext): ActionResult {
  if (d.runs[a.runId]) {
    d.activeRunId = a.runId;
    return { ok: true, kind: 'started', runId: a.runId, existing: true };
  }
  const def = ctx.missions.find((m) => m.id === a.missionId);
  if (!def) return fail('Unknown mission');
  const missing = (def.prerequisites ?? []).filter((p) => !d.completedMissions.includes(p));
  if (missing.length) {
    const names = missing.map((p) => ctx.missions.find((m) => m.id === p)?.title ?? p);
    return fail(`Finish ${names.map((n) => `“${n}”`).join(' and ')} first.`);
  }
  if (d.activeRunId && d.runs[d.activeRunId] && !d.runs[d.activeRunId].completedAt) {
    d.runs[d.activeRunId].abandonedAt = ctx.now;
  }
  // Team runs arrive with their steps already chosen by the server (same questions for everyone).
  const built = a.steps ? { steps: a.steps, practiceOnly: false, emptyReason: undefined } : buildMissionSteps(def, d, ctx, rng(a.runId), a.options);
  if (!built.steps.some((s) => s.kind === 'question' || s.kind === 'vocab')) {
    return fail(built.emptyReason ?? 'No questions are available for this mission yet');
  }
  const replay = def.steps ? d.completedMissions.includes(def.id) : false;
  const run: MissionRun = {
    id: a.runId,
    missionId: def.id,
    kind: def.kind,
    city: def.city,
    title: def.title,
    startedAt: ctx.now,
    steps: built.steps,
    stepIndex: 0,
    stepState: {},
    attempts: {},
    reviewed: [],
    practiceOnly: replay || built.practiceOnly,
    timedSeconds: def.timedSeconds,
    ...(ctx.release ? { release: ctx.release } : {}),
    ...(a.coop ? { coop: a.coop } : {}),
  };
  d.runs[run.id] = run;
  d.activeRunId = run.id;
  d.location = { city: def.city, landmark: def.landmark };
  return { ok: true, kind: 'started', runId: run.id, existing: false };
}

function firstAttempts(d: PlayerState, run: MissionRun): AttemptRecord[] {
  const out: AttemptRecord[] = [];
  for (const s of run.steps) {
    if (s.kind !== 'question') continue;
    const id = run.attempts[s.id];
    if (id && d.attempts[id]) out.push(d.attempts[id]);
  }
  return out;
}

export function mistakesToReview(d: PlayerState, run: MissionRun): AttemptRecord[] {
  return firstAttempts(d, run).filter((a) => !a.correct && !run.reviewed.includes(a.attemptId));
}

export function scoredCount(d: PlayerState, run: MissionRun): number {
  return firstAttempts(d, run).filter((a) => a.mode === 'scored').length;
}

function completeMission(d: PlayerState, runId: string, ctx: GameContext): ActionResult {
  const run = d.runs[runId];
  if (!run) return fail('No such mission');
  const day = dateKey(run.completedAt ?? ctx.now, d.timeZone);
  if (run.completedAt) {
    return { ok: true, kind: 'completed', complete: { scoredCount: scoredCount(d, run), dayCounted: !!run.countedDay, newActiveDay: false, day, activeDays: d.activeDays.length } };
  }
  if (run.abandonedAt) return fail('This mission was left unfinished');
  for (const s of run.steps) {
    if (s.kind === 'question' && !run.attempts[s.id]) return fail('Some questions are still unanswered');
  }
  if (mistakesToReview(d, run).length) return fail('Review your mistakes to finish the mission');
  run.completedAt = ctx.now;
  if (d.activeRunId === runId) d.activeRunId = null;
  const scored = scoredCount(d, run);
  const dayCounted = scored >= MIN_SCORED_FOR_DAY;
  let newActiveDay = false;
  if (dayCounted) {
    run.countedDay = day;
    if (!d.activeDays.includes(day)) {
      d.activeDays.push(day);
      d.activeDays.sort();
      newActiveDay = true;
    }
  }
  const log = d.dayLog[day] ?? { missions: 0, scored: 0 };
  log.missions++;
  log.scored += scored;
  d.dayLog[day] = log;
  const def = ctx.missions.find((m) => m.id === run.missionId);
  let unlock: string | undefined;
  if (!run.practiceOnly && def) {
    if (!d.completedMissions.includes(def.id)) d.completedMissions.push(def.id);
    if (def.unlocks && !d.unlocks.includes(def.unlocks)) {
      d.unlocks.push(def.unlocks);
      unlock = def.unlocks;
    }
    if (def.schedulesTransfer && !d.questions[def.schedulesTransfer.qid] && !d.pendingTransfers.some((t) => t.qid === def.schedulesTransfer!.qid)) {
      d.pendingTransfers.push({ ...def.schedulesTransfer, after: ctx.now });
    }
  }
  return { ok: true, kind: 'completed', complete: { scoredCount: scored, dayCounted, newActiveDay, day, unlock, activeDays: d.activeDays.length } };
}

// ---------------------------------------------------------------------------
// Submissions

export function validateResponse(q: Question, response: string): string | null {
  if (q.type === 'mc') {
    const r = response.trim().toUpperCase();
    if (!q.choices?.some((c) => c.id === r)) return 'Choose one of the answers.';
    return null;
  }
  const p = parseNumeric(response);
  return p.ok ? null : p.error;
}

export function correctAnswerText(q: Question): string {
  return q.answer.kind === 'choice' ? q.answer.correct : q.answer.accepted[0];
}

function feedbackFor(d: PlayerState, attemptId: string, ctx: GameContext, duplicate: boolean): ActionResult {
  const attempt = d.attempts[attemptId];
  const q = ctx.bank.get(attempt.qid)!;
  return { ok: true, kind: 'feedback', feedback: { attempt, duplicate, correctAnswer: correctAnswerText(q), explanation: q.explanation } };
}

function submitAnswer(d: PlayerState, a: Extract<Action, { type: 'submitAnswer' }>, ctx: GameContext): ActionResult {
  // Idempotency: the same attempt id always yields the same stored result.
  if (d.attempts[a.attemptId]) return feedbackFor(d, a.attemptId, ctx, true);
  const run = d.runs[a.runId];
  if (!run || run.completedAt || run.abandonedAt) return fail('This mission is not active');
  const step = run.steps.find((s): s is Extract<StepDef, { kind: 'question' }> => s.id === a.stepId && s.kind === 'question');
  if (!step || step.qid !== a.qid) return fail('Question does not belong to this step');
  const q = ctx.bank.get(a.qid);
  if (!q) return fail('Unknown question');
  if (q.pool === 'trial') return fail('Trial questions are only available in a final trial');
  const invalid = validateResponse(q, a.response);
  if (invalid) return fail(invalid, true);

  const now = ctx.now;
  const correct = isCorrect(q.answer, a.response);
  const rec = d.questions[q.id];
  const isRetry = !!run.attempts[step.id];
  const revealed = run.stepState[`reveal:${step.id}`] === true;

  let practiceReason: string | undefined;
  if (isRetry) practiceReason = 'Retry after feedback — practice only';
  else if (run.practiceOnly) practiceReason = 'Replay — practice only';
  else if (revealed) practiceReason = 'Solution revealed before answering — practice only';
  else if (rec?.status === 'credited') practiceReason = 'Already counted — practice only';
  else if (rec && (rec.status === 'missed' || rec.status === 'revealed')) {
    if (!(run.kind === 'review' && rec.missedInRun !== run.id)) practiceReason = 'Seen before — it can count in a later review session';
  }

  const counts = countsBoth(d.credits);
  const lv = (sec: Section) => levelFor(counts[sec], d.trials[sec].passed);
  const before = { math: lv('math'), rw: lv('rw'), overall: lv('math') + lv('rw') };
  const attempt: AttemptRecord = {
    attemptId: a.attemptId, qid: q.id, runId: run.id, stepId: step.id, at: now, response: a.response.trim(),
    correct, mode: practiceReason ? 'practice' : 'scored', credited: false, xp: 0, multiplier: 1,
    streakAfter: d.streak, practiceReason,
  };

  // Question record (first sight or update)
  const qr = rec ?? { qid: q.id, section: q.section, domain: q.domain, skill: q.skill, difficulty: q.difficulty, attempts: 0, firstAt: now, lastAt: now, status: 'missed' as const };
  qr.attempts++;
  qr.lastAt = now;

  if (!practiceReason) {
    if (correct) {
      d.streak++;
      d.bestStreak = Math.max(d.bestStreak, d.streak);
      attempt.multiplier = streakMultiplier(d.streak);
      attempt.xp = xpFor(q.difficulty, d.streak);
      d.xp += attempt.xp;
      attempt.credited = true;
      d.credits[q.id] = { section: q.section, difficulty: q.difficulty, at: now, via: rec ? 'review' : 'first' };
      qr.status = 'credited';
      delete qr.missedInRun;
      // Comeback: a fresh question on a previously missed skill, solved in a later review session.
      if (step.reviewFor && !rec) {
        const rv = d.reviews[step.reviewFor];
        if (rv && rv.status === 'open' && run.kind === 'review' && rv.createdInRun !== run.id && run.startedAt >= rv.createdAt &&
            (q.skill === rv.skill || q.domain === rv.domain)) {
          rv.status = 'resolved';
          rv.resolvedAt = now;
          rv.resolvedBy = q.id;
          d.xp += COMEBACK_XP;
          attempt.comeback = { reviewId: rv.id, skill: rv.skill, xp: COMEBACK_XP };
          d.comebacks.push({ reviewId: rv.id, skill: rv.skill, at: now });
        }
      }
      d.pendingTransfers = d.pendingTransfers.filter((t) => t.qid !== q.id);
    } else {
      d.streak = 0;
      qr.status = 'missed';
      qr.missedInRun = run.id;
      openReview(d, q, run.id, now);
    }
    attempt.streakAfter = d.streak;
  } else if (!rec && revealed) {
    // First sight, but the solution was shown: no credit now, reviewable later.
    qr.status = 'revealed';
    qr.missedInRun = run.id;
    openReview(d, q, run.id, now);
  }
  d.questions[q.id] = qr;

  // Targeted practice after a failed trial
  const rem = d.trials[q.section].remediation;
  if (rem && correct && !revealed && !isRetry && rem.domains.includes(q.domain) && (attempt.mode === 'scored' || run.kind === 'targeted')) {
    rem.progress = Math.min(rem.required, rem.progress + 1);
  }

  if (attempt.credited) {
    counts[q.section].distinct++;
    counts[q.section][q.difficulty]++;
  }
  const afterLevel = lv(q.section);
  if (afterLevel !== before[q.section]) attempt.levelChange = { section: q.section, from: before[q.section], to: afterLevel };
  const afterOverall = lv('math') + lv('rw');
  const crossed = CITY_BANDS.find((b) => before.overall < b.min && afterOverall >= b.min);
  if (crossed) attempt.cityUnlocked = crossed.city;

  d.attempts[attempt.attemptId] = attempt;
  if (!isRetry) run.attempts[step.id] = attempt.attemptId;
  return feedbackFor(d, attempt.attemptId, ctx, false);
}

function openReview(d: PlayerState, q: Question, runId: string, now: number) {
  const open = Object.values(d.reviews).find((r) => r.status === 'open' && r.skill === q.skill && r.section === q.section);
  if (open) {
    if (!open.missedQids.includes(q.id)) open.missedQids.push(q.id);
    return;
  }
  const n = Object.values(d.reviews).filter((r) => r.skill === q.skill).length + 1;
  const rv: ReviewAssignment = {
    id: `rev:${q.section}:${q.skill}:${n}`,
    section: q.section, domain: q.domain, skill: q.skill,
    missedQids: [q.id], createdAt: now, createdInRun: runId, dueAt: now + REVIEW_DELAY_MS, status: 'open',
  };
  d.reviews[rv.id] = rv;
}

// ---------------------------------------------------------------------------
// Final mastery trials

export interface TrialGate {
  section: Section;
  unlocked: boolean;
  passed: boolean;
  days: number;
  distinct: number;
  needDays: number;
  needDistinct: number;
  remediation?: { domains: Domain[]; required: number; progress: number };
  reasons: string[];
}

export function trialGate(d: PlayerState, section: Section): TrialGate {
  const days = d.activeDays.length;
  const distinct = countsFromCredits(d.credits, section).distinct;
  const t = d.trials[section];
  const reasons: string[] = [];
  if (days < REQUIRED_DAYS) reasons.push(`${REQUIRED_DAYS - days} more active study day${REQUIRED_DAYS - days === 1 ? '' : 's'}`);
  if (distinct < REQUIRED_DISTINCT) reasons.push(`${REQUIRED_DISTINCT - distinct} more distinct correct answer${REQUIRED_DISTINCT - distinct === 1 ? '' : 's'}`);
  if (t.remediation && t.remediation.progress < t.remediation.required) {
    reasons.push(`targeted practice: ${t.remediation.required - t.remediation.progress} more correct in ${t.remediation.domains.join(', ')}`);
  }
  return {
    section, passed: t.passed, days, distinct,
    needDays: Math.max(0, REQUIRED_DAYS - days), needDistinct: Math.max(0, REQUIRED_DISTINCT - distinct),
    remediation: t.remediation, reasons,
    unlocked: !t.passed && reasons.length === 0,
  };
}

function startTrial(d: PlayerState, section: Section, trialRunId: string, ctx: GameContext): ActionResult {
  if (d.trialRuns[trialRunId]) return { ok: true, kind: 'trialStarted', trialRunId, existing: true };
  const gate = trialGate(d, section);
  if (gate.passed) return fail('This trial is already passed');
  if (!gate.unlocked) return fail(`Trial locked: ${gate.reasons.join('; ')}`);
  const used = new Set(d.trials[section].usedQids);
  const rand = rng(trialRunId);
  const picked: string[] = [];
  for (const dom of DOMAINS_BY_SECTION[section]) {
    const pool = ctx.bank.list().filter((q) => q.pool === 'trial' && q.section === section && q.domain === dom && !used.has(q.id));
    if (pool.length < TRIAL_PER_DOMAIN) return fail(`Not enough fresh trial questions in reserve for ${dom} (${pool.length}/${TRIAL_PER_DOMAIN}). Import more trial items.`);
    picked.push(...shuffle(pool, rand).slice(0, TRIAL_PER_DOMAIN).map((q) => q.id));
  }
  const run: TrialRun = { id: trialRunId, section, startedAt: ctx.now, qids: shuffle(picked, rand), answers: {} };
  d.trialRuns[run.id] = run;
  const t = d.trials[section];
  t.runs.push(run.id);
  t.usedQids.push(...picked);
  delete t.remediation;
  return { ok: true, kind: 'trialStarted', trialRunId, existing: false };
}

function submitTrialAnswer(d: PlayerState, a: Extract<Action, { type: 'submitTrialAnswer' }>, ctx: GameContext): ActionResult {
  if (d.attempts[a.attemptId]) return { ok: true, kind: 'trialAnswer', duplicate: true };
  const run = d.trialRuns[a.trialRunId];
  if (!run || run.finishedAt) return fail('Trial is not active');
  if (!run.qids.includes(a.qid)) return fail('Question is not part of this trial');
  if (run.answers[a.qid]) return fail('Already answered');
  const q = ctx.bank.get(a.qid);
  if (!q) return fail('Unknown question');
  const invalid = validateResponse(q, a.response);
  if (invalid) return fail(invalid, true);
  const correct = isCorrect(q.answer, a.response);
  run.answers[a.qid] = { attemptId: a.attemptId, response: a.response.trim(), correct };
  d.attempts[a.attemptId] = {
    attemptId: a.attemptId, qid: q.id, runId: run.id, stepId: q.id, at: ctx.now, response: a.response.trim(), correct,
    mode: 'trial', credited: false, xp: 0, multiplier: 1, streakAfter: d.streak,
  };
  d.questions[q.id] = d.questions[q.id] ?? { qid: q.id, section: q.section, domain: q.domain, skill: q.skill, difficulty: q.difficulty, attempts: 0, firstAt: ctx.now, lastAt: ctx.now, status: 'trial' };
  d.questions[q.id].attempts++;
  return { ok: true, kind: 'trialAnswer', duplicate: false };
}

function finishTrial(d: PlayerState, trialRunId: string, ctx: GameContext): ActionResult {
  const run = d.trialRuns[trialRunId];
  if (!run) return fail('No such trial');
  if (!run.finishedAt) {
    if (run.qids.some((id) => !run.answers[id])) return fail('Answer every question before finishing');
    const score = run.qids.filter((id) => run.answers[id].correct).length;
    run.score = score;
    run.passed = score / run.qids.length >= TRIAL_PASS;
    run.finishedAt = ctx.now;
    const t = d.trials[run.section];
    if (run.passed) {
      t.passed = true;
      t.passedAt = ctx.now;
    } else {
      const misses = new Map<Domain, number>();
      for (const id of run.qids) {
        if (!run.answers[id].correct) {
          const dom = ctx.bank.get(id)!.domain;
          misses.set(dom, (misses.get(dom) ?? 0) + 1);
        }
      }
      const domains = [...misses.entries()].sort((x, y) => y[1] - x[1]).map(([k]) => k);
      t.remediation = { domains, required: REMEDIATION_REQUIRED, progress: 0, assignedAt: ctx.now };
    }
  }
  const perQuestion = run.qids.map((id) => {
    const q = ctx.bank.get(id)!;
    return { qid: id, correct: run.answers[id].correct, response: run.answers[id].response, correctAnswer: correctAnswerText(q), explanation: q.explanation };
  });
  return { ok: true, kind: 'trialFinished', trial: { run, perQuestion } };
}
