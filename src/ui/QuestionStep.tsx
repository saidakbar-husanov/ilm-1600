import { useEffect, useMemo, useState } from 'react';
import { activePack } from '../content/mentors';
import { DOMAIN_LABEL, skillLabel, t } from '../content/i18n';
import type { Feedback } from '../engine/game';
import type { ChoiceId, Lang, MentorRole, MissionRun, PlayerState, Presentation, PublicQuestion, StepDef } from '../engine/types';
import { Calculator } from './Calculator';
import { Icon, MentorFace, RichText, toast, tokenize } from './common';
import { Figure } from './Figure';
import { publicQuestion, type JourneyStore } from './store';

type QStep = Extract<StepDef, { kind: 'question' }>;

interface Props {
  store: JourneyStore;
  state: PlayerState;
  run: MissionRun;
  step: QStep;
  lang: Lang;
  reduced: boolean;
  onDone: (done: boolean) => void;
  /** Team questions: the answer goes to the team privately (no feedback until the reveal). */
  privateSubmit?: (response: string) => Promise<string | null>;
  /** Team questions: this student's locked-in answer while the team is still answering. */
  lockedResponse?: string | null;
  /** Shown under the choices while locked (who the team is waiting for, the reveal, votes). */
  teamPanel?: React.ReactNode;
}

export const attemptIdFor = (runId: string, stepId: string, retry = 0) => `${runId}:${stepId}${retry ? `:r${retry}` : ''}`;

