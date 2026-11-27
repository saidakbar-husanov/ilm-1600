// Applies a content release from the server to the game's in-memory registries:
// the mission list and each landmark's missions. Used by the account (server) build
// and by the admin panel's previews. The demo build keeps its built-in content.
import type { MissionDef } from '../engine/types';
import { CITIES, MISSIONS } from './cities';
import { VOCAB, VOCAB_BY_ID, type VocabItem } from './vocab';

export interface ContentPayload { release: number; questions: unknown[]; missions: MissionDef[]; vocab?: VocabItem[] }

let current = 0;
export const liveRelease = () => current;

export function applyMissions(missions: MissionDef[], release = current) {
  MISSIONS.splice(0, MISSIONS.length, ...missions);
  for (const c of CITIES) for (const l of c.landmarks) l.missions = missions.filter((m) => m.city === c.id && m.landmark === l.id).map((m) => m.id);
  current = release;
}

/** Replaces the vocabulary with a release's words (or adds draft words for an admin preview). */
export function applyVocab(items: VocabItem[], replace = true) {
  if (replace) { VOCAB.splice(0, VOCAB.length, ...items); VOCAB_BY_ID.clear(); }
  else for (const v of items) { const i = VOCAB.findIndex((x) => x.id === v.id); if (i >= 0) VOCAB[i] = v; else VOCAB.push(v); }
  for (const v of items) VOCAB_BY_ID.set(v.id, v);
}
