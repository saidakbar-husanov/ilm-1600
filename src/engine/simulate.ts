import { applyAction, createInitialState, type GameContext, type QuestionBank } from './game';
import { CITY_BANDS, REQUIRED_DISTINCT, cityForLevel, effectiveNeededFor, overallLevel, sectionStatus } from './levels';
import { rng } from './rules';
import type { CityId, Credit, Difficulty, MissionDef, PlayerState, Question, Section } from './types';
import { DOMAINS_BY_SECTION } from './types';

export type LearnerProfile = 'easy-only' | 'mixed' | 'hard-heavy';

const MIX: Record<LearnerProfile, [number, number, number]> = {
  'easy-only': [1, 0, 0],
  mixed: [0.4, 0.4, 0.2],
  'hard-heavy': [0.1, 0.3, 0.6],
};

function syntheticBank(profile: LearnerProfile, perSection: number, seed = 7): Question[] {
  const rand = rng(seed);
  const out: Question[] = [];
  for (const section of ['math', 'rw'] as Section[]) {
    const doms = DOMAINS_BY_SECTION[section];
    for (let i = 0; i < perSection; i++) {
      const x = rand();
      const [e, m] = MIX[profile];
      const difficulty: Difficulty = x < e ? 'easy' : x < e + m ? 'medium' : 'hard';
      const domain = doms[i % doms.length];
      out.push({
        id: `sim-${section}-${i}`, section, domain, skill: `${domain}-s${i % 3}`, difficulty, type: 'mc', stem: 'sim',
        choices: [{ id: 'A', text: 'a' }, { id: 'B', text: 'b' }, { id: 'C', text: 'c' }, { id: 'D', text: 'd' }],
        answer: { kind: 'choice', correct: 'A' }, explanation: { en: '', uz: '', ru: '' }, pool: 'practice', source: { origin: 'simulation' },
      });
    }
  }
  return out;
}

function bankOf(qs: Question[]): QuestionBank {
  const m = new Map(qs.map((q) => [q.id, q]));
  return { get: (id) => m.get(id), list: () => qs };
}

const SIM_MISSIONS: MissionDef[] = [
  { id: 'sim-math', city: 'tashkent', kind: 'skill-quest', title: 'sim', blurb: '', section: 'math', skills: [], difficulty: 'medium', minutes: 10, landmark: 'x', focus: { section: 'math' } },
  { id: 'sim-rw', city: 'tashkent', kind: 'skill-quest', title: 'sim', blurb: '', section: 'rw', skills: [], difficulty: 'medium', minutes: 10, landmark: 'x', focus: { section: 'rw' } },
  { id: 'sim-review', city: 'tashkent', kind: 'review', title: 'sim', blurb: '', section: 'mixed', skills: [], difficulty: 'medium', minutes: 10, landmark: 'x' },
];

export interface SimRow { day: number; math: number; rw: number; overall: number; city: CityId; mathDistinct: number; rwDistinct: number; xp: number; mathBonus: number; rwBonus: number }

/**
 * Simulates a learner who earns `perDay` distinct correct answers per section
 * each active day at `accuracy`, reviewing yesterday's misses first.
 */
export function simulateLearner(profile: LearnerProfile, opts: { days?: number; perDay?: number; accuracy?: number; seed?: number } = {}): SimRow[] {
  const days = opts.days ?? 62;
  const perDay = opts.perDay ?? 34;
  const accuracy = opts.accuracy ?? 0.85;
  const bank = bankOf(syntheticBank(profile, perDay * days + 400, opts.seed ?? 7));
  const rand = rng(`${profile}-${opts.seed ?? 1}`);
  const t0 = Date.UTC(2026, 0, 5, 6, 0, 0);
  let state = createInitialState('sim', t0, 'Asia/Tashkent');
  const rows: SimRow[] = [];
  let seq = 0;
  for (let day = 1; day <= days; day++) {
    let now = t0 + (day - 1) * 86400000;
    const ctx = (): GameContext => ({ bank, missions: SIM_MISSIONS, now: (now += 60000) });
    const run = (missionId: string) => {
      const runId = `r${seq++}`;
      state = applyAction(state, { type: 'startMission', missionId, runId }, ctx(), true).state;
      const r = state.runs[runId];
      if (!r) return 0;
      let correct = 0;
      for (const s of r.steps) {
        if (s.kind !== 'question') continue;
        const ok = rand() < accuracy;
        const res = applyAction(state, { type: 'submitAnswer', attemptId: `a${seq++}`, runId, stepId: s.id, qid: s.qid, response: ok ? 'A' : 'B' }, ctx(), true);
        state = res.state;
        if (res.result.ok && res.result.kind === 'feedback' && res.result.feedback.attempt.credited) correct++;
      }
      for (const a of Object.values(state.attempts)) if (a.runId === runId && !a.correct) state.runs[runId].reviewed.push(a.attemptId);
      state = applyAction(state, { type: 'completeMission', runId }, ctx(), true).state;
      return correct;
    };
    const start = { math: sectionStatus(state, 'math').counts.distinct, rw: sectionStatus(state, 'rw').counts.distinct };
    run('sim-review');
    for (const sec of ['math', 'rw'] as Section[]) {
      let guard = 0;
      while (sectionStatus(state, sec).counts.distinct - start[sec] < perDay && guard++ < 40) run(sec === 'math' ? 'sim-math' : 'sim-rw');
    }
    const m = sectionStatus(state, 'math');
    const r = sectionStatus(state, 'rw');
    rows.push({ day, math: m.level, rw: r.level, overall: m.level + r.level, city: cityForLevel(m.level + r.level), mathDistinct: m.counts.distinct, rwDistinct: r.counts.distinct, xp: state.xp, mathBonus: m.bonus, rwBonus: r.bonus });
  }
  return rows;
}

