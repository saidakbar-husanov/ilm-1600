import type { CityId, Credit, PlayerState, Section } from './types';

/** Per-section pacing anchors: [effective progress, section level]. */
export const ANCHORS: [number, number][] = [
  [0, 0],
  [330, 200],
  [760, 400],
  [1260, 600],
  [1630, 700],
  [2000, 790],
];

// Live, Owner-editable rule values (see engine/config.ts). Defaults are the specification's.
export let REQUIRED_DISTINCT = 2000;
export let REQUIRED_DAYS = 60;
export let PRE_TRIAL_CAP = 790;
export let BONUS_CAP = 50;
export const BONUS_WEIGHTS = { medium: 0.05, hard: 0.1 };
export function setLevelRules(r: { anchors: [number, number][]; requiredDistinct: number; requiredDays: number; preTrialCap: number; bonusCap: number; bonusWeights: { medium: number; hard: number } }) {
  ANCHORS.splice(0, ANCHORS.length, ...r.anchors.map(([a, b]) => [a, b] as [number, number]));
  REQUIRED_DISTINCT = r.requiredDistinct; REQUIRED_DAYS = r.requiredDays; PRE_TRIAL_CAP = r.preTrialCap; BONUS_CAP = r.bonusCap;
  Object.assign(BONUS_WEIGHTS, r.bonusWeights);
}

export interface SectionCounts {
  distinct: number;
  easy: number;
  medium: number;
  hard: number;
}

export function countsFromCredits(credits: Record<string, Credit>, section: Section): SectionCounts {
  const c: SectionCounts = { distinct: 0, easy: 0, medium: 0, hard: 0 };
  for (const k in credits) {
    const cr = credits[k];
    if (cr.section !== section) continue;
    c.distinct++;
    c[cr.difficulty]++;
  }
  return c;
}

/** Both sections in a single pass over the credits. */
export function countsBoth(credits: Record<string, Credit>): Record<Section, SectionCounts> {
  const out: Record<Section, SectionCounts> = { math: { distinct: 0, easy: 0, medium: 0, hard: 0 }, rw: { distinct: 0, easy: 0, medium: 0, hard: 0 } };
  for (const k in credits) {
    const cr = credits[k];
    const c = out[cr.section];
    c.distinct++;
    c[cr.difficulty]++;
  }
  return out;
}

export function levelFor(c: SectionCounts, trialPassed: boolean): number {
  return trialPassed ? 800 : levelFromEffective(c.distinct + difficultyBonus(c));
}

/** Bonus for harder work, capped at 50 question-equivalents. Used for map progression only. */
export function difficultyBonus(c: SectionCounts): number {
  return Math.min(BONUS_CAP, BONUS_WEIGHTS.medium * c.medium + BONUS_WEIGHTS.hard * c.hard);
}

export function effectiveProgress(c: SectionCounts): number {
  return c.distinct + difficultyBonus(c);
}

/** Raw (unrounded) level from effective progress, by linear interpolation between anchors. */
export function rawLevel(effective: number): number {
  if (effective <= 0) return 0;
  for (let i = 1; i < ANCHORS.length; i++) {
    const [e0, l0] = ANCHORS[i - 1];
    const [e1, l1] = ANCHORS[i];
    if (effective <= e1) return l0 + ((effective - e0) * (l1 - l0)) / (e1 - e0);
  }
  return PRE_TRIAL_CAP;
}

/** Level rounded down to a multiple of 10. Tolerates float noise at exact anchors. */
export function levelFromEffective(effective: number): number {
  const raw = rawLevel(effective);
  return Math.min(PRE_TRIAL_CAP, Math.floor(raw / 10 + 1e-9) * 10);
}

/** Smallest effective progress that reaches `level` (level must be a multiple of 10, <= 790). */
export function effectiveNeededFor(level: number): number {
  if (level <= 0) return 0;
  for (let i = 1; i < ANCHORS.length; i++) {
    const [e0, l0] = ANCHORS[i - 1];
    const [e1, l1] = ANCHORS[i];
    if (level <= l1) return e0 + ((level - l0) * (e1 - e0)) / (l1 - l0);
  }
  return Infinity;
}

