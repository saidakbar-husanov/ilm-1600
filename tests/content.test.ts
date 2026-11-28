import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildBank } from '../src/content/bank';
import { CITIES, MISSIONS, SIGNATURE_BY_CITY } from '../src/content/cities';
import { MISTAKE_SCRIPTS } from '../src/content/mentors';
import { VOCAB, VOCAB_BY_ID } from '../src/content/vocab';
import { applyAction, createInitialState, type GameContext } from '../src/engine/game';
import { validateImport } from '../src/engine/importer';
import { parseNumeric } from '../src/engine/rules';
import { DOMAINS_BY_SECTION, type Question } from '../src/engine/types';

const bank = buildBank();

function toImportRow(q: Question) {
  return {
    id: q.id, section: q.section, domain: q.domain, skill: q.skill, difficulty: q.difficulty, type: q.type, passage: q.passage, stem: q.stem,
    choices: q.choices, answer: q.answer.kind === 'choice' ? q.answer.correct : { accepted: q.answer.accepted }, explanation: q.explanation,
    pool: q.pool, source: q.source,
  };
}

test('starter bank passes the importer with no errors and no duplicates', () => {
  const { report } = validateImport({ format: 'ilm1600-question-import@1', questions: bank.all.map(toImportRow) });
  const errors = report.issues.filter((i) => i.level === 'error');
  assert.deepEqual(errors, []);
  assert.equal(report.duplicates.length, 0);
  const warnings = report.issues.filter((i) => i.level === 'warning');
  assert.deepEqual(warnings.map((w) => `${w.id}:${w.code}`), [], 'starter items have bilingual explanations and distractor notes');
  for (const sec of ['math', 'rw'] as const) {
    for (const d of DOMAINS_BY_SECTION[sec]) {
      assert.ok(report.bySection[sec].byDomain[d].practice >= 7, `${d} practice`);
      assert.ok(report.bySection[sec].byDomain[d].trial >= 5, `${d} trial reserve`);
    }
  }
});

test('every question is well formed', () => {
  for (const q of bank.all) {
    if (q.type === 'mc') {
      assert.equal(q.choices?.length, 4, q.id);
      assert.ok(q.answer.kind === 'choice' && q.choices!.some((c) => c.id === (q.answer as { correct: string }).correct), q.id);
      for (const c of q.choices!) if (q.answer.kind === 'choice' && c.id !== q.answer.correct) assert.ok(q.explanation.whyWrong?.[c.id], `${q.id} ${c.id} why-wrong`);
    } else {
      assert.ok(q.answer.kind === 'numeric' && q.answer.accepted.every((a) => parseNumeric(a).ok), q.id);
    }
    assert.ok(q.explanation.en.length > 20 && q.explanation.uz && q.explanation.ru, `${q.id} explanation`);
    const p = q.presentation;
    const text = q.passage ?? '';
    if (p?.kind === 'escaping-word') assert.ok(text.includes(p.clue), `${q.id} clue`);
    if (p?.kind === 'evidence-duel') for (const e of p.evidence) assert.ok(text.includes(e), `${q.id} evidence "${e}"`);
    if (p?.kind === 'debate') assert.ok(text.includes(p.challengePhrase), `${q.id} challenge phrase`);
    if (p?.kind === 'grammar') assert.ok(q.type === 'mc', q.id);
    for (const v of q.vocab ?? []) assert.ok(VOCAB_BY_ID.has(v), `${q.id} vocab ${v}`);
  }
});

test('missions reference real questions, scripts, vocabulary and landmarks; trial items stay out of practice', () => {
  const trialIds = new Set(bank.all.filter((q) => q.pool === 'trial').map((q) => q.id));
  for (const m of MISSIONS) {
    const city = CITIES.find((c) => c.id === m.city)!;
    assert.ok(city.landmarks.some((l) => l.id === m.landmark), `${m.id} landmark ${m.landmark}`);
    for (const s of m.steps ?? []) {
      if (s.kind === 'question') { assert.ok(bank.get(s.qid), `${m.id} ${s.qid}`); assert.ok(!trialIds.has(s.qid)); }
      if (s.kind === 'mentor-mistake') assert.ok(MISTAKE_SCRIPTS[s.script], s.script);
      if (s.kind === 'vocab') for (const v of s.items) assert.ok(VOCAB_BY_ID.has(v), v);
      if (s.at) assert.ok(city.landmarks.some((l) => l.id === s.at), `${m.id} at ${s.at}`);
    }
    if (m.kind === 'signature') {
      const scored = (m.steps ?? []).filter((s) => s.kind === 'question').length;
      assert.ok(scored >= 5, `${m.id} has ${scored} scored questions`);
      const secs = new Set((m.steps ?? []).filter((s) => s.kind === 'question').map((s) => bank.get((s as { qid: string }).qid)!.section));
      assert.equal(secs.size, 2, `${m.id} uses both sections`);
    }
  }
  for (const c of CITIES) for (const l of c.landmarks) for (const id of l.missions) assert.ok(MISSIONS.some((m) => m.id === id), `${c.id}/${l.id} → ${id}`);
  for (const s of Object.values(MISTAKE_SCRIPTS)) assert.equal(s.reasoning.filter((r) => r.faulty).length, 1, s.id);
  assert.ok(Object.values(SIGNATURE_BY_CITY).every((id) => MISSIONS.some((m) => m.id === id)));
  assert.ok(VOCAB.length >= 30);
  assert.ok(VOCAB.every((v) => v.wrongUz.length >= 3 && v.wrongRu.length >= 3 && v.wrongEn.length >= 3));
});

