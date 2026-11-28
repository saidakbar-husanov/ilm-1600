import { REQUIRED_DISTINCT } from './levels';
import { TRIAL_SIZE } from './game';
import { parseNumeric } from './rules';
import type { ChoiceId, Domain, Figure, Question, Section } from './types';
import { DOMAINS_BY_SECTION } from './types';
import { convertFnf, isFnfExport } from './fnf-convert';

/**
 * Import format "ilm1600-question-import@1". The importer is lenient about labels
 * (official SAT domain names or ids, 1/2/3 or easy/medium/hard) but strict about
 * content: every problem is reported, and nothing is invented to fill gaps.
 */
export const IMPORT_FORMAT = 'ilm1600-question-import@1';
/** Two fresh trial forms per section: one attempt plus one retry. */
export const TRIAL_RESERVE_TARGET = TRIAL_SIZE * 2;

const DOMAIN_ALIASES: Record<string, Domain> = {
  algebra: 'algebra',
  'advanced math': 'advanced-math', 'advanced-math': 'advanced-math',
  'problem-solving and data analysis': 'psda', 'problem solving and data analysis': 'psda', psda: 'psda',
  'geometry and trigonometry': 'geometry-trig', 'geometry-trig': 'geometry-trig', geometry: 'geometry-trig',
  'information and ideas': 'information-ideas', 'information-ideas': 'information-ideas',
  'craft and structure': 'craft-structure', 'craft-structure': 'craft-structure',
  'expression of ideas': 'expression-ideas', 'expression-ideas': 'expression-ideas',
  'standard english conventions': 'conventions', conventions: 'conventions',
};

export interface ImportIssue { id: string; level: 'error' | 'warning'; code: string; message: string }

export interface ImportReport {
  format: string;
  received: number;
  accepted: number;
  rejected: number;
  issues: ImportIssue[];
  duplicates: { id: string; duplicateOf: string; kind: 'id' | 'content' }[];
  bySection: Record<Section, { practice: number; trial: number; byDomain: Record<string, { practice: number; trial: number }>; byDifficulty: Record<string, number> }>;
  requirements: Record<Section, { eligiblePractice: number; neededPractice: number; missingPractice: number; trialReserve: number; neededTrial: number; missingTrial: number; thinTrialDomains: string[] }>;
}

type Raw = Record<string, unknown>;

const str = (v: unknown) => (typeof v === 'string' ? v.trim() : '');

function normSection(v: unknown): Section | null {
  const s = str(v).toLowerCase();
  if (s === 'math' || s === 'mathematics') return 'math';
  if (['rw', 'ebrw', 'english', 'reading and writing', 'reading & writing', 'reading-writing'].includes(s)) return 'rw';
  return null;
}

function normDifficulty(v: unknown) {
  const s = String(v ?? '').toLowerCase().trim();
  if (s === '1' || s === 'easy') return 'easy' as const;
  if (s === '2' || s === 'medium') return 'medium' as const;
  if (s === '3' || s === 'hard') return 'hard' as const;
  return null;
}

function contentKey(q: Question): string {
  const t = (x: string) => x.toLowerCase().replace(/\s+/g, ' ').replace(/[^\p{L}\p{N} ]/gu, '').trim();
  return t(`${q.passage ?? ''}|${q.stem}|${(q.choices ?? []).map((c) => c.text).join('|')}`);
}

