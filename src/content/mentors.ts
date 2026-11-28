import type { DialogueLine, MentorRole } from '../engine/types';

/**
 * Character pack. Everything a player sees of the mentors — names, colours,
 * 3D build parameters, portraits and dialogue voice — lives here, so a licensed
 * pack can replace it as one unit (see README → "Character packs").
 *
 * The shipped pack is original: three mentors written for the three teaching
 * roles (calm advice, enthusiastic mistakes, sharp challenges).
 */
export interface MentorLook {
  skin: string;
  hair: string;
  hairStyle: 'cap' | 'curls' | 'bun' | 'long' | 'scarf' | 'short' | 'buzz' | 'ponytail';
  bottom?: string;
  scarf?: string;
  cap?: string;
  backpack?: boolean;
  outfit: string;
  accent: string;
  height: number;
  glasses?: boolean;
  /** Youthful proportions and features (a slightly larger head, softer face, rosy cheeks). */
  young?: boolean;
  beard?: boolean;
  hat?: 'doppi';
  /** Character-creator choices (students). */
  body?: 'feminine' | 'masculine' | 'neutral';
  face?: 'calm' | 'bright' | 'focused' | 'friendly';
  top?: 'tee' | 'hoodie' | 'jacket' | 'robe';
  headphones?: boolean;
  neckScarf?: boolean;
}

export interface MentorProfile {
  role: MentorRole;
  name: string;
  title: string;
  /** Short description shown on first meeting. */
  intro: string;
  look: MentorLook;
  /** Optional licensed portrait images (neutral/talk). When present they replace the rendered portrait. */
  portraits?: { neutral: string; talk?: string };
}

export interface CharacterPack {
  id: string;
  name: string;
  licensed: boolean;
  mentors: Record<MentorRole, MentorProfile>;
  /** Optional replacement lines keyed by `${scriptId}.${index}`. */
  lineOverrides?: Record<string, string>;
}

export const ORIGINAL_PACK: CharacterPack = {
  id: 'ilm-original',
  name: 'Ilm 1600 original characters',
  licensed: false,
  mentors: {
    sage: {
      role: 'sage', name: 'Ustoz Saidakbar', title: 'The calm guide',
      intro: 'Few words, chosen carefully. He tells you what to look at, not what to think.',
      look: { skin: '#c99a76', hair: '#d9d6cf', hairStyle: 'cap', outfit: '#2f5d8a', accent: '#e2b341', height: 1.74, beard: true, hat: 'doppi' },
    },
    spark: {
      role: 'spark', name: 'Bilol', title: 'The fearless guesser',
      intro: 'Fast, loud and often right — but not always for the right reason. Watch his steps.',
      look: { skin: '#d8a682', hair: '#2b1d14', hairStyle: 'curls', outfit: '#13a39a', accent: '#ef5b3c', height: 1.8 },
    },
    challenger: {
      role: 'challenger', name: 'Muxlisa', title: 'The sharp questioner',
      intro: 'She will not let a shaky step slide. Her questions are invitations to fix it yourself.',
      look: { skin: '#f7dccb', hair: '#2a1a12', hairStyle: 'ponytail', outfit: '#d99a1e', accent: '#2a4fd6', height: 1.62, body: 'feminine', face: 'bright', top: 'jacket', young: true },
    },
  },
};

/** Swap in a licensed pack at runtime: window.ILM1600_CHARACTER_PACK = {...}. */
export function activePack(): CharacterPack {
  const w = (globalThis as { ILM1600_CHARACTER_PACK?: Partial<CharacterPack> }).ILM1600_CHARACTER_PACK;
  if (!w?.mentors) return ORIGINAL_PACK;
  return {
    ...ORIGINAL_PACK,
    ...w,
    mentors: {
      sage: { ...ORIGINAL_PACK.mentors.sage, ...(w.mentors.sage ?? {}) },
      spark: { ...ORIGINAL_PACK.mentors.spark, ...(w.mentors.spark ?? {}) },
      challenger: { ...ORIGINAL_PACK.mentors.challenger, ...(w.mentors.challenger ?? {}) },
    },
  } as CharacterPack;
}

