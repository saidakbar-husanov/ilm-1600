import { useEffect, useMemo, useState } from 'react';
import { applyVocab } from '../../content/live';
import type { VocabItem } from '../../content/vocab';
import type { Lang, MissionDef } from '../../engine/types';
import { MissionPreview, PreviewControls } from '../Preview';
import { api, ApiError, Badge, CITY_LABEL, Dialog, download, Empty, ErrorLine, go, Loading, notify, Page, Panel, rememberList, backToList, Select, setParam, Status, Text, useLoad, type Me, type Route } from '../lib';

interface VRow { id: string; term: string; sense: string; kind: string; city: string; topic: string; uz: string; ru: string; review: Record<string, string>; missing: string[]; status: string }
type Problem = { level: string; message: string };

const NO_QUESTIONS: never[] = [];
const REVIEW_LABEL: Record<string, string> = { approved: 'approved', pending: 'not reviewed', 'needs-fix': 'needs a fix' };
const blank = (): VocabItem & { topic?: string } => ({ id: '', term: '', sense: '', kind: 'academic', city: 'tashkent', uz: '', ru: '', example: '', wrongUz: ['', '', ''], wrongRu: ['', '', ''], wrongEn: ['', '', ''], topic: '' });

export function VocabList({ me, route }: { me: Me; route: Route }) {
  const qs = route.params.toString();
  const { data, error, reload } = useLoad<{ items: VRow[] }>(`/admin/vocab?${qs}`, [qs]);
  const [importing, setImporting] = useState(false);
  useEffect(() => { rememberList('vocab'); }, [qs]);
  const p = route.params;
  const edit = me.perms.includes('content.edit');
  const exportAll = async () => { const r = await api<unknown>('/admin/vocab/export'); download('ilm1600-vocabulary.json', r); };
  return (
    <Page title="Vocabulary" sub="One entry per word sense, each with English, Uzbek (Latin) and Russian (Cyrillic). Vocabulary rewards are separate from the distinct-question requirement."
      actions={<>{edit && <button className="btn primary" onClick={() => go('/vocab/new')}>Add word sense</button>}{edit && <button className="btn" onClick={() => setImporting(true)}>Bulk import</button>}<button className="btn" onClick={exportAll}>Export JSON</button></>}>
      <div className="filters">
        <label className="field"><span>Search</span><input type="search" defaultValue={p.get('q') ?? ''} placeholder="term, meaning or translation" onKeyDown={(e) => { if (e.key === 'Enter') setParam(route, 'q', (e.target as HTMLInputElement).value.trim() || null); }} /></label>
        <Select label="Kind" value={p.get('kind') ?? ''} onChange={(v) => setParam(route, 'kind', v || null)} empty="All" options={[['academic', 'Academic English'], ['math', 'Math terms']]} />
        <Select label="City" value={p.get('city') ?? ''} onChange={(v) => setParam(route, 'city', v || null)} empty="All cities" options={Object.entries(CITY_LABEL)} />
        <Select label="Translations" value={p.get('review') ?? ''} onChange={(v) => setParam(route, 'review', v || null)} empty="Any" options={[['missing', 'Missing a translation'], ['pending', 'Not yet reviewed'], ['approved', 'Both approved']]} />
      </div>
      <ErrorLine error={error} />
      {!data ? <Loading /> : data.items.length === 0 ? <Empty>No word senses match.</Empty> : (
        <Panel>
          <table className="grid">
            <thead><tr><th>Term · sense</th><th>Uzbek</th><th>Russian</th><th>City</th><th>Status</th></tr></thead>
            <tbody>{data.items.map((v) => (
              <tr key={v.id}>
                <td><a href={`#/vocab/${encodeURIComponent(v.id)}`}>{v.term}</a><br /><small>{v.sense}</small></td>
                <td lang="uz">{v.uz || <Badge kind="err">missing</Badge>} {v.review.uz !== 'approved' && v.uz && <Badge kind="warn">{REVIEW_LABEL[v.review.uz] ?? 'not reviewed'}</Badge>}</td>
                <td lang="ru">{v.ru || <Badge kind="err">missing</Badge>} {v.review.ru !== 'approved' && v.ru && <Badge kind="warn">{REVIEW_LABEL[v.review.ru] ?? 'not reviewed'}</Badge>}</td>
                <td>{CITY_LABEL[v.city]}</td><td><Status s={v.status} /></td>
              </tr>
            ))}</tbody>
          </table>
          <p className="fine">{data.items.length} word senses.</p>
        </Panel>
      )}
      {importing && <VocabImport onClose={() => setImporting(false)} onDone={() => { setImporting(false); reload(); }} />}
    </Page>
  );
}

