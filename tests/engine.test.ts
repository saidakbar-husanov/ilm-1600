import { test } from 'node:test';
import assert from 'node:assert/strict';
import { applyAction, createInitialState, normalizeState, trialGate, type Action, type GameContext, type QuestionBank } from '../src/engine/game';
import { effectiveNeededFor, levelFromEffective, nextGoal, overallLevel, sectionStatus } from '../src/engine/levels';
import { dateKey, numericMatches, parseNumeric, streakMultiplier, xpFor } from '../src/engine/rules';
import { firstDayInCity, simulateLearner } from '../src/engine/simulate';
import type { Difficulty, Domain, MissionDef, PlayerState, Question, Section } from '../src/engine/types';
import { DOMAINS_BY_SECTION } from '../src/engine/types';

// ---------------------------------------------------------------------------
// A small synthetic bank for rule tests

function mkQ(id: string, section: Section, domain: Domain, skill: string, difficulty: Difficulty, pool: 'practice' | 'trial' = 'practice'): Question {
  return {
    id, section, domain, skill, difficulty, type: 'mc', stem: `Q ${id}`,
    choices: [{ id: 'A', text: 'a' }, { id: 'B', text: 'b' }, { id: 'C', text: 'c' }, { id: 'D', text: 'd' }],
    answer: { kind: 'choice', correct: 'A' }, explanation: { en: 'because', uz: 'chunki', ru: 'потому что' }, pool, source: { origin: 'test' },
  };
}
const qs: Question[] = [];
for (const section of ['math', 'rw'] as Section[]) {
  for (const domain of DOMAINS_BY_SECTION[section]) {
    for (let i = 0; i < 8; i++) qs.push(mkQ(`${domain}-p${i}`, section, domain, `${domain}-skill${i % 2}`, (['easy', 'medium', 'hard'] as Difficulty[])[i % 3]));
    for (let i = 0; i < 10; i++) qs.push(mkQ(`${domain}-t${i}`, section, domain, `${domain}-skill0`, 'medium', 'trial'));
  }
}
const spr: Question = { ...mkQ('spr-1', 'math', 'algebra', 'linear-systems', 'medium'), type: 'spr', choices: undefined, answer: { kind: 'numeric', accepted: ['3/2'] } };
qs.push(spr);
const map = new Map(qs.map((q) => [q.id, q]));
const bank: QuestionBank = { get: (id) => map.get(id), list: () => qs };
const missions: MissionDef[] = [
  { id: 'quest-math', city: 'tashkent', kind: 'skill-quest', title: 'Math quest', blurb: '', section: 'math', skills: [], difficulty: 'medium', minutes: 10, landmark: 'x', focus: { section: 'math' } },
  { id: 'quest-alg', city: 'tashkent', kind: 'skill-quest', title: 'Alg quest', blurb: '', section: 'math', skills: [], difficulty: 'medium', minutes: 10, landmark: 'x', focus: { section: 'math', domains: ['algebra'] } },
  { id: 'review', city: 'tashkent', kind: 'review', title: 'Review', blurb: '', section: 'mixed', skills: [], difficulty: 'medium', minutes: 10, landmark: 'x' },
  { id: 'targeted', city: 'tashkent', kind: 'targeted', title: 'Targeted', blurb: '', section: 'math', skills: [], difficulty: 'medium', minutes: 10, landmark: 'x' },
  {
    id: 'scripted', city: 'tashkent', kind: 'signature', title: 'Scripted', blurb: '', section: 'mixed', skills: [], difficulty: 'easy', minutes: 10, landmark: 'x', unlocks: 'metro',
    steps: [
      { kind: 'dialogue', id: 'd1', lines: [{ who: 'sage', text: 'hi' }] },
      { kind: 'question', id: 's1', qid: 'spr-1' },
      { kind: 'review', id: 'review' },
    ],
  },
];

let clock = Date.UTC(2026, 2, 1, 5, 0, 0);
const ctx = (advanceMs = 1000): GameContext => ({ bank, missions, now: (clock += advanceMs) });
let seq = 0;