// ---------------------------------------------------------------------------
// "Catch the mentor's mistake" scripts

export interface MistakeScript {
  id: string;
  title: string;
  setup: DialogueLine[];
  wrong: MentorRole;
  challenger: MentorRole;
  /** The erring mentor's reasoning; exactly one step is the risky one. */
  reasoning: { text: string; faulty?: boolean; why?: string }[];
  claim: string;
  challenge: string;
  repair: { prompt: string; options: { text: string; correct: boolean; reply: string }[] };
  takeaway: DialogueLine;
}

export const MISTAKE_SCRIPTS: Record<string, MistakeScript> = {
  'fare-always-cheaper': {
    id: 'fare-always-cheaper',
    title: 'Is Plan B always cheaper?',
    setup: [{ who: 'spark', text: 'I already know the answer. Watch this!' }],
    wrong: 'spark',
    challenger: 'challenger',
    reasoning: [
      { text: "Plan B charges 800 so'm per passenger." },
      { text: "Plan A charges 2,000 so'm per passenger." },
      { text: '800 is less than 2,000, so Plan B is cheaper for any group.', faulty: true, why: 'It compares only the per-passenger prices and forgets the 36,000 so’m group fee.' },
    ],
    claim: 'Every school should buy the group pass!',
    challenge: 'Try a small class of 10. What does Plan B cost them?',
    repair: {
      prompt: 'What does Plan B cost a group of 10?',
      options: [
        { text: "44,000 so'm — more than Plan A's 20,000", correct: true, reply: 'Exactly. The fee has to be paid off before the cheap rate helps.' },
        { text: "8,000 so'm", correct: false, reply: "That's only 800 × 10. The 36,000 fee is still there." },
        { text: "20,000 so'm", correct: false, reply: "That's Plan A's cost for 10 people." },
      ],
    },
    takeaway: { who: 'sage', text: 'A lower rate wins only after it pays off the fixed cost. Look for where the two lines cross.' },
  },
  'divide-by-x': {
    id: 'divide-by-x',
    title: "Bilol's shortcut",
    setup: [
      { who: 'sage', text: 'A quick one before tea: solve x² = 2x.' },
      { who: 'spark', text: 'Ha! Ten seconds. Watch.' },
    ],
    wrong: 'spark',
    challenger: 'challenger',
    reasoning: [
      { text: 'Start with x² = 2x.' },
      { text: 'Divide both sides by x.', faulty: true, why: 'Dividing by x assumes x ≠ 0 — and that throws away the solution x = 0.' },
      { text: 'That leaves x = 2.' },
    ],
    claim: 'So x = 2 is the only solution!',
    challenge: 'Before you celebrate, Bilol — what happens if x = 0?',
    repair: {
      prompt: 'Check x = 0 in x² = 2x. Which way of solving keeps every solution?',
      options: [
        { text: '0² = 2·0 is true. Factor instead: x(x − 2) = 0, so x = 0 or x = 2', correct: true, reply: 'Right. Factoring never divides by something that might be zero.' },
        { text: 'Zero is never allowed as a solution', correct: false, reply: 'Zero is a perfectly good solution — it makes both sides equal 0.' },
        { text: 'Divide by 2 instead, so x² ÷ 2 = x', correct: false, reply: 'That is allowed, but it still leaves a quadratic to solve. Factor it.' },
      ],
    },
    takeaway: { who: 'sage', text: 'Never divide by something that could be zero. Move everything to one side and factor.' },
  },
  'sin-for-tan': {
    id: 'sin-for-tan',
    title: 'Which side is which?',
    setup: [{ who: 'spark', text: 'I measured 75 meters to the base. Now one ratio and we have the height!' }],
    wrong: 'spark',
    challenger: 'challenger',
    reasoning: [
      { text: 'The angle θ is at my feet, looking up at the top.' },
      { text: "The tower's height is opposite θ." },
      { text: 'The 75 m along the ground is the hypotenuse, so sin θ = h/75.', faulty: true, why: 'The hypotenuse is across from the right angle — that is the line of sight, not the ground.' },
    ],
    claim: 'So h = 75 · sin θ. Done!',
    challenge: 'Which side is across from the right angle at the base of the tower?',
    repair: {
      prompt: 'Name the hypotenuse, then pick the ratio that links h and 75 m.',
      options: [
        { text: 'The line of sight — so 75 m is adjacent and tan θ = h/75', correct: true, reply: 'Yes. Opposite over adjacent is tangent.' },
        { text: 'The tower — so cos θ = 75/h', correct: false, reply: 'The tower is a leg; it meets the ground at the right angle.' },
        { text: 'The ground — Bilol was right', correct: false, reply: 'The ground touches the right angle, so it cannot be the hypotenuse.' },
      ],
    },
    takeaway: { who: 'sage', text: 'Find the right angle first. The hypotenuse is always across from it.' },
  },
  'double-radius': {
    id: 'double-radius',
    title: 'Twice the radius, twice the water?',
    setup: [{ who: 'challenger', text: 'The city wants a bigger reservoir. Simple: double the radius.' }],
    wrong: 'challenger',
    challenger: 'spark',
    reasoning: [
      { text: 'Volume is π · r · r · h.' },
      { text: 'We double r and keep h the same.' },
      { text: 'The radius changes, so the volume doubles.', faulty: true, why: 'r appears twice in the formula, so doubling it multiplies the volume by 2 × 2 = 4.' },
    ],
    claim: 'Twice the radius, twice the water.',
    challenge: 'Wait, Muxlisa — count the r’s in your first line. How many are there?',
    repair: {
      prompt: 'What happens to π · r · r · h when r becomes 2r?',
      options: [
        { text: 'π · 2r · 2r · h = 4πr²h — four times the volume', correct: true, reply: 'Four times. Squared lengths scale by the square.' },
        { text: 'π · 2r · r · h — twice the volume', correct: false, reply: 'Both r’s become 2r, not just one of them.' },
        { text: 'Eight times, like a cube', correct: false, reply: 'Only two of the three dimensions double here.' },
      ],
    },
    takeaway: { who: 'sage', text: 'Count how many times a length appears. Even I check that twice.' },
  },
  'vertex-mixup': {
    id: 'vertex-mixup',
    title: 'How high is the arch?',
    setup: [{ who: 'spark', text: 'The model is h(x) = −0.02(x − 40)² + 32. I can read the answer right off it!' }],
    wrong: 'spark',
    challenger: 'challenger',
    reasoning: [
      { text: 'This is vertex form, a(x − h)² + k.' },
      { text: 'The number next to x is 40.' },
      { text: 'So the arch reaches 40 meters high.', faulty: true, why: '40 is where the top is (a horizontal distance). The height there is k = 32.' },
    ],
    claim: 'Forty meters — tallest arch on the Thames!',
    challenge: 'Is 40 a height, or a distance along the river?',
    repair: {
      prompt: 'Which point is the vertex, and what does each coordinate mean?',
      options: [
        { text: '(40, 32): 40 m from the bank, 32 m high', correct: true, reply: 'Yes — x tells you where, h(x) tells you how high.' },
        { text: '(32, 40): 32 m from the bank, 40 m high', correct: false, reply: 'The coordinates are swapped: x − 40 = 0 when x = 40.' },
        { text: '(0, 40): the arch starts at 40 m', correct: false, reply: 'At x = 0 the height is 0 — the arch meets the bank.' },
      ],
    },
    takeaway: { who: 'sage', text: 'In vertex form, the first number says where; the last says how high.' },
  },
};