export interface SectionStatus {
  section: Section;
  counts: SectionCounts;
  bonus: number;
  effective: number;
  level: number;
  trialPassed: boolean;
  remainingForGate: number;
  /** Correct answers (worst case: all easy, so no extra bonus) to reach the next 10-level step. */
  toNextStep: number | null;
  /** Levels gained per additional correct answer right now (for "which section to practise"). */
  levelsPerAnswer: number;
}

export function sectionStatus(state: PlayerState, section: Section): SectionStatus {
  const counts = countsFromCredits(state.credits, section);
  const bonus = difficultyBonus(counts);
  const effective = counts.distinct + bonus;
  const trialPassed = state.trials[section].passed;
  const level = trialPassed ? 800 : levelFromEffective(effective);
  let toNextStep: number | null = null;
  if (!trialPassed && level < PRE_TRIAL_CAP) {
    const need = effectiveNeededFor(level + 10);
    toNextStep = Math.max(1, Math.ceil(need - effective - 1e-9));
  }
  return {
    section,
    counts,
    bonus,
    effective,
    level,
    trialPassed,
    remainingForGate: Math.max(0, REQUIRED_DISTINCT - counts.distinct),
    toNextStep,
    levelsPerAnswer: slopeAt(effective),
  };
}

function slopeAt(effective: number): number {
  for (let i = 1; i < ANCHORS.length; i++) {
    const [e0, l0] = ANCHORS[i - 1];
    const [e1, l1] = ANCHORS[i];
    if (effective < e1) return (l1 - l0) / (e1 - e0);
  }
  return 0;
}

// ---------------------------------------------------------------------------
// Cities by overall Journey Level

export interface CityBand { city: CityId; min: number; max: number; days: string }

export const CITY_BANDS: CityBand[] = [
  { city: 'tashkent', min: 0, max: 400, days: '1–10' },
  { city: 'astana', min: 410, max: 800, days: '11–23' },
  { city: 'dubai', min: 810, max: 1200, days: '24–38' },
  { city: 'london', min: 1210, max: 1400, days: '39–49' },
  { city: 'newyork', min: 1410, max: 1600, days: '50–60+' },
];

export function overallLevel(state: PlayerState): number {
  return sectionStatus(state, 'math').level + sectionStatus(state, 'rw').level;
}

export function cityForLevel(overall: number): CityId {
  let c: CityId = 'tashkent';
  for (const b of CITY_BANDS) if (overall >= b.min) c = b.city;
  return c;
}

export function isCityUnlocked(state: PlayerState, city: CityId): boolean {
  const band = CITY_BANDS.find((b) => b.city === city)!;
  return overallLevel(state) >= band.min;
}

export function unlockedCities(state: PlayerState): CityId[] {
  const o = overallLevel(state);
  return CITY_BANDS.filter((b) => o >= b.min).map((b) => b.city);
}

export interface NextGoal {
  kind: 'city' | 'trials' | 'complete';
  label: string;
  city?: CityId;
  overallTarget?: number;
  levelsNeeded?: number;
  /** If done entirely in one section (worst case, easy answers). */
  mathOnly?: number;
  rwOnly?: number;
}

/** Minimal correct answers in one section to raise that section to `targetLevel`. */
export function answersToReach(st: SectionStatus, targetLevel: number): number | null {
  if (targetLevel > PRE_TRIAL_CAP) return null;
  if (st.level >= targetLevel) return 0;
  return Math.max(0, Math.ceil(effectiveNeededFor(targetLevel) - st.effective - 1e-9));
}

export function nextGoal(state: PlayerState): NextGoal {
  const m = sectionStatus(state, 'math');
  const r = sectionStatus(state, 'rw');
  const overall = m.level + r.level;
  const next = CITY_BANDS.find((b) => b.min > overall);
  if (next) {
    const levelsNeeded = next.min - overall;
    return {
      kind: 'city',
      city: next.city,
      label: `Reach Journey Level ${next.min} to unlock the next city`,
      overallTarget: next.min,
      levelsNeeded,
      mathOnly: answersToReach(m, m.level + levelsNeeded) ?? undefined,
      rwOnly: answersToReach(r, r.level + levelsNeeded) ?? undefined,
    };
  }
  if (overall >= 1600) return { kind: 'complete', label: 'Journey Level 1600 reached' };
  return { kind: 'trials', label: 'Complete both final mastery trials in New York' };
}