export function validateImport(
  input: unknown,
  opts: { existing?: Question[]; figureExists?: (src: string) => boolean; trialPerDomain?: number } = {},
): { questions: Question[]; report: ImportReport } {
  const issues: ImportIssue[] = [];
  const add = (id: string, level: ImportIssue['level'], code: string, message: string) => issues.push({ id, level, code, message });
  // The F&F SAT admin export (or bare F&F rows) is converted first, then checked like any other file.
  let preSkipped = 0;
  if (isFnfExport(input)) {
    const c = convertFnf(input, { trialPerDomain: opts.trialPerDomain });
    for (const n of c.notes) add(n.id, n.level, n.code, n.message);
    preSkipped = c.skipped;
    input = { format: IMPORT_FORMAT, questions: c.items };
  }
  const list: unknown[] = Array.isArray(input) ? input : Array.isArray((input as Raw)?.questions) ? ((input as Raw).questions as unknown[]) : [];
  const fmt = !Array.isArray(input) ? str((input as Raw)?.format) : '';
  if (!list.length) add('(file)', 'error', 'empty', 'No questions found. Expected { "format": "ilm1600-question-import@1", "questions": [...] }.');
  // Files exported for the earlier F&F SAT prototype (ffsat-question-import@1) use the same shape.
  if (fmt && fmt !== IMPORT_FORMAT && fmt !== 'ffsat-question-import@1') add('(file)', 'warning', 'format', `Unknown format "${fmt}"; reading it as ${IMPORT_FORMAT}.`);

  const out: Question[] = [];
  const seenIds = new Map<string, string>();
  const seenContent = new Map<string, string>();
  for (const q of opts.existing ?? []) { seenIds.set(q.id, q.id); seenContent.set(contentKey(q), q.id); }
  const duplicates: ImportReport['duplicates'] = [];
  let rejected = 0;

  list.forEach((item, idx) => {
    const r = (item ?? {}) as Raw;
    const id = str(r.id) || `(row ${idx + 1})`;
    const errors: string[] = [];
    const err = (code: string, msg: string) => { errors.push(code); add(id, 'error', code, msg); };
    if (!str(r.id)) err('missing-id', 'Missing id. IDs are preserved exactly, so every row needs one.');
    const section = normSection(r.section);
    if (!section) err('section', `Unknown section "${String(r.section)}".`);
    const domain = DOMAIN_ALIASES[str(r.domain).toLowerCase()];
    if (!domain) err('domain', `Unknown domain "${String(r.domain)}".`);
    else if (section && !DOMAINS_BY_SECTION[section].includes(domain)) err('domain', `Domain "${domain}" does not belong to ${section}.`);
    const difficulty = normDifficulty(r.difficulty);
    if (!difficulty) err('difficulty', `Unknown difficulty "${String(r.difficulty)}".`);
    const skill = str(r.skill);
    if (!skill) err('skill', 'Missing skill.');
    const stem = str(r.stem);
    if (!stem) err('stem', 'Missing question stem.');
    const type = str(r.type).toLowerCase() === 'spr' || str(r.type).toLowerCase() === 'grid-in' ? 'spr' : 'mc';

    let choices: Question['choices'];
    let answer: Question['answer'] | undefined;
    if (type === 'mc') {
      const rc = Array.isArray(r.choices) ? r.choices : [];
      choices = rc.map((c, i) => (typeof c === 'string' ? { id: 'ABCD'[i] as ChoiceId, text: c.trim() } : { id: (str((c as Raw).id) || 'ABCD'[i]) as ChoiceId, text: str((c as Raw).text) }));
      if (choices.length !== 4 || choices.some((c) => !c.text)) err('choices', `Expected four non-empty choices, found ${choices.filter((c) => c.text).length}.`);
      const a = typeof r.answer === 'string' ? r.answer.trim().toUpperCase() : str((r.answer as Raw)?.correct).toUpperCase();
      if (!a) err('missing-answer', 'Missing answer.');
      else if (!choices.some((c) => c.id === a)) err('answer', `Answer "${a}" is not one of the choices.`);
      else answer = { kind: 'choice', correct: a as ChoiceId };
    } else {
      const acc = typeof r.answer === 'string' || typeof r.answer === 'number' ? [String(r.answer)] : Array.isArray((r.answer as Raw)?.accepted) ? ((r.answer as Raw).accepted as unknown[]).map(String) : [];
      if (!acc.length) err('missing-answer', 'Missing accepted answer(s) for a student-produced response.');
      const bad = acc.filter((x) => !parseNumeric(x).ok);
      if (bad.length) err('answer', `Accepted answer(s) are not numbers: ${bad.join(', ')}.`);
      if (acc.length && !bad.length) answer = { kind: 'numeric', accepted: acc };
    }

    const ex = r.explanation;
    const explanation = typeof ex === 'string' ? { en: ex.trim(), uz: '', ru: '' } : { en: str((ex as Raw)?.en), uz: str((ex as Raw)?.uz), ru: str((ex as Raw)?.ru), whyWrong: (ex as Raw)?.whyWrong as Question['explanation']['whyWrong'] };
    if (!explanation.en) err('explanation', 'Missing English explanation.');
    else if (explanation.en.length < 40) add(id, 'warning', 'explanation-short', 'Explanation is very short; students may not see why the answer is right.');
    if (!explanation.uz || !explanation.ru) add(id, 'warning', 'explanation-bilingual', 'Missing Uzbek or Russian explanation; the bilingual panel will show English only.');
    if (type === 'mc' && answer?.kind === 'choice') {
      const missing = (choices ?? []).filter((c) => c.id !== (answer as { correct: string }).correct && !explanation.whyWrong?.[c.id]).map((c) => c.id);
      if (missing.length) add(id, 'warning', 'explanation-distractors', `No "why it's wrong" note for choice${missing.length > 1 ? 's' : ''} ${missing.join(', ')}.`);
    }

    let figure: Figure | undefined;
    if (r.figure) {
      const f = r.figure as Raw;
      if (str(f.kind) === 'image' || str(f.src)) {
        const src = str(f.src);
        if (!src) err('figure', 'Figure has no src.');
        else if (opts.figureExists && !/^(https?:|data:)/.test(src) && !opts.figureExists(src)) err('figure-broken', `Figure file not found: ${src}.`);
        if (!str(f.alt)) add(id, 'warning', 'figure-alt', 'Figure has no alt text.');
        figure = { kind: 'image', src, alt: str(f.alt) };
      } else figure = f as unknown as Figure;
    }
    if (/\bfigure\b|\bgraph shown\b|\btable shown\b/i.test(stem) && !figure) add(id, 'warning', 'figure-missing', 'Stem refers to a figure but none is attached.');

    const pool = str(r.pool).toLowerCase() === 'trial' ? 'trial' : 'practice';
    if (errors.length) { rejected++; return; }
    const q: Question = {
      id, section: section!, domain: domain!, skill, difficulty: difficulty!, type, stem,
      passage: str(r.passage) || undefined, choices, answer: answer!, explanation, figure, pool,
      ...(r.presentation && typeof r.presentation === 'object' ? { presentation: r.presentation as Question['presentation'] } : {}),
      city: (str(r.city) || undefined) as Question['city'],
      source: { origin: str((r.source as Raw)?.origin) || str(r.source) || 'import', ref: str((r.source as Raw)?.ref) || undefined, version: Number((r.source as Raw)?.version) || undefined },
    };
    if (seenIds.has(q.id)) { duplicates.push({ id: q.id, duplicateOf: seenIds.get(q.id)!, kind: 'id' }); add(id, 'error', 'duplicate-id', 'Duplicate id; the first copy is kept.'); rejected++; return; }
    const ck = contentKey(q);
    if (seenContent.has(ck)) { duplicates.push({ id: q.id, duplicateOf: seenContent.get(ck)!, kind: 'content' }); add(id, 'error', 'duplicate-content', `Same passage, stem and choices as ${seenContent.get(ck)}; it would count twice.`); rejected++; return; }
    seenIds.set(q.id, q.id);
    seenContent.set(ck, q.id);
    out.push(q);
  });

  return { questions: out, report: summarize(out.concat(opts.existing ?? []), list.length + preSkipped, out.length, rejected + preSkipped, issues, duplicates) };
}

