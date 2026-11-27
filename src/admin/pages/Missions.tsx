import { useEffect, useMemo, useState } from 'react';
import { MISTAKE_SCRIPTS } from '../../content/mentors';
import type { DialogueLine, MissionDef, Question, StepDef } from '../../engine/types';
import { MissionPreview, PreviewControls } from '../Preview';
import {
  api, ApiError, backToList, Badge, CITY_LABEL, Dialog, DOMAINS, Empty, ErrorLine, go, Loading, notify, Page, Panel, rememberList,
  Select, Status, Text, useLoad, type Me, type Route,
} from '../lib';

interface CityInfo { id: string; name: string; landmarks: { id: string; name: string }[]; band?: { city: string; min: number; max: number } }
interface MRow { id: string; title: string; city: string; status: string; kind: string; landmark: string; steps: number | null; pool: MissionDef['pool'] | null; eligible: number | null; short: boolean; prerequisites: string[]; draft_version: number; live_version: number | null }

const KINDS: [string, string][] = [['skill-quest', 'Skill quest'], ['mixed', 'Mixed mission'], ['vocab-hunt', 'Vocabulary hunt'], ['evidence-duel', 'Evidence duel'], ['mentor-challenge', 'Mentor challenge'], ['review', 'Spaced review'], ['boss', 'City boss'], ['timed', 'Timed challenge'], ['signature', 'Story mission']];
const WIDGETS: [string, string][] = [['fare-slider', 'Fare slider (Tashkent metro)'], ['tower-trig', 'Tower trigonometry (3D)'], ['cylinder-volume', 'Cylinder volume (3D)'], ['bridge-parabola', 'Bridge parabola (3D)'], ['break-even', 'Break-even graph'], ['subway-data', 'Subway data story']];
const STEP_KINDS: [StepDef['kind'], string][] = [['dialogue', 'Mentor dialogue'], ['question', 'Question'], ['interactive', 'Interactive model'], ['mentor-mistake', 'Catch the mentor’s mistake'], ['vocab', 'Vocabulary'], ['review', 'Review mistakes'], ['unlock', 'Landmark unlock']];

export function MissionList({ me, route }: { me: Me; route: Route }) {
  const { data, error } = useLoad<{ items: MRow[]; cities: CityInfo[] }>('/admin/missions');
  const short = route.params.get('short') === '1';
  const city = route.params.get('city') ?? '';
  useEffect(() => { rememberList('missions'); }, [route.params.toString()]); // eslint-disable-line react-hooks/exhaustive-deps
  const items = (data?.items ?? []).filter((m) => (!short || m.short) && (!city || m.city === city));
  return (
    <Page title="Missions" sub="Missions by city, in journey order. Drafts and changes go live when you publish." actions={me.perms.includes('content.edit') && <button className="btn primary" onClick={() => go('/missions/new')}>Create mission</button>}>
      <div className="filters">
        <Select label="City" value={city} onChange={(v) => go('/missions', { city: v, short: short ? 1 : undefined })} empty="All cities" options={Object.entries(CITY_LABEL)} />
        <label className="chk"><input type="checkbox" checked={short} onChange={(e) => go('/missions', { city, short: e.target.checked ? 1 : undefined })} /> Only missions short of questions</label>
      </div>
      <ErrorLine error={error} />
      {!data ? <Loading /> : data.cities.filter((c) => !city || c.id === city).map((c) => {
        const list = items.filter((m) => m.city === c.id);
        if (!list.length && short) return null;
        return (
          <Panel key={c.id} title={<>{c.name} <small>Journey {c.band ? `${c.band.min === 0 ? 'Start' : c.band.min}–${c.band.max}` : ''}</small></>}>
            {list.length === 0 ? <Empty>No missions.</Empty> : (
              <table className="grid">
                <thead><tr><th>Mission</th><th>Status</th><th>Kind</th><th>Landmark</th><th>Content</th><th>Needs first</th></tr></thead>
                <tbody>{list.map((m) => (
                  <tr key={m.id}>
                    <td><a href={`#/missions/${m.id}`}>{m.title}</a> <span className="mono fine">{m.id}</span></td>
                    <td><Status s={m.status} /></td>
                    <td>{KINDS.find(([k]) => k === m.kind)?.[1] ?? m.kind}</td>
                    <td>{c.landmarks.find((l) => l.id === m.landmark)?.name ?? m.landmark}</td>
                    <td>{m.steps !== null ? `${m.steps} scripted steps` : m.pool ? <>{m.eligible} eligible / needs {m.pool.count ?? 5} {m.short && <Badge kind="warn">short</Badge>}</> : 'Built automatically'}</td>
                    <td>{m.prerequisites.map((p) => data.items.find((x) => x.id === p)?.title ?? p).join(', ') || '—'}</td>
                  </tr>
                ))}</tbody>
              </table>
            )}
          </Panel>
        );
      })}
    </Page>
  );
}

