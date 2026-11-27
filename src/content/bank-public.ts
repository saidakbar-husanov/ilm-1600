import type { QuestionBank } from '../engine/game';
import type { Question } from '../engine/types';

/**
 * Account-mode question bank (build with `node build.mjs --account`).
 * The client bundle contains no answer keys or explanations: public questions
 * are fetched from the journey API before the app starts, and every answer is
 * scored on the server. Explanations arrive only in the server's response to a
 * submission (or an explicit "show solution").
 */
import { applyRules, type GameRules } from '../engine/config';
import { applyMissions, applyVocab, type ContentPayload } from './live';

const items: Question[] = [];
const byId = new Map<string, Question>();

/** Loads the live release: public questions (no keys) and missions. */
export async function loadPublicBank(apiBase: string) {
  if (items.length) return;
  const res = await fetch(`${apiBase}/journey/content`, { credentials: 'same-origin' });
  if (!res.ok) throw new Error(`Could not load questions (HTTP ${res.status})`);
  const c = (await res.json()) as ContentPayload & { rules?: GameRules };
  setItems(c.questions as Question[]);
  applyMissions(c.missions, c.release);
  if (c.vocab?.length) applyVocab(c.vocab);
  if (c.rules) applyRules(c.rules);
}

/** A mission started on an older release keeps that release's version of its questions. */
export async function pinRelease(apiBase: string, release: number, qids: string[]) {
  const res = await fetch(`${apiBase}/journey/content?release=${release}`, { credentials: 'same-origin' });
  if (!res.ok) return;
  const c = (await res.json()) as ContentPayload;
  const want = new Set(qids);
  for (const q of c.questions as Question[]) if (want.has(q.id)) { const i = items.findIndex((x) => x.id === q.id); if (i >= 0) items[i] = q; else items.push(q); byId.set(q.id, q); }
}

export function setItems(list: Question[]) {
  items.length = 0;
  byId.clear();
  for (const q of list) { items.push(q); byId.set(q.id, q); }
}

export function buildBank(_extra: Question[] = []): QuestionBank & { all: Question[] } {
  return { all: items, get: (id) => byId.get(id), list: () => items };
}

export const STARTER_COUNTS = { math: { practice: 0, trial: 0 }, rw: { practice: 0, trial: 0 } };

/** Admin previews: add or replace full questions (staff-only data fetched after sign-in). */
export function upsertItems(list: Question[]) {
  for (const q of list) { const i = items.findIndex((x) => x.id === q.id); if (i >= 0) items[i] = q; else items.push(q); byId.set(q.id, q); }
}
