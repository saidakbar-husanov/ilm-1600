import { STUDENT_BY_ID } from './characters';
import type { MentorLook } from './mentors';

/** Every choice in the character creator. The basic choices are all free. */
export const APPEARANCE_OPTIONS = {
  preset: ['ruxshona', 'madina', 'sanjar', 'muhammadamin', 'custom'],
  body: ['feminine', 'masculine', 'neutral'],
  face: ['calm', 'bright', 'focused', 'friendly'],
  skin: ['#f1d1b5', '#e3b796', '#d8a682', '#c99872', '#b8845e', '#9a6a48', '#7a5236', '#5a3a26'],
  hairStyle: ['short', 'curls', 'bun', 'long', 'scarf', 'buzz', 'ponytail'],
  hair: ['#120d0a', '#2a1a12', '#4a2e1c', '#6b4a2a', '#a0703c', '#c9a15a', '#8c8c8c', '#7b2f3a'],
  outfit: ['#c2413a', '#2a6f8f', '#2d8a57', '#5a4fa3', '#d99a1e', '#13a39a', '#3b3f46', '#e6e2d8', '#e86fa0', '#1f3b73'],
  top: ['tee', 'hoodie', 'jacket', 'robe'],
  bottom: ['#2b2f36', '#3d3553', '#26324a', '#4a4a4a', '#6b5a45', '#1f2a1f'],
  accessories: ['glasses', 'backpack', 'headphones', 'cap', 'doppi', 'neckscarf'],
} as const;

export interface Appearance {
  preset: string; body: string; face: string; skin: string; hairStyle: string; hair: string;
  outfit: string; top: string; bottom: string; accessories: string[];
}

export const LABELS: Record<string, string> = {
  feminine: 'Feminine', masculine: 'Masculine', neutral: 'Neutral',
  calm: 'Calm', bright: 'Bright smile', focused: 'Focused', friendly: 'Friendly',
  short: 'Short', curls: 'Curls', bun: 'Bun', long: 'Long', scarf: 'Headscarf', buzz: 'Buzz cut', ponytail: 'Ponytail',
  tee: 'T-shirt', hoodie: 'Hoodie', jacket: 'Jacket', robe: 'Chapan robe',
  glasses: 'Glasses', backpack: 'Backpack', headphones: 'Headphones', cap: 'Cap', doppi: 'Doppi', neckscarf: 'Neck scarf',
  ruxshona: 'Ruxshona', madina: 'Madina', sanjar: 'Sanjar', muhammadamin: 'Muhammadamin', custom: 'My own',
};

/** A starting appearance from one of the four students. */
export function presetAppearance(id: string): Appearance {
  const s = STUDENT_BY_ID.get(id as 'ruxshona');
  const look = s?.look;
  const fem = id === 'ruxshona' || id === 'madina';
  const nearest = <T extends string>(list: readonly T[], v: string | undefined, fallback: T): T => (v && (list as readonly string[]).includes(v) ? (v as T) : fallback);
  return {
    preset: s ? id : 'custom',
    body: fem ? 'feminine' : 'masculine',
    face: id === 'sanjar' ? 'bright' : id === 'muhammadamin' ? 'focused' : id === 'madina' ? 'calm' : 'friendly',
    skin: nearest(APPEARANCE_OPTIONS.skin, look?.skin, '#d8a682'),
    hairStyle: look?.hairStyle === 'cap' ? 'short' : nearest(APPEARANCE_OPTIONS.hairStyle, look?.hairStyle, 'short'),
    hair: nearest(APPEARANCE_OPTIONS.hair, look?.hair, '#2a1a12'),
    outfit: nearest(APPEARANCE_OPTIONS.outfit, look?.outfit, '#2a6f8f'),
    top: 'tee',
    bottom: nearest(APPEARANCE_OPTIONS.bottom, look?.bottom, '#2b2f36'),
    accessories: [...(look?.glasses ? ['glasses'] : []), ...(look?.cap ? ['cap'] : []), ...(look?.backpack ? ['backpack'] : [])],
  };
}

/** Turns creator choices into what the 3D rig draws. */
export function lookFromAppearance(a: Appearance): MentorLook {
  const has = (x: string) => a.accessories.includes(x);
  const height = a.body === 'feminine' ? 1.62 : a.body === 'masculine' ? 1.76 : 1.69;
  return {
    skin: a.skin,
    hair: a.hair,
    hairStyle: a.hairStyle as MentorLook['hairStyle'],
    outfit: a.outfit,
    accent: a.top === 'jacket' ? '#f2f0ea' : '#f4e6d2',
    bottom: a.bottom,
    scarf: a.outfit,
    height,
    backpack: has('backpack'),
    glasses: has('glasses'),
    ...(has('cap') ? { cap: '#1f3b73' } : {}),
    ...(has('doppi') ? { hat: 'doppi' as const } : {}),
    body: a.body as MentorLook['body'],
    face: a.face as MentorLook['face'],
    top: a.top as MentorLook['top'],
    headphones: has('headphones'),
    neckScarf: has('neckscarf'),
  };
}
