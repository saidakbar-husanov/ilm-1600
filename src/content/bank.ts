import type { QuestionBank } from '../engine/game';
import type { Question } from '../engine/types';
import { MATH_PRACTICE } from './questions-math';
import { RW_PRACTICE } from './questions-rw';
import { TRIAL_QUESTIONS } from './questions-trial';
import imported from './imported-bank.json';

/**
 * The question bank: starter items plus anything produced by
 * `npm run import -- <file>` (written to imported-bank.json after validation).
 * Imported items keep their IDs; on an ID clash the imported item wins, so a
 * platform export can replace a starter item deliberately.
 */
export function buildBank(extra: Question[] = []): QuestionBank & { all: Question[] } {
  const byId = new Map<string, Question>();
  for (const q of [...MATH_PRACTICE, ...RW_PRACTICE, ...TRIAL_QUESTIONS]) byId.set(q.id, q);
  for (const q of [...(imported as unknown as Question[]), ...extra]) byId.set(q.id, q);
  const all = [...byId.values()];
  return { all, get: (id) => byId.get(id), list: () => all };
}

export const STARTER_COUNTS = {
  math: { practice: MATH_PRACTICE.length, trial: TRIAL_QUESTIONS.filter((q) => q.section === 'math').length },
  rw: { practice: RW_PRACTICE.length, trial: TRIAL_QUESTIONS.filter((q) => q.section === 'rw').length },
};