function act(s: PlayerState, a: Action, advance = 1000) {
  return applyAction(s, a, ctx(advance));
}
function start(s: PlayerState, missionId: string, options?: { section?: Section; domains?: Domain[] }) {
  const runId = `run-${seq++}`;
  const r = act(s, { type: 'startMission', missionId, runId, options });
  assert.ok(r.result.ok, JSON.stringify(r.result));
  return { s: r.state, runId };
}
function answerAll(s: PlayerState, runId: string, correctFn: (i: number, qid: string) => boolean) {
  const run = s.runs[runId];
  let i = 0;
  for (const st of run.steps) {
    if (st.kind !== 'question') continue;
    const q = bank.get(st.qid)!;
    const ok = correctFn(i++, st.qid);
    const response = q.type === 'spr' ? (ok ? '1.5' : '2') : ok ? 'A' : 'B';
    const r = act(s, { type: 'submitAnswer', attemptId: `att-${seq++}`, runId, stepId: st.id, qid: st.qid, response });
    assert.ok(r.result.ok, JSON.stringify(r.result));
    s = r.state;
  }
  return s;
}
function reviewAll(s: PlayerState, runId: string) {
  for (const a of Object.values(s.attempts)) if (a.runId === runId && !a.correct) s = act(s, { type: 'reviewMistake', runId, attemptId: a.attemptId }).state;
  return s;
}
function withCredits(s: PlayerState, section: Section, n: number) {
  for (let i = 0; i < n; i++) s.credits[`x-${section}-${i}`] = { section, difficulty: 'easy', at: 0, via: 'first' };
}
function withDays(s: PlayerState, n: number) {
  s.activeDays = Array.from({ length: n }, (_, i) => `2026-01-${String(i + 1).padStart(2, '0')}x${i}`);
}

// ---------------------------------------------------------------------------

test('section level anchors and round-down interpolation', () => {
  assert.equal(levelFromEffective(0), 0);
  assert.equal(levelFromEffective(330), 200);
  assert.equal(levelFromEffective(760), 400);
  assert.equal(levelFromEffective(1260), 600);
  assert.equal(levelFromEffective(1630), 700);
  assert.equal(levelFromEffective(2000), 790);
  assert.equal(levelFromEffective(5000), 790);
  assert.equal(levelFromEffective(165), 100); // exactly halfway to 200
  assert.equal(levelFromEffective(164), 90); // 99.39 rounds down
  assert.equal(levelFromEffective(1999), 790 - 10); // 789.76 → 780
  for (let L = 10; L <= 790; L += 10) {
    const e = Math.ceil(effectiveNeededFor(L) - 1e-9);
    assert.ok(levelFromEffective(e) >= L, `level ${L} at ${e}`);
    assert.ok(levelFromEffective(e - 1) < L, `level ${L} not at ${e - 1}`);
  }
});

test('difficulty bonus is capped at 50 and never counts toward the 2,000 gate', () => {
  const s = createInitialState('p', 0, 'UTC');
  for (let i = 0; i < 1990; i++) s.credits[`h${i}`] = { section: 'math', difficulty: 'hard', at: 0, via: 'first' };
  const st = sectionStatus(s, 'math');
  assert.equal(st.bonus, 50);
  assert.equal(st.effective, 2040);
  assert.equal(st.level, 790);
  assert.equal(st.remainingForGate, 10);
  const easy = createInitialState('p', 0, 'UTC');
  withCredits(easy, 'math', 330);
  assert.equal(sectionStatus(easy, 'math').level, 200);
  const med = createInitialState('p', 0, 'UTC');
  for (let i = 0; i < 300; i++) med.credits[`m${i}`] = { section: 'math', difficulty: 'medium', at: 0, via: 'first' };
  assert.equal(sectionStatus(med, 'math').bonus, 15);
});