export function summarize(all: Question[], received: number, accepted: number, rejected: number, issues: ImportIssue[], duplicates: ImportReport['duplicates']): ImportReport {
  const bySection = {} as ImportReport['bySection'];
  const requirements = {} as ImportReport['requirements'];
  for (const sec of ['math', 'rw'] as Section[]) {
    const qs = all.filter((q) => q.section === sec);
    const byDomain: Record<string, { practice: number; trial: number }> = {};
    for (const d of DOMAINS_BY_SECTION[sec]) byDomain[d] = { practice: 0, trial: 0 };
    const byDifficulty: Record<string, number> = { easy: 0, medium: 0, hard: 0 };
    for (const q of qs) { if (q.pool !== 'generated') byDomain[q.domain][q.pool]++; if (q.pool === 'practice') byDifficulty[q.difficulty]++; }
    const practice = qs.filter((q) => q.pool === 'practice').length;
    const trial = qs.filter((q) => q.pool === 'trial').length;
    bySection[sec] = { practice, trial, byDomain, byDifficulty };
    const perDomainTrial = TRIAL_RESERVE_TARGET / 4;
    requirements[sec] = {
      eligiblePractice: practice, neededPractice: REQUIRED_DISTINCT, missingPractice: Math.max(0, REQUIRED_DISTINCT - practice),
      trialReserve: trial, neededTrial: TRIAL_RESERVE_TARGET, missingTrial: Math.max(0, TRIAL_RESERVE_TARGET - trial),
      thinTrialDomains: DOMAINS_BY_SECTION[sec].filter((d) => byDomain[d].trial < perDomainTrial).map((d) => `${d} (${byDomain[d].trial}/${perDomainTrial})`),
    };
  }
  return { format: IMPORT_FORMAT, received, accepted, rejected, issues, duplicates, bySection, requirements };
}
