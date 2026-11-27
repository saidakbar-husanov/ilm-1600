// The game's rules as one Owner-editable object. The live game, the admin simulator and the
// "Why is this locked?" tool all read the same values through the engine's own functions.
import { setGameRules, MIN_SCORED_FOR_DAY, REMEDIATION_REQUIRED, TRIAL_PASS, TRIAL_PER_DOMAIN, TRIAL_SIZE } from './game';
import { ANCHORS, BONUS_CAP, BONUS_WEIGHTS, PRE_TRIAL_CAP, REQUIRED_DAYS, REQUIRED_DISTINCT, setLevelRules } from './levels';
import { BASE_XP, COMEBACK_XP, MAX_MULTIPLIER, setXpRules, STREAK_GROWTH } from './rules';

export interface GameRules {
  anchors: [number, number][];
  requiredDistinct: number;
  requiredDays: number;
  preTrialCap: number;
  bonusCap: number;
  bonusWeights: { medium: number; hard: number };
  trialSize: number;
  trialPerDomain: number;
  trialPass: number;
  remediationRequired: number;
  minScoredForDay: number;
  baseXp: { easy: number; medium: number; hard: number };
  comebackXp: number;
  streakGrowth: number;
  maxMultiplier: number;
}

export const DEFAULT_RULES: GameRules = {
  anchors: [[0, 0], [330, 200], [760, 400], [1260, 600], [1630, 700], [2000, 790]],
  requiredDistinct: 2000, requiredDays: 60, preTrialCap: 790, bonusCap: 50, bonusWeights: { medium: 0.05, hard: 0.1 },
  trialSize: 20, trialPerDomain: 5, trialPass: 0.8, remediationRequired: 10, minScoredForDay: 5,
  baseXp: { easy: 10, medium: 20, hard: 35 }, comebackXp: 15, streakGrowth: 1.15, maxMultiplier: 4,
};

export function currentRules(): GameRules {
  return {
    anchors: ANCHORS.map(([a, b]) => [a, b] as [number, number]), requiredDistinct: REQUIRED_DISTINCT, requiredDays: REQUIRED_DAYS, preTrialCap: PRE_TRIAL_CAP,
    bonusCap: BONUS_CAP, bonusWeights: { ...BONUS_WEIGHTS }, trialSize: TRIAL_SIZE, trialPerDomain: TRIAL_PER_DOMAIN, trialPass: TRIAL_PASS,
    remediationRequired: REMEDIATION_REQUIRED, minScoredForDay: MIN_SCORED_FOR_DAY, baseXp: { ...BASE_XP }, comebackXp: COMEBACK_XP, streakGrowth: STREAK_GROWTH, maxMultiplier: MAX_MULTIPLIER,
  };
}

export function applyRules(r: GameRules) {
  setLevelRules(r);
  setGameRules(r);
  setXpRules(r);
}

/** Problems that would make the rules inconsistent; empty when they're safe to use. */
export function validateRules(r: GameRules): string[] {
  const out: string[] = [];
  const num = (v: unknown) => typeof v === 'number' && Number.isFinite(v);
  if (!Array.isArray(r.anchors) || r.anchors.length < 2) out.push('Give at least two progression anchors.');
  else {
    if (r.anchors[0][0] !== 0 || r.anchors[0][1] !== 0) out.push('The first anchor must be (0, 0).');
    for (let i = 1; i < r.anchors.length; i++) if (!(r.anchors[i][0] > r.anchors[i - 1][0] && r.anchors[i][1] > r.anchors[i - 1][1])) out.push(`Anchor ${i + 1} must be higher than anchor ${i} in both progress and level.`);
    const last = r.anchors[r.anchors.length - 1];
    if (last[0] !== r.requiredDistinct) out.push(`The last anchor's progress (${last[0]}) must equal the distinct answers required (${r.requiredDistinct}).`);
    if (last[1] !== r.preTrialCap) out.push(`The last anchor's level (${last[1]}) must equal the level reachable before the trial (${r.preTrialCap}).`);
    if (r.anchors.some(([, l]) => l % 10 !== 0)) out.push('Levels must be multiples of 10.');
  }
  if (!(r.preTrialCap < 800)) out.push('The level before the trial must stay below 800 — only a passed trial gives 800.');
  for (const [k, min, max] of [['requiredDistinct', 1, 100000], ['requiredDays', 1, 3650], ['bonusCap', 0, 1000], ['trialSize', 4, 200], ['trialPerDomain', 1, 50], ['remediationRequired', 0, 500], ['minScoredForDay', 1, 100], ['comebackXp', 0, 1000], ['maxMultiplier', 1, 100]] as const) {
    if (!num(r[k]) || r[k] < min || r[k] > max) out.push(`${k} must be between ${min} and ${max}.`);
  }
  if (num(r.trialSize) && num(r.trialPerDomain) && r.trialPerDomain * 4 !== r.trialSize) out.push('A trial covers all four domains equally: trial size must be 4 × questions per domain.');
  if (!(r.trialPass > 0.5 && r.trialPass <= 1)) out.push('Passing score must be above 50% and at most 100%.');
  if (!(r.streakGrowth >= 1 && r.streakGrowth <= 3)) out.push('Streak growth must be between 1 and 3.');
  for (const d of ['easy', 'medium', 'hard'] as const) if (!num(r.baseXp?.[d]) || r.baseXp[d] < 0) out.push(`Base XP for ${d} must be a number ≥ 0.`);
  if (!(r.bonusWeights?.medium >= 0 && r.bonusWeights?.hard >= 0)) out.push('Difficulty bonus weights must be ≥ 0.');
  return out;
}