interface MDetail { row: { rev: number; status: string; live_version: number | null; draft_version: number }; draft: MissionDef; live: MissionDef | null; problems: { message: string }[]; eligible: number | null; questions: { id: string; status: string; stem: string }[] }

const newMission = (city = 'tashkent'): MissionDef => ({ id: '', city: city as MissionDef['city'], kind: 'skill-quest', title: '', blurb: '', section: 'math', skills: [], difficulty: 'medium', minutes: 10, landmark: 'metro', pool: { count: 5 } });

export function MissionEditor({ me, id }: { me: Me; id: string }) {
  const isNew = id === 'new';
  const { data, error, reload } = useLoad<MDetail>(isNew ? null : `/admin/missions/${id}`, [id]);
  const list = useLoad<{ items: MRow[]; cities: CityInfo[] }>('/admin/missions');
  const [m, setM] = useState<MissionDef | null>(isNew ? newMission() : null);
  const [rev, setRev] = useState(0);
  const [busy, setBusy] = useState(false);
  const [preview, setPreview] = useState(false);
  const [conflict, setConflict] = useState<string | null>(null);
  useEffect(() => { if (data) { setM(structuredClone(data.draft)); setRev(data.row.rev); setConflict(null); } }, [data]);
  const dirty = useMemo(() => !!m && (!data || JSON.stringify(m) !== JSON.stringify(data.draft)), [m, data]);
  if (!isNew && !data) return <Page title="Mission">{error ? <ErrorLine error={error} /> : <Loading />}</Page>;
  if (!m || !list.data) return <Loading />;
  const cities = list.data.cities;
  const city = cities.find((c) => c.id === m.city)!;
  const mode: 'steps' | 'pool' = m.steps ? 'steps' : 'pool';
  const set = (p: Partial<MissionDef>) => setM({ ...m, ...p });
  const canEdit = me.perms.includes('content.edit');

  const save = async () => {
    setBusy(true); setConflict(null);
    try {
      if (isNew) { const r = await api<{ id: string }>('/admin/missions', { body: { mission: m } }); notify('Mission created as a draft.'); go(`/missions/${r.id}`); }
      else { const r = await api<{ version: number; unchanged: boolean }>(`/admin/missions/${id}`, { method: 'PUT', body: { mission: m, rev } }); notify(r.unchanged ? 'No changes to save.' : `Saved draft version ${r.version}.`); reload(); list.reload(); }
    } catch (e) { if (e instanceof ApiError && e.status === 409) setConflict(e.message); else notify((e as Error).message, 'err'); }
    finally { setBusy(false); }
  };
  const publish = async () => {
    setBusy(true);
    try {
      // Publish the mission together with any draft questions it uses, so it never goes live half-ready.
      const qids = (data?.questions ?? []).filter((q) => q.status === 'draft' || q.status === 'changed').map((q) => q.id);
      const r = await api<{ release: number }>('/admin/releases/publish', { body: { missions: [id], questions: qids, note: `Publish mission ${m.title}` } });
      notify(`Published in release #${r.release}.`); reload(); list.reload();
    } catch (e) { const plan = (e as ApiError).data?.plan as { problems: { id: string; message: string }[] } | undefined; notify(plan?.problems?.length ? plan.problems.map((p) => `${p.id}: ${p.message}`).join(' · ') : (e as Error).message, 'err'); }
    finally { setBusy(false); }
  };

  const others = list.data.items.filter((x) => x.id !== id);
  return (
    <Page title={isNew ? 'New mission' : m.title || id}
      sub={data && <><Status s={data.row.status} /> · draft v{data.row.draft_version}{data.row.live_version ? ` · live v${data.row.live_version}` : ' · not live yet'}</>}
      actions={<>
        <button className="btn ghost" onClick={() => backToList('missions', '#/missions')}>← Back to missions</button>
        {!isNew && <button className="btn" onClick={() => setPreview(true)} disabled={dirty} title={dirty ? 'Save first' : undefined}>Preview as a student</button>}
        {!isNew && me.perms.includes('content.publish') && <button className="btn primary" disabled={busy || dirty || data?.row.status === 'published'} onClick={publish}>Publish</button>}
      </>}>
      {conflict && <div className="banner err">{conflict} <button className="btn sm" onClick={() => reload()}>Reload</button></div>}
      {data && data.problems.length > 0 && <div className="banner warn"><strong>Before this can go live:</strong><ul>{data.problems.map((p, i) => <li key={i}>{p.message}</li>)}</ul></div>}
      <Panel title="Mission">
        <div className="form-grid">
          <Text label="Title" value={m.title} onChange={(v) => set({ title: v })} required />
          <Select label="City" value={m.city} onChange={(v) => set({ city: v as MissionDef['city'], landmark: cities.find((c) => c.id === v)!.landmarks[0].id })} options={cities.map((c) => [c.id, `${c.name} (Journey ${c.band?.min === 0 ? 'Start' : c.band?.min}–${c.band?.max})`])} />
          <Select label="Landmark" value={m.landmark} onChange={(v) => set({ landmark: v })} options={city.landmarks.map((l) => [l.id, l.name])} />
          <Select label="Kind" value={m.kind} onChange={(v) => set({ kind: v as MissionDef['kind'] })} options={KINDS} />
          <Select label="Section" value={m.section} onChange={(v) => set({ section: v as MissionDef['section'] })} options={[['math', 'Math'], ['rw', 'English'], ['mixed', 'Mixed'], ['vocab', 'Vocabulary']]} />
          <Select label="Difficulty" value={m.difficulty} onChange={(v) => set({ difficulty: v as MissionDef['difficulty'] })} options={[['easy', 'Easy'], ['medium', 'Medium'], ['hard', 'Hard']]} />
          <Text label="Minutes (estimate)" value={String(m.minutes)} onChange={(v) => set({ minutes: Math.max(1, Number(v) || 1) })} type="number" />
          <Text label="Reward XP on completion" value={String(m.rewardXp ?? 0)} onChange={(v) => set({ rewardXp: Math.max(0, Number(v) || 0) || undefined })} type="number" />
          <Text label="Learning objective" value={m.objective ?? ''} onChange={(v) => set({ objective: v })} className="span2" />
          <Text label="Card text (what students see)" value={m.blurb} onChange={(v) => set({ blurb: v })} area rows={2} className="span2" />
          <Text label="Skills (comma-separated, shown on the card)" value={m.skills.join(', ')} onChange={(v) => set({ skills: v.split(',').map((x) => x.trim()).filter(Boolean) })} className="span2" />
          <label className="field span2"><span>Needs these missions completed first</span>
            <select multiple size={5} value={m.prerequisites ?? []} onChange={(e) => set({ prerequisites: [...e.target.selectedOptions].map((o) => o.value) })}>
              {others.map((o) => <option key={o.id} value={o.id}>{CITY_LABEL[o.city]} · {o.title}</option>)}
            </select>
            <small className="hint">Hold Ctrl (⌘ on Mac) to pick several. Circular chains are blocked at publish.</small>
          </label>
          <Text label="Unlocks (id, optional)" value={m.unlocks ?? ''} onChange={(v) => set({ unlocks: v || undefined })} />
        </div>
      </Panel>
      <Panel title="Content" actions={<div className="seg" role="group" aria-label="Content mode">
        <button className={mode === 'pool' ? 'on' : ''} onClick={() => set({ steps: undefined, pool: m.pool ?? { count: 5 } })}>Question pool (rules)</button>
        <button className={mode === 'steps' ? 'on' : ''} onClick={() => set({ steps: m.steps ?? [], pool: undefined })}>Scripted steps</button>
      </div>}>
        {mode === 'pool' ? <PoolEditor m={m} set={set} eligible={data?.eligible ?? null} /> : <StepsEditor steps={m.steps ?? []} onChange={(steps) => set({ steps })} />}
      </Panel>
      {canEdit && <div className="save-bar"><button className="btn primary" disabled={busy || !dirty || !m.title} onClick={save}>{busy ? 'Saving…' : isNew ? 'Create draft' : 'Save draft'}</button>{dirty && !isNew && <span className="fine">Unsaved changes</span>}</div>}
      {preview && data && <MissionPreviewDialog id={id} onClose={() => setPreview(false)} />}
    </Page>
  );
}