test('2,500 Math and 1,500 English still needs 500 more English', () => {
  const s = createInitialState('p', 0, 'UTC');
  withCredits(s, 'math', 2500);
  withCredits(s, 'rw', 1500);
  assert.equal(sectionStatus(s, 'math').remainingForGate, 0);
  assert.equal(sectionStatus(s, 'rw').remainingForGate, 500);
});

test('XP multiplier grows 15% per streak step and caps at 4x', () => {
  assert.equal(streakMultiplier(1), 1);
  assert.equal(xpFor('easy', 1), 10);
  assert.equal(xpFor('medium', 1), 20);
  assert.equal(xpFor('hard', 1), 35);
  assert.equal(xpFor('easy', 2), 12); // 11.5 → 12
  assert.equal(xpFor('hard', 3), 46); // 35 × 1.3225 = 46.29
  assert.equal(streakMultiplier(11), 4);
  assert.equal(xpFor('hard', 25), 140);
});

test('SPR answers accept equivalent forms and reject units or mixed numbers', () => {
  assert.ok(numericMatches('3/2', ['1.5']));
  assert.ok(numericMatches('1.50', ['3/2']));
  assert.ok(numericMatches('-4', ['-4']));
  assert.ok(numericMatches('.6666', ['2/3']));
  assert.ok(numericMatches('.6667', ['2/3']));
  assert.ok(numericMatches('0.667', ['2/3']));
  assert.ok(!numericMatches('.66', ['2/3']));
  assert.ok(!numericMatches('0.67', ['2/3']));
  assert.ok(numericMatches('1,200', ['1200']));
  assert.equal(parseNumeric('3 1/2').ok, false);
  assert.equal(parseNumeric('105 m').ok, false);
  assert.equal(parseNumeric('1/0').ok, false);
});

test('streak payouts, reset on a miss, and persistence across refresh', () => {
  let s = createInitialState('p', clock, 'UTC');
  let r = start(s, 'quest-math');
  s = answerAll(r.s, r.runId, (i) => i !== 3); // 3 right, 1 wrong, 1 right
  const atts = Object.values(s.attempts).filter((a) => a.runId === r.runId);
  const xps = atts.map((a) => a.multiplier);
  assert.deepEqual(xps.map((m) => m.toFixed(4)), ['1.0000', '1.1500', '1.3225', '1.0000', '1.0000']);
  assert.deepEqual(atts.map((a) => a.streakAfter), [1, 2, 3, 0, 1]);
  assert.equal(s.streak, 1);
  const reloaded = normalizeState(JSON.parse(JSON.stringify(s)), clock)!;
  assert.equal(reloaded.streak, 1);
  assert.equal(reloaded.xp, s.xp);
});

test('double submit, network retry and refresh never duplicate rewards', () => {
  let s = createInitialState('p', clock, 'UTC');
  const r = start(s, 'quest-math');
  s = r.s;
  const step = s.runs[r.runId].steps.find((x) => x.kind === 'question') as { id: string; qid: string };
  const a: Action = { type: 'submitAnswer', attemptId: 'same-attempt', runId: r.runId, stepId: step.id, qid: step.qid, response: 'A' };
  const one = act(s, a);
  const two = act(one.state, a); // double-click
  const three = act(normalizeState(JSON.parse(JSON.stringify(two.state)), clock)!, a); // refresh then retry
  assert.equal(one.state.xp, three.state.xp);
  assert.equal(Object.keys(three.state.credits).length, 1);
  assert.ok(two.result.ok && two.result.kind === 'feedback' && two.result.feedback.duplicate);
  assert.equal(Object.keys(three.state.attempts).length, 1);
});

