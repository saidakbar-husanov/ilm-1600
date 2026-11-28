// Core domain types for Ilm 1600.
// Everything in src/engine is framework-free so it can run in the browser,
// in tests, and on a scoring server unchanged.

export type Section = 'math' | 'rw';
export type Difficulty = 'easy' | 'medium' | 'hard';
export type MathDomain = 'algebra' | 'advanced-math' | 'psda' | 'geometry-trig';
export type RWDomain = 'information-ideas' | 'craft-structure' | 'expression-ideas' | 'conventions';
export type Domain = MathDomain | RWDomain;
export type CityId = 'tashkent' | 'astana' | 'dubai' | 'london' | 'newyork';
export type Lang = 'uz' | 'ru';
export type ChoiceId = 'A' | 'B' | 'C' | 'D';
export type MentorRole = 'sage' | 'spark' | 'challenger';
export type ExplainerId = 'tower-trig' | 'cylinder-volume' | 'bridge-parabola' | 'break-even' | 'subway-data';

export const MATH_DOMAINS: MathDomain[] = ['algebra', 'advanced-math', 'psda', 'geometry-trig'];
export const RW_DOMAINS: RWDomain[] = ['information-ideas', 'craft-structure', 'expression-ideas', 'conventions'];
export const DOMAINS_BY_SECTION: Record<Section, Domain[]> = { math: MATH_DOMAINS, rw: RW_DOMAINS };
export const CITY_ORDER: CityId[] = ['tashkent', 'astana', 'dubai', 'london', 'newyork'];

export interface Choice { id: ChoiceId; text: string }

/** Optional gameplay framing for a question. Never changes what is scored. */
export type Presentation =
  | { kind: 'standard' }
  /** Words in Context: a wrongly chosen word slips out; the clue is an exact substring of the passage. */
  | { kind: 'escaping-word'; clue: string }
  /** Two choices face off after submission; evidence strings are exact substrings of the passage. */
  | { kind: 'evidence-duel'; evidence: string[]; rival: ChoiceId }
  /** Boundary questions: the two sides of the blank, and whether each can stand alone. */
  | { kind: 'grammar'; left: string; right: string; leftIndependent: boolean; rightIndependent: boolean }
  /** Rhetorical synthesis framed as a newsroom desk. */
  | { kind: 'newsroom'; desk: string; goal: string }
  /** Two mentors champion different choices; the player challenges with a passage phrase. */
  | { kind: 'debate'; champions: Partial<Record<ChoiceId, MentorRole>>; challengePhrase: string };

export type Figure =
  | { kind: 'table'; caption: string; columns: string[]; rows: (string | number)[][] }
  | { kind: 'right-triangle'; opposite: string; adjacent: string; hypotenuse: string; angle: string }
  | { kind: 'line-graph'; caption: string; xLabel: string; yLabel: string; series: { name: string; points: [number, number][] }[] }
  | { kind: 'image'; src: string; alt: string };

export interface Explanation {
  en: string;
  uz: string;
  ru: string;
  /** Why each wrong choice fails (MC). */
  whyWrong?: Partial<Record<ChoiceId, string>>;
}

export type AnswerKey =
  | { kind: 'choice'; correct: ChoiceId }
  /** Student-produced response; any mathematically equivalent number is accepted. */
  | { kind: 'numeric'; accepted: string[] };

export interface Question {
  id: string;
  section: Section;
  domain: Domain;
  skill: string;
  difficulty: Difficulty;
  type: 'mc' | 'spr';
  passage?: string;
  stem: string;
  choices?: Choice[];
  answer: AnswerKey;
  explanation: Explanation;
  figure?: Figure;
  explainer?: ExplainerId;
  presentation?: Presentation;
  /** Trial questions never appear in ordinary practice. */
  /** 'generated': the stem and key are made per run from the students' own data (never drawn at random). */
  pool: 'practice' | 'trial' | 'generated';
  city?: CityId;
  vocab?: string[];
  source: { origin: string; ref?: string; version?: number };
}

/** What the client may see before submitting. */
export type PublicQuestion = Omit<Question, 'answer' | 'explanation'>;

