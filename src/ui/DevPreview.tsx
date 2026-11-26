import { useMemo, useState } from 'react';
import { CITIES, MISSIONS, SIGNATURE_BY_CITY } from '../content/cities';
import { newId } from '../engine/rules';
import { DOMAINS_BY_SECTION, type Domain, type Section } from '../engine/types';
import { DOMAIN_LABEL } from '../content/i18n';
import { summarize, validateImport, type ImportReport } from '../engine/importer';
import { buildSandboxState, firstDayInCity, SANDBOX_PRESETS, simulateLearner, type LearnerProfile, type SandboxPreset, type SimRow } from '../engine/simulate';
import type { CityId, Question } from '../engine/types';
import { Game } from './App';
import { bank, JourneyStore } from './store';

/**
 * Isolated developer preview (#dev). Runs the full game on an in-memory
 * sandbox state, so inspecting a city or a final trial never touches the
 * student's saved progress.
 */
export function DevPreview() {
  const [preset, setPreset] = useState<SandboxPreset>('fresh');
  const [extra, setExtra] = useState<Question[]>([]);
  const [open, setOpen] = useState(true);
  const store = useMemo(() => new JourneyStore('sandbox', buildSandboxState(preset, Date.now(), SIGNATURE_BY_CITY), extra), [preset, extra]);
  const [gen, setGen] = useState(0);
  const banner = (
    <div className="dev-banner" role="region" aria-label="Developer preview">
      <strong>Developer preview</strong> · sandbox only, nothing is saved
      <button className="link" onClick={() => setOpen((v) => !v)}>{open ? 'Hide tools' : 'Show tools'}</button>
      <a className="link" href="#">Exit</a>
    </div>
  );
  return (
    <>
      <Game key={`${preset}-${gen}-${extra.length}`} store={store} sandboxBanner={banner} />
      {open && (
        <aside className="dev-panel" aria-label="Developer tools">
          <h2>Sandbox state</h2>
          <label>Preset
            <select value={preset} onChange={(e) => { setPreset(e.target.value as SandboxPreset); setGen((g) => g + 1); }}>
              {SANDBOX_PRESETS.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}
            </select>
          </label>
          <div className="row wrap">
            {CITIES.map((c) => <button key={c.id} className="chip" onClick={() => { const s = buildSandboxState(c.id === 'tashkent' ? 'tashkent-mid' : (c.id as SandboxPreset), Date.now(), SIGNATURE_BY_CITY); store.replace(s); store.dispatch({ type: 'setLocation', city: c.id as CityId, landmark: c.hub }); setGen((g) => g + 1); setPreset(c.id === 'tashkent' ? 'tashkent-mid' : (c.id as SandboxPreset)); }}>{c.name}</button>)}
          </div>
          <p className="fine">Trial presets check the gates: 59 days or 1,999 answers stay locked. “Trials unlocked” lets you open both final trials from Progress or the Trial Hall.</p>
          <StartAny store={store} />
          <ContentReport extra={extra} />
          <Importer onUse={(qs) => { setExtra(qs); setGen((g) => g + 1); }} />
          <Simulations />
        </aside>
      )}
    </>
  );
}

function StartAny({ store }: { store: JourneyStore }) {
  const [mid, setMid] = useState('tk-quest-rw');
  const [dom, setDom] = useState('');
  const [msg, setMsg] = useState('');
  const def = MISSIONS.find((m) => m.id === mid)!;
  const sec: Section | undefined = def.focus?.section ?? (def.section === 'math' || def.section === 'rw' ? def.section : undefined);
  return (
    <>
      <h2>Start any mission</h2>
      <div className="row">
        <select aria-label="Mission" value={mid} onChange={(e) => { setMid(e.target.value); setDom(''); }}>{MISSIONS.map((m) => <option key={m.id} value={m.id}>{m.city} · {m.title}{m.steps ? '' : ` (${m.kind})`}</option>)}</select>
        {!def.steps && sec && <select aria-label="Domain" value={dom} onChange={(e) => setDom(e.target.value)}><option value="">Any domain</option>{DOMAINS_BY_SECTION[sec].map((d) => <option key={d} value={d}>{DOMAIN_LABEL[d]}</option>)}</select>}
        <button className="btn" onClick={async () => { const r = await store.dispatch({ type: 'startMission', missionId: mid, runId: newId('run'), options: dom ? { section: sec, domains: [dom as Domain] } : undefined }); setMsg(r.ok ? '' : r.error); }}>Start</button>
      </div>
      {msg && <p className="error">{msg}</p>}
    </>
  );
}