test('the Tashkent opening mission counts as an active day and opens the metro route', () => {
  let now = Date.UTC(2026, 10, 26, 6, 0, 0);
  const ctx = (): GameContext => ({ bank, missions: MISSIONS, now: (now += 30000) });
  let s = createInitialState('p', now, 'Asia/Tashkent');
  s = applyAction(s, { type: 'startMission', missionId: 'tk-sig', runId: 'r1' }, ctx()).state;
  const run = s.runs.r1;
  const answers: Record<string, string> = { 'tk-m-01': 'B', 'tk-m-02': '30', 'tk-m-03': 'A', 'tk-r-01': 'B', 'tk-r-02': 'B' };
  for (const st of run.steps) {
    if (st.kind !== 'question') continue;
    const r = applyAction(s, { type: 'submitAnswer', attemptId: `a-${st.qid}`, runId: 'r1', stepId: st.id, qid: st.qid, response: answers[st.qid] }, ctx());
    assert.ok(r.result.ok);
    s = r.state;
  }
  assert.equal(s.xp, 10 + 23 + 0 + 20 + 12); // streak 1,2 then miss, then 1,2
  const blocked = applyAction(s, { type: 'completeMission', runId: 'r1' }, ctx());
  assert.equal(blocked.result.ok, false);
  s = applyAction(s, { type: 'reviewMistake', runId: 'r1', attemptId: 'a-tk-m-03' }, ctx()).state;
  const done = applyAction(s, { type: 'completeMission', runId: 'r1' }, ctx());
  assert.ok(done.result.ok && done.result.kind === 'completed');
  assert.equal(done.result.complete.dayCounted, true);
  assert.equal(done.result.complete.unlock, 'tashkent-metro');
  assert.deepEqual(done.state.activeDays, ['2026-11-26']);
  assert.ok(Object.values(done.state.reviews).some((r) => r.skill === 'linear-inequalities' && r.status === 'open'));
});

test('an update adds new built-in missions and questions to an existing database, once, without touching staff edits', async () => {
  const { DatabaseSync } = await import('node:sqlite');
  const { mkdtempSync } = await import('node:fs');
  const { tmpdir } = await import('node:os');
  const { join } = await import('node:path');
  const { createContent } = await import('../server/content');
  const file = join(mkdtempSync(join(tmpdir(), 'ilm-mig-')), 'old.db');
  const qid = buildBank().all.at(-1)!.id;
  // An install made before 'tk-brake' and the last question existed: take them out of the tables and the live release.
  let db = new DatabaseSync(file);
  let c = createContent(db);
  const releasesBefore = () => (db.prepare('SELECT COUNT(*) AS n FROM releases').get() as { n: number }).n;
  db.prepare('DELETE FROM missions WHERE id = ?').run('tk-brake'); db.prepare('DELETE FROM mission_versions WHERE mission_id = ?').run('tk-brake');
  db.prepare('DELETE FROM questions WHERE id = ?').run(qid); db.prepare('DELETE FROM question_versions WHERE question_id = ?').run(qid);
  const active = c.activeId()!;
  const snap = JSON.parse((db.prepare('SELECT snapshot FROM releases WHERE id = ?').get(active) as { snapshot: string }).snapshot);
  delete snap.m['tk-brake']; delete snap.q[qid];
  db.prepare('UPDATE releases SET snapshot = ? WHERE id = ?').run(JSON.stringify(snap), active);
  // a staff edit to an existing mission must survive the update
  const edited = { ...MISSIONS.find((m) => m.id === 'tk-quest-math')!, title: 'Edited by staff' };
  const ed = c.saveMission(edited, { actor: null });
  const s2 = JSON.parse((db.prepare('SELECT snapshot FROM releases WHERE id = ?').get(active) as { snapshot: string }).snapshot);
  s2.m['tk-quest-math'] = ed.version;
  db.prepare('UPDATE releases SET snapshot = ? WHERE id = ?').run(JSON.stringify(s2), active);
  const n0 = releasesBefore();
  db.close();
  // restart after the update
  db = new DatabaseSync(file);
  c = createContent(db);
  const now = JSON.parse((db.prepare('SELECT snapshot, kind FROM releases WHERE id = ?').get(c.activeId()!) as { snapshot: string }).snapshot);
  assert.equal(releasesBefore(), n0 + 1, 'one migration release');
  assert.ok(now.m['tk-brake'] && now.q[qid], 'the new mission and question are live');
  assert.ok(c.missionRow('tk-brake') && c.questionRow(qid));
  assert.equal(now.m['tk-quest-math'], ed.version, 'the staff edit is still the live version');
  db.close();
  // a second restart adds nothing
  db = new DatabaseSync(file);
  c = createContent(db);
  assert.equal(releasesBefore(), n0 + 1, 'no second migration release');
  db.close();
});