export function toPublic(q: Question): PublicQuestion {
  const { answer: _a, explanation: _e, ...rest } = q;
  return rest;
}

// ---------------------------------------------------------------------------
// Missions

export type MissionKind =
  | 'signature' | 'skill-quest' | 'mixed' | 'vocab-hunt' | 'evidence-duel'
  | 'mentor-challenge' | 'review' | 'boss' | 'timed' | 'targeted' | 'replay';

/** `at` names a landmark the camera should visit for this step. */
export type StepDef = StepBody & { at?: string };
type StepBody =
  | { kind: 'dialogue'; id: string; lines: DialogueLine[] }
  | { kind: 'question'; id: string; qid: string; reviewFor?: string; transferOf?: string; together?: boolean; generated?: boolean }
  | { kind: 'interactive'; id: string; widget: 'fare-slider' | ExplainerId; prompt?: string }
  | { kind: 'mentor-mistake'; id: string; script: string }
  | { kind: 'vocab'; id: string; items: string[] }
  | { kind: 'review'; id: string }
  | { kind: 'unlock'; id: string; unlock: string; title: string; body: string }
  /** Co-op: the student's part in a split-role mission. */
  | { kind: 'role'; id: string; role: string; title: string; body: string }
  /** Co-op: waits until every teammate has reached this point (both results are needed). */
  | { kind: 'team'; id: string; title: string; body: string }
  /** The braking test: two measured runs on the closed course (driver and recorder swap). */
  | { kind: 'braking'; id: string };

export interface DialogueLine { who: MentorRole; text: string }

export interface MissionDef {
  id: string;
  city: CityId;
  kind: MissionKind;
  title: string;
  blurb: string;
  section: Section | 'mixed' | 'vocab';
  skills: string[];
  difficulty: Difficulty;
  minutes: number;
  /** Scripted missions list their steps; generated ones are built at start. */
  steps?: StepDef[];
  landmark: string;
  unlocks?: string;
  timedSeconds?: number;
  /** A fresh question that checks, in a later mission, whether the lesson transferred. */
  schedulesTransfer?: { qid: string; skill: string };
  /** Generated missions: which pool to draw from. */
  focus?: { section?: Section; domains?: Domain[] };
  /** Missions that must be completed first (ids). */
  prerequisites?: string[];
  /** What the student should be able to do afterwards (shown to staff and on the mission card). */
  objective?: string;
  /** Rule-based question pool (admin-built missions): hand-picked ids, or filters plus a count. */
  pool?: { questionIds?: string[]; domains?: Domain[]; skills?: string[]; difficulties?: Difficulty[]; count?: number };
  /** Extra XP on completion, on top of per-question XP. */
  rewardXp?: number;
}

export interface MissionRun {
  id: string;
  missionId: string;
  /** The content release this run started with; it is graded against that release until it ends. */
  release?: number;
  kind: MissionKind;
  city: CityId;
  title: string;
  startedAt: number;
  completedAt?: number;
  abandonedAt?: number;
  steps: StepDef[];
  stepIndex: number;
  /** Free-form per-step UI state so a refresh resumes the exact sub-step. */
  stepState: Record<string, unknown>;
  /** stepId -> attemptId */
  attempts: Record<string, string>;
  /** attemptIds of mistakes the student has reviewed. */
  reviewed: string[];
  practiceOnly: boolean;
  countedDay?: string;
  timedSeconds?: number;
  /** Played with a group: the team session it belongs to, and this student's role. */
  coop?: { session: string; group: string; pattern: 'together' | 'roles'; role?: string };
}

// ---------------------------------------------------------------------------
// Attempts, credit, reviews

export type AttemptMode = 'scored' | 'practice' | 'trial';

export interface AttemptRecord {
  attemptId: string;
  qid: string;
  runId: string;
  stepId: string;
  at: number;
  response: string;
  correct: boolean;
  mode: AttemptMode;
  /** Counted toward the distinct-correct total by this attempt. */
  credited: boolean;
  xp: number;
  multiplier: number;
  streakAfter: number;
  practiceReason?: string;
  comeback?: { reviewId: string; skill: string; xp: number };
  levelChange?: { section: Section; from: number; to: number };
  cityUnlocked?: CityId;
}

