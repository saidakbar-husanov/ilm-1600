// Applies a content release from the server to the game's in-memory registries:
// the mission list and each landmark's missions. Used by the account (server) build
// and by the admin panel's previews. The demo build keeps its built-in content.
import type { MissionDef } from '../engine/types';
import { CITIES, MISSIONS } from './cities';

export interface ContentPayload { release: number; questions: unknown[]; missions: MissionDef[] }

let current = 0;
export const liveRelease = () => current;

export function applyMissions(missions: MissionDef[], release = current) {
  MISSIONS.splice(0, MISSIONS.length, ...missions);
  for (const c of CITIES) for (const l of c.landmarks) l.missions = missions.filter((m) => m.city === c.id && m.landmark === l.id).map((m) => m.id);
  current = release;
}
