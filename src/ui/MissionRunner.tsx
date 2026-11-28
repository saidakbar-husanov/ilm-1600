import { ReportIssue } from './ReportIssue';
import { BrakingStep } from './Braking';
import { useCallback, useEffect, useRef, useState } from 'react';
import { activePack } from '../content/mentors';
import { t } from '../content/i18n';
import { buildMentor, type MentorRig } from '../gfx/mentor3d';
import { makeEnv, Node, Renderer, webgl2Available } from '../gfx/renderer';
import { mistakesToReview, type CompleteResult } from '../engine/game';
import type { DialogueLine, Lang, MentorRole, PlayerState } from '../engine/types';
import { Icon, MentorFace } from './common';
import { BridgeParabola, CylinderVolume, SubwayData, TowerTrig } from './explainers';
import { QuestionStep } from './QuestionStep';
import { DialogueStep, FareSlider, MentorMistakeStep, ReviewStep, UnlockStep, VocabStep, type StepCtx, type Widen } from './steps';
import type { JourneyStore } from './store';
import type { MpClient } from '../mp/client';
import { RoleCard, TeamGate, TeamStrip, TogetherStep } from './Coop';

interface Props {
  store: JourneyStore;
  state: PlayerState;
  runId: string;
  lang: Lang;
  reduced: boolean;
  lite: boolean;
  onClose: () => void;
  onFlyTo: (landmark: string) => void;
  onCompleted: (r: CompleteResult, unlock?: string) => void;
  /** Open-world travel: steps set in another place ask the student to walk there (or take a taxi). */
  travel?: { distanceTo(lm: string): number; name(lm: string): string; walk(lm: string): void; taxi(lm: string): void };
  /** Live team connection (team missions). */
  mp?: MpClient | null;
}

const TRAVEL_RADIUS = 45;

const STEP_LABEL: Record<string, string> = { dialogue: 'Story', question: 'Question', interactive: 'Explore', 'mentor-mistake': 'Mentor', vocab: 'Words', review: 'Review', unlock: 'Unlock', role: 'Your role', team: 'Team', braking: 'Measure' };

