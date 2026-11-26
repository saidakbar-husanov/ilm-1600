import type { GameContext } from './game';
import { cityForLevel, isCityUnlocked, overallLevel, sectionStatus } from './levels';
import { freshQuestions, previewMission } from './missions';
import { dateKey } from './rules';
import type { CityId, Domain, MissionDef, PlayerState, Section } from './types';
import { DOMAINS_BY_SECTION } from './types';

export const DAILY_TARGET_PER_SECTION = 34;

export interface RouteStop {
  missionId: string;
  title: string;
  minutes: number;
  reason: string;
  section: Section | 'mixed' | 'vocab';
  options?: { section?: Section; domains?: Domain[] };
}

export interface DailyRoute {
  focus: Section | 'mixed';
  today: { math: number; rw: number; day: string; counted: boolean };
  target: number;
  stops: RouteStop[];
  lagging?: { section: Section; gap: number; benefit: string };
}

export function todayCounts(d: PlayerState, now: number) {
  const day = dateKey(now, d.timeZone);
  let math = 0;
  let rw = 0;
  for (const id in d.credits) {
    const c = d.credits[id];
    if (dateKey(c.at, d.timeZone) !== day) continue;
    if (c.section === 'math') math++; else rw++;
  }
  return { math, rw, day, counted: d.activeDays.includes(day) };
}

/** Domain the learner has the most open mistakes in, else the one with the fewest credits. */
export function weakestDomain(d: PlayerState, section: Section): Domain {
  const doms = DOMAINS_BY_SECTION[section];
  const score = new Map<Domain, number>(doms.map((x) => [x, 0]));
  for (const r of Object.values(d.reviews)) if (r.status === 'open' && r.section === section) score.set(r.domain, (score.get(r.domain) ?? 0) + 10);
  const credited = new Map<Domain, number>(doms.map((x) => [x, 0]));
  for (const id in d.questions) {
    const q = d.questions[id];
    if (q.section === section && q.status === 'credited') credited.set(q.domain, (credited.get(q.domain) ?? 0) + 1);
  }
  const max = Math.max(...credited.values(), 1);
  for (const x of doms) score.set(x, (score.get(x) ?? 0) + (max - (credited.get(x) ?? 0)) / max);
  return [...score.entries()].sort((a, b) => b[1] - a[1])[0][0];
}

export function laggingSection(d: PlayerState): DailyRoute['lagging'] {
  const m = sectionStatus(d, 'math');
  const r = sectionStatus(d, 'rw');
  const gap = Math.abs(m.level - r.level);
  if (gap < 60) return undefined;
  const behind = m.level < r.level ? m : r;
  const ahead = behind === m ? r : m;
  const name = behind.section === 'math' ? 'Math' : 'English';
  const per = (x: number) => (Math.round(x * 100) / 100).toFixed(2);
  return {
    section: behind.section,
    gap,
    benefit: `${name} is ${gap} levels behind. Right now each ${name} answer is worth about ${per(behind.levelsPerAnswer)} levels, versus ${per(ahead.levelsPerAnswer)} in the other section, and it still needs ${behind.remainingForGate} answers for the 2,000 gate.`,
  };
}

export function cityMissions(ctx: GameContext, city: CityId): MissionDef[] {
  return ctx.missions.filter((m) => m.city === city);
}

/** The signature mission of the furthest unlocked city that is not yet completed. */
export function nextSignature(d: PlayerState, ctx: GameContext): MissionDef | undefined {
  const order: CityId[] = ['tashkent', 'astana', 'dubai', 'london', 'newyork'];
  for (const c of order) {
    if (!isCityUnlocked(d, c)) break;
    const sig = ctx.missions.find((m) => m.city === c && m.kind === 'signature');
    if (sig && !d.completedMissions.includes(sig.id)) return sig;
  }
  return undefined;
}