test('revealing a solution or retrying after feedback earns no mastery credit', () => {
  let s = createInitialState('p', clock, 'UTC');
  const r = start(s, 'quest-math');
  s = r.s;
  const steps = s.runs[r.runId].steps.filter((x) => x.kind === 'question') as { id: string; qid: string }[];
  s = act(s, { type: 'revealSolution', runId: r.runId, stepId: steps[0].id }).state;
  let res = act(s, { type: 'submitAnswer', attemptId: 'rv1', runId: r.runId, stepId: steps[0].id, qid: steps[0].qid, response: 'A' });
  s = res.state;
  assert.equal(s.attempts.rv1.mode, 'practice');
  assert.equal(s.credits[steps[0].qid], undefined);
  assert.equal(s.xp, 0);
  // wrong, then immediate retry with the explanation visible
  res = act(s, { type: 'submitAnswer', attemptId: 'w1', runId: r.runId, stepId: steps[1].id, qid: steps[1].qid, response: 'B' });
  s = act(res.state, { type: 'submitAnswer', attemptId: 'w2', runId: r.runId, stepId: steps[1].id, qid: steps[1].qid, response: 'A' }).state;
  assert.equal(s.attempts.w2.mode, 'practice');
  assert.equal(s.credits[steps[1].qid], undefined);
});

test('a missed question counts later only in a fresh review attempt, plus a one-time comeback bonus', () => {
  let s = createInitialState('p', clock, 'UTC');
  let r = start(s, 'quest-alg');
  s = answerAll(r.s, r.runId, (i) => i !== 0);
  const missed = Object.values(s.attempts).find((a) => !a.correct)!;
  const skill = bank.get(missed.qid)!.skill;
  s = reviewAll(s, r.runId);
  s = act(s, { type: 'completeMission', runId: r.runId }).state;
  // Replaying the missed question outside review does not count.
  const before = Object.keys(s.credits).length;
  r = start(s, 'review');
  s = r.s;
  const run = s.runs[r.runId];
  const missedStep = run.steps.find((x) => x.kind === 'question' && x.qid === missed.qid);
  assert.ok(missedStep, 'review includes the missed question');
  const freshStep = run.steps.find((x) => x.kind === 'question' && x.qid !== missed.qid && x.reviewFor) as { id: string; qid: string; reviewFor: string } | undefined;
  assert.ok(freshStep, 'review includes a fresh question on the missed skill');
  s = answerAll(s, r.runId, () => true);
  assert.ok(s.credits[missed.qid], 'missed question credited in the later review');
  assert.equal(s.credits[missed.qid].via, 'review');
  const comebacks = Object.values(s.attempts).filter((a) => a.comeback);
  assert.equal(comebacks.length, 1);
  assert.equal(comebacks[0].comeback!.xp, 15);
  assert.equal(comebacks[0].comeback!.skill, skill);
  assert.ok(Object.keys(s.credits).length > before);
  assert.equal(Object.values(s.reviews).filter((x) => x.status === 'resolved').length, 1);
});

test('active day needs five scored questions and reviewed mistakes, counted once per date in the saved time zone', () => {
  // 20:00 UTC on 1 March is 01:00 on 2 March in Tashkent (UTC+5).
  clock = Date.UTC(2026, 2, 1, 20, 0, 0);
  let s = createInitialState('p', clock, 'Asia/Tashkent');
  let r = start(s, 'quest-math');
  s = answerAll(r.s, r.runId, (i) => i !== 2);
  const blocked = act(s, { type: 'completeMission', runId: r.runId });
  assert.equal(blocked.result.ok, false, 'mistake not reviewed yet');
  s = reviewAll(s, r.runId);
  let done = act(s, { type: 'completeMission', runId: r.runId });
  assert.ok(done.result.ok && done.result.kind === 'completed' && done.result.complete.dayCounted);
  s = done.state;
  assert.deepEqual(s.activeDays, ['2026-03-02']);
  assert.equal(dateKey(Date.UTC(2026, 2, 1, 20, 0, 0), 'UTC'), '2026-03-01');
  r = start(s, 'quest-math');
  s = reviewAll(answerAll(r.s, r.runId, () => true), r.runId);
  done = act(s, { type: 'completeMission', runId: r.runId });
  assert.equal(done.state.activeDays.length, 1, 'same date counts once');
  // A replay (practice only) does not count as an active day.
  s = done.state;
  clock += 3 * 86400000; // a missed day in between keeps progress
  r = start(s, 'scripted');
  s = reviewAll(answerAll(r.s, r.runId, () => true), r.runId);
  done = act(s, { type: 'completeMission', runId: r.runId });
  assert.ok(done.result.ok && done.result.kind === 'completed' && !done.result.complete.dayCounted, 'scripted mission has 1 scored question');
  assert.equal(done.state.activeDays.length, 1);
  assert.ok(done.state.unlocks.includes('metro'));
});