export function MissionRunner({ store, state, runId, lang, reduced, lite, onClose, onFlyTo, onCompleted, travel, mp }: Props) {
  const run = state.runs[runId];
  const idx = run.stepIndex;
  const step = run.steps[idx];
  const [canNext, setCanNextState] = useState(false);
  const [speaker, setSpeaker] = useState<{ who: MentorRole | null; talking: boolean }>({ who: 'sage', talking: false });
  const [busy, setBusy] = useState(false);
  const [summary, setSummary] = useState<CompleteResult | null>(null);
  const [error, setError] = useState('');
  const bodyRef = useRef<HTMLDivElement>(null);

  const setCanNext = useCallback((v: boolean) => setCanNextState((old) => (old === v ? old : v)), []);
  const onSpeaker = useCallback((who: DialogueLine['who'] | null, talking = false) => setSpeaker((s) => (s.who === who && s.talking === talking ? s : { who, talking })), []);
  useEffect(() => { setCanNextState(false); bodyRef.current?.scrollTo?.({ top: 0 }); bodyRef.current?.focus(); if (step.at) onFlyTo(step.at); setError(''); }, [idx, runId]); // eslint-disable-line react-hooks/exhaustive-deps

  const c: StepCtx = {
    store, state, run, lang, reduced,
    sub: <T,>(key: string, fallback: T) => (key in run.stepState ? run.stepState[key] : fallback) as Widen<T>,
    setSub: (patch) => { store.dispatch({ type: 'saveStep', runId, stepIndex: idx, patch }); },
    onSpeaker, setCanNext,
  };

  const finish = async () => {
    setBusy(true);
    const r = await store.dispatch({ type: 'completeMission', runId });
    setBusy(false);
    if (!r.ok) { setError(r.error); return; }
    if (r.kind === 'completed') { setSummary(r.complete); onCompleted(r.complete, r.complete.unlock); }
  };
  const next = async () => {
    if (idx >= run.steps.length - 1) return finish();
    setBusy(true);
    const r = await store.dispatch({ type: 'saveStep', runId, stepIndex: idx + 1 });
    setBusy(false);
    if (!r.ok) setError(r.error);
  };

  if (summary || run.completedAt) {
    const s = summary;
    const xp = Object.values(state.attempts).filter((a) => a.runId === runId).reduce((n, a) => n + a.xp + (a.comeback?.xp ?? 0), 0);
    const correct = Object.values(state.attempts).filter((a) => a.runId === runId && a.credited).length;
    return (
      <aside className="runner" aria-label="Mission complete">
        <div className="runner-body summary">
          <p className="kicker">Mission complete</p>
          <h2>{run.title}</h2>
          <div className="stat-row">
            <div><strong>{correct}</strong><span>new correct answers</span></div>
            <div><strong>+{xp}</strong><span>XP</span></div>
            <div><strong>{state.activeDays.length}</strong><span>active days of 60</span></div>
          </div>
          {s?.coins && s.coins.total > 0 && (
            <div className="coin-award" role="status">
              <p><strong>+{s.coins.total} Ilm Coins</strong> <span className="fine">(balance {s.coins.balance})</span></p>
              <ul className="plain fine">{s.coins.lines.map((l) => <li key={l.label}>{l.label}: +{l.coins}</li>)}</ul>
              <p className="fine">Coins are for the city shop only. They never change your levels, XP or credit.</p>
            </div>
          )}
          {run.coop && <p className="fine">Team mission: the shared outcome is unlocked for everyone who finished, but each student’s credit came only from their own answers.</p>}
          {s && (s.dayCounted
            ? <p className="ok-note">{s.newActiveDay ? `Active day counted: ${s.day}.` : `Today (${s.day}) is already counted — this mission adds to it.`}</p>
            : <p className="fine">This mission had {s.scoredCount} scored question{s.scoredCount === 1 ? '' : 's'}; a day counts after a mission with at least five scored questions.</p>)}
          {run.practiceOnly && <p className="fine">Practice replay — no new XP or mastery credit.</p>}
          <button className="btn primary big" onClick={onClose}>Back to the city</button>
        </div>
      </aside>
    );
  }

  const away = travel && step.at ? travel.distanceTo(step.at) : 0;
  if (travel && step.at && away > TRAVEL_RADIUS) {
    return (
      <aside className="runner travel" aria-label={`Mission: ${run.title}`}>
        <header className="runner-head">
          <div><p className="kicker">{run.title} · step {idx + 1} of {run.steps.length}</p><h2>Next stop: {travel.name(step.at)}</h2></div>
          <button className="icon-btn" onClick={onClose} aria-label="Close mission (progress is saved)"><Icon name="close" /></button>
        </header>
        <div className="runner-body">
          <p className="travel-dist"><strong>{Math.round(away)} m</strong> from here</p>
          <p>Walk there through the city — follow the column of light and the arrow on your minimap. The mission continues when you arrive.</p>
          <div className="row">
            <button className="btn primary big" onClick={() => travel.walk(step.at!)}>Walk there</button>
            <button className="btn big" onClick={() => travel.taxi(step.at!)}>Take a taxi</button>
          </div>
          <p className="fine">Your answers so far are saved.</p>
        </div>
      </aside>
    );
  }
  const isLast = idx === run.steps.length - 1;
  const pendingReview = step.kind === 'review' ? mistakesToReview(state, run).length : 0;
  const timed = run.timedSeconds ? <Timer start={run.startedAt} seconds={run.timedSeconds} /> : null;

  return (
    <aside className="runner" aria-label={`Mission: ${run.title}`}>
      <header className="runner-head">
        <div>
          <p className="kicker">{run.practiceOnly ? `${t('practiceOnly')} · ` : ''}{run.kind === 'signature' ? 'Signature mission' : run.kind.replace('-', ' ')}</p>
          <h2>{run.title}</h2>
        </div>
        {timed}
        {store.mode === 'account' && <ReportIssue run={run} />}
        <button className="icon-btn" onClick={onClose} aria-label="Close mission (progress is saved)"><Icon name="close" /></button>
      </header>
      {run.coop && <TeamStrip mp={mp ?? null} run={run} />}
      <ol className="dots" aria-label="Mission steps">
        {run.steps.map((s, i) => (
          <li key={s.id} className={`${i < idx ? 'done' : ''} ${i === idx ? 'now' : ''} k-${s.kind}`} title={STEP_LABEL[s.kind]} aria-current={i === idx ? 'step' : undefined}><span className="sr">{STEP_LABEL[s.kind]} {i + 1}</span></li>
        ))}
      </ol>
      {(step.kind === 'dialogue' || step.kind === 'mentor-mistake' || step.kind === 'unlock') && <MentorStage speaker={speaker.who} talking={speaker.talking} lite={lite} reduced={reduced} />}
      <div className="runner-body" ref={bodyRef} tabIndex={-1}>
        {step.kind === 'dialogue' && <DialogueStep key={step.id} c={c} id={step.id} lines={step.lines} />}
        {step.kind === 'question' && !step.together && <QuestionStep key={step.id} store={store} state={state} run={run} step={step} lang={lang} reduced={reduced} onDone={setCanNext} />}
        {step.kind === 'question' && step.together && <TogetherStep key={step.id} mp={mp ?? null} store={store} state={state} run={run} step={step} lang={lang} reduced={reduced} onDone={setCanNext} />}
        {step.kind === 'role' && <RoleCard key={step.id} mp={mp ?? null} run={run} step={step} setCanNext={setCanNext} />}
        {step.kind === 'team' && <TeamGate key={step.id} mp={mp ?? null} run={run} step={step} setCanNext={setCanNext} />}
        {step.kind === 'braking' && <BrakingStep key={step.id} mp={mp ?? null} run={run} setCanNext={setCanNext} onDrive={onClose} />}
        {step.kind === 'mentor-mistake' && <MentorMistakeStep key={step.id} c={c} id={step.id} scriptId={step.script} />}
        {step.kind === 'interactive' && step.widget === 'fare-slider' && <FareSlider c={c} id={step.id} />}
        {step.kind === 'interactive' && step.widget === 'tower-trig' && <TowerTrig c={c} id={step.id} lite={lite} />}
        {step.kind === 'interactive' && step.widget === 'cylinder-volume' && <CylinderVolume c={c} id={step.id} lite={lite} />}
        {step.kind === 'interactive' && step.widget === 'bridge-parabola' && <BridgeParabola c={c} id={step.id} lite={lite} />}
        {step.kind === 'interactive' && step.widget === 'subway-data' && <SubwayData c={c} id={step.id} />}
        {step.kind === 'vocab' && <VocabStep key={step.id} c={c} id={step.id} items={step.items} />}
        {step.kind === 'review' && <ReviewStep c={c} />}
        {step.kind === 'unlock' && <UnlockStep c={c} title={step.title} body={step.body} onFinish={finish} busy={busy} />}
      </div>
      {error && <p className="error runner-error" role="alert">{error}</p>}
      {step.kind !== 'unlock' && (
        <footer className="runner-foot">
          <span className="fine">Step {idx + 1} of {run.steps.length}{step.kind === 'review' && pendingReview ? ` · ${pendingReview} to review` : ''}</span>
          <button className="btn primary" onClick={next} disabled={!canNext || busy}>{isLast ? t('finish') : t('next')} <Icon name="back" size={16} /></button>
        </footer>
      )}
    </aside>
  );
}

