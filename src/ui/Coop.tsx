// Team mission steps: private answers → reveal → discussion → team answer; role cards; meeting points.
import { useEffect, useState } from 'react';
import { ROLE_PLANS } from '../content/coop';
import type { Lang, MissionRun, PlayerState, StepDef } from '../engine/types';
import type { MpClient, SessionView } from '../mp/client';
import { Avatar2D, useMp } from './Friends';
import { publicQuestion, type JourneyStore } from './store';
import { QuestionStep } from './QuestionStep';
import { toast } from './common';

type QStep = Extract<StepDef, { kind: 'question' }>;

const sessionOf = (mp: MpClient | null, run: MissionRun): SessionView | null => {
  const s = mp?.group?.session;
  return s && run.coop && s.id === run.coop.session ? s : null;
};
const useNow = (ms = 1000) => { const [n, setN] = useState(Date.now()); useEffect(() => { const h = setInterval(() => setN(Date.now()), ms); return () => clearInterval(h); }, [ms]); return n; };

export function TogetherStep({ mp, store, state, run, step, lang, reduced, onDone }: { mp: MpClient | null; store: JourneyStore; state: PlayerState; run: MissionRun; step: QStep; lang: Lang; reduced: boolean; onDone: (v: boolean) => void }) {
  useMp(mp);
  const now = useNow();
  const s = sessionOf(mp, run);
  const tv = s?.together[step.id];
  const me = mp?.you ?? '';
  const answered = !!run.attempts[step.id];
  const q = publicQuestion(step.qid);
  const [vote, setVote] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (!answered) onDone(false); }, [answered, onDone]);
  const send = async (m: Record<string, unknown>) => { if (!mp) return 'Not connected.'; setBusy(true); const r = await mp.request(m); setBusy(false); return r.ok ? null : r.error; };
  const privateSubmit = (response: string) => send({ t: 'tg.submit', stepId: step.id, response });

  // Answered (credit already decided by the first private answer): show the usual feedback plus the team's result.
  if (answered) return (
    <>
      <QuestionStep key={`${step.id}:done`} store={store} state={state} run={run} step={step} lang={lang} reduced={reduced} onDone={onDone} />
      {tv && <TeamReveal mp={mp!} s={s!} stepId={step.id} final />}
    </>
  );
  // No live team (it ended, or this student was left behind): answer on your own, graded as in solo play.
  if (!s || !tv || tv.skipped.includes(me) || (tv.phase !== 'answering' && !tv.answers[me])) {
    return <QuestionStep key={`${step.id}:solo`} store={store} state={state} run={run} step={step} lang={lang} reduced={reduced} onDone={onDone}
      privateSubmit={s && tv ? privateSubmit : undefined}
      teamPanel={s && tv ? <p className="fine team-note">Your team has moved on from this question. Your answer is checked on its own and counts for you as usual.</p> : undefined} />;
  }
  const mine = tv.answers[me] ?? null;
  const waiting = s.participants.filter((p) => !s.dropped.includes(p) && !tv.skipped.includes(p) && !tv.submitted.includes(p));
  const timeLeft = tv.firstAt ? Math.max(0, s.hostTimeoutSec - Math.floor((now - tv.firstAt) / 1000)) : s.hostTimeoutSec;
  const waitingOffline = waiting.length > 0 && waiting.every((p) => !mp!.group?.members.find((m) => m.id === p)?.online);
  let panel: React.ReactNode;
  if (tv.phase === 'answering') {
    panel = mine ? (
      <div className="team-panel" role="status">
        <p><strong>Your answer is locked in.</strong> It stays private until everyone has answered.</p>
        <p>Waiting for: {waiting.map((p) => mp!.memberName(p)).join(', ') || '—'}</p>
        {mp!.isHost && waiting.length > 0 && (
          <button className="btn sm" disabled={busy || (timeLeft > 0 && !waitingOffline)} onClick={async () => { const e = await send({ t: 'tg.continue', stepId: step.id }); if (e) toast(e); }}>
            {timeLeft > 0 && !waitingOffline ? `Continue without them in ${timeLeft}s` : 'Continue without them'}
          </button>
        )}
      </div>
    ) : <p className="team-note">Solve it on your own first. Nobody — not even the host — sees your choice until everyone has answered.</p>;
  } else {
    const myVote = tv.votes[me];
    const choices = q?.type === 'mc' ? q.choices!.map((c) => c.id) : [...new Set(Object.values(tv.answers))];
    const voters = s.participants.filter((p) => tv.answers[p] && !s.dropped.includes(p));
    const allVoted = voters.every((p) => tv.votes[p]);
    panel = (
      <div className="team-panel">
        <TeamReveal mp={mp!} s={s} stepId={step.id} />
        <p><strong>Talk it over in the group chat</strong>, then choose the team’s answer. The key is shown after you agree.</p>
        <div className="vote-row" role="group" aria-label="Team answer">
          {choices.map((c) => <button key={c} className={`choice small ${myVote === c ? 'chosen' : ''}`} disabled={busy} onClick={async () => { const e = await send({ t: 'tg.vote', stepId: step.id, response: c }); if (e) toast(e); }}><span className="cid">{c}</span></button>)}
          {q?.type !== 'mc' && <form className="row" onSubmit={async (e) => { e.preventDefault(); if (vote.trim()) { const er = await send({ t: 'tg.vote', stepId: step.id, response: vote.trim() }); if (er) toast(er); } }}><input value={vote} onChange={(e) => setVote(e.target.value)} placeholder="Team answer" aria-label="Team answer" /><button className="btn sm">Vote</button></form>}
        </div>
        <p className="fine">Votes: {voters.map((p) => `${mp!.memberName(p)} ${tv.votes[p] ? `→ ${tv.votes[p]}` : '…'}`).join(' · ')}</p>
        {mp!.isHost && (
          <button className="btn primary sm" disabled={busy || !Object.keys(tv.votes).length || (!allVoted && timeLeft > 0)} onClick={async () => { const e = await send({ t: 'tg.lock', stepId: step.id }); if (e) toast(e); }}>
            Lock in the team answer{!allVoted && timeLeft > 0 ? ` (${timeLeft}s)` : ''}
          </button>
        )}
        <p className="fine">Credit comes only from each student’s own first answer. Switching to the team’s answer after the reveal is practice.</p>
      </div>
    );
  }
  return <QuestionStep key={`${step.id}:team`} store={store} state={state} run={run} step={step} lang={lang} reduced={reduced} onDone={onDone} privateSubmit={privateSubmit} lockedResponse={mine} teamPanel={panel} />;
}

