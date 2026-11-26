import type { QuestionBank } from '../engine/game';
import type { Question } from '../engine/types';

/**
 * Account-mode question bank (build with `node build.mjs --account`).
 * The client bundle contains no answer keys or explanations: public questions
 * are fetched from the journey API before the app starts, and every answer is
 * scored on the server. Explanations arrive only in the server's response to a
 * submission (or an explicit "show solution").
 */
const items: Question[] = [];
const byId = new Map<string, Question>();

export async function loadPublicBank(apiBase: string) {
  if (items.length) return;
  const res = await fetch(`${apiBase}/journey/questions`, { credentials: 'same-origin' });
  if (!res.ok) throw new Error(`Could not load questions (HTTP ${res.status})`);
  const list = (await res.json()) as Question[];
  items.length = 0;
  byId.clear();
  for (const q of list) { items.push(q); byId.set(q.id, q); }
}

export function buildBank(_extra: Question[] = []): QuestionBank & { all: Question[] } {
  return { all: items, get: (id) => byId.get(id), list: () => items };
}

export const STARTER_COUNTS = { math: { practice: 0, trial: 0 }, rw: { practice: 0, trial: 0 } };
