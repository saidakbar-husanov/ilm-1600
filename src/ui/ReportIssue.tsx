import { useState } from 'react';
import type { MissionRun } from '../engine/types';
import { Icon, toast } from './common';
import { detectDevice } from './device';
import { report } from './store';

const KINDS: [string, string][] = [
  ['wrong-answer', 'The answer looks wrong'],
  ['unclear-explanation', 'The explanation is unclear'],
  ['translation', 'Translation problem (Uzbek or Russian)'],
  ['broken-diagram', 'A diagram or table is broken'],
  ['broken-3d', 'The 3D scene is broken'],
  ['other', 'Something else'],
];

/** "Report an issue" inside a mission. Sends exactly what the student is looking at; their place is kept. */
export function ReportIssue({ run }: { run: MissionRun }) {
  const [open, setOpen] = useState(false);
  const [kind, setKind] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const step = run.steps[run.stepIndex];
  const send = async () => {
    setBusy(true);
    const r = await report({ kind, message, runId: run.id, missionId: run.missionId, stepId: step?.id, questionId: step?.kind === 'question' ? step.qid : undefined, device: detectDevice() });
    setBusy(false);
    if (!r.ok) { toast(r.error); return; }
    setOpen(false); setKind(''); setMessage('');
    toast('Thanks — the Ilm 1600 team will look at it. Your place is saved.');
  };
  return (
    <>
      <button className="icon-btn report-btn" onClick={() => setOpen(true)} aria-label="Report an issue with this step" title="Report an issue"><Icon name="flag" /></button>
      {open && (
        <div className="scrim" role="dialog" aria-modal="true" aria-label="Report an issue" onClick={(e) => { if (e.target === e.currentTarget) setOpen(false); }}>
          <div className="sheet report-sheet">
            <header className="row between"><h2>Report an issue</h2><button className="icon-btn" onClick={() => setOpen(false)} aria-label="Close"><Icon name="close" /></button></header>
            <p className="fine">We'll see exactly which step you're on. Your progress isn't affected.</p>
            <fieldset className="report-kinds">
              <legend>What's wrong?</legend>
              {KINDS.map(([k, label]) => (
                <label key={k} className={`choice ${kind === k ? 'on' : ''}`}><input type="radio" name="report-kind" value={k} checked={kind === k} onChange={() => setKind(k)} /> {label}</label>
              ))}
            </fieldset>
            <label>Tell us more (optional)<textarea rows={3} maxLength={1000} value={message} onChange={(e) => setMessage(e.target.value)} placeholder="For example: I think the answer should be C because…" /></label>
            <div className="row"><button className="btn primary" disabled={!kind || busy} onClick={send}>{busy ? 'Sending…' : 'Send report'}</button><button className="btn" onClick={() => setOpen(false)}>Cancel</button></div>
          </div>
        </div>
      )}
    </>
  );
}