export function QuestionStep({ store, state, run, step, lang, reduced, onDone, privateSubmit, lockedResponse, teamPanel }: Props) {
  const base = useMemo(() => publicQuestion(step.qid)!, [step.qid]);
  // Generated questions (the braking test): the stem with this student's own numbers comes from the server.
  const [genStem, setGenStem] = useState<string | null>(null);
  useEffect(() => {
    if (!step.generated) return;
    fetch(`/api/mp/generated?runId=${encodeURIComponent(run.id)}&stepId=${encodeURIComponent(step.id)}`, { credentials: 'same-origin' })
      .then((r) => r.json()).then((j: { stem?: string; error?: string }) => setGenStem(j.stem ?? j.error ?? '')).catch(() => setGenStem('Could not load your measurements. Check the connection and reopen the mission.'));
  }, [step.generated, step.id, run.id]);
  const q = useMemo(() => (step.generated ? { ...base, stem: genStem ?? 'Loading your measurements…' } : base), [base, genStem, step.generated]);
  const attemptId = run.attempts[step.id];
  const [choice, setChoice] = useState<string>('');
  const [spr, setSpr] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [fb, setFb] = useState<Feedback | null>(null);
  const [revealed, setRevealed] = useState<{ correctAnswer: string; explanation: Feedback['explanation'] } | null>(null);
  const [calc, setCalc] = useState(false);
  const [retry, setRetry] = useState<Feedback | null>(null);
  const [presDone, setPresDone] = useState(false);
  const pres = q.presentation;
  const [prePhaseDone, setPrePhaseDone] = useState(!(pres?.kind === 'grammar' || pres?.kind === 'debate'));

  // Refresh / resume: replay the stored attempt id to get the same feedback back.
  useEffect(() => {
    setFb(null); setChoice(''); setSpr(''); setError(''); setRevealed(null); setRetry(null);
    setPresDone(false);
    setPrePhaseDone(!(q.presentation?.kind === 'grammar' || q.presentation?.kind === 'debate') || !!run.attempts[step.id]);
    if (!run.attempts[step.id]) return;
    const a = state.attempts[run.attempts[step.id]];
    if (!a) return;
    store.dispatch({ type: 'submitAnswer', attemptId: a.attemptId, runId: run.id, stepId: step.id, qid: step.qid, response: a.response }).then((r) => {
      if (r.ok && r.kind === 'feedback') { setFb(r.feedback); setChoice(a.response); setSpr(a.response); }
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step.id]);

  const needsPost = pres && (pres.kind === 'escaping-word' || pres.kind === 'evidence-duel' || pres.kind === 'debate');
  useEffect(() => { onDone(!!fb && (!needsPost || presDone)); }, [fb, presDone, needsPost, onDone]);

  const response = q.type === 'mc' ? choice : spr;
  const locked = !fb && !!lockedResponse;
  const submit = async (retryN = 0) => {
    if (busy || locked) return;
    if (!response.trim()) { setError(q.type === 'mc' ? 'Choose an answer first.' : 'Enter an answer.'); return; }
    if (privateSubmit && !retryN && !fb) {
      setBusy(true); setError('');
      const err = await privateSubmit(response.trim());
      setBusy(false);
      if (err) setError(err);
      return;
    }
    setBusy(true);
    setError('');
    const r = await store.dispatch({ type: 'submitAnswer', attemptId: attemptIdFor(run.id, step.id, retryN), runId: run.id, stepId: step.id, qid: step.qid, response });
    setBusy(false);
    if (!r.ok) { setError(r.error); return; }
    if (r.kind !== 'feedback') return;
    const a = r.feedback.attempt;
    if (retryN) { setRetry(r.feedback); return; }
    setFb(r.feedback);
    if (a.xp) toast(`+${a.xp} XP${a.multiplier > 1 ? ` · ×${a.multiplier.toFixed(2)} streak` : ''}`, 'xp');
    if (a.comeback) toast(`+${a.comeback.xp} comeback XP — you recovered ${skillLabel(a.comeback.skill).toLowerCase()}`, 'comeback');
    if (a.levelChange) toast(`${a.levelChange.section === 'math' ? 'Math' : 'English'} level ${a.levelChange.to}`, 'level');
    if (a.cityUnlocked) toast(`New city unlocked: ${a.cityUnlocked}`, 'city');
  };

  const reveal = async () => {
    const r = await store.dispatch({ type: 'revealSolution', runId: run.id, stepId: step.id });
    if (r.ok && r.kind === 'revealed') setRevealed({ correctAnswer: r.correctAnswer, explanation: r.explanation });
  };

  useEffect(() => {
    if (fb || !prePhaseDone) return;
    const key = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.tagName === 'INPUT') { if (e.key === 'Enter') submit(); return; }
      if (q.type === 'mc' && /^[1-4]$/.test(e.key)) setChoice('ABCD'[+e.key - 1]);
      if (q.type === 'mc' && /^[a-dA-D]$/.test(e.key)) setChoice(e.key.toUpperCase());
      if (e.key === 'Enter') submit();
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  });

  const attempt = fb?.attempt;
  const isMath = q.section === 'math';
  const retryN = Object.values(state.attempts).filter((a) => a.runId === run.id && a.stepId === step.id).length;

  return (
    <div className={`qstep ${q.passage ? 'has-passage' : ''}`}>
      <div className="q-meta">
        <span className="pill">{isMath ? 'Math' : 'English'}</span>
        <span className="pill ghost">{DOMAIN_LABEL[q.domain]}</span>
        <span className={`pill diff ${q.difficulty}`}>{q.difficulty}</span>
        {(run.practiceOnly || state.questions[q.id]?.status === 'credited' && !attemptId) && <span className="pill warn">{t('practiceOnly')}</span>}
        {step.transferOf && <span className="pill accent">Transfer check</span>}
        {step.reviewFor && <span className="pill accent">Review</span>}
        {isMath && <button className="link calc-btn" onClick={() => setCalc((v) => !v)}><Icon name="calc" size={18} /> {t('calculator')}</button>}
      </div>
      {calc && <Calculator onClose={() => setCalc(false)} />}

      <div className="q-grid">
        {(q.passage || q.figure) && (
          <section className="passage" aria-label="Passage">
            {pres?.kind === 'newsroom' && <div className="desk"><span className="desk-name">{pres.desk}</span><span className="desk-goal">Goal: {pres.goal}</span></div>}
            {q.passage && !(fb && (pres?.kind === 'evidence-duel' || pres?.kind === 'debate' || pres?.kind === 'escaping-word')) && <PassageText q={q} fb={fb} choice={choice} reduced={reduced} />}
            {q.figure && <Figure f={q.figure} />}
          </section>
        )}
        <section className="question">
          {pres?.kind === 'grammar' && !prePhaseDone && <GrammarTest p={pres} reduced={reduced} onDone={() => setPrePhaseDone(true)} />}
          {pres?.kind === 'debate' && !prePhaseDone && <DebateIntro q={q} p={pres} onDone={() => setPrePhaseDone(true)} />}
          {prePhaseDone && (
            <>
              <p className="stem"><RichText text={q.stem} /></p>
              {q.type === 'mc' ? (
                <div className="choices" role="radiogroup" aria-label="Answer choices">
                  {q.choices!.map((c) => {
                    const chosen = (fb ? fb.attempt.response : locked ? lockedResponse : choice) === c.id;
                    const correct = fb && fb.correctAnswer === c.id;
                    const champ = pres?.kind === 'debate' ? pres.champions[c.id] : undefined;
                    return (
                      <button key={c.id} role="radio" aria-checked={chosen} disabled={!!fb || locked} onClick={() => setChoice(c.id)}
                        className={`choice ${chosen ? 'chosen' : ''} ${fb ? (correct ? 'right' : chosen ? 'wrong' : 'dim') : ''}`}>
                        <span className="cid">{c.id}</span><span className="ctext">{c.text}</span>
                        {champ && <span className="champ"><MentorFace m={activePack().mentors[champ]} size={26} /></span>}
                      </button>
                    );
                  })}
                </div>
              ) : (
                <div className="spr">
                  <label htmlFor={`spr-${step.id}`}>Your answer</label>
                  <input id={`spr-${step.id}`} inputMode="decimal" autoComplete="off" value={fb ? fb.attempt.response : locked ? lockedResponse ?? '' : spr} disabled={!!fb || locked} onChange={(e) => setSpr(e.target.value)} placeholder="e.g. 12, −4, 3/2, 0.75" />
                  <p className="fine">Fractions and decimals are both accepted. No units.</p>
                </div>
              )}
              {error && <p className="error" role="alert">{error}</p>}
              {!fb && !locked && (
                <div className="q-actions">
                  <button className="btn primary" disabled={busy} onClick={() => submit(0)} aria-busy={busy}>{busy ? 'Checking…' : privateSubmit ? 'Lock in my answer' : t('submit')}</button>
                  {!revealed && !privateSubmit && <button className="link" onClick={reveal}>Show solution (practice only)</button>}
                </div>
              )}
              {!fb && teamPanel}
              {revealed && !fb && (
                <div className="revealed" role="note">
                  <strong>Solution: {revealed.correctAnswer}.</strong> {revealed.explanation.en}
                  <p className="fine">Answers after revealing are practice only. This question returns in a later review, where it can count.</p>
                </div>
              )}
            </>
          )}
        </section>
      </div>

      {fb && attempt && (
        <FeedbackPanel q={q} fb={fb} lang={lang} />
      )}

      {fb && pres?.kind === 'escaping-word' && <EscapingWord q={q} p={pres} fb={fb} reduced={reduced} onDone={() => setPresDone(true)} retry={retry} onRetry={(c) => { setChoice(c); }} submitRetry={() => submit(retryN)} choice={choice} />}
      {fb && pres?.kind === 'evidence-duel' && <EvidenceDuel q={q} p={pres} fb={fb} onDone={() => setPresDone(true)} />}
      {fb && pres?.kind === 'debate' && <DebateChallenge q={q} p={pres} fb={fb} onDone={() => setPresDone(true)} />}
      {fb && !attempt?.correct && q.type === 'mc' && pres?.kind !== 'escaping-word' && !retry && (
        <details className="retry">
          <summary>Try another answer (practice only)</summary>
          <div className="choices small">{q.choices!.map((c) => <button key={c.id} className={`choice ${choice === c.id ? 'chosen' : ''}`} onClick={() => setChoice(c.id)}><span className="cid">{c.id}</span><span className="ctext">{c.text}</span></button>)}</div>
          <button className="btn" onClick={() => submit(retryN)}>Check</button>
        </details>
      )}
      {retry && pres?.kind !== 'escaping-word' && <p className={`retry-result ${retry.attempt.correct ? 'ok' : 'bad'}`}>{retry.attempt.correct ? 'Yes — that one works. (Practice only: no XP.)' : 'Still not it. Read the explanation above once more.'}</p>}
    </div>
  );
}

function PassageText({ q, fb, choice, reduced }: { q: PublicQuestion; fb: Feedback | null; choice: string; reduced: boolean }) {
  const pres = q.presentation;
  if (pres?.kind === 'newsroom' && fb) {
    const text = q.choices!.find((c) => c.id === fb.attempt.response)?.text;
    return (
      <>
        <div className="notes"><RichText text={q.passage!} /></div>
        <div className={`draft ${fb.attempt.correct ? 'published' : 'marked'}`}>
          <span className="draft-label">{fb.attempt.correct ? 'Published' : 'Editor’s mark'}</span>
          <p>{text}</p>
          {!fb.attempt.correct && <p className="fine">The editor sends it back. Compare with the notes.</p>}
        </div>
      </>
    );
  }
  if (q.passage?.includes('______') && choice && !fb && q.type === 'mc') {
    const word = q.choices!.find((c) => c.id === choice)?.text;
    const [a, b] = q.passage.split('______');
    return <p className="passage-text">{a}<mark className={`slot ${reduced ? '' : 'pop'}`}>{word}</mark>{b}</p>;
  }
  return <div className="passage-text"><RichText text={q.passage!} /></div>;
}

function FeedbackPanel({ q, fb, lang }: { q: PublicQuestion; fb: Feedback; lang: Lang }) {
  const a = fb.attempt;
  const why = q.type === 'mc' && !a.correct ? fb.explanation.whyWrong?.[a.response as ChoiceId] : undefined;
  return (
    <section className={`feedback ${a.correct ? 'ok' : 'bad'}`} aria-live="polite">
      <header>
        <strong>{a.correct ? t('correct') : t('incorrect')}</strong>
        <span className="tr" lang={lang}>{a.correct ? t('correct', lang) : t('incorrect', lang)}</span>
        {a.mode === 'scored' && a.correct && <span className="xp">+{a.xp} XP {a.multiplier > 1 && <em>×{a.multiplier.toFixed(2)} · streak {a.streakAfter}</em>}</span>}
        {a.mode === 'practice' && <span className="pill warn">{a.practiceReason}</span>}
        {a.comeback && <span className="pill accent">+{a.comeback.xp} comeback</span>}
      </header>
      {!a.correct && <p><strong>Correct answer: {fb.correctAnswer}</strong>{q.type === 'mc' && ` — ${q.choices!.find((c) => c.id === fb.correctAnswer)?.text}`}</p>}
      {why && <p className="why-wrong"><strong>Why {a.response} doesn’t work:</strong> {why}</p>}
      <p className="explain">{fb.explanation.en}</p>
      <details className="bilingual" open={!a.correct}>
        <summary>{t('bilingual', lang)}</summary>
        <p lang={lang}>{fb.explanation[lang]}</p>
      </details>
      <p className="fine">{skillLabel(q.skill)}</p>
    </section>
  );
}

// ---------------------------------------------------------------------------
// Words in Context: the wrongly chosen word slips out of the sentence

function EscapingWord({ q, p, fb, reduced, onDone, retry, onRetry, submitRetry, choice }: { q: PublicQuestion; p: Extract<Presentation, { kind: 'escaping-word' }>; fb: Feedback; reduced: boolean; onDone: () => void; retry: Feedback | null; onRetry: (c: string) => void; submitRetry: () => void; choice: string }) {
  const passage = q.passage!;
  const [a, b] = passage.split('______');
  const wrong = !fb.attempt.correct;
  const chosen = q.choices!.find((c) => c.id === fb.attempt.response)!.text;
  const right = q.choices!.find((c) => c.id === fb.correctAnswer)!.text;
  const [found, setFound] = useState(!wrong);
  const [sel, setSel] = useState<Set<number>>(new Set());
  const [msg, setMsg] = useState('');
  const tokens = useMemo(() => tokenize(passage), [passage]);
  const clueStart = passage.indexOf(p.clue), clueEnd = clueStart + p.clue.length;
  const inClue = (tk: { start: number; end: number }) => tk.start >= clueStart && tk.end <= clueEnd;
  useEffect(() => { if (!wrong || retry?.attempt.correct) onDone(); }, [wrong, retry, onDone]);
  const check = () => {
    const picked = tokens.filter((_, i) => sel.has(i));
    const hits = picked.filter(inClue).length;
    if (hits >= 2 || (hits >= 1 && picked.length <= 3)) { setFound(true); setMsg(''); }
    else setMsg('Not that part. Look for words that say what the blank must mean.');
  };
  const showWord = retry?.attempt.correct ? right : wrong && !found ? null : wrong ? null : right;
  return (
    <section className="escaping">
      <h3>{wrong ? 'The word slipped out of the sentence' : 'The word fits — here is the clue'}</h3>
      {wrong && !found && <p className="fine">“{chosen}” doesn’t fit. Tap the words that expose the mismatch, then check.</p>}
      <p className="passage-text sentence">
        {wrong && !found ? tokens.map((tk, i) => {
          if (!tk.word) return tk.t;
          if (tk.start >= a.length && tk.end <= a.length + 6) return tk.t;
          return <button key={i} className={`tok ${sel.has(i) ? 'sel' : ''}`} onClick={() => setSel((s) => { const n = new Set(s); n.has(i) ? n.delete(i) : n.add(i); return n; })}>{tk.t}</button>;
        }) : (
          <>
            {highlight(a, p.clue)}
            <mark className={`slot ${showWord ? 'snap' : 'empty'} ${reduced ? '' : 'anim'}`}>{showWord ?? '______'}</mark>
            {highlight(b, p.clue)}
          </>
        )}
      </p>
      {wrong && !found && <div className="row"><span className={`escaped ${reduced ? '' : 'fly'}`} aria-hidden="true">{chosen}</span><button className="btn" onClick={check} disabled={!sel.size}>Check clue</button></div>}
      {msg && <p className="error">{msg}</p>}
      {wrong && found && !retry?.attempt.correct && (
        <div className="try-better">
          <p><strong>Clue found.</strong> Now try a better word (practice only):</p>
          <div className="choices small">{q.choices!.filter((c) => c.id !== fb.attempt.response).map((c) => <button key={c.id} className={`choice ${choice === c.id ? 'chosen' : ''}`} onClick={() => onRetry(c.id)}><span className="cid">{c.id}</span><span className="ctext">{c.text}</span></button>)}</div>
          <button className="btn" onClick={submitRetry} disabled={!choice || choice === fb.attempt.response}>Put it in the sentence</button>
          {retry && !retry.attempt.correct && <p className="error">That one slips out too. Read the clue once more.</p>}
        </div>
      )}
    </section>
  );
}

function highlight(text: string, clue: string) {
  const i = text.indexOf(clue);
  if (i < 0) return text;
  return <>{text.slice(0, i)}<mark className="clue">{clue}</mark>{text.slice(i + clue.length)}</>;
}

// ---------------------------------------------------------------------------
// Evidence duel: two choices face off; the player highlights the support first

function useTokenPicker(text: string) {
  const tokens = useMemo(() => tokenize(text), [text]);
  const [sel, setSel] = useState<Set<number>>(new Set());
  const toggle = (i: number) => setSel((s) => { const n = new Set(s); n.has(i) ? n.delete(i) : n.add(i); return n; });
  const score = (targets: string[]) => {
    let best = 0;
    for (const target of targets) {
      const s0 = text.indexOf(target), s1 = s0 + target.length;
      const tgt = tokens.filter((tk) => tk.word && tk.start >= s0 && tk.end <= s1);
      const picked = tokens.filter((tk, i) => sel.has(i) && tk.word);
      const hit = picked.filter((tk) => tk.start >= s0 && tk.end <= s1).length;
      const recall = hit / Math.max(1, tgt.length), precision = hit / Math.max(1, picked.length);
      best = Math.max(best, recall >= 0.5 && precision >= 0.5 ? 1 : recall * precision);
    }
    return best;
  };
  return { tokens, sel, toggle, score, clear: () => setSel(new Set()) };
}

function Pickable({ picker, marks }: { picker: ReturnType<typeof useTokenPicker>; marks?: string[] }) {
  return (
    <p className="passage-text pick">
      {picker.tokens.map((tk, i) => tk.word
        ? <button key={i} className={`tok ${picker.sel.has(i) ? 'sel' : ''} ${marks?.some((m) => m.includes(tk.t.replace(/[.,;:"“”]/g, ''))) ? '' : ''}`} onClick={() => picker.toggle(i)} aria-pressed={picker.sel.has(i)}>{tk.t}</button>
        : <span key={i}>{tk.t}</span>)}
    </p>
  );
}

function EvidenceDuel({ q, p, fb, onDone }: { q: PublicQuestion; p: Extract<Presentation, { kind: 'evidence-duel' }>; fb: Feedback; onDone: () => void }) {
  const picker = useTokenPicker(q.passage!);
  const [stage, setStage] = useState<'pick' | 'won'>('pick');
  const [tries, setTries] = useState(0);
  const winner = fb.correctAnswer as ChoiceId;
  const rival = (fb.attempt.correct ? p.rival : fb.attempt.response) as ChoiceId;
  const text = (id: ChoiceId) => q.choices!.find((c) => c.id === id)!.text;
  const check = () => {
    if (picker.score(p.evidence) >= 1) { setStage('won'); onDone(); }
    else setTries((n) => n + 1);
  };
  return (
    <section className="duel">
      <h3>Evidence duel</h3>
      <div className="duel-cards">
        <div className={`duel-card ${stage === 'won' ? 'winner' : ''}`}><span className="cid">{winner}</span> {text(winner)}</div>
        <div className="vs" aria-hidden="true">vs</div>
        <div className={`duel-card ${stage === 'won' ? 'loser' : ''}`}><span className="cid">{rival}</span> {text(rival)}</div>
      </div>
      {stage === 'pick' ? (
        <>
          <p>Before {winner} wins, highlight the exact words in the passage that support it.</p>
          <Pickable picker={picker} />
          <div className="row"><button className="btn" onClick={check} disabled={!picker.sel.size}>Check evidence</button><button className="link" onClick={picker.clear}>Clear</button></div>
          {tries > 0 && <p className="error">{tries > 1 ? `Hint: look for “${p.evidence[0].split(' ').slice(0, 4).join(' ')}…”` : 'Those words don’t support it directly. Look for the line that settles the question.'}</p>}
        </>
      ) : (
        <div className="duel-result">
          <p className="passage-text">{q.passage!.split(new RegExp(`(${p.evidence.map(esc).join('|')})`)).map((s, i) => (p.evidence.includes(s) ? <mark key={i} className="clue">{s}</mark> : s))}</p>
          <p><strong>{winner} wins:</strong> {fb.explanation.en}</p>
          {fb.explanation.whyWrong?.[rival] && <p><strong>{rival} loses:</strong> {fb.explanation.whyWrong[rival]}</p>}
        </div>
      )}
    </section>
  );
}

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// ---------------------------------------------------------------------------
// Mentor debate (English)

function DebateIntro({ q, p, onDone }: { q: PublicQuestion; p: Extract<Presentation, { kind: 'debate' }>; onDone: () => void }) {
  const pack = activePack();
  return (
    <section className="debate">
      <h3>Two mentors, two readings</h3>
      {(Object.entries(p.champions) as [ChoiceId, MentorRole][]).map(([cid, role]) => (
        <div key={cid} className="bubble-row">
          <MentorFace m={pack.mentors[role]} size={44} talking />
          <div className="bubble"><strong>{pack.mentors[role].name}:</strong> “It’s {cid}. {q.choices!.find((c) => c.id === cid)!.text}”</div>
        </div>
      ))}
      <p className="fine">Don’t pick a side yet. Read the text, then answer — you’ll defend your choice next.</p>
      <button className="btn primary" onClick={onDone}>Read and answer</button>
    </section>
  );
}

function DebateChallenge({ q, p, fb, onDone }: { q: PublicQuestion; p: Extract<Presentation, { kind: 'debate' }>; fb: Feedback; onDone: () => void }) {
  const pack = activePack();
  const picker = useTokenPicker(q.passage!);
  const [done, setDone] = useState(false);
  const [tries, setTries] = useState(0);
  const winnerRole = p.champions[fb.correctAnswer as ChoiceId];
  const loser = (Object.entries(p.champions) as [ChoiceId, MentorRole][]).find(([c]) => c !== fb.correctAnswer);
  const check = () => {
    if (picker.score([p.challengePhrase]) >= 1) { setDone(true); onDone(); } else setTries((n) => n + 1);
  };
  return (
    <section className="debate">
      <h3>Challenge the weaker claim</h3>
      {!done ? (
        <>
          <p>Select the phrase from the text that settles the debate.</p>
          <Pickable picker={picker} />
          <div className="row"><button className="btn" onClick={check} disabled={!picker.sel.size}>Challenge</button><button className="link" onClick={picker.clear}>Clear</button></div>
          {tries > 0 && <p className="error">{tries > 1 ? `Hint: it begins “${p.challengePhrase.split(' ').slice(0, 3).join(' ')}…”` : 'That phrase doesn’t decide between the two readings.'}</p>}
        </>
      ) : (
        <div className="bubble-row">
          {winnerRole && <MentorFace m={pack.mentors[winnerRole]} size={44} talking />}
          <div className="bubble">
            <strong>“{p.challengePhrase}.”</strong> {winnerRole ? `${pack.mentors[winnerRole].name} was right` : 'Neither mentor had it'}{loser ? `; ${pack.mentors[loser[1]].name}’s reading claims more than the text supports.` : '.'}
          </div>
        </div>
      )}
    </section>
  );
}

// ---------------------------------------------------------------------------
// Grammar encounter: clauses move apart; test each, then punctuate

function GrammarTest({ p, reduced, onDone }: { p: Extract<Presentation, { kind: 'grammar' }>; reduced: boolean; onDone: () => void }) {
  const [ans, setAns] = useState<{ l?: boolean; r?: boolean }>({});
  const [checked, setChecked] = useState(false);
  const ok = ans.l === p.leftIndependent && ans.r === p.rightIndependent;
  const Opt = ({ side, v }: { side: 'l' | 'r'; v: boolean }) => (
    <button className={`seg ${ans[side] === v ? 'on' : ''}`} aria-pressed={ans[side] === v} onClick={() => { setAns((a) => ({ ...a, [side]: v })); setChecked(false); }}>{v ? 'Stands alone' : 'Can’t stand alone'}</button>
  );
  return (
    <section className="grammar">
      <h3>Pull the sentence apart</h3>
      <div className={`clauses ${reduced ? '' : 'split'}`}>
        <div className="clause"><p>{p.left}</p><div className="segs"><Opt side="l" v={true} /><Opt side="l" v={false} /></div></div>
        <div className="gap" aria-hidden="true">?</div>
        <div className="clause"><p>{p.right}</p><div className="segs"><Opt side="r" v={true} /><Opt side="r" v={false} /></div></div>
      </div>
      <div className="row">
        <button className="btn" disabled={ans.l === undefined || ans.r === undefined} onClick={() => setChecked(true)}>Test both sides</button>
        {checked && ok && <button className="btn primary" onClick={onDone}>Now choose the punctuation</button>}
      </div>
      {checked && (ok
        ? <p className="ok-note">Right. {p.leftIndependent && p.rightIndependent ? 'Two independent clauses: they need a semicolon, a period, or a comma plus a conjunction.' : p.leftIndependent ? 'An independent clause followed by a part that can’t stand alone — think about a colon or a comma.' : 'Neither side stands alone — they may belong together with no punctuation at all.'}</p>
        : <p className="error">Not quite. Ask: does this side have its own subject and verb, and does it make sense as a full sentence?</p>)}
    </section>
  );
}
