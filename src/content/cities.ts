import type { CityId, MissionDef, StepDef } from '../engine/types';

export interface LandmarkDef {
  id: string;
  name: string;
  blurb: string;
  missions: string[];
}

export interface CityDef {
  id: CityId;
  name: string;
  country: string;
  local: { uz: string; ru: string };
  tagline: string;
  /** Position on the 2D journey map (0–100 viewBox units). */
  map: [number, number];
  hub: string;
  landmarks: LandmarkDef[];
  unlock: { id: string; title: string; body: string };
}

export const CITIES: CityDef[] = [
  {
    id: 'tashkent', name: 'Tashkent', country: 'Uzbekistan', local: { uz: 'Toshkent', ru: 'Ташкент' },
    tagline: 'Metro fares and a news report', map: [72, 38], hub: 'amir-timur-square',
    unlock: { id: 'tashkent-metro', title: 'Metro route opened', body: 'A metro line now links Amir Timur Square, Chorsu Bazaar, the Herald and the TV Tower. Tap any station to travel.' },
    landmarks: [
      { id: 'amir-timur-square', name: 'Amir Timur Square', blurb: 'The heart of the city and your starting point.', missions: ['tk-sig'] },
      { id: 'metro', name: 'Metro station', blurb: 'Two fare plans are on trial here.', missions: ['tk-sig', 'tk-timed'] },
      { id: 'newsroom', name: 'Tashkent Herald', blurb: 'Reporters need sentences that match the data.', missions: ['tk-duel', 'tk-quest-rw'] },
      { id: 'course', name: 'Driving course', blurb: 'Closed course: braking strip, slalom and parking box. Free course cars.', missions: ['tk-brake'] },
      { id: 'chorsu', name: 'Chorsu Bazaar', blurb: 'Stalls full of quick skill quests and new words.', missions: ['tk-quest-math', 'tk-vocab', 'tk-mixed'] },
      { id: 'madrasa', name: 'Kukeldash Madrasa', blurb: 'Mentors debate here. Catch their mistakes.', missions: ['tk-mentor', 'tk-debate', 'tk-review'] },
      { id: 'tv-tower', name: 'Tashkent TV Tower', blurb: 'The city boss mission waits at the top.', missions: ['tk-boss'] },
    ],
  },
  {
    id: 'astana', name: 'Astana', country: 'Kazakhstan', local: { uz: 'Astana', ru: 'Астана' },
    tagline: 'Survey a tower, test a claim', map: [70, 22], hub: 'bayterek',
    unlock: { id: 'astana-beacon', title: 'Survey beacon lit', body: 'Your measurements are now part of the tower. A survey beam shines from the golden sphere.' },
    landmarks: [
      { id: 'bayterek', name: 'Bayterek Tower', blurb: 'Measure it. Then check what the guide says.', missions: ['as-sig'] },
      { id: 'khan-shatyr', name: 'Khan Shatyr', blurb: 'A giant tent of light — and math quests.', missions: ['as-quest-math', 'as-mixed', 'as-route'] },
      { id: 'ak-orda', name: 'Riverside library', blurb: 'Quiet reading-and-writing quests.', missions: ['as-quest-rw', 'as-vocab'] },
      { id: 'pyramid', name: 'Palace of Peace', blurb: 'Evidence duels under the glass apex.', missions: ['as-duel', 'as-review'] },
      { id: 'nur-alem', name: 'Glass sphere', blurb: 'The Astana boss mission.', missions: ['as-boss', 'as-timed'] },
    ],
  },
  {
    id: 'dubai', name: 'Dubai', country: 'UAE', local: { uz: 'Dubay', ru: 'Дубай' },
    tagline: 'Model a reservoir, pick a proposal', map: [52, 62], hub: 'reservoir',
    unlock: { id: 'dubai-reservoir', title: 'Reservoir filled', body: 'The enlarged reservoir is full and the district’s fountains are running again.' },
    landmarks: [
      { id: 'reservoir', name: 'Desert reservoir', blurb: 'Test how its size changes what it holds.', missions: ['db-sig'] },
      { id: 'burj-khalifa', name: 'Burj Khalifa', blurb: 'The tallest climb: the Dubai boss mission.', missions: ['db-boss', 'db-timed'] },
      { id: 'souk', name: 'Spice souk', blurb: 'Math quests between the stalls.', missions: ['db-quest-math', 'db-mixed'] },
      { id: 'museum-future', name: 'Museum of the Future', blurb: 'Reading-and-writing quests and new words.', missions: ['db-quest-rw', 'db-vocab'] },
      { id: 'dubai-frame', name: 'Dubai Frame', blurb: 'Evidence duels and spaced review.', missions: ['db-duel', 'db-review'] },
    ],
  },
  {
    id: 'london', name: 'London', country: 'UK', local: { uz: 'London', ru: 'Лондон' },
    tagline: 'Model an arch, fix a report', map: [22, 24], hub: 'arch-bridge',
    unlock: { id: 'london-arch', title: 'Arch bridge opened', body: 'The new footbridge is lit and open. Its arch follows your parabola.' },
    landmarks: [
      { id: 'arch-bridge', name: 'New footbridge', blurb: 'Find the top of the arch; fix the report.', missions: ['ln-sig'] },
      { id: 'elizabeth-tower', name: 'Elizabeth Tower', blurb: 'Reading-and-writing quests by the clock.', missions: ['ln-quest-rw', 'ln-duel'] },
      { id: 'tower-bridge', name: 'Tower Bridge', blurb: 'Math quests on the bascules.', missions: ['ln-quest-math', 'ln-mixed'] },
      { id: 'london-eye', name: 'London Eye', blurb: 'One rotation: a timed challenge.', missions: ['ln-timed', 'ln-vocab'] },
      { id: 'st-pauls', name: 'St Paul’s', blurb: 'Review under the dome; the boss beyond.', missions: ['ln-review', 'ln-boss'] },
    ],
  },
  {
    id: 'newyork', name: 'New York', country: 'USA', local: { uz: 'Nyu-York', ru: 'Нью-Йорк' },
    tagline: 'A subway data story and the final trials', map: [8, 30], hub: 'data-desk',
    unlock: { id: 'newyork-headline', title: 'Your headline is live', body: 'Your editorial runs on the Times Square screens. The Trial Hall is open — check its gates.' },
    landmarks: [
      { id: 'data-desk', name: 'City data desk', blurb: 'Investigate the ridership story.', missions: ['ny-sig'] },
      { id: 'subway', name: 'Subway entrance', blurb: 'Timed rides and math quests.', missions: ['ny-timed', 'ny-quest-math'] },
      { id: 'empire-state', name: 'Empire State Building', blurb: 'The New York boss mission.', missions: ['ny-boss', 'ny-mixed'] },
      { id: 'liberty', name: 'Harbor ferry', blurb: 'Reading-and-writing quests and words.', missions: ['ny-quest-rw', 'ny-vocab'] },
      { id: 'brooklyn-bridge', name: 'Brooklyn Bridge', blurb: 'Evidence duels and review.', missions: ['ny-duel', 'ny-review'] },
      { id: 'trial-hall', name: 'Trial Hall', blurb: 'Two final mastery trials: Math and English.', missions: ['targeted'] },
    ],
  },
];