function Timer({ start, seconds }: { start: number; seconds: number }) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => { const h = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(h); }, []);
  const left = Math.max(0, seconds - Math.floor((now - start) / 1000));
  return <span className={`timer ${left === 0 ? 'out' : ''}`} role="timer" aria-label="Time left">{left === 0 ? 'Time’s up — finish at your pace' : `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`}</span>;
}

// ---------------------------------------------------------------------------
// Animated 3D mentors (one small canvas), with a flat fallback

function MentorStage({ speaker, talking, lite, reduced }: { speaker: MentorRole | null; talking: boolean; lite: boolean; reduced: boolean }) {
  const pack = activePack();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const live = useRef({ speaker, talking, reduced });
  live.current = { speaker, talking, reduced };
  const [failed, setFailed] = useState(false);
  const use3d = !lite && !failed && webgl2Available() && !pack.mentors.sage.portraits;
  useEffect(() => {
    if (!use3d || !canvasRef.current) return;
    let r: Renderer;
    try { r = new Renderer(canvasRef.current, { shadows: false, maxPixelRatio: 2 }); } catch { setFailed(true); return; }
    const roles: MentorRole[] = ['spark', 'sage', 'challenger'];
    const rigs: Record<string, MentorRig> = {};
    const root = new Node();
    roles.forEach((role, i) => { const rig = buildMentor(r, pack.mentors[role].look); rig.root.position = [(i - 1) * 0.9, 0, i === 1 ? -0.15 : 0]; rig.root.rotation = [0, (1 - i) * 0.25, 0]; rigs[role] = rig; root.add(rig.root); });
    const env = makeEnv({ sunElev: 0.7, sunAz: 0.6, sun: '#fff4e4', sunPower: 2.6, sky: '#cfe0f2', ground: '#8f8470', horizon: '#eef1f4', zenith: '#9cc1e6', fog: 0, cloud: 0, radius: 4 });
    let raf = 0;
    const loop = (now: number) => {
      const t0 = now / 1000;
      r.resize();
      const { speaker: sp, talking: tk, reduced: rd } = live.current;
      for (const role of roles) rigs[role].animate(t0, { talking: tk && sp === role, pointing: !rd && sp === role && role === 'challenger', reduced: rd });
      const focusX = sp ? (roles.indexOf(sp) - 1) * 0.9 : 0;
      const target: [number, number, number] = [focusX * 0.8, 1.5, 0];
      const eye: [number, number, number] = [focusX * 0.8, 1.6, 2.3];
      const view = lookAtM(eye, target);
      const proj = perspM(0.6, r.width / r.height, 0.1, 50);
      r.render([], root, env, { view, proj, viewProj: mulM(proj, view), position: eye }, t0);
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => { cancelAnimationFrame(raf); r.dispose(); };
  }, [use3d]); // eslint-disable-line react-hooks/exhaustive-deps
  const m = speaker ? pack.mentors[speaker] : null;
  return (
    <div className="stage" aria-hidden={!m}>
      {use3d ? <canvas ref={canvasRef} className="stage-canvas" aria-label={m ? `${m.name} is speaking` : 'Mentors'} /> : (
        <div className="stage-flat">{(['spark', 'sage', 'challenger'] as MentorRole[]).map((r) => <span key={r} className={speaker === r ? 'speaking' : ''}><MentorFace m={pack.mentors[r]} size={speaker === r ? 64 : 44} talking={speaker === r && talking} /></span>)}</div>
      )}
      {m && <p className="stage-name"><strong>{m.name}</strong> · {m.title}</p>}
    </div>
  );
}

// tiny local wrappers to avoid importing the full math module twice
import { lookAt as lookAtM, mul as mulM, perspective as perspM } from '../gfx/math3d';