/** Everyone's first answers, shown only once all have answered. */
function TeamReveal({ mp, s, stepId, final }: { mp: MpClient; s: SessionView; stepId: string; final?: boolean }) {
  const tv = s.together[stepId];
  if (!tv || tv.phase === 'answering') return null;
  return (
    <div className="team-reveal">
      <p className="kicker">{final ? 'How the team answered' : 'Everyone’s first answers'}</p>
      <ul className="plain">
        {s.participants.filter((p) => tv.answers[p]).map((p) => {
          const r = tv.results[p];
          const m = mp.group?.members.find((x) => x.id === p);
          return (
            <li key={p} className="row">
              <Avatar2D appearance={m?.appearance ?? null} size={26} />
              <span>{mp.memberName(p)}{p === mp.you ? ' (you)' : ''}: <strong>{tv.answers[p]}</strong></span>
              {final && r && <span className={`fine ${r.initialCorrect ? 'ok' : ''}`}>{r.credited ? '✓ counted' : r.initialCorrect ? '✓ (already counted before)' : r.assisted ? 'fixed with the team — practice' : 'practice'}</span>}
            </li>
          );
        })}
      </ul>
      {tv.agreed && <p>Team answer: <strong>{tv.agreed}</strong></p>}
    </div>
  );
}

export function RoleCard({ mp, run, step, setCanNext }: { mp: MpClient | null; run: MissionRun; step: Extract<StepDef, { kind: 'role' }>; setCanNext: (v: boolean) => void }) {
  useMp(mp);
  // after the runner's own per-step reset (parent effects run after this one)
  useEffect(() => { const h = setTimeout(() => setCanNext(true), 0); return () => clearTimeout(h); }, [setCanNext]);
  const s = sessionOf(mp, run);
  const plan = ROLE_PLANS[run.missionId];
  return (
    <div className="role-card">
      <p className="kicker">Split roles</p>
      <h3>{step.title}</h3>
      <p>{step.body}</p>
      {s && plan && (
        <ul className="plain team-list">
          {s.participants.map((p) => <li key={p} className="row"><Avatar2D appearance={mp?.group?.members.find((m) => m.id === p)?.appearance ?? null} size={28} /><span>{mp!.memberName(p)}{p === mp!.you ? ' (you)' : ''} — <strong>{plan.roles.find((r) => r.id === s.roles[p])?.title}</strong>: {plan.roles.find((r) => r.id === s.roles[p])?.short}</span></li>)}
        </ul>
      )}
      <p className="fine">Roles swap next time, so everyone practises both. You need each other’s results to open the next stop — use the chat.</p>
    </div>
  );
}

