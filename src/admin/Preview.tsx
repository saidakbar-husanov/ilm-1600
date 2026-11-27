// Previews use the real student mission screen on an isolated test player.
// Everything happens in this browser tab: no progress, attempts or analytics reach the server.
import { useEffect, useMemo, useState } from 'react';
import { upsertItems } from '../content/bank-public';
import { SIGNATURE_BY_CITY } from '../content/cities';
import { buildSandboxState } from '../engine/simulate';
import { newId } from '../engine/rules';
import type { Lang, MissionDef, Question } from '../engine/types';
import { Toasts as GameToasts } from '../ui/common';
import { MissionRunner } from '../ui/MissionRunner';
import { JourneyStore, useJourney } from '../ui/store';

export function questionMission(q: Question): MissionDef {
  return {
    id: '__preview-question', city: q.city ?? 'tashkent', kind: 'skill-quest', title: 'Question preview', blurb: '', section: q.section,
    skills: [q.skill], difficulty: q.difficulty, minutes: 1, landmark: 'metro',
    steps: [{ kind: 'question', id: 'q1', qid: q.id }, { kind: 'review', id: 'review' }],
  };
}

export function PreviewControls({ device, setDevice, lang, setLang, scene, setScene, onRestart }: { device: 'laptop' | 'phone'; setDevice: (d: 'laptop' | 'phone') => void; lang: Lang; setLang: (l: Lang) => void; scene?: boolean; setScene?: (b: boolean) => void; onRestart: () => void }) {
  return (
    <div className="pv-controls">
      <div className="seg" role="group" aria-label="Device">
        <button className={device === 'laptop' ? 'on' : ''} onClick={() => setDevice('laptop')}>Desktop</button>
        <button className={device === 'phone' ? 'on' : ''} onClick={() => setDevice('phone')}>Phone</button>
      </div>
      <div className="seg" role="group" aria-label="Language mode">
        <button className={lang === 'uz' ? 'on' : ''} onClick={() => setLang('uz')}>EN–UZ</button>
        <button className={lang === 'ru' ? 'on' : ''} onClick={() => setLang('ru')}>EN–RU</button>
      </div>
      {setScene && <label className="chk"><input type="checkbox" checked={!!scene} onChange={(e) => setScene(e.target.checked)} /> 3D mentors</label>}
      <button className="btn sm" onClick={onRestart}>Restart preview</button>
    </div>
  );
}

const NO_MISSIONS: MissionDef[] = [];

/** Runs `mission` with `questions` available, as a test player who has done its prerequisites. */
export function MissionPreview({ mission, questions, missions = NO_MISSIONS, lang, device, scene = false, nonce = 0 }: { mission: MissionDef; questions: Question[]; missions?: MissionDef[]; lang: Lang; device: 'laptop' | 'phone'; scene?: boolean; nonce?: number }) {
  const store = useMemo(() => {
    upsertItems(questions);
    const s = buildSandboxState('tashkent-mid', Date.now(), SIGNATURE_BY_CITY);
    s.language = lang;
    s.completedMissions = [...new Set([...s.completedMissions, ...(mission.prerequisites ?? [])])];
    s.location = { city: mission.city, landmark: mission.landmark };
    const st = new JourneyStore('sandbox', s);
    st.missionsOverride = [mission, ...missions.filter((m) => m.id !== mission.id)];
    return st;
  }, [mission, questions, missions, lang, nonce]); // eslint-disable-line react-hooks/exhaustive-deps
  const [startError, setStartError] = useState<string | null>(null);
  useEffect(() => {
    setStartError(null);
    store.dispatch({ type: 'startMission', missionId: mission.id, runId: newId('preview') }).then((r) => { if (!r.ok) setStartError(r.error); });
  }, [store, mission.id]);
  const state = useJourney(store);
  const runId = state.activeRunId ?? Object.keys(state.runs).slice(-1)[0];
  return (
    <div className={`pv-frame ${device}`} data-testid="preview-frame">
      <div className={`game device-${device} pv-game`} data-device={device}>
        {startError && <p className="pv-error">{startError}</p>}
        {runId && state.runs[runId] && (
          <MissionRunner key={runId} store={store} state={state} runId={runId} lang={state.language} reduced lite={!scene}
            onClose={() => undefined} onFlyTo={() => undefined} onCompleted={() => undefined} />
        )}
        <GameToasts />
      </div>
    </div>
  );
}

export function QuestionPreview({ question, initialLang = 'uz' }: { question: Question; initialLang?: Lang }) {
  const [device, setDevice] = useState<'laptop' | 'phone'>('laptop');
  const [lang, setLang] = useState<Lang>(initialLang);
  const [nonce, setNonce] = useState(0);
  const mission = useMemo(() => questionMission(question), [question]);
  const questions = useMemo(() => [question], [question]);
  return (
    <div className="preview">
      <PreviewControls device={device} setDevice={setDevice} lang={lang} setLang={setLang} onRestart={() => setNonce((x) => x + 1)} />
      <MissionPreview mission={mission} questions={questions} lang={lang} device={device} nonce={nonce} />
      <p className="fine">Student view on a test player. Answers here never count and send nothing to the server.</p>
    </div>
  );
}