function ReportView({ r }: { r: ImportReport }) {
  return (
    <div className="report">
      <table className="stack">
        <thead><tr><th>Section</th><th>Practice</th><th>Needed</th><th>Missing</th><th>Trial reserve</th><th>Missing</th></tr></thead>
        <tbody>
          {(['math', 'rw'] as const).map((s) => (
            <tr key={s}><td>{s === 'math' ? 'Math' : 'English'}</td><td>{r.requirements[s].eligiblePractice}</td><td>{r.requirements[s].neededPractice}</td><td>{r.requirements[s].missingPractice}</td><td>{r.requirements[s].trialReserve}</td><td>{r.requirements[s].missingTrial}</td></tr>
          ))}
        </tbody>
      </table>
      <details><summary>By domain</summary>
        <ul className="plain">{(['math', 'rw'] as const).flatMap((s) => Object.entries(r.bySection[s].byDomain).map(([d, n]) => <li key={d}>{DOMAIN_LABEL[d]}: {n.practice} practice, {n.trial} trial</li>))}</ul>
      </details>
      {r.received > 0 && <p className="fine">Received {r.received}: accepted {r.accepted}, rejected {r.rejected}. Duplicates: {r.duplicates.length}.</p>}
      {r.issues.length > 0 && <details open><summary>{r.issues.filter((i) => i.level === 'error').length} errors, {r.issues.filter((i) => i.level === 'warning').length} warnings</summary><ul className="plain issues">{r.issues.slice(0, 60).map((i, n) => <li key={n} className={i.level}><code>{i.id}</code> {i.message}</li>)}</ul></details>}
    </div>
  );
}

function ContentReport({ extra }: { extra: Question[] }) {
  const r = useMemo(() => summarize([...bank.all, ...extra], 0, 0, 0, [], []), [extra]);
  return <><h2>Content available</h2><ReportView r={r} /></>;
}

function Importer({ onUse }: { onUse: (qs: Question[]) => void }) {
  const [text, setText] = useState('');
  const [res, setRes] = useState<{ questions: Question[]; report: ImportReport } | null>(null);
  const run = (src: string) => {
    try { setRes(validateImport(JSON.parse(src), { existing: bank.all })); } catch (e) { setRes({ questions: [], report: { ...summarize([], 0, 0, 0, [{ id: '(file)', level: 'error', code: 'json', message: `Not valid JSON: ${(e as Error).message}` }], []) } }); }
  };
  return (
    <>
      <h2>Validate an import</h2>
      <p className="fine">Paste or choose a file in the ilm1600-question-import@1 format (see templates/). Nothing leaves this browser.</p>
      <input type="file" accept=".json,application/json" onChange={async (e) => { const f = e.target.files?.[0]; if (f) { const s = await f.text(); setText(s); run(s); } }} />
      <textarea rows={4} value={text} onChange={(e) => setText(e.target.value)} placeholder='{"format":"ilm1600-question-import@1","questions":[...]}' />
      <div className="row"><button className="btn" onClick={() => run(text)} disabled={!text.trim()}>Validate</button>{res && res.questions.length > 0 && <button className="btn" onClick={() => onUse(res.questions)}>Use {res.questions.length} in this preview</button>}</div>
      {res && <ReportView r={res.report} />}
    </>
  );
}

function Simulations() {
  const [rows, setRows] = useState<Record<LearnerProfile, SimRow[]> | null>(null);
  const [busy, setBusy] = useState(false);
  const run = () => {
    setBusy(true);
    setTimeout(() => {
      const out = {} as Record<LearnerProfile, SimRow[]>;
      for (const p of ['easy-only', 'mixed', 'hard-heavy'] as LearnerProfile[]) out[p] = simulateLearner(p, { days: 62 });
      setRows(out);
      setBusy(false);
    }, 30);
  };
  const days = [5, 10, 11, 23, 24, 38, 39, 49, 50, 60];
  return (
    <>
      <h2>Learner simulations</h2>
      <p className="fine">34 distinct correct answers per section per active day, 85% accuracy, misses reviewed the next day.</p>
      <button className="btn" onClick={run} disabled={busy}>{busy ? 'Simulating 3 × 62 days…' : 'Run simulations'}</button>
      {rows && (
        <div className="scroll">
          <table>
            <thead><tr><th>Profile</th>{days.map((d) => <th key={d}>Day {d}</th>)}<th>Astana</th><th>Dubai</th><th>London</th><th>NY</th></tr></thead>
            <tbody>
              {(Object.keys(rows) as LearnerProfile[]).map((p) => {
                const f = firstDayInCity(rows[p]);
                return <tr key={p}><td>{p}</td>{days.map((d) => <td key={d}>{rows[p][d - 1].overall}</td>)}<td>{f.astana}</td><td>{f.dubai}</td><td>{f.london}</td><td>{f.newyork}</td></tr>;
              })}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
