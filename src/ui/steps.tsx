import { useEffect, useMemo, useState } from 'react';
import { activePack, MISTAKE_SCRIPTS } from '../content/mentors';
import { t } from '../content/i18n';
import { VOCAB, VOCAB_BY_ID, type VocabItem } from '../content/vocab';
import { mistakesToReview, type Feedback } from '../engine/game';
import { shuffle, rng } from '../engine/rules';
import type { DialogueLine, Lang, MissionRun, PlayerState, VocabMode } from '../engine/types';
import { MentorFace, RichText } from './common';
import { publicQuestion, type JourneyStore } from './store';

export type Widen<T> = T extends number ? number : T extends boolean ? boolean : T extends string ? string : T;

export interface StepCtx {
  store: JourneyStore;
  state: PlayerState;
  run: MissionRun;
  lang: Lang;
  reduced: boolean;
  sub: <T>(key: string, fallback: T) => Widen<T>;
  setSub: (patch: Record<string, unknown>) => void;
  onSpeaker: (who: DialogueLine['who'] | null, talking?: boolean) => void;
  setCanNext: (v: boolean) => void;
}

// ---------------------------------------------------------------------------

export function DialogueStep({ c, id, lines }: { c: StepCtx; id: string; lines: DialogueLine[] }) {
  const pack = activePack();
  const shown = c.sub(`${id}:line`, 0);
  const [typed, setTyped] = useState(c.reduced ? Infinity : 0);
  const line = lines[Math.min(shown, lines.length - 1)];
  useEffect(() => { c.onSpeaker(line.who, true); setTyped(c.reduced ? Infinity : 0); }, [shown]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (typed >= line.text.length) { c.onSpeaker(line.who, false); return; }
    const h = setTimeout(() => setTyped((n) => n + 3), 16);
    return () => clearTimeout(h);
  }, [typed, line]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { c.setCanNext(shown >= lines.length - 1 && typed >= line.text.length); });
  const m = pack.mentors[line.who];
  return (
    <div className="dialogue">
      {lines.slice(0, shown).map((l, i) => (
        <p key={i} className="said"><strong>{pack.mentors[l.who].name}:</strong> {l.text}</p>
      ))}
      <div className="bubble-row big">
        <MentorFace m={m} size={52} talking={typed < line.text.length} />
        <div className="bubble" aria-live="polite">
          <strong>{m.name}</strong>
          <p>{line.text.slice(0, typed)}<span className="caret" aria-hidden="true">{typed < line.text.length ? '▍' : ''}</span></p>
        </div>
      </div>
      <div className="row">
        {typed < line.text.length && <button className="link" onClick={() => setTyped(Infinity)}>{t('skip')}</button>}
        {typed >= line.text.length && shown < lines.length - 1 && <button className="btn" onClick={() => c.setSub({ [`${id}:line`]: shown + 1 })}>{t('next')}</button>}
        {shown > 0 && <button className="link" onClick={() => c.setSub({ [`${id}:line`]: 0 })}>{t('replay')}</button>}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Catch the mentor's mistake

export function MentorMistakeStep({ c, id, scriptId }: { c: StepCtx; id: string; scriptId: string }) {
  const s = MISTAKE_SCRIPTS[scriptId];
  const pack = activePack();
  const phase = c.sub<'listen' | 'spot' | 'challenge' | 'repair' | 'done'>(`${id}:phase`, 'listen');
  const picked = c.sub<number | null>(`${id}:picked`, null);
  const repairPick = c.sub<number | null>(`${id}:repair`, null);
  const [wrongSpot, setWrongSpot] = useState<number | null>(null);
  const wrong = pack.mentors[s.wrong], chal = pack.mentors[s.challenger], sage = pack.mentors.sage;
  useEffect(() => { c.setCanNext(phase === 'done'); c.onSpeaker(phase === 'listen' || phase === 'spot' ? s.wrong : phase === 'done' ? 'sage' : s.challenger, false); });
  const faultyIdx = s.reasoning.findIndex((r) => r.faulty);
  return (
    <div className="mistake">
      <p className="kicker">Catch the mentor’s mistake · {s.title}</p>
      {s.setup.map((l, i) => <p key={i} className="said"><strong>{pack.mentors[l.who].name}:</strong> {l.text}</p>)}
      <div className="bubble-row big">
        <MentorFace m={wrong} size={52} talking={phase === 'listen'} />
        <div className="bubble">
          <strong>{wrong.name}</strong>
          <ol className="reasoning">
            {s.reasoning.map((r, i) => (
              <li key={i}>
                {phase === 'spot' ? (
                  <button className={`step-pick ${wrongSpot === i ? 'nope' : ''}`} onClick={() => { if (i === faultyIdx) c.setSub({ [`${id}:phase`]: 'challenge', [`${id}:picked`]: i }); else setWrongSpot(i); }}>{r.text}</button>
                ) : (
                  <span className={picked === i ? 'flagged' : ''}>{r.text}</span>
                )}
              </li>
            ))}
          </ol>
          <p className="claim">“{s.claim}”</p>
        </div>
      </div>
      {phase === 'listen' && <button className="btn primary" onClick={() => c.setSub({ [`${id}:phase`]: 'spot' })}>Something’s off — find the risky step</button>}
      {phase === 'spot' && <p className="prompt">Tap the step where the reasoning goes wrong.{wrongSpot !== null && <span className="error"> That step is fine. Keep looking.</span>}</p>}
      {(phase === 'challenge' || phase === 'repair' || phase === 'done') && picked !== null && (
        <>
          <p className="ok-note">You flagged it. {s.reasoning[picked].why}</p>
          <div className="bubble-row"><MentorFace m={chal} size={44} talking={phase === 'challenge'} /><div className="bubble"><strong>{chal.name}:</strong> {s.challenge}</div></div>
        </>
      )}
      {phase === 'challenge' && <button className="btn" onClick={() => c.setSub({ [`${id}:phase`]: 'repair' })}>Repair it</button>}
      {(phase === 'repair' || phase === 'done') && (
        <div className="repair">
          <p className="prompt">{s.repair.prompt}</p>
          <div className="choices small">
            {s.repair.options.map((o, i) => (
              <button key={i} disabled={phase === 'done'} className={`choice ${repairPick === i ? (o.correct ? 'right' : 'wrong') : ''}`} onClick={() => c.setSub({ [`${id}:repair`]: i, ...(o.correct ? { [`${id}:phase`]: 'done' } : {}) })}>
                <span className="ctext">{o.text}</span>
              </button>
            ))}
          </div>
          {repairPick !== null && <p className={s.repair.options[repairPick].correct ? 'ok-note' : 'error'}>{s.repair.options[repairPick].reply}</p>}
        </div>
      )}
      {phase === 'done' && <div className="bubble-row"><MentorFace m={sage} size={44} /><div className="bubble"><strong>{sage.name}:</strong> {s.takeaway.text}</div></div>}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Vocabulary encounters and drills (their own progress, never SAT-scored)

export interface VocabCardQ { item: VocabItem; mode: VocabMode; prompt: string; options: string[]; answer: string; context?: string }

export function makeVocabQuestion(item: VocabItem, mode: VocabMode, lang: Lang, seed: string): VocabCardQ {
  const rand = rng(seed);
  const tr = item[lang];
  const wrongTr = lang === 'uz' ? item.wrongUz : item.wrongRu;
  if (mode === 'reverse') return { item, mode, prompt: tr, options: shuffle([item.term, ...item.wrongEn.slice(0, 3)], rand), answer: item.term };
  if (mode === 'recall') return { item, mode, prompt: tr, options: [], answer: item.term.replace(/\s*\(.*\)$/, '') };
  if (mode === 'context') {
    const contrast = item.contrast ? VOCAB_BY_ID.get(item.contrast) : undefined;
    const distract = contrast ? [contrast[lang], ...wrongTr.filter((w) => w !== contrast[lang]).slice(0, 2)] : wrongTr.slice(0, 3);
    return { item, mode, prompt: item.term, context: item.example, options: shuffle([tr, ...distract], rand), answer: tr };
  }
  return { item, mode, prompt: item.term, options: shuffle([tr, ...wrongTr.slice(0, 3)], rand), answer: tr };
}

export function VocabCard({ q, lang, attemptId, store, onAnswered }: { q: VocabCardQ; lang: Lang; attemptId: string; store: JourneyStore; onAnswered: (ok: boolean) => void }) {
  const [pick, setPick] = useState<string | null>(null);
  const [typed, setTyped] = useState('');
  const done = pick !== null;
  const answer = async (val: string) => {
    if (done) return;
    const ok = q.mode === 'recall' ? norm(val) === norm(q.answer) : val === q.answer;
    setPick(val);
    await store.dispatch({ type: 'vocabAnswer', attemptId, itemId: q.item.id, mode: q.mode, correct: ok });
    onAnswered(ok);
  };
  const label = { match: 'Match the translation', reverse: 'Reverse translation', context: 'Meaning in context', recall: 'Spaced recall' }[q.mode];
  return (
    <div className="vocab-card">
      <p className="kicker">{label} · {q.item.kind === 'math' ? 'Math term' : 'Academic word'}</p>
      {q.mode === 'context' && q.context && <p className="context">“{highlightTerm(q.context, q.item.term)}”</p>}
      <p className="vocab-prompt" lang={q.mode === 'reverse' || q.mode === 'recall' ? lang : 'en'}>{q.prompt}</p>
      {q.mode !== 'reverse' && q.mode !== 'recall' && <p className="fine">Sense: {q.item.sense}</p>}
      {q.item.graph && <InterceptGraph g={q.item.graph} />}
      {q.mode === 'recall' ? (
        <form className="row" onSubmit={(e) => { e.preventDefault(); answer(typed); }}>
          <input value={typed} onChange={(e) => setTyped(e.target.value)} disabled={done} aria-label="Type the English term" placeholder="Type the English word" />
          <button className="btn" disabled={done || !typed.trim()}>Check</button>
        </form>
      ) : (
        <div className="choices small">
          {q.options.map((o) => (
            <button key={o} lang={q.mode === 'reverse' ? 'en' : lang} disabled={done} onClick={() => answer(o)} className={`choice ${done ? (o === q.answer ? 'right' : o === pick ? 'wrong' : 'dim') : ''}`}><span className="ctext">{o}</span></button>
          ))}
        </div>
      )}
      {done && (
        <div className="vocab-reveal">
          <p><strong>{q.item.term}</strong> — <span lang="uz">{q.item.uz}</span> · <span lang="ru">{q.item.ru}</span></p>
          <p className="fine">{q.item.example}</p>
        </div>
      )}
    </div>
  );
}

const norm = (s: string) => s.toLowerCase().replace(/[^a-z\s-]/g, '').replace(/\s+/g, ' ').trim();
function highlightTerm(sentence: string, term: string) {
  const w = term.replace(/\s*\(.*\)$/, '').split(' ')[0].toLowerCase();
  return sentence.split(/(\s+)/).map((p, i) => (p.toLowerCase().startsWith(w.slice(0, Math.max(4, w.length - 2))) ? <mark key={i}>{p}</mark> : p));
}

function InterceptGraph({ g }: { g: { axis: 'x' | 'y'; slope: number; intercept: number } }) {
  // y = slope·x + intercept on a −10..10 grid (y clipped to −14..14)
  const X = (x: number) => 110 + x * 9, Y = (y: number) => 110 - y * 6.5;
  const xi = -g.intercept / g.slope;
  const pt: [number, number] = g.axis === 'x' ? [xi, 0] : [0, g.intercept];
  return (
    <svg className="mini-graph" viewBox="0 0 220 220" role="img" aria-label={`Graph of y = ${g.slope}x ${g.intercept >= 0 ? '+' : '−'} ${Math.abs(g.intercept)}; the ${g.axis}-intercept is marked at (${+pt[0].toFixed(2)}, ${pt[1]}).`}>
      <path d="M10 110 H210 M110 10 V210" stroke="var(--muted)" />
      <text x="204" y="104" className="fig-label small">x</text><text x="116" y="18" className="fig-label small">y</text>
      <line x1={X(-10)} y1={Y(g.slope * -10 + g.intercept)} x2={X(10)} y2={Y(g.slope * 10 + g.intercept)} stroke="var(--cobalt)" strokeWidth="2.5" />
      <circle cx={X(pt[0])} cy={Y(pt[1])} r="6" fill="var(--saffron)" stroke="var(--ink)" />
      <text x={X(pt[0]) + 8} y={Y(pt[1]) - 8} className="fig-label small">{g.axis}-intercept ({+pt[0].toFixed(2)}, {pt[1]})</text>
    </svg>
  );
}

export function VocabStep({ c, id, items }: { c: StepCtx; id: string; items: string[] }) {
  const list = useMemo(() => {
    if (items.length) return items.map((i) => VOCAB_BY_ID.get(i)!).filter(Boolean);
    // Vocabulary hunt: due words first, then new ones from this city
    const now = Date.now();
    const due = VOCAB.filter((v) => c.state.vocab[v.id] && c.state.vocab[v.id].dueAt <= now);
    const fresh = VOCAB.filter((v) => !c.state.vocab[v.id] && v.city === c.run.city);
    const rest = VOCAB.filter((v) => !c.state.vocab[v.id]);
    return [...due, ...fresh, ...rest].filter((v, i, a) => a.indexOf(v) === i).slice(0, 8);
  }, [items]); // eslint-disable-line react-hooks/exhaustive-deps
  const idx = c.sub(`${id}:i`, 0);
  const modes: VocabMode[] = ['match', 'context', 'reverse', 'recall'];
  const item = list[Math.min(idx, list.length - 1)];
  const mode = modes[idx % modes.length];
  const q = useMemo(() => makeVocabQuestion(item, item.contrast && mode === 'match' ? 'context' : mode, c.lang, `${c.run.id}:${idx}`), [item, mode, c.lang, c.run.id, idx]);
  const [answered, setAnswered] = useState(false);
  useEffect(() => { setAnswered(false); }, [idx]);
  useEffect(() => { c.setCanNext(idx >= list.length - 1 && answered); c.onSpeaker(null); });
  return (
    <div className="vocab-step">
      <p className="kicker">Word encounter · {Math.min(idx + 1, list.length)} / {list.length} · translation practice (not an SAT score)</p>
      <VocabCard key={`${idx}-${c.lang}`} q={q} lang={c.lang} attemptId={`${c.run.id}:${id}:${idx}:${c.lang}`} store={c.store} onAnswered={() => setAnswered(true)} />
      {answered && idx < list.length - 1 && <button className="btn" onClick={() => c.setSub({ [`${id}:i`]: idx + 1 })}>Next word</button>}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Mistake review (required for the day to count)

export function ReviewStep({ c }: { c: StepCtx }) {
  const missed = useMemo(() => {
    const out = [];
    for (const s of c.run.steps) if (s.kind === 'question' && c.run.attempts[s.id]) { const a = c.state.attempts[c.run.attempts[s.id]]; if (a && !a.correct) out.push(a); }
    return out;
  }, [c.run, c.state.attempts]);
  const pending = mistakesToReview(c.state, c.run);
  const [open, setOpen] = useState<string | null>(pending[0]?.attemptId ?? null);
  const [fbs, setFbs] = useState<Record<string, Feedback>>({});
  useEffect(() => { c.setCanNext(pending.length === 0); c.onSpeaker(null); });
  useEffect(() => {
    if (!open || fbs[open]) return;
    const a = c.state.attempts[open];
    c.store.dispatch({ type: 'submitAnswer', attemptId: a.attemptId, runId: c.run.id, stepId: a.stepId, qid: a.qid, response: a.response }).then((r) => { if (r.ok && r.kind === 'feedback') setFbs((x) => ({ ...x, [open]: r.feedback })); });
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!missed.length) return <div className="review"><h3>No mistakes to review</h3><p>Every answer in this mission was right.</p></div>;
  return (
    <div className="review">
      <h3>{t('review')}</h3>
      <p className="fine">Your day counts once each mistake has been reviewed. Missed questions come back in a later spaced review, where they can still count.</p>
      {missed.map((a) => {
        const q = publicQuestion(a.qid)!;
        const fb = fbs[a.attemptId];
        const done = c.run.reviewed.includes(a.attemptId);
        return (
          <details key={a.attemptId} className={`review-item ${done ? 'done' : ''}`} open={open === a.attemptId} onToggle={(e) => { if ((e.target as HTMLDetailsElement).open) setOpen(a.attemptId); }}>
            <summary>{done ? '✓ ' : ''}{q.stem.slice(0, 90)}{q.stem.length > 90 ? '…' : ''}</summary>
            {q.passage && <div className="passage-text small"><RichText text={q.passage} /></div>}
            <p>You answered <strong>{a.response}</strong>{fb && <> · correct: <strong>{fb.correctAnswer}</strong></>}</p>
            {fb && <><p>{fb.explanation.en}</p>{fb.explanation.whyWrong?.[a.response as 'A'] && <p className="why-wrong">{fb.explanation.whyWrong[a.response as 'A']}</p>}<p className="fine" lang={c.lang}>{fb.explanation[c.lang]}</p></>}
            {!done && <button className="btn" onClick={() => c.store.dispatch({ type: 'reviewMistake', runId: c.run.id, attemptId: a.attemptId })}>I’ve reviewed this</button>}
          </details>
        );
      })}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Tashkent fare slider

export function FareSlider({ c, id }: { c: StepCtx; id: string }) {
  const p = c.sub(`${id}:p`, 10);
  const check = c.sub<string | null>(`${id}:check`, null);
  const A = (n: number) => 2000 * n, B = (n: number) => 800 * n + 36000;
  const W = 340, H = 220, max = 60, maxC = 130000;
  const X = (n: number) => 40 + (n / max) * (W - 60), Y = (v: number) => H - 30 - (v / maxC) * (H - 50);
  useEffect(() => { c.setCanNext(check === 'B'); c.onSpeaker(null); });
  const cheaper = A(p) < B(p) ? 'Plan A' : A(p) > B(p) ? 'Plan B' : 'Same cost';
  return (
    <div className="fare">
      <p className="prompt">Drag the passenger count. Find where the two plans swap places.</p>
      <svg viewBox={`0 0 ${W} ${H}`} className="fare-graph" role="img" aria-label={`Cost graph. At ${p} passengers Plan A costs ${A(p)} so'm and Plan B costs ${B(p)} so'm.`}>
        <path d={`M40 10 V${H - 30} H${W - 15}`} stroke="var(--muted)" fill="none" />
        {[0, 20, 40, 60].map((n) => <text key={n} x={X(n)} y={H - 12} className="fig-label small" textAnchor="middle">{n}</text>)}
        {[0, 50000, 100000].map((v) => <text key={v} x={34} y={Y(v) + 4} className="fig-label small" textAnchor="end">{v / 1000}k</text>)}
        <line x1={X(0)} y1={Y(A(0))} x2={X(max)} y2={Y(A(max))} stroke="var(--coral)" strokeWidth="3" />
        <line x1={X(0)} y1={Y(B(0))} x2={X(max)} y2={Y(B(max))} stroke="var(--cobalt)" strokeWidth="3" />
        <text x={X(52)} y={Y(A(52)) - 8} className="fig-label small">A: 2,000p</text>
        <text x={X(44)} y={Y(B(56)) + 18} className="fig-label small">B: 800p + 36,000</text>
        <circle cx={X(30)} cy={Y(60000)} r="5" fill="var(--saffron)" stroke="var(--ink)" />
        <line x1={X(p)} y1={10} x2={X(p)} y2={H - 30} stroke="var(--ink)" strokeDasharray="4 4" />
        <circle cx={X(p)} cy={Y(A(p))} r="4" fill="var(--coral)" /><circle cx={X(p)} cy={Y(B(p))} r="4" fill="var(--cobalt)" />
      </svg>
      <label className="slider">
        <span>Passengers: <strong>{p}</strong></span>
        <input type="range" min={0} max={max} value={p} onChange={(e) => c.setSub({ [`${id}:p`]: +e.target.value })} aria-label="Passenger count" />
      </label>
      <div className="fare-readout">
        <span className="a">Plan A: {A(p).toLocaleString('en')} so'm</span>
        <span className="b">Plan B: {B(p).toLocaleString('en')} so'm</span>
        <strong>{cheaper}{cheaper !== 'Same cost' ? ' is cheaper' : ' — the break-even point'}</strong>
      </div>
      <div className="quick-check">
        <p>Quick check: a class trip has 45 passengers. Which plan is cheaper?</p>
        <div className="row">
          {['A', 'B'].map((x) => <button key={x} className={`btn ${check === x ? (x === 'B' ? 'good' : 'bad') : ''}`} onClick={() => c.setSub({ [`${id}:check`]: x })}>Plan {x}</button>)}
        </div>
        {check === 'A' && <p className="error">Slide to 45: Plan A is 90,000 so'm, Plan B is 72,000.</p>}
        {check === 'B' && <p className="ok-note">Yes: past 30 passengers, Plan B’s lower rate has paid off its fee.</p>}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------

export function UnlockStep({ c, title, body, onFinish, busy }: { c: StepCtx; title: string; body: string; onFinish: () => void; busy: boolean }) {
  useEffect(() => { c.setCanNext(false); c.onSpeaker('sage', false); });
  return (
    <div className="unlock">
      <div className={`unlock-badge ${c.reduced ? '' : 'pulse'}`} aria-hidden="true">★</div>
      <h3>{title}</h3>
      <p>{body}</p>
      <button className="btn primary big" onClick={onFinish} disabled={busy}>{t('finish')}</button>
    </div>
  );
}