test('59 active days cannot unlock a trial; 1,999 correct cannot count as 2,000', () => {
  const s = createInitialState('p', clock, 'UTC');
  withCredits(s, 'math', 2000);
  withCredits(s, 'rw', 2000);
  withDays(s, 59);
  assert.equal(trialGate(s, 'math').unlocked, false);
  assert.match(trialGate(s, 'math').reasons[0], /1 more active study day/);
  const res = act(s, { type: 'startTrial', section: 'math', trialRunId: 't0' });
  assert.equal(res.result.ok, false);
  withDays(s, 60);
  assert.equal(trialGate(s, 'math').unlocked, true);
  const s2 = createInitialState('p', clock, 'UTC');
  withCredits(s2, 'math', 1999);
  withDays(s2, 60);
  assert.equal(trialGate(s2, 'math').unlocked, false);
  assert.match(trialGate(s2, 'math').reasons.join(), /1 more distinct correct answer/);
});

test('passing Math alone awards only Math 800; failing assigns targeted practice before a fresh attempt', () => {
  let s = createInitialState('p', clock, 'UTC');
  withCredits(s, 'math', 2000);
  withCredits(s, 'rw', 2000);
  withDays(s, 60);
  s = act(s, { type: 'startTrial', section: 'math', trialRunId: 'tm1' }).state;
  const run = s.trialRuns.tm1;
  assert.equal(run.qids.length, 20);
  for (const dom of DOMAINS_BY_SECTION.math) assert.equal(run.qids.filter((id) => bank.get(id)!.domain === dom).length, 5);
  assert.ok(run.qids.every((id) => bank.get(id)!.pool === 'trial'));
  run.qids.forEach((qid, i) => { s = act(s, { type: 'submitTrialAnswer', attemptId: `ta${i}`, trialRunId: 'tm1', qid, response: i < 16 ? 'A' : 'B' }).state; });
  const fin = act(s, { type: 'finishTrial', trialRunId: 'tm1' });
  s = fin.state;
  assert.ok(fin.result.ok && fin.result.kind === 'trialFinished' && fin.result.trial.run.passed);
  assert.equal(sectionStatus(s, 'math').level, 800);
  assert.equal(sectionStatus(s, 'rw').level, 790);
  assert.equal(overallLevel(s), 1590);
  assert.equal(nextGoal(s).kind, 'trials');

  // R&W: fail with 15/20 (75%)
  s = act(s, { type: 'startTrial', section: 'rw', trialRunId: 'tr1' }).state;
  s.trialRuns.tr1.qids.forEach((qid, i) => { s = act(s, { type: 'submitTrialAnswer', attemptId: `tb${i}`, trialRunId: 'tr1', qid, response: i < 15 ? 'A' : 'B' }).state; });
  s = act(s, { type: 'finishTrial', trialRunId: 'tr1' }).state;
  assert.equal(s.trials.rw.passed, false);
  assert.ok(s.trials.rw.remediation);
  assert.equal(trialGate(s, 'rw').unlocked, false);
  assert.equal(act(s, { type: 'startTrial', section: 'rw', trialRunId: 'tr2' }).result.ok, false);
  // targeted practice
  const r = start(s, 'targeted', { section: 'rw' });
  s = reviewAll(answerAll(r.s, r.runId, () => true), r.runId);
  assert.equal(s.trials.rw.remediation!.progress, s.trials.rw.remediation!.required);
  assert.equal(trialGate(s, 'rw').unlocked, true);
  s = act(s, { type: 'startTrial', section: 'rw', trialRunId: 'tr2' }).state;
  const overlap = s.trialRuns.tr2.qids.filter((id) => s.trialRuns.tr1.qids.includes(id));
  assert.equal(overlap.length, 0, 'retry uses fresh questions');
  s.trialRuns.tr2.qids.forEach((qid, i) => { s = act(s, { type: 'submitTrialAnswer', attemptId: `tc${i}`, trialRunId: 'tr2', qid, response: 'A' }).state; });
  s = act(s, { type: 'finishTrial', trialRunId: 'tr2' }).state;
  assert.equal(overallLevel(s), 1600);
  // reserve now exhausted (10 per domain, 10 used)
  const s3 = createInitialState('p', clock, 'UTC');
  withCredits(s3, 'rw', 2000); withDays(s3, 60);
  s3.trials.rw.usedQids = qs.filter((q) => q.pool === 'trial' && q.section === 'rw' && q.domain === 'conventions').slice(0, 6).map((q) => q.id);
  const ex = act(s3, { type: 'startTrial', section: 'rw', trialRunId: 'tr9' });
  assert.equal(ex.result.ok, false);
  assert.match((ex.result as { error: string }).error, /conventions \(4\/5\)/);
});