export function firstDayInCity(rows: SimRow[]): Partial<Record<CityId, number>> {
  const out: Partial<Record<CityId, number>> = {};
  for (const r of rows) if (out[r.city] === undefined) out[r.city] = r.day;
  return out;
}

// ---------------------------------------------------------------------------
// Developer-preview sandbox presets. Synthetic credit ids never collide with real questions.

export type SandboxPreset = 'fresh' | 'tashkent-mid' | 'astana' | 'dubai' | 'london' | 'newyork' | 'trial-ready' | 'days-59' | 'correct-1999';

export const SANDBOX_PRESETS: { id: SandboxPreset; label: string }[] = [
  { id: 'fresh', label: 'Fresh student (Tashkent)' },
  { id: 'tashkent-mid', label: 'Tashkent, day 6' },
  { id: 'astana', label: 'Astana unlocked (Journey 410, day 11)' },
  { id: 'dubai', label: 'Dubai unlocked (Journey 810, day 24)' },
  { id: 'london', label: 'London unlocked (Journey 1210, day 39)' },
  { id: 'newyork', label: 'New York unlocked (Journey 1410, day 50)' },
  { id: 'trial-ready', label: 'Trials unlocked (60 days, 2,000 + 2,000)' },
  { id: 'days-59', label: 'Gate check: 59 days, 2,000 + 2,000' },
  { id: 'correct-1999', label: 'Gate check: 60 days, Math 1,999' },
];

/** Adds `n` more synthetic credits to a section (easy only, so levels are exact). */
function addSyntheticCredits(s: PlayerState, section: Section, n: number, at: number) {
  let i = Object.keys(s.credits).filter((k) => k.startsWith(`synthetic-${section}-`)).length;
  for (let k = 0; k < n; k++, i++) {
    const c: Credit = { section, difficulty: 'easy', at, via: 'first' };
    s.credits[`synthetic-${section}-${i}`] = c;
  }
}

function distinctForLevel(level: number): number {
  return Math.ceil(effectiveNeededFor(level) - 1e-9);
}

export function buildSandboxState(preset: SandboxPreset, now: number, signatureByCity: Record<CityId, string>): PlayerState {
  const s = createInitialState('sandbox', now - 70 * 86400000, 'Asia/Tashkent');
  s.sandbox = true;
  s.onboarding = { seenIntro: true, seenLevelNote: true };
  s.settings.character = preset === 'fresh' ? '' : 'ruxshona';
  s.settings.avatar = '#c2413a';
  const setDays = (n: number) => {
    s.activeDays = [];
    for (let i = n; i >= 1; i--) {
      const d = new Date(now - i * 86400000);
      s.activeDays.push(d.toISOString().slice(0, 10));
    }
  };
  const band = (city: CityId) => CITY_BANDS.find((b) => b.city === city)!;
  const reach = (city: CityId, days: number) => {
    const target = band(city).min;
    const math = Math.floor(target / 2 / 10) * 10;
    addSyntheticCredits(s, 'math', distinctForLevel(math), now - 86400000);
    addSyntheticCredits(s, 'rw', distinctForLevel(target - math), now - 86400000);
    while (overallLevel(s) < target) addSyntheticCredits(s, 'rw', 1, now);
    setDays(days);
    const order: CityId[] = ['tashkent', 'astana', 'dubai', 'london', 'newyork'];
    for (const c of order.slice(0, order.indexOf(city))) s.completedMissions.push(signatureByCity[c]);
    s.location = { city, landmark: '' };
  };
  switch (preset) {
    case 'fresh':
      s.onboarding = { seenIntro: false, seenLevelNote: false };
      break;
    case 'tashkent-mid':
      addSyntheticCredits(s, 'math', 180, now - 86400000);
      addSyntheticCredits(s, 'rw', 150, now - 86400000);
      setDays(6);
      break;
    case 'astana': reach('astana', 11); break;
    case 'dubai': reach('dubai', 24); break;
    case 'london': reach('london', 39); break;
    case 'newyork': reach('newyork', 50); break;
    case 'trial-ready':
    case 'days-59':
    case 'correct-1999': {
      addSyntheticCredits(s, 'math', preset === 'correct-1999' ? REQUIRED_DISTINCT - 1 : REQUIRED_DISTINCT, now - 86400000);
      addSyntheticCredits(s, 'rw', REQUIRED_DISTINCT, now - 86400000);
      setDays(preset === 'days-59' ? 59 : 60);
      for (const c of ['tashkent', 'astana', 'dubai', 'london'] as CityId[]) s.completedMissions.push(signatureByCity[c]);
      s.location = { city: 'newyork', landmark: '' };
      break;
    }
  }
  return s;
}
