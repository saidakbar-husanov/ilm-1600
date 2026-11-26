import type { MentorLook } from './mentors';

/** The four students a player can choose. The three not chosen appear as classmates in the cities. */
export interface StudentDef {
  id: 'ruxshona' | 'madina' | 'sanjar' | 'muhammadamin';
  name: string;
  tagline: string;
  /** What they say when you meet them as a classmate. */
  greeting: string;
  look: MentorLook;
}

export const STUDENTS: StudentDef[] = [
  {
    id: 'ruxshona', name: 'Ruxshona', tagline: 'Loves data stories and tidy graphs.',
    greeting: 'I’ve been collecting numbers all morning. Want to check them with me?',
    look: { skin: '#e3b796', hair: '#2a1a12', hairStyle: 'long', outfit: '#c2413a', accent: '#f4e6d2', height: 1.64, bottom: '#2f3640' },
  },
  {
    id: 'madina', name: 'Madina', tagline: 'Reads everything twice — and catches what others miss.',
    greeting: 'There’s a sentence in this report that doesn’t sit right. Help me find it?',
    look: { skin: '#d8a682', hair: '#1f1611', hairStyle: 'scarf', outfit: '#2a6f8f', accent: '#e8d9b5', height: 1.62, bottom: '#3d3553', scarf: '#7a4b8c' },
  },
  {
    id: 'sanjar', name: 'Sanjar', tagline: 'Fast with equations, faster on his feet.',
    greeting: 'Race you to the next answer! Then I’ll show you my shortcut.',
    look: { skin: '#d1a07a', hair: '#1b1410', hairStyle: 'short', outfit: '#2d8a57', accent: '#f2c14e', height: 1.78, bottom: '#2b2f36', cap: '#1f3b73' },
  },
  {
    id: 'muhammadamin', name: 'Muhammadamin', tagline: 'Calm, careful, and great at geometry.',
    greeting: 'Every shape has a reason. Let’s find this one’s.',
    look: { skin: '#c99872', hair: '#120d0a', hairStyle: 'curls', outfit: '#5a4fa3', accent: '#e9e4f5', height: 1.76, bottom: '#24282f', glasses: true },
  },
];

export const STUDENT_BY_ID = new Map(STUDENTS.map((s) => [s.id, s]));