test('refresh resumes the exact step and sub-step', () => {
  let s = createInitialState('p', clock, 'UTC');
  const r = start(s, 'scripted');
  s = act(r.s, { type: 'saveStep', runId: r.runId, stepIndex: 1, patch: { 's1:phase': 'hint', slider: 42 } }).state;
  assert.equal(act(s, { type: 'saveStep', runId: r.runId, stepIndex: 2 }).result.ok, false, 'cannot skip an unanswered question');
  const reloaded = normalizeState(JSON.parse(JSON.stringify(s)), clock)!;
  assert.equal(reloaded.activeRunId, r.runId);
  assert.equal(reloaded.runs[r.runId].stepIndex, 1);
  assert.equal(reloaded.runs[r.runId].stepState.slider, 42);
});

test('simulated easy-only, mixed and hard-heavy learners keep progressing through day 60', () => {
  const profiles = ['easy-only', 'mixed', 'hard-heavy'] as const;
  const firsts: Record<string, Record<string, number | undefined>> = {};
  for (const p of profiles) {
    const rows = simulateLearner(p, { days: 62 });
    firsts[p] = firstDayInCity(rows);
    // Before the pre-trial cap (790 + 790) the map should move almost every day.
    let flatDays = 0;
    for (let i = 1; i < rows.length && rows[i - 1].overall < 1580; i++) if (rows[i].overall <= rows[i - 1].overall) flatDays++;
    assert.ok(flatDays <= 2, `${p}: ${flatDays} days without a level gain before the cap`);
    // After the cap, the trial gate still advances every day (days and distinct answers).
    for (let i = 1; i < 60; i++) {
      if (rows[i - 1].overall < 1580) continue;
      assert.ok(rows[i].mathDistinct > rows[i - 1].mathDistinct && rows[i].rwDistinct > rows[i - 1].rwDistinct);
    }
    assert.ok(rows[59].mathDistinct >= 2000 && rows[59].rwDistinct >= 2000, `${p}: reaches 2,000 by day 60`);
    assert.ok(rows.every((r) => r.mathBonus <= 50 && r.rwBonus <= 50));
    const ny = firsts[p].newyork!;
    assert.ok(ny >= 44 && ny <= 52, `${p}: New York on day ${ny}`);
    assert.ok(rows[45].overall > rows[38].overall + 40, `${p}: meaningful gain between days 39 and 46`);
  }
  assert.ok(firsts['hard-heavy'].newyork! <= firsts['easy-only'].newyork!);
  assert.ok(firsts['easy-only'].astana! >= 10 && firsts['easy-only'].astana! <= 12, `astana ${firsts['easy-only'].astana}`);
});