function VocabImport({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
  const [text, setText] = useState('');
  const [result, setResult] = useState<{ created: number; updated: number; unchanged: number; invalid: { row: number; id: string; problems: string[] }[] } | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const run = async () => { setErr(null); try { const r = await api<NonNullable<typeof result>>('/admin/vocab/import', { body: { text } }); setResult(r); notify(`Vocabulary: ${r.created} new, ${r.updated} updated, ${r.unchanged} unchanged, ${r.invalid.length} rejected.`); } catch (e) { setErr((e as Error).message); } };
  return (
    <Dialog title="Bulk import vocabulary" onClose={result ? onDone : onClose} wide>
      <p className="fine">Paste or upload <code>{'{ "format": "ilm1600-vocab@1", "items": [ … ] }'}</code> — the same shape “Export JSON” produces. Existing ids are updated (as drafts); nothing goes live until you publish. Changed translations go back to “not reviewed”.</p>
      <input type="file" accept=".json,application/json" aria-label="Vocabulary file" onChange={async (e) => { const f = e.target.files?.[0]; if (f) setText(await f.text()); e.target.value = ''; }} />
      <Text label="JSON" area rows={10} value={text} onChange={setText} />
      <ErrorLine error={err} />
      {result && (
        <div className={`plan ${result.invalid.length ? 'bad' : 'ok'}`}>
          <p><strong>{result.created}</strong> new · <strong>{result.updated}</strong> updated · {result.unchanged} unchanged · {result.invalid.length} rejected</p>
          {result.invalid.length > 0 && <ul className="problems">{result.invalid.map((r) => <li key={r.row} className="error">Row {r.row} {r.id && <span className="mono">({r.id})</span>}: {r.problems.join(' ')}</li>)}</ul>}
        </div>
      )}
      <div className="row end"><button className="btn ghost" onClick={result ? onDone : onClose}>{result ? 'Done' : 'Cancel'}</button>{!result && <button className="btn primary" disabled={!text.trim()} onClick={run}>Import as drafts</button>}</div>
    </Dialog>
  );
}

interface Detail { row: { id: string; rev: number; status: string; review: Record<string, string>; archived: number; topic: string }; draft: VocabItem; live: VocabItem | null; problems: Problem[]; usedBy: { id: string; title: string }[] }

export function VocabEditor({ me, id }: { me: Me; id: string }) {
  const isNew = id === 'new';
  const { data, error, reload } = useLoad<Detail>(isNew ? null : `/admin/vocab/${encodeURIComponent(id)}`, [id]);
  const [v, setV] = useState<(VocabItem & { topic?: string }) | null>(isNew ? blank() : null);
  const [conflict, setConflict] = useState<string | null>(null);
  const [preview, setPreview] = useState(false);
  useEffect(() => { if (data) setV({ ...structuredClone(data.draft), topic: data.row.topic }); }, [data]);
  const edit = me.perms.includes('content.edit');
  if (!v) return <Page title="Word sense">{error ? <ErrorLine error={error} /> : <Loading />}</Page>;
  const set = (p: Partial<VocabItem & { topic?: string }>) => setV({ ...v, ...p });
  const list = (key: 'wrongUz' | 'wrongRu' | 'wrongEn', i: number, val: string) => set({ [key]: (v[key].length < 3 ? [...v[key], '', '', ''].slice(0, 3) : v[key]).map((x, j) => (j === i ? val : x)) } as Partial<VocabItem>);
  const clean = (): VocabItem => ({ ...v, wrongUz: v.wrongUz.filter((x) => x.trim()), wrongRu: v.wrongRu.filter((x) => x.trim()), wrongEn: v.wrongEn.filter((x) => x.trim()), contrast: v.contrast || undefined });
  const save = async () => {
    setConflict(null);
    try {
      if (isNew) { await api('/admin/vocab', { body: { item: clean() } }); notify('Word sense saved as a draft.'); go(`/vocab/${encodeURIComponent(v.id)}`); return; }
      const r = await api<{ unchanged: boolean }>(`/admin/vocab/${encodeURIComponent(id)}`, { method: 'PUT', body: { item: clean(), rev: data!.row.rev } });
      notify(r.unchanged ? 'No changes to save.' : 'Saved as a draft. Publish it in Releases.'); reload();
    } catch (e) { if ((e as ApiError).status === 409) setConflict((e as Error).message); else notify((e as Error).message, 'err'); }
  };
  const review = async (lang: 'uz' | 'ru', status: string) => { await api(`/admin/vocab/${encodeURIComponent(id)}/review`, { body: { lang, status } }); notify(`${lang === 'uz' ? 'Uzbek' : 'Russian'} translation marked ${REVIEW_LABEL[status]}.`); reload(); };
  const archive = async (what: 'archive' | 'restore') => { await api(`/admin/vocab/${encodeURIComponent(id)}/${what}`, { body: {} }); notify(what === 'archive' ? 'Archived. It leaves the game when you publish.' : 'Restored as a draft.'); reload(); };
  const field = (label: string, key: keyof VocabItem, opts: { area?: boolean; lang?: string; hint?: string } = {}) => <Text label={label} value={String(v[key] ?? '')} onChange={(x) => set({ [key]: x } as Partial<VocabItem>)} area={opts.area} rows={2} hint={opts.hint} />;
  return (
    <Page title={isNew ? 'New word sense' : v.term} sub={!isNew && data ? <><Status s={data.row.status} /> <span className="mono">{id}</span> {data.usedBy.length > 0 && <>· used by {data.usedBy.map((m, i) => <span key={m.id}>{i ? ', ' : ''}<a href={`#/missions/${m.id}`}>{m.title}</a></span>)}</>}</> : 'Each sense of a word is its own entry.'}
      actions={<>
        <button className="btn ghost" onClick={() => backToList('vocab', '#/vocab')}>Back to list</button>
        {!isNew && <button className="btn" onClick={() => setPreview(true)}>Preview as a student</button>}
        {!isNew && edit && data && (data.row.archived ? <button className="btn" onClick={() => archive('restore')}>Restore</button> : <button className="btn" onClick={() => archive('archive')}>Archive</button>)}
        {edit && <button className="btn primary" onClick={save}>Save draft</button>}
      </>}>
      {conflict && <p className="err" role="alert">{conflict} <button className="btn xs" onClick={() => { setConflict(null); reload(); }}>Reload</button></p>}
      {data && data.problems.length > 0 && <ul className="problems">{data.problems.map((p, i) => <li key={i} className={p.level}>{p.message}</li>)}</ul>}
      <fieldset className="plain" disabled={!edit}>
        <Panel title="English">
          <div className="form-grid">
            {isNew && <Text label="ID" required value={v.id} onChange={(x) => set({ id: x.trim() })} placeholder="e.g. qualify-claim" hint="Stable: progress and credit are tied to it." />}
            {field('Term', 'term')}
            {field('This sense means…', 'sense')}
            <Select label="Kind" value={v.kind} onChange={(x) => set({ kind: x as VocabItem['kind'] })} options={[['academic', 'Academic English'], ['math', 'Math term']]} />
            <Select label="City" value={v.city} onChange={(x) => set({ city: x as VocabItem['city'] })} options={Object.entries(CITY_LABEL)} />
            <Text label="Topic" value={v.topic ?? ''} onChange={(x) => set({ topic: x })} placeholder="e.g. argument, statistics" />
            <Text label="Other sense of the same word (ID)" value={v.contrast ?? ''} onChange={(x) => set({ contrast: x })} hint="Asked in a separate context so students learn both." />
          </div>
          {field('Example sentence', 'example', { area: true })}
          <div className="form-grid">{[0, 1, 2].map((i) => <Text key={i} label={`Wrong English option ${i + 1}`} value={v.wrongEn[i] ?? ''} onChange={(x) => list('wrongEn', i, x)} />)}</div>
        </Panel>
        <div className="cols">
          {(['uz', 'ru'] as const).map((l) => (
            <Panel key={l} title={<>{l === 'uz' ? 'Uzbek (Latin)' : 'Russian (Cyrillic)'} {data && <Badge kind={data.row.review[l] === 'approved' ? 'published' : 'warn'}>{REVIEW_LABEL[data.row.review[l]] ?? 'not reviewed'}</Badge>}</>}
              actions={!isNew && edit && data && <><button type="button" className="btn xs" onClick={() => review(l, 'approved')}>Approve</button><button type="button" className="btn xs ghost" onClick={() => review(l, 'needs-fix')}>Needs a fix</button></>}>
              <Text label="Translation" value={v[l]} onChange={(x) => set({ [l]: x } as Partial<VocabItem>)} />
              {[0, 1, 2].map((i) => <Text key={i} label={`Wrong option ${i + 1}`} value={(l === 'uz' ? v.wrongUz : v.wrongRu)[i] ?? ''} onChange={(x) => list(l === 'uz' ? 'wrongUz' : 'wrongRu', i, x)} />)}
              {data?.live && data.live[l] !== v[l] && <p className="fine">Live now: <span lang={l}>{data.live[l]}</span></p>}
            </Panel>
          ))}
        </div>
      </fieldset>
      <p className="fine">Fixing a translation never gives students a second reward for a word they already know: vocabulary progress stays on this ID.</p>
      {preview && data && <VocabPreviewDialog item={clean()} onClose={() => setPreview(false)} />}
    </Page>
  );
}

function VocabPreviewDialog({ item, onClose }: { item: VocabItem; onClose: () => void }) {
  const [device, setDevice] = useState<'laptop' | 'phone'>('laptop');
  const [lang, setLang] = useState<Lang>('uz');
  const [nonce, setNonce] = useState(0);
  // The preview adds this draft to the in-browser word list only; nothing is sent or saved.
  const mission = useMemo<MissionDef>(() => {
    applyVocab([item], false);
    return { id: '__preview-vocab', city: item.city, kind: 'vocab-hunt', title: 'Word preview', blurb: '', section: 'vocab', skills: [], difficulty: 'easy', minutes: 1, landmark: 'metro', steps: [{ kind: 'vocab', id: 'v', items: [item.id] }] } as unknown as MissionDef;
  }, [item]);
  return (
    <Dialog title={`Preview: ${item.term}`} onClose={onClose} wide>
      <PreviewControls device={device} setDevice={setDevice} lang={lang} setLang={setLang} onRestart={() => setNonce((x) => x + 1)} />
      <MissionPreview mission={mission} questions={NO_QUESTIONS} lang={lang} device={device} nonce={nonce} />
      <p className="fine">Student view on a test player. Nothing here counts or is saved.</p>
    </Dialog>
  );
}