export const CITY_BY_ID = new Map(CITIES.map((c) => [c.id, c]));

// ---------------------------------------------------------------------------
// Scripted missions

const D = (id: string, lines: [string, string][], at?: string): StepDef => ({ kind: 'dialogue', id, lines: lines.map(([who, text]) => ({ who: who as 'sage', text })), at });
const Q = (qid: string, at?: string): StepDef => ({ kind: 'question', id: `q-${qid}`, qid, at });
const I = (id: string, widget: Extract<StepDef, { kind: 'interactive' }>['widget'], prompt?: string, at?: string): StepDef => ({ kind: 'interactive', id, widget, prompt, at });
const M = (script: string, at?: string): StepDef => ({ kind: 'mentor-mistake', id: `mm-${script}`, script, at });
const V = (items: string[]): StepDef => ({ kind: 'vocab', id: 'vocab', items });
const R: StepDef = { kind: 'review', id: 'review' };
const U = (city: CityDef): StepDef => ({ kind: 'unlock', id: 'unlock', unlock: city.unlock.id, title: city.unlock.title, body: city.unlock.body });
const city = (id: CityId) => CITY_BY_ID.get(id)!;

const SCRIPTED: MissionDef[] = [
  {
    id: 'tk-sig', city: 'tashkent', kind: 'signature', title: 'Metro Fare Showdown', landmark: 'metro', unlocks: 'tashkent-metro',
    blurb: 'Compare two metro fare plans, find the break-even point, and help the Herald report it accurately.',
    section: 'mixed', skills: ['Linear models', 'Systems of equations', 'Command of evidence', 'Transitions'], difficulty: 'easy', minutes: 15,
    steps: [
      D('intro', [
        ['sage', 'Welcome to Tashkent. The metro is testing two fares for school trips, and the Herald needs a clear answer by evening.'],
        ['spark', "Plan A: 2,000 so'm a person. Plan B: a 36,000 so'm group fee, then only 800 a person. Easy choice!"],
        ['challenger', 'Maybe. Let’s write each plan as an equation first.'],
      ], 'metro'),
      Q('tk-m-01', 'metro'),
      Q('tk-m-02', 'metro'),
      I('fare-slider', 'fare-slider', 'Drag the passenger count. Find where the two plans swap places.', 'metro'),
      M('fare-always-cheaper', 'metro'),
      Q('tk-m-03', 'metro'),
      D('to-newsroom', [['challenger', 'Our numbers hold up. Now the hard part: saying it correctly. To the Herald.']], 'newsroom'),
      Q('tk-r-01', 'newsroom'),
      Q('tk-r-02', 'newsroom'),
      V(['qualify-claim', 'qualify-competition']),
      R,
      U(city('tashkent')),
    ],
  },
  {
    id: 'tk-mentor', city: 'tashkent', kind: 'mentor-challenge', title: "Bilol's Shortcut", landmark: 'madrasa',
    blurb: 'Bilol solves an equation in ten seconds. Find the step that loses a solution.',
    section: 'math', skills: ['Quadratic equations'], difficulty: 'medium', minutes: 5,
    schedulesTransfer: { qid: 'adv-02', skill: 'quadratic-equations' },
    steps: [M('divide-by-x', 'madrasa'), Q('adv-01', 'madrasa'), D('transfer-note', [['sage', 'I will hand you a fresh equation like this one later. We will see if the lesson stays.']]), R],
  },
  {
    id: 'tk-debate', city: 'tashkent', kind: 'mentor-challenge', title: 'Two Histories', landmark: 'madrasa',
    blurb: 'Bilol and Muxlisa read two texts differently. Challenge the weaker claim with the text itself.',
    section: 'rw', skills: ['Cross-text connections'], difficulty: 'hard', minutes: 5,
    steps: [D('debate-intro', [['sage', 'Two texts, one city, two readings. Do not pick a side until the text picks it for you.']], 'madrasa'), Q('cs-05', 'madrasa'), R],
  },
  {
    id: 'tk-brake', city: 'tashkent', kind: 'mentor-challenge', title: 'The Tashkent Braking Test', landmark: 'course',
    blurb: 'On the closed course one of you drives and the other records the measured speed and stopping distance. Swap, compare the two runs, and answer questions built from your own numbers.',
    section: 'math', skills: ['Rates and units', 'Squares and proportion', 'Measurement'], difficulty: 'medium', minutes: 12,
    steps: [
      D('brake-intro', [
        ['challenger', 'Today the data is yours. One of you drives the course car down the braking strip; the other records what the game measures.'],
        ['spark', 'Fast car, short stop. Easy!'],
        ['sage', 'Measure first. The game times it from your first touch of the brake until the car stands still — the speed then, and the distance it rolls. Then swap seats and do it again at a different speed.'],
      ], 'course'),
      { kind: 'braking', id: 'brake-runs', at: 'course' },
      { kind: 'question', id: 'q-tk-brake-01', qid: 'tk-brake-01', generated: true, at: 'course' },
      { kind: 'question', id: 'q-tk-brake-02', qid: 'tk-brake-02', generated: true, at: 'course' },
      R,
    ],
  },
  {
    id: 'as-sig', city: 'astana', kind: 'signature', title: 'Bayterek Survey', landmark: 'bayterek', unlocks: 'astana-beacon',
    blurb: 'Measure the tower with trigonometry and shadows, then test the tour guide’s claim against the evidence.',
    section: 'mixed', skills: ['Right-triangle trigonometry', 'Similar triangles', 'Command of evidence', 'Words in context'], difficulty: 'medium', minutes: 18,
    steps: [
      D('intro', [
        ['sage', 'Astana. The guide at Bayterek makes confident claims. Measure first, then judge.'],
        ['spark', 'I brought a rangefinder and a protractor!'],
        ['challenger', 'And I brought the guide’s script. We check it line by line.'],
      ], 'bayterek'),
      M('sin-for-tan', 'bayterek'),
      Q('as-m-02', 'bayterek'),
      I('tower', 'tower-trig', 'Move the surveyor. Watch the angle change, then switch to the labeled triangle.', 'bayterek'),
      Q('as-m-01', 'bayterek'),
      Q('as-m-03', 'bayterek'),
      D('guide', [['challenger', 'Now the guide says the viewing level is “well over 100 meters up.” Our log says otherwise. Prove it.']], 'bayterek'),
      Q('as-r-01', 'bayterek'),
      Q('as-r-02', 'bayterek'),
      V(['substantiate', 'undermine', 'hypotenuse']),
      R,
      U(city('astana')),
    ],
  },
  {
    id: 'as-route', city: 'astana', kind: 'mentor-challenge', title: 'Two Routes to the Tent', landmark: 'khan-shatyr',
    blurb: 'River road or ring road? Turn distance and speed into minutes, then decide when the "fast" road really wins.',
    section: 'math', skills: ['Rates and units', 'Linear inequalities', 'Percent change'], difficulty: 'medium', minutes: 8,
    steps: [
      D('route-intro', [
        ['spark', 'The ring road has a 60 km/h limit and the river road only 40. Ring road, obviously!'],
        ['challenger', 'A higher speed is not a shorter time. The ring road is also longer. Turn both routes into minutes.'],
        ['sage', 'If your group has a rental car, drive both routes after this and compare your real times. Drive at the limit — the officers at the crossings will remind you.'],
      ], 'khan-shatyr'),
      Q('as-m-05', 'khan-shatyr'),
      Q('as-m-06', 'khan-shatyr'),
      Q('as-m-07', 'khan-shatyr'),
      R,
    ],
  },
  {
    id: 'db-sig', city: 'dubai', kind: 'signature', title: 'Reservoir Run', landmark: 'reservoir', unlocks: 'dubai-reservoir',
    blurb: 'Model the reservoir, test how its dimensions change its capacity, and choose the best-supported conservation proposal.',
    section: 'mixed', skills: ['Volume', 'Scaling', 'Mean', 'Quantitative evidence', 'Rhetorical synthesis'], difficulty: 'medium', minutes: 18,
    steps: [
      D('intro', [
        ['sage', 'Dubai. Water here is planned like money. Every liter has a job.'],
        ['spark', 'The reservoir is a cylinder. I love cylinders.'],
        ['challenger', 'Then let’s find what it holds — and what happens if we make it bigger.'],
      ], 'reservoir'),
      Q('db-m-01', 'reservoir'),
      M('double-radius', 'reservoir'),
      I('cylinder', 'cylinder-volume', 'Predict first, then watch: double the height, then double the radius.', 'reservoir'),
      Q('db-m-02', 'reservoir'),
      Q('db-m-03', 'reservoir'),
      D('council', [['sage', 'The council can fund one proposal. Let the table choose it, not the loudest voice.']], 'reservoir'),
      Q('db-r-01', 'reservoir'),
      Q('db-r-02', 'reservoir'),
      V(['capacity', 'mitigate', 'allocate']),
      R,
      U(city('dubai')),
    ],
  },
  {
    id: 'ln-sig', city: 'london', kind: 'signature', title: 'Arch over the Thames', landmark: 'arch-bridge', unlocks: 'london-arch',
    blurb: 'Model a footbridge arch, locate its highest point, and remove an ambiguity from the engineering report.',
    section: 'mixed', skills: ['Quadratic vertex form', 'Zeros', 'Weighted averages', 'Clarity', 'Transitions'], difficulty: 'medium', minutes: 18,
    steps: [
      D('intro', [
        ['sage', 'London. A new footbridge needs an arch — and a report nobody can misread.'],
        ['spark', 'Arches are parabolas. I know this one!'],
      ], 'arch-bridge'),
      M('vertex-mixup', 'arch-bridge'),
      Q('adv-03', 'arch-bridge'),
      I('bridge', 'bridge-parabola', 'Slide the point along the arch. Watch the height peak at the vertex.', 'arch-bridge'),
      Q('adv-04', 'arch-bridge'),
      Q('ds-07', 'arch-bridge'),
      D('report', [['challenger', 'The draft report has an “it” that could mean three different things. Engineers can’t guess.']], 'arch-bridge'),
      Q('ln-r-01', 'arch-bridge'),
      Q('ln-r-02', 'arch-bridge'),
      V(['vertex', 'span', 'ambiguous']),
      R,
      U(city('london')),
    ],
  },
  {
    id: 'ny-sig', city: 'newyork', kind: 'signature', title: 'Subway Data Story', landmark: 'data-desk', unlocks: 'newyork-headline',
    blurb: 'Investigate a ridership story, separate association from causation, and defend the editorial conclusion the data support.',
    section: 'mixed', skills: ['Rates', 'Percent change', 'Margin of error', 'Inferences', 'Rhetorical synthesis'], difficulty: 'hard', minutes: 20,
    steps: [
      D('intro', [
        ['sage', 'New York. The last city. The data desk has a story — and an editorial that may claim too much.'],
        ['challenger', 'We check the numbers before anyone writes a headline.'],
      ], 'data-desk'),
      Q('ny-m-03', 'subway'),
      Q('ny-m-01', 'data-desk'),
      I('subway', 'subway-data', 'Compare lines with and without express trains. What does the gap tell you?', 'data-desk'),
      Q('ny-m-02', 'data-desk'),
      Q('ny-r-01', 'data-desk'),
      Q('ny-r-02', 'data-desk'),
      V(['margin-of-error', 'association', 'plausible']),
      R,
      U(city('newyork')),
    ],
  },
];