export function buildDailyRoute(d: PlayerState, ctx: GameContext, focus: Section | 'mixed' = d.settings.routeFocus): DailyRoute {
  const today = todayCounts(d, ctx.now);
  const city = d.location.city && isCityUnlocked(d, d.location.city) ? d.location.city : cityForLevel(overallLevel(d));
  const stops: RouteStop[] = [];
  const find = (kind: MissionDef['kind'], sec?: Section) =>
    ctx.missions.find((m) => m.city === city && m.kind === kind && (!sec || m.focus?.section === sec)) ??
    ctx.missions.find((m) => m.kind === kind && (!sec || m.focus?.section === sec));

  // 1. Recent mistakes / due reviews
  const dueReviews = Object.values(d.reviews).filter((r) => r.status === 'open' && d.runs[r.createdInRun]?.completedAt && (focus === 'mixed' || r.section === focus));
  if (dueReviews.length) {
    const rev = find('review');
    if (rev) stops.push({ missionId: rev.id, title: 'Spaced review', minutes: 8, reason: `${dueReviews.length} skill${dueReviews.length > 1 ? 's' : ''} to recover: ${dueReviews.slice(0, 2).map((r) => r.skill.replace(/-/g, ' ')).join(', ')}`, section: 'mixed' });
  }
  // 2. Story progress
  const sig = nextSignature(d, ctx);
  if (sig) stops.push({ missionId: sig.id, title: sig.title, minutes: sig.minutes, reason: 'Story mission — unlocks something in the city', section: 'mixed' });
  // 3. New material, targeted at the weakest domain(s)
  const sections: Section[] = focus === 'mixed' ? ['math', 'rw'] : [focus];
  const lag = laggingSection(d);
  if (lag && focus === 'mixed') sections.sort((a) => (a === lag.section ? -1 : 1));
  for (const sec of sections) {
    const dom = weakestDomain(d, sec);
    const quest = find('skill-quest', sec);
    const hasFresh = freshQuestions(d, ctx, (q) => q.section === sec && q.domain === dom).length > 0;
    if (quest) {
      stops.push({
        missionId: quest.id,
        title: `${sec === 'math' ? 'Math' : 'English'} quest: ${dom.replace(/-/g, ' ')}`,
        minutes: 10,
        reason: hasFresh ? 'New material in your weakest area' : 'Practice replay (no fresh items left in this domain)',
        section: sec,
        options: { section: sec, domains: hasFresh ? [dom] : undefined },
      });
    }
  }
  // 4. Vocabulary that is due
  const vocab = find('vocab-hunt');
  if (vocab) stops.push({ missionId: vocab.id, title: 'Vocabulary hunt', minutes: 5, reason: 'Spaced recall — words due today', section: 'vocab' });
  return { focus, today, target: DAILY_TARGET_PER_SECTION, stops: stops.slice(0, 5), lagging: lag };
}

export interface NextAction {
  kind: 'resume' | 'start' | 'route';
  label: string;
  missionId?: string;
  runId?: string;
  options?: RouteStop['options'];
}

export function nextAction(d: PlayerState, ctx: GameContext): NextAction {
  const run = d.activeRunId ? d.runs[d.activeRunId] : undefined;
  if (run && !run.completedAt && !run.abandonedAt) return { kind: 'resume', label: 'Continue journey', runId: run.id, missionId: run.missionId };
  const sig = nextSignature(d, ctx);
  if (sig) return { kind: 'start', label: d.completedMissions.length ? `Next: ${sig.title}` : 'Start your first mission', missionId: sig.id };
  const route = buildDailyRoute(d, ctx);
  const first = route.stops.find((s) => {
    const def = ctx.missions.find((m) => m.id === s.missionId);
    return def && previewMission(def, d, ctx).status !== 'empty';
  });
  if (first) return { kind: 'route', label: `Continue journey: ${first.title}`, missionId: first.missionId, options: first.options };
  return { kind: 'route', label: 'Open today’s route' };
}
