import type { MissionDef, StepDef } from '../engine/types';

/**
 * Co-op mission plans. Two patterns:
 *  - "together": every question is answered privately first, then revealed, discussed and agreed.
 *  - "roles": complementary tasks that both feed one outcome; roles rotate so everyone practises both.
 * The server builds each student's run from these; every answer still earns credit only for the
 * student who gave it, under the normal rules.
 */
export type CoopPattern = 'together' | 'roles';

export interface CoopRole { id: string; title: string; short: string; body: string }
export interface RolePlan {
  missionId: string;
  roles: CoopRole[];
  intro: StepDef[];
  perRole: Record<string, StepDef[]>;
  gate: Extract<StepDef, { kind: 'team' }>;
  /** Answered by everyone together after the gate opens. */
  together: string[];
  outro: StepDef[];
}

const D = (id: string, lines: ['sage' | 'spark' | 'challenger', string][], at?: string): StepDef => ({ kind: 'dialogue', id, lines: lines.map(([who, text]) => ({ who, text })), ...(at ? { at } : {}) });
const Q = (qid: string, at?: string, together = false): StepDef => ({ kind: 'question', id: `q-${qid}`, qid, ...(at ? { at } : {}), ...(together ? { together: true } : {}) });

export const ROLE_PLANS: Record<string, RolePlan> = {
  'tk-sig': {
    missionId: 'tk-sig',
    roles: [
      { id: 'modeller', title: 'Fare modeller', short: 'Models the two fare plans', body: 'Write each fare plan as an equation and find the number of passengers where they cost the same. Your teammate’s report depends on that number.' },
      { id: 'checker', title: 'Fact checker', short: 'Checks the Herald’s report against the data', body: 'Go to the Herald and check the draft report against the fares: which groups really save, and does each sentence follow from the numbers?' },
    ],
    intro: [
      D('intro', [
        ['sage', 'Welcome to Tashkent. The metro is testing two fares for school trips, and the Herald needs a clear answer by evening — so we’ll split the work.'],
        ['spark', "Plan A: 2,000 so'm a person. Plan B: a 36,000 so'm group fee, then only 800 a person. Easy choice!"],
        ['challenger', 'Maybe. One of you models the fares; the other checks the report. You need both results to open the metro.'],
      ], 'metro'),
    ],
    perRole: {
      modeller: [
        { kind: 'role', id: 'role', role: 'modeller', title: 'Your part: Fare modeller', body: 'Model both plans, find the break-even point, and test Bilol’s claim that Plan B is “always cheaper”.' },
        Q('tk-m-01', 'metro'),
        Q('tk-m-02', 'metro'),
        { kind: 'interactive', id: 'fare-slider', widget: 'fare-slider', prompt: 'Drag the passenger count. Find where the two plans swap places — then tell your fact checker in chat.', at: 'metro' },
        { kind: 'mentor-mistake', id: 'fare-always-cheaper', script: 'fare-always-cheaper', at: 'metro' },
      ],
      checker: [
        { kind: 'role', id: 'role', role: 'checker', title: 'Your part: Fact checker', body: 'At the Herald, check the claims in the draft report. Ask your modeller for the break-even number if you need it.' },
        D('to-newsroom', [['challenger', 'The Herald’s draft says the group pass is “always cheaper”. Check it against the fares.']], 'newsroom'),
        Q('tk-m-03', 'newsroom'),
        Q('tk-r-02', 'newsroom'),
        { kind: 'vocab', id: 'vocab', items: ['qualify-claim', 'qualify-competition'] },
      ],
    },
    gate: { kind: 'team', id: 'gate', title: 'Bring both results together', body: 'The metro opens when the fare model and the fact check are both done.' },
    together: ['tk-r-01'],
    outro: [],
  },
};

export const roleTitle = (missionId: string, role?: string) => ROLE_PLANS[missionId]?.roles.find((r) => r.id === role)?.title;

/** The steps one student plays in a split-role mission. */
export function roleSteps(plan: RolePlan, role: string, tail: StepDef[]): StepDef[] {
  return [
    ...plan.intro,
    ...plan.perRole[role],
    plan.gate,
    ...plan.together.map((qid) => Q(qid, 'newsroom', true)),
    { kind: 'review', id: 'review' },
    ...tail,
  ];
}

/** Solve-together version of any mission: its questions become private-then-shared steps. */
export function togetherSteps(def: MissionDef, built: StepDef[]): StepDef[] {
  const out: StepDef[] = [];
  for (const s of built) {
    // Generated questions (the braking test) are answered individually: each student has their own key.
    if (s.kind === 'question') out.push(s.generated ? s : { ...s, together: true });
    else if (s.kind === 'interactive' || s.kind === 'mentor-mistake' || s.kind === 'vocab' || s.kind === 'dialogue' || s.kind === 'review' || s.kind === 'unlock' || s.kind === 'braking') out.push(s);
  }
  if (!out.some((s) => s.kind === 'review')) out.push({ kind: 'review', id: 'review' });
  return out;
}

/** Assigns roles so each student gets the role they have played least; ties follow the join order. */
export function assignRoles(plan: RolePlan, members: string[], history: Record<string, Record<string, number>>, offset: number): Record<string, string> {
  const ids = plan.roles.map((r) => r.id);
  const out: Record<string, string> = {};
  const count: Record<string, number> = Object.fromEntries(ids.map((r) => [r, 0]));
  const order = members.map((m, i) => ({ m, i: (i + offset) % members.length })).sort((a, b) => a.i - b.i).map((x) => x.m);
  for (const m of order) {
    // balance the team first, then prefer the role this student has played least
    const minCount = Math.min(...ids.map((r) => count[r]));
    const open = ids.filter((r) => count[r] === minCount);
    open.sort((a, b) => (history[m]?.[a] ?? 0) - (history[m]?.[b] ?? 0) || ids.indexOf(a) - ids.indexOf(b));
    out[m] = open[0];
    count[open[0]]++;
  }
  return out;
}