// ---------------------------------------------------------------------------
// Generated missions (questions are drawn when the mission starts)

function generated(c: CityId, prefix: string): MissionDef[] {
  const lm = (missionId: string) => city(c).landmarks.find((l) => l.missions.includes(missionId))?.id ?? city(c).hub;
  const mk = (suffix: string, d: Omit<MissionDef, 'id' | 'city' | 'landmark'>): MissionDef => ({ ...d, id: `${prefix}-${suffix}`, city: c, landmark: lm(`${prefix}-${suffix}`) });
  return [
    mk('quest-math', { kind: 'skill-quest', title: 'Math skill quest', blurb: 'Five fresh Math questions aimed at your weakest domain.', section: 'math', skills: ['Your weakest Math domain'], difficulty: 'medium', minutes: 10, focus: { section: 'math' } }),
    mk('quest-rw', { kind: 'skill-quest', title: 'English quest', blurb: 'Five fresh English questions.', section: 'rw', skills: ['Your weakest R&W domain'], difficulty: 'medium', minutes: 10, focus: { section: 'rw' } }),
    mk('mixed', { kind: 'mixed', title: 'Mixed mission', blurb: 'Three Math and three English questions.', section: 'mixed', skills: ['Both sections'], difficulty: 'medium', minutes: 12 }),
    mk('duel', { kind: 'evidence-duel', title: 'Evidence duels', blurb: 'Pick an answer, then prove it with the exact words of the text.', section: 'rw', skills: ['Command of evidence', 'Inferences'], difficulty: 'medium', minutes: 12 }),
    mk('vocab', { kind: 'vocab-hunt', title: 'Vocabulary hunt', blurb: 'Translation, reverse translation, meaning in context and recall.', section: 'vocab', skills: ['Academic and Math vocabulary'], difficulty: 'easy', minutes: 5 }),
    mk('review', { kind: 'review', title: 'Spaced review', blurb: 'Retry missed questions and recover the skill with a fresh one (+15 XP comeback).', section: 'mixed', skills: ['Skills you missed'], difficulty: 'medium', minutes: 10 }),
    mk('boss', { kind: 'boss', title: 'City boss mission', blurb: 'Eight harder questions from both sections.', section: 'mixed', skills: ['Both sections, medium–hard'], difficulty: 'hard', minutes: 20 }),
    mk('timed', { kind: 'timed', title: 'Timed challenge (optional)', blurb: 'Five questions in seven minutes. Timing is only used here.', section: 'mixed', skills: ['Speed with accuracy'], difficulty: 'medium', minutes: 7, timedSeconds: 420 }),
  ];
}

export const MISSIONS: MissionDef[] = [
  ...SCRIPTED,
  ...generated('tashkent', 'tk'),
  ...generated('astana', 'as'),
  ...generated('dubai', 'db'),
  ...generated('london', 'ln'),
  ...generated('newyork', 'ny'),
  { id: 'targeted', city: 'newyork', kind: 'targeted', title: 'Targeted practice', blurb: 'Ten questions from the domains you missed in a final trial.', section: 'mixed', skills: ['Trial remediation'], difficulty: 'medium', minutes: 15, landmark: 'trial-hall' },
];

export const SIGNATURE_BY_CITY: Record<CityId, string> = { tashkent: 'tk-sig', astana: 'as-sig', dubai: 'db-sig', london: 'ln-sig', newyork: 'ny-sig' };