export function TeamGate({ mp, run, step, setCanNext }: { mp: MpClient | null; run: MissionRun; step: Extract<StepDef, { kind: 'team' }>; setCanNext: (v: boolean) => void }) {
  useMp(mp);
  const now = useNow();
  const s = sessionOf(mp, run);
  const gate = s?.gates[step.id];
  const me = mp?.you ?? '';
  const [busy, setBusy] = useState(false);
  const plan = ROLE_PLANS[run.missionId];
  // Tell the team this student has arrived (again after a reconnect).
  useEffect(() => { if (s && gate && !gate.reached.includes(me) && mp?.connected) void mp.request({ t: 'gate.reach', stepId: step.id }); }, [s?.id, gate?.reached.length, mp?.connected]); // eslint-disable-line react-hooks/exhaustive-deps
  const open = !s || !gate || gate.open || gate.skipped.includes(me);
  useEffect(() => { const h = setTimeout(() => setCanNext(open), 0); return () => clearTimeout(h); }, [open, setCanNext]);
  if (!s || !gate) return <div className="role-card"><h3>{step.title}</h3><p>The team session has ended — you can carry on and finish on your own.</p></div>;
  const waiting = s.participants.filter((p) => !s.dropped.includes(p) && !gate.skipped.includes(p) && !gate.reached.includes(p));
  const timeLeft = gate.firstAt ? Math.max(0, s.hostTimeoutSec - Math.floor((now - gate.firstAt) / 1000)) : s.hostTimeoutSec;
  const offline = waiting.length > 0 && waiting.every((p) => !mp!.group?.members.find((m) => m.id === p)?.online);
  return (
    <div className="role-card">
      <p className="kicker">Meeting point</p>
      <h3>{step.title}</h3>
      <p>{step.body}</p>
      <ul className="plain team-list">
        {s.participants.map((p) => {
          const pr = s.progress[p];
          const done = gate.reached.includes(p);
          return (
            <li key={p} className="row">
              <Avatar2D appearance={mp!.group?.members.find((m) => m.id === p)?.appearance ?? null} size={28} />
              <span className="grow">{mp!.memberName(p)}{p === me ? ' (you)' : ''}{plan && s.roles[p] ? ` — ${plan.roles.find((r) => r.id === s.roles[p])?.title}` : ''}</span>
              <span className={`fine ${done ? 'ok' : ''}`}>{s.dropped.includes(p) ? 'left the team' : done ? '✓ part done' : gate.skipped.includes(p) ? 'will finish later' : pr ? `step ${pr.step + 1} of ${pr.of}` : 'working…'}</span>
            </li>
          );
        })}
      </ul>
      {open ? <p className="ok-note">All results are in. Next: one question you answer together.</p> : (
        <>
          <p role="status">Waiting for {waiting.map((p) => mp!.memberName(p)).join(', ')} to finish their part.</p>
          {mp!.isHost && <button className="btn sm" disabled={busy || (timeLeft > 0 && !offline)} onClick={async () => { setBusy(true); const r = await mp!.request({ t: 'gate.continue', stepId: step.id }); setBusy(false); if (!r.ok) toast(r.error); }}>{timeLeft > 0 && !offline ? `Continue without them in ${timeLeft}s` : 'Continue without them'}</button>}
        </>
      )}
    </div>
  );
}

/** A thin strip in the mission header: who is on the team and how they are doing. */
export function TeamStrip({ mp, run }: { mp: MpClient | null; run: MissionRun }) {
  useMp(mp);
  const s = sessionOf(mp, run);
  if (!s) return run.coop ? <p className="team-strip fine">Team mission (the team session has ended — finish on your own)</p> : null;
  return (
    <div className="team-strip" aria-label="Your team">
      {s.participants.map((p) => {
        const m = mp!.group?.members.find((x) => x.id === p);
        const pr = s.progress[p];
        return <span key={p} className={`mate ${m?.online ? 'on' : 'off'}`} title={`${mp!.memberName(p)}: ${pr ? `step ${pr.step + 1} of ${pr.of}` : ''}`}><Avatar2D appearance={m?.appearance ?? null} size={22} />{mp!.memberName(p).split(' ')[0]}{s.completed.includes(p) ? ' ✓' : ''}</span>;
      })}
    </div>
  );
}
