import type { Lang } from '../engine/types';

/**
 * Interface strings. Scored SAT content always stays in English; these
 * translations support navigation and explanations in the chosen language mode.
 */
const STRINGS = {
  continue: { en: 'Continue journey', uz: 'Sayohatni davom ettirish', ru: 'Продолжить путь' },
  startFirst: { en: 'Start your first mission', uz: 'Birinchi missiyani boshlash', ru: 'Начать первую миссию' },
  begin: { en: 'Begin', uz: 'Boshlash', ru: 'Начать' },
  submit: { en: 'Submit', uz: 'Javob berish', ru: 'Ответить' },
  next: { en: 'Next', uz: 'Keyingi', ru: 'Далее' },
  correct: { en: 'Correct', uz: 'Toʻgʻri', ru: 'Верно' },
  incorrect: { en: 'Not quite', uz: 'Notoʻgʻri', ru: 'Неверно' },
  explanation: { en: 'Why', uz: 'Izoh', ru: 'Объяснение' },
  bilingual: { en: 'Key idea', uz: 'Asosiy fikr (oʻzbekcha)', ru: 'Главная мысль (по-русски)' },
  review: { en: 'Review your mistakes', uz: 'Xatolaringizni koʻrib chiqing', ru: 'Разберите ошибки' },
  map: { en: 'Map', uz: 'Xarita', ru: 'Карта' },
  route: { en: 'Today', uz: 'Bugun', ru: 'Сегодня' },
  stats: { en: 'Progress', uz: 'Natijalar', ru: 'Прогресс' },
  settings: { en: 'Settings', uz: 'Sozlamalar', ru: 'Настройки' },
  challenges: { en: 'Missions', uz: 'Missiyalar', ru: 'Миссии' },
  words: { en: 'Words', uz: 'Soʻzlar', ru: 'Слова' },
  math: { en: 'Math', uz: 'Matematika', ru: 'Математика' },
  rw: { en: 'English', uz: 'Ingliz tili', ru: 'Английский' },
  journey: { en: 'Journey Level', uz: 'Sayohat darajasi', ru: 'Уровень пути' },
  activeDays: { en: 'Active days', uz: 'Faol kunlar', ru: 'Активные дни' },
  streak: { en: 'Streak', uz: 'Ketma-ketlik', ru: 'Серия' },
  language: { en: 'Language mode', uz: 'Til rejimi', ru: 'Языковой режим' },
  travel: { en: 'Travel', uz: 'Borish', ru: 'Поехать' },
  locked: { en: 'Locked', uz: 'Yopiq', ru: 'Закрыто' },
  practiceOnly: { en: 'Practice only', uz: 'Faqat mashq', ru: 'Только практика' },
  skip: { en: 'Skip animation', uz: 'Animatsiyani oʻtkazish', ru: 'Пропустить анимацию' },
  replay: { en: 'Replay', uz: 'Qayta koʻrish', ru: 'Повторить' },
  flatView: { en: 'Flat view', uz: 'Tekis koʻrinish', ru: 'Плоский вид' },
  view3d: { en: '3D view', uz: '3D koʻrinish', ru: '3D-вид' },
  calculator: { en: 'Calculator', uz: 'Kalkulyator', ru: 'Калькулятор' },
  leave: { en: 'Leave mission', uz: 'Missiyadan chiqish', ru: 'Выйти из миссии' },
  finish: { en: 'Finish mission', uz: 'Missiyani yakunlash', ru: 'Завершить миссию' },
  trials: { en: 'Final trials', uz: 'Yakuniy sinovlar', ru: 'Финальные испытания' },
} as const;

export type StringKey = keyof typeof STRINGS;

export function t(key: StringKey, lang: Lang | 'en' = 'en'): string {
  return STRINGS[key][lang];
}

/** English label with the selected translation, for compact bilingual buttons. */
export function tt(key: StringKey, lang: Lang): { en: string; tr: string } {
  return { en: STRINGS[key].en, tr: STRINGS[key][lang] };
}

export const LANG_LABEL: Record<Lang, string> = { uz: 'English – Oʻzbekcha', ru: 'English – Русский' };

export const DOMAIN_LABEL: Record<string, string> = {
  algebra: 'Algebra',
  'advanced-math': 'Advanced Math',
  psda: 'Problem-Solving and Data Analysis',
  'geometry-trig': 'Geometry and Trigonometry',
  'information-ideas': 'Information and Ideas',
  'craft-structure': 'Craft and Structure',
  'expression-ideas': 'Expression of Ideas',
  conventions: 'Standard English Conventions',
};

export const skillLabel = (s: string) => s.replace(/-/g, ' ').replace(/^\w/, (c) => c.toUpperCase());