function PoolEditor({ m, set, eligible }: { m: MissionDef; set: (p: Partial<MissionDef>) => void; eligible: number | null }) {
  const pool = m.pool ?? {};
  const setPool = (p: Partial<NonNullable<MissionDef['pool']>>) => set({ pool: { ...pool, ...p } });
  const sec = m.section === 'math' || m.section === 'rw' ? m.section : undefined;
  const doms = sec ? DOMAINS[sec] : [...DOMAINS.math, ...DOMAINS.rw];
  const need = pool.count ?? 5;
  return (
    <div>
      <div className="form-grid">
        <label className="field"><span>Domains</span><select multiple size={4} value={pool.domains ?? []} onChange={(e) => setPool({ domains: [...e.target.selectedOptions].map((o) => o.value) as never[] })}>{doms.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>
        <label className="field"><span>Difficulties</span><select multiple size={3} value={pool.difficulties ?? []} onChange={(e) => setPool({ difficulties: [...e.target.selectedOptions].map((o) => o.value) as never[] })}>{[['easy', 'Easy'], ['medium', 'Medium'], ['hard', 'Hard']].map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>
        <Text label="Skills (comma-separated, exact)" value={(pool.skills ?? []).join(', ')} onChange={(v) => setPool({ skills: v.split(',').map((x) => x.trim()).filter(Boolean) })} />
        <Text label="Questions per run" value={String(need)} onChange={(v) => setPool({ count: Math.max(1, Math.min(30, Number(v) || 1)) })} type="number" />
        <Text label="…or hand-pick question IDs (comma-separated)" value={(pool.questionIds ?? []).join(', ')} onChange={(v) => setPool({ questionIds: v.split(',').map((x) => x.trim()).filter(Boolean) })} className="span2" hint="Hand-picked IDs replace the filters above." />
      </div>
      <p className={eligible !== null && eligible < need ? 'warn-line' : 'fine'}>{eligible === null ? 'Save to count eligible published questions.' : `${eligible} published practice question${eligible === 1 ? '' : 's'} match (saved version). ${eligible < need ? `Short by ${need - eligible}: publish more questions or widen the rules.` : 'Enough for a run.'}`}</p>
    </div>
  );
}

function StepsEditor({ steps, onChange }: { steps: StepDef[]; onChange: (s: StepDef[]) => void }) {
  const [adding, setAdding] = useState<StepDef['kind']>('question');
  const upd = (i: number, s: StepDef) => onChange(steps.map((x, j) => (j === i ? s : x)));
  const move = (i: number, d: number) => { const a = [...steps]; const [x] = a.splice(i, 1); a.splice(i + d, 0, x); onChange(a); };
  const add = () => {
    const id = `${adding}-${Math.random().toString(36).slice(2, 7)}`;
    const s: StepDef = adding === 'dialogue' ? { kind: 'dialogue', id, lines: [{ who: 'sage', text: '' }] }
      : adding === 'question' ? { kind: 'question', id, qid: '' }
      : adding === 'interactive' ? { kind: 'interactive', id, widget: 'tower-trig' }
      : adding === 'mentor-mistake' ? { kind: 'mentor-mistake', id, script: Object.keys(MISTAKE_SCRIPTS)[0] }
      : adding === 'vocab' ? { kind: 'vocab', id, items: [] }
      : adding === 'review' ? { kind: 'review', id: 'review' }
      : { kind: 'unlock', id, unlock: '', title: '', body: '' };
    onChange([...steps, s]);
  };
  return (
    <div>
      {steps.length === 0 && <Empty>No steps yet. Add mentor dialogue, questions, interactive models and an unlock.</Empty>}
      <ol className="steps-edit">{steps.map((s, i) => (
        <li key={s.id}>
          <div className="step-head"><strong>{i + 1}. {STEP_KINDS.find(([k]) => k === s.kind)?.[1]}</strong>
            <span className="row"><button className="btn xs" disabled={i === 0} onClick={() => move(i, -1)} aria-label="Move up">↑</button><button className="btn xs" disabled={i === steps.length - 1} onClick={() => move(i, 1)} aria-label="Move down">↓</button><button className="btn xs danger" onClick={() => onChange(steps.filter((_, j) => j !== i))} aria-label="Remove step">Remove</button></span></div>
          {s.kind === 'dialogue' && <DialogueEdit lines={s.lines} onChange={(lines) => upd(i, { ...s, lines })} />}
          {s.kind === 'question' && <QuestionPick qid={s.qid} onChange={(qid) => upd(i, { ...s, qid })} />}
          {s.kind === 'interactive' && <div className="form-grid"><Select label="Model" value={s.widget} onChange={(v) => upd(i, { ...s, widget: v as never })} options={WIDGETS} /><Text label="Prompt" value={s.prompt ?? ''} onChange={(v) => upd(i, { ...s, prompt: v || undefined })} /></div>}
          {s.kind === 'mentor-mistake' && <Select label="Script" value={s.script} onChange={(v) => upd(i, { ...s, script: v })} options={Object.entries(MISTAKE_SCRIPTS).map(([k, v]) => [k, v.title ?? k])} />}
          {s.kind === 'vocab' && <Text label="Word IDs (comma-separated)" value={s.items.join(', ')} onChange={(v) => upd(i, { ...s, items: v.split(',').map((x) => x.trim()).filter(Boolean) })} />}
          {s.kind === 'review' && <p className="fine">Students review their mistakes before finishing (needed for an active study day).</p>}
          {s.kind === 'unlock' && <div className="form-grid"><Text label="Unlock id" value={s.unlock} onChange={(v) => upd(i, { ...s, unlock: v })} /><Text label="Title" value={s.title} onChange={(v) => upd(i, { ...s, title: v })} /><Text label="Text" value={s.body} onChange={(v) => upd(i, { ...s, body: v })} area rows={2} className="span2" /></div>}
        </li>
      ))}</ol>
      <div className="row"><Select value={adding} onChange={(v) => setAdding(v as StepDef['kind'])} options={STEP_KINDS} label="" /><button className="btn" onClick={add}>Add step</button></div>
    </div>
  );
}

function DialogueEdit({ lines, onChange }: { lines: DialogueLine[]; onChange: (l: DialogueLine[]) => void }) {
  return (
    <div className="dialogue-edit">
      {lines.map((l, i) => (
        <div key={i} className="row">
          <Select value={l.who} onChange={(v) => onChange(lines.map((x, j) => (j === i ? { ...x, who: v as DialogueLine['who'] } : x)))} options={[['sage', 'Ustoz Saidakbar'], ['spark', 'Bilol'], ['challenger', 'Muxlisa']]} label="" />
          <input value={l.text} onChange={(e) => onChange(lines.map((x, j) => (j === i ? { ...x, text: e.target.value } : x)))} placeholder="What they say" aria-label={`Line ${i + 1}`} />
          <button className="btn xs" onClick={() => onChange(lines.filter((_, j) => j !== i))} aria-label="Remove line">×</button>
        </div>
      ))}
      <button className="btn xs" onClick={() => onChange([...lines, { who: 'spark', text: '' }])}>Add line</button>
    </div>
  );
}

function QuestionPick({ qid, onChange }: { qid: string; onChange: (id: string) => void }) {
  const [q, setQ] = useState('');
  const [hits, setHits] = useState<{ id: string; stem: string; status: string; pool: string }[]>([]);
  useEffect(() => {
    if (q.trim().length < 2) { setHits([]); return; }
    const t = setTimeout(async () => { try { setHits(((await api(`/admin/questions?q=${encodeURIComponent(q.trim())}&size=10`)) as { items: typeof hits }).items); } catch { setHits([]); } }, 250);
    return () => clearTimeout(t);
  }, [q]);
  return (
    <div className="qpick">
      <div className="row"><span className="mono">{qid || 'No question chosen'}</span>{qid && <a href={`#/questions/${encodeURIComponent(qid)}`} target="_blank" rel="noreferrer">open</a>}</div>
      <input placeholder="Search questions by ID or text" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search for a question" />
      {hits.length > 0 && <ul className="hits">{hits.map((h) => <li key={h.id}><button className="link" disabled={h.pool === 'trial'} onClick={() => { onChange(h.id); setQ(''); setHits([]); }}><span className="mono">{h.id}</span> <Status s={h.status} /> {h.pool === 'trial' ? '(reserved for trials)' : ''} <span className="clip">{h.stem}</span></button></li>)}</ul>}
    </div>
  );
}

function MissionPreviewDialog({ id, onClose }: { id: string; onClose: () => void }) {
  const { data, error } = useLoad<{ questions: Question[]; mission: MissionDef; missions: MissionDef[] }>(`/admin/preview?mission=${id}`, [id]);
  const [device, setDevice] = useState<'laptop' | 'phone'>('laptop');
  const [lang, setLang] = useState<'uz' | 'ru'>('uz');
  const [scene, setScene] = useState(false);
  const [nonce, setNonce] = useState(0);
  return (
    <Dialog title="Preview as a student (test player)" onClose={onClose} wide>
      <ErrorLine error={error} />
      {!data ? <Loading /> : (
        <>
          <PreviewControls device={device} setDevice={setDevice} lang={lang} setLang={setLang} scene={scene} setScene={setScene} onRestart={() => setNonce((x) => x + 1)} />
          <MissionPreview mission={data.mission} questions={data.questions} missions={data.missions} lang={lang} device={device} scene={scene} nonce={nonce} />
          <p className="fine">Uses the saved draft and draft questions. Nothing here reaches students' progress or the analytics.</p>
        </>
      )}
    </Dialog>
  );
}