export interface QuestionRecord {
  qid: string;
  section: Section;
  domain: Domain;
  skill: string;
  difficulty: Difficulty;
  attempts: number;
  firstAt: number;
  lastAt: number;
  status: 'credited' | 'missed' | 'revealed' | 'trial';
  /** Run in which it was missed/revealed; a fresh review attempt must come from a different run. */
  missedInRun?: string;
}

export interface Credit { section: Section; difficulty: Difficulty; at: number; via: 'first' | 'review' }

export interface ReviewAssignment {
  id: string;
  section: Section;
  domain: Domain;
  skill: string;
  missedQids: string[];
  createdAt: number;
  createdInRun: string;
  dueAt: number;
  status: 'open' | 'resolved';
  resolvedAt?: number;
  resolvedBy?: string;
}

// ---------------------------------------------------------------------------
// Trials

export interface TrialRun {
  id: string;
  section: Section;
  startedAt: number;
  finishedAt?: number;
  qids: string[];
  answers: Record<string, { attemptId: string; response: string; correct: boolean }>;
  score?: number;
  passed?: boolean;
}

export interface TrialState {
  passed: boolean;
  passedAt?: number;
  runs: string[];
  usedQids: string[];
  /** After a failed trial: targeted practice that must be completed first. */
  remediation?: { domains: Domain[]; required: number; progress: number; assignedAt: number };
}

// ---------------------------------------------------------------------------
// Vocabulary

export type VocabMode = 'match' | 'reverse' | 'context' | 'recall';

export interface VocabProgress { box: number; dueAt: number; correct: number; wrong: number; lastAt: number }

// ---------------------------------------------------------------------------
// Player state

export interface Settings {
  reducedMotion: 'auto' | 'on' | 'off';
  liteMode: 'auto' | 'on' | 'off';
  captions: boolean;
  textScale: 1 | 1.15 | 1.3;
  routeFocus: Section | 'mixed';
  avatar: string;
  /** Playable character id; empty until the student chooses one. */
  character: string;
  /** 'auto' or a forced layout: laptop / tablet / phone. */
  device: 'auto' | 'laptop' | 'tablet' | 'phone';
  /** Graphics level; 'auto' follows the device (and the admin default). */
  graphics?: 'auto' | 'low' | 'high';
  /** Steadier driving camera (no shake or speed zoom). */
  reducedCamera?: boolean;
  /** No bright full-screen flashes in the arena. */
  reducedFlash?: boolean;
  /** Frame-rate readout in the corner. */
  showFps?: boolean;
  /** Volumes 0–100 for vehicles, arena effects, ambience and interface sounds. */
  volVehicles?: number; volArena?: number; volAmbience?: number; volUi?: number;
}

export interface PlayerState {
  version: 1;
  /** Last position in the open world (city coordinates). */
  worldPos?: { city: CityId; x: number; z: number; heading: number };
  playerId: string;
  createdAt: number;
  timeZone: string;
  language: Lang;
  settings: Settings;
  onboarding: { seenIntro: boolean; seenLevelNote: boolean };
  location: { city: CityId; landmark: string };
  xp: number;
  streak: number;
  bestStreak: number;
  questions: Record<string, QuestionRecord>;
  credits: Record<string, Credit>;
  attempts: Record<string, AttemptRecord>;
  reviews: Record<string, ReviewAssignment>;
  runs: Record<string, MissionRun>;
  activeRunId: string | null;
  activeDays: string[];
  dayLog: Record<string, { missions: number; scored: number }>;
  completedMissions: string[];
  unlocks: string[];
  pendingTransfers: { qid: string; skill: string; after: number }[];
  trials: Record<Section, TrialState>;
  trialRuns: Record<string, TrialRun>;
  vocab: Record<string, VocabProgress>;
  vocabAttempts: Record<string, boolean>;
  vocabPoints: number;
  comebacks: { reviewId: string; skill: string; at: number }[];
  /** Marks a sandbox state from the developer preview. Never persisted to the student slot. */
  sandbox?: boolean;
}
