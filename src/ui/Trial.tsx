import { currentRules } from '../engine/config';
import { useEffect, useRef, useState } from 'react';
import { DOMAIN_LABEL } from '../content/i18n';
import type { TrialResult } from '../engine/game';
import type { Lang, PlayerState } from '../engine/types';
import { Icon, RichText } from './common';
import { Figure } from './Figure';
import { publicQuestion, type JourneyStore } from './store';

/** Final mastery trial: 20 fresh questions, no feedback until the end. */
export function TrialScreen({ store, state, trialRunId, lang, onClose }: { store: JourneyStore; state: PlayerState; trialRunId: string; lang: Lang; onClose: () => void }) {
  const run = state.trialRuns[trialRunId];
  const firstOpen = run.qids.findIndex((id) => !run.answers[id]);
  const [i, setI] = useState(firstOpen < 0 ? run.qids.length : firstOpen);
  const [resp, setResp] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<TrialResult | null>(null);
  const section = run.section === 'math' ? 'Math' : 'English';
  const asked = useRef(false);

  const finish = async () => {
    asked.current = true;
    setBusy(true);
    const r = await store.dispatch({ type: 'finishTrial', trialRunId });
    setBusy(false);
    if (r.ok && r.kind === 'trialFinished') setResult(r.trial); else if (!r.ok) setErr(r.error);
  };
  useEffect(() => {
    if (run.finishedAt && !result && !asked.current) { asked.current = true; finish(); }
  }, [run.finishedAt, result]); // eslint-disable-line react-hooks/exhaustive-deps
  if (result || run.finishedAt) {
    if (!result) return <aside className="runner trial"><div className="runner-body" role="status">Loading results…</div></aside>;
    const passed = result.run.passed;
    return (
      <aside className="runner trial" aria-label="Trial results">
        <header className="runner-head"><div><p className="kicker">{section} final trial</p><h2>{passed ? `Passed: ${section} Level 800` : 'Not this time'}</h2></div><button className="icon-btn" onClick={onClose} aria-label="Close"><Icon name="close" /></button></header>
        <div className="runner-body">
          <div className="stat-row"><div><strong>{result.run.score} / {result.run.qids.length}</strong><span>correct</span></div><div><strong>{Math.round((result.run.score! / result.run.qids.length) * 100)}%</strong><span>pass mark {Math.round(currentRules().trialPass * 100)}%</span></div></div>
          {passed ? <p className="ok-note">{section} is complete at 800.{state.trials.math.passed && state.trials.rw.passed ? ' Both trials passed — Journey Level 1600.' : ' The other section still needs its own trial for 1600.'}</p>
            : <p>Targeted practice is assigned in {state.trials[run.section].remediation?.domains.map((d) => DOMAIN_LABEL[d]).join(', ')}. Finish it to unlock a fresh attempt with new questions.</p>}
          <h3 className="sub">Review</h3>
          {result.perQuestion.map((pq, n) => {
            const q = publicQuestion(pq.qid)!;
            return (
              <details key={pq.qid} className={`review-item ${pq.correct ? 'done' : ''}`}>
                <summary>{pq.correct ? '✓' : '✗'} {n + 1}. {DOMAIN_LABEL[q.domain]} — {q.stem.slice(0, 70)}…</summary>
                <p>You answered <strong>{pq.response}</strong> · correct: <strong>{pq.correctAnswer}</strong></p>
                <p>{pq.explanation.en}</p>
                <p className="fine" lang={lang}>{pq.explanation[lang]}</p>
              </details>
            );
          })}
          <button className="btn primary" onClick={onClose}>Back to New York</button>
        </div>
      </aside>
    );
  }

  const qid = run.qids[Math.min(i, run.qids.length - 1)];
  const q = publicQuestion(qid)!;
  const answered = !!run.answers[qid];
  const submit = async () => {
    if (busy) return;
    setBusy(true);
    const r = await store.dispatch({ type: 'submitTrialAnswer', attemptId: `${trialRunId}:${qid}`, trialRunId, qid, response: resp });
    setBusy(false);
    if (!r.ok) { setErr(r.error); return; }
    setErr(''); setResp('');
    setI((x) => x + 1);
  };
  const done = run.qids.every((id) => run.answers[id]);
  return (
    <aside className="runner trial" aria-label={`${section} final trial`}>
      <header className="runner-head"><div><p className="kicker">{section} final trial · no feedback until the end</p><h2>Question {Math.min(i + 1, 20)} of 20</h2></div><button className="icon-btn" onClick={onClose} aria-label="Pause trial (answers are saved)"><Icon name="close" /></button></header>
      <ol className="dots">{run.qids.map((id, n) => <li key={id} className={`${run.answers[id] ? 'done' : ''} ${n === i ? 'now' : ''}`}><span className="sr">{n + 1}</span></li>)}</ol>
      <div className="runner-body">
        {done || i >= run.qids.length ? (
          <div className="unlock"><h3>All 20 answered</h3><p>Submit the trial to see your score and explanations.</p><button className="btn primary big" onClick={finish} disabled={busy}>Submit trial</button></div>
        ) : (
          <div className="qstep">
            {q.passage && <div className="passage"><div className="passage-text"><RichText text={q.passage} /></div></div>}
            {q.figure && <Figure f={q.figure} />}
            <p className="stem"><RichText text={q.stem} /></p>
            {q.type === 'mc' ? (
              <div className="choices" role="radiogroup">{q.choices!.map((c) => <button key={c.id} role="radio" aria-checked={resp === c.id} disabled={answered} className={`choice ${resp === c.id ? 'chosen' : ''}`} onClick={() => setResp(c.id)}><span className="cid">{c.id}</span><span className="ctext">{c.text}</span></button>)}</div>
            ) : (
              <div className="spr"><label htmlFor="trial-spr">Your answer</label><input id="trial-spr" inputMode="decimal" value={resp} onChange={(e) => setResp(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') submit(); }} /></div>
            )}
            {err && <p className="error" role="alert">{err}</p>}
            <div className="q-actions"><button className="btn primary" disabled={!resp || busy} onClick={submit}>Save answer and continue</button></div>
          </div>
        )}
      </div>
    </aside>
  );
}
