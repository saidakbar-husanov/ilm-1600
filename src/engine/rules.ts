import type { AnswerKey, Difficulty } from './types';

// ---------------------------------------------------------------------------
// XP

// Live, Owner-editable rule values (see engine/config.ts). Defaults are the specification's.
export const BASE_XP: Record<Difficulty, number> = { easy: 10, medium: 20, hard: 35 };
export let COMEBACK_XP = 15;
export let STREAK_GROWTH = 1.15;
export let MAX_MULTIPLIER = 4;
export function setXpRules(r: { baseXp: Record<Difficulty, number>; comebackXp: number; streakGrowth: number; maxMultiplier: number }) {
  Object.assign(BASE_XP, r.baseXp); COMEBACK_XP = r.comebackXp; STREAK_GROWTH = r.streakGrowth; MAX_MULTIPLIER = r.maxMultiplier;
}

/** s = current streak including the answer just submitted (s >= 1). */
export function streakMultiplier(s: number): number {
  if (s < 1) return 1;
  return Math.min(Math.pow(STREAK_GROWTH, s - 1), MAX_MULTIPLIER);
}

export function xpFor(difficulty: Difficulty, streakIncludingThis: number): number {
  return Math.round(BASE_XP[difficulty] * streakMultiplier(streakIncludingThis));
}

// ---------------------------------------------------------------------------
// Active-day dates in the student's saved time zone

const fmtCache = new Map<string, Intl.DateTimeFormat>();

export function isValidTimeZone(tz: string): boolean {
  try {
    new Intl.DateTimeFormat('en-CA', { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

/** YYYY-MM-DD for the instant `ms` as seen in `timeZone`. */
export function dateKey(ms: number, timeZone: string): string {
  let f = fmtCache.get(timeZone);
  if (!f) {
    f = new Intl.DateTimeFormat('en-CA', {
      timeZone: isValidTimeZone(timeZone) ? timeZone : 'UTC',
      year: 'numeric', month: '2-digit', day: '2-digit',
    });
    fmtCache.set(timeZone, f);
  }
  const parts = f.formatToParts(new Date(ms));
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? '00';
  return `${get('year')}-${get('month')}-${get('day')}`;
}

export function defaultTimeZone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  } catch {
    return 'UTC';
  }
}

// ---------------------------------------------------------------------------
// Answer checking

export type ParseResult = { ok: true; value: number; text: string } | { ok: false; error: string };

/**
 * Parses a student-produced response the way the SAT accepts it: integers,
 * decimals, fractions, negatives. Mixed numbers and units are rejected with a
 * message (a validation error is not an attempt).
 */
export function parseNumeric(raw: string): ParseResult {
  let s = raw.trim().replace(/−/g, '-').replace(/\s+/g, '');
  if (!s) return { ok: false, error: 'Enter an answer.' };
  if (/^-?\d{1,3}(,\d{3})+(\.\d+)?$/.test(s)) s = s.replace(/,/g, '');
  if (/^-?\d+\s+\d+\/\d+$/.test(raw.trim())) return { ok: false, error: 'Mixed numbers are not accepted. Enter 7/2, not 3 1/2.' };
  if (/[a-z%°$']/i.test(s)) return { ok: false, error: 'Enter a number only, without units or symbols.' };
  const frac = /^(-?)(\d+(?:\.\d+)?)\/(\d+(?:\.\d+)?)$/.exec(s);
  if (frac) {
    const den = Number(frac[3]);
    if (den === 0) return { ok: false, error: 'The denominator cannot be zero.' };
    const v = Number(frac[2]) / den;
    return { ok: true, value: frac[1] ? -v : v, text: s };
  }
  if (/^-?(\d+\.?\d*|\.\d+)$/.test(s)) return { ok: true, value: Number(s), text: s };
  return { ok: false, error: 'That does not look like a number.' };
}

function decimalsIn(text: string): number {
  const i = text.indexOf('.');
  return i < 0 ? 0 : text.length - i - 1;
}

/** True when `resp` is mathematically equivalent to one of the accepted answers. */
export function numericMatches(resp: string, accepted: string[]): boolean {
  const p = parseNumeric(resp);
  if (!p.ok) return false;
  for (const a of accepted) {
    const t = parseNumeric(a);
    if (!t.ok) continue;
    if (Math.abs(p.value - t.value) <= 1e-9 * Math.max(1, Math.abs(t.value))) return true;
    // Non-terminating targets (e.g. 2/3): accept a decimal that fills the SAT
    // grid (at least 4 characters, positive; 5 negative) truncated or rounded.
    const isDecimalResp = p.text.includes('.') && !p.text.includes('/');
    const minLen = p.value < 0 ? 5 : 4;
    if (isDecimalResp && p.text.replace(/^0(?=\.)/, '').length >= minLen) {
      const d = decimalsIn(p.text);
      const f = Math.pow(10, d);
      const trunc = Math.trunc(t.value * f) / f;
      const round = Math.round(t.value * f) / f;
      if (Math.abs(p.value - trunc) < 1e-12 || Math.abs(p.value - round) < 1e-12) return true;
    }
  }
  return false;
}

export function isCorrect(key: AnswerKey, response: string): boolean {
  if (key.kind === 'choice') return response.trim().toUpperCase() === key.correct;
  return numericMatches(response, key.accepted);
}

// ---------------------------------------------------------------------------
// Deterministic ids and randomness

/** FNV-1a 32-bit hash. */
export function hash32(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/** Mulberry32 seeded RNG so generated missions are reproducible from their run id. */
export function rng(seed: number | string): () => number {
  let a = typeof seed === 'string' ? hash32(seed) : seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function shuffle<T>(arr: T[], rand: () => number): T[] {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export function newId(prefix: string): string {
  const g = (globalThis as { crypto?: { randomUUID?: () => string } }).crypto;
  const u = g?.randomUUID ? g.randomUUID() : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
  return `${prefix}_${u}`;
}
