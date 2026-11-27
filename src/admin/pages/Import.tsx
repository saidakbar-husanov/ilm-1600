import { useEffect, useMemo, useState } from 'react';
import { BulkDialog } from './Questions';
import {
  api, Badge, DOMAIN_LABEL, DOMAINS, download, Empty, ErrorLine, fmtDate, go, Loading, n, notify, Page, Panel, rememberList,
  SECTION_LABEL, Select, Status, Text, useLoad, type Me, type Route,
} from '../lib';

interface Row {
  row: number; id: string; outcome: 'new' | 'unchanged' | 'conflict' | 'invalid';
  problems: { field: string; message: string }[]; warnings: string[]; duplicateOf?: string; changedFields?: string[];
  preview: { section: string; domain: string; skill: string; difficulty: string; type: string; pool: string; stem: string } | null;
}
interface Validation { filename: string; counts: { total: number; new: number; unchanged: number; conflict: number; invalid: number; duplicates: number }; rows: Row[] }
type Meta = { section?: string; domain?: string; skill?: string; difficulty?: string; pool?: string };

const OUTCOME_HELP: Record<string, string> = {
  new: 'Not in the bank yet; imported as a draft.',
  unchanged: 'Identical to the question already in the bank; nothing changes.',
  conflict: 'The id exists with different content. Skipped unless you choose to update it.',
  invalid: 'Can’t be imported until the problems are fixed.',
};

export function ImportPage({ me }: { me: Me }) {
  const [filename, setFilename] = useState('');
  const [text, setText] = useState('');
  const [paste, setPaste] = useState(false);
  const [result, setResult] = useState<Validation | null>(null);
  const [defaults, setDefaults] = useState<Meta>({});
  const [overrides, setOverrides] = useState<Record<string, Meta>>({});
  const [sel, setSel] = useState<Set<number>>(new Set());
  const [update, setUpdate] = useState<Set<string>>(new Set());
  const [meta, setMeta] = useState<Meta>({});
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [filter, setFilter] = useState('');
  const [done, setDone] = useState<{ batch: number; counts: Record<string, number>; rejected: { row: number; id: string; problems?: { field: string; message: string }[] }[] } | null>(null);

  const validate = async (ov = overrides, df = defaults) => {
    if (!text.trim()) { setErr('Choose a file or paste JSON first.'); return; }
    setBusy(true); setErr(null); setDone(null);
    try {
      const r = await api<Validation>('/admin/import/validate', { body: { filename: filename || 'pasted.json', text, defaults: df, overrides: ov } });
      setResult(r);
    } catch (e) { setErr((e as Error).message); setResult(null); } finally { setBusy(false); }
  };
  const apply = async () => {
    if (!result) return;
    setBusy(true); setErr(null);
    try {
      const r = await api<{ batch: number; outcomes: { outcome: string }[]; rejected: Done['rejected'] }>('/admin/import/apply', { body: { filename: filename || 'pasted.json', text, defaults, overrides, updateIds: [...update] } });
      const counts: Record<string, number> = {};
      for (const o of r.outcomes) counts[o.outcome] = (counts[o.outcome] ?? 0) + 1;
      setDone({ batch: r.batch, counts, rejected: r.rejected });
      notify(`Batch #${r.batch} saved.`);
    } catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
  };
  type Done = NonNullable<typeof done>;
  const applyMeta = (rows: number[] | 'all') => {
    const clean = Object.fromEntries(Object.entries(meta).filter(([, v]) => v)) as Meta;
    if (!Object.keys(clean).length) { notify('Choose at least one value to apply.', 'err'); return; }
    if (rows === 'all') { const df = { ...defaults, ...clean }; setDefaults(df); validate(overrides, df); return; }
    const ov = { ...overrides };
    for (const r of rows) ov[String(r)] = { ...(ov[String(r)] ?? {}), ...clean };
    setOverrides(ov); validate(ov, defaults);
  };
  const rejectedFile = () => {
    let parsed: unknown = null;
    try { parsed = JSON.parse(text); } catch { parsed = null; }
    const list = (Array.isArray(parsed) ? parsed : (parsed as { questions?: unknown[] })?.questions) ?? [];
    const rows = (done?.rejected ?? result?.rows.filter((r) => r.outcome === 'invalid') ?? []).map((r) => ({ row: r.row, id: r.id, errors: r.problems ?? [], original: list[r.row - 1] ?? null }));
    download(`${(filename || 'import').replace(/\.json$/i, '')}-rejected.json`, { file: filename, rejectedAt: new Date().toISOString(), count: rows.length, rows });
  };
  const rows = (result?.rows ?? []).filter((r) => !filter || r.outcome === filter || (filter === 'duplicates' && r.duplicateOf));
  const willCreate = result?.rows.filter((r) => r.outcome === 'new').length ?? 0;
  const willUpdate = result?.rows.filter((r) => r.outcome === 'conflict' && update.has(r.id)).length ?? 0;

  return (
    <Page title="Import questions" sub="Check a JSON file without writing anything, adjust shared metadata, then import valid rows as drafts. Every import becomes a batch you can manage later."
      actions={<><button className="btn" onClick={async () => download('question-import-template.json', await api('/admin/import/template'))}>Download example file</button><a className="btn ghost" href="#/batches">Import batches →</a></>}>
      <Panel title="1 · Choose the file">
        <div className="row">
          <label className="btn file-btn">Choose JSON file…<input type="file" accept=".json,application/json" onChange={async (e) => { const input = e.target; const f = input.files?.[0]; if (!f) return; input.value = ''; if (f.size > 25_000_000) { setErr('This file is larger than 25 MB. Split it into smaller files.'); return; } const body = await f.text(); setFilename(f.name); setText(body); setPaste(false); setResult(null); setDone(null); setOverrides({}); setDefaults({}); setUpdate(new Set()); }} /></label>
          <button className="btn ghost" onClick={() => { setPaste(!paste); if (!paste) setFilename('pasted.json'); }}>{paste ? 'Hide paste box' : 'Paste JSON instead'}</button>
          {filename && <span className="mono">{filename} · {n(Math.round(text.length / 1024))} KB</span>}
        </div>
        {paste && <textarea className="paste" rows={8} value={text} onChange={(e) => { setText(e.target.value); setResult(null); }} placeholder='{ "format": "ilm1600-question-import@1", "questions": [ … ] }' aria-label="Paste JSON" />}
        <p className="fine">Accepts Ilm 1600 files (<code>ilm1600-question-import@1</code>) and the F&F SAT question-bank export. Up to 5,000 questions and 25 MB per file.</p>
        <button className="btn primary" disabled={busy || !text} onClick={() => validate()}>{busy && !result ? 'Checking…' : '2 · Check file (nothing is saved)'}</button>
        <ErrorLine error={err} />
      </Panel>

      {result && !done && (
        <>
          <Panel title="3 · Review the rows">
            <div className="chips" role="group" aria-label="Show rows">
              <button className={!filter ? 'on' : ''} onClick={() => setFilter('')}>All {result.counts.total}</button>
              {(['new', 'unchanged', 'conflict', 'invalid'] as const).map((k) => <button key={k} className={filter === k ? 'on' : ''} onClick={() => setFilter(k)} title={OUTCOME_HELP[k]}><Status s={k} /> {result.counts[k]}</button>)}
              <button className={filter === 'duplicates' ? 'on' : ''} onClick={() => setFilter('duplicates')}>Possible duplicates {result.counts.duplicates}</button>
            </div>
            <div className="meta-bar">
              <strong>Shared metadata</strong>
              <Select value={meta.domain ?? ''} onChange={(v) => setMeta({ ...meta, domain: v })} empty="Domain…" options={[...DOMAINS.math.map(([v, l]) => [v, `Math · ${l}`] as [string, string]), ...DOMAINS.rw.map(([v, l]) => [v, `English · ${l}`] as [string, string])]} label="" />
              <Select value={meta.difficulty ?? ''} onChange={(v) => setMeta({ ...meta, difficulty: v })} empty="Difficulty…" options={[['easy', 'Easy'], ['medium', 'Medium'], ['hard', 'Hard']]} label="" />
              <input placeholder="Skill…" value={meta.skill ?? ''} onChange={(e) => setMeta({ ...meta, skill: e.target.value })} aria-label="Skill" />
              <Select value={meta.pool ?? ''} onChange={(v) => setMeta({ ...meta, pool: v })} empty="Pool…" options={[['practice', 'Practice'], ['trial', 'Final trial']]} label="" />
              <button className="btn sm" disabled={!sel.size} onClick={() => applyMeta([...sel])}>Apply to {sel.size} selected</button>
              <button className="btn sm" onClick={() => applyMeta('all')}>Apply to all rows</button>
              {(Object.keys(defaults).length > 0 || Object.keys(overrides).length > 0) && <button className="btn sm ghost" onClick={() => { setDefaults({}); setOverrides({}); validate({}, {}); }}>Undo metadata</button>}
            </div>
            {busy && <Loading />}
            <div className="table-wrap tall">
              <table className="grid import">
                <thead><tr><th className="cb"><input type="checkbox" aria-label="Select all rows shown" onChange={(e) => setSel(e.target.checked ? new Set(rows.map((r) => r.row)) : new Set())} /></th><th>Row</th><th>Question ID</th><th>Result</th><th>Section · domain</th><th>Skill</th><th>Diff.</th><th>Pool</th><th>Details</th><th>Update?</th></tr></thead>
                <tbody>{rows.map((r) => (
                  <tr key={`${r.row}-${r.id}`} className={`o-${r.outcome} ${sel.has(r.row) ? 'on' : ''}`}>
                    <td className="cb"><input type="checkbox" aria-label={`Select row ${r.row}`} checked={sel.has(r.row)} onChange={() => setSel((s) => { const x = new Set(s); if (x.has(r.row)) x.delete(r.row); else x.add(r.row); return x; })} /></td>
                    <td>{r.row}</td>
                    <td className="mono">{r.id}</td>
                    <td><Status s={r.outcome} /></td>
                    <td>{r.preview ? `${SECTION_LABEL[r.preview.section]} · ${DOMAIN_LABEL[r.preview.domain] ?? r.preview.domain}` : '—'}{overrides[String(r.row)] && <Badge kind="info">edited</Badge>}</td>
                    <td>{r.preview?.skill ?? '—'}</td>
                    <td>{r.preview?.difficulty ?? '—'}</td>
                    <td>{r.preview?.pool ?? '—'}</td>
                    <td className="details">
                      {r.problems.map((p, i) => <div key={i} className="prob"><b>{p.field}</b>: {p.message}</div>)}
                      {r.outcome === 'conflict' && <div>Differs in: {r.changedFields?.join(', ') || 'content'}</div>}
                      {r.duplicateOf && <div className="warn-line">Looks like a duplicate of <a href={`#/questions/${encodeURIComponent(r.duplicateOf)}`}>{r.duplicateOf}</a> — check by hand.</div>}
                      {r.warnings.length > 0 && <details><summary>{r.warnings.length} warning{r.warnings.length === 1 ? '' : 's'}</summary>{r.warnings.map((w, i) => <div key={i}>{w}</div>)}</details>}
                      {r.preview && !r.problems.length && <div className="fine clip">{r.preview.stem}</div>}
                    </td>
                    <td>{r.outcome === 'conflict' && <label className="chk"><input type="checkbox" checked={update.has(r.id)} onChange={() => setUpdate((s) => { const x = new Set(s); if (x.has(r.id)) x.delete(r.id); else x.add(r.id); return x; })} /> Update</label>}</td>
                  </tr>
                ))}</tbody>
              </table>
            </div>
          </Panel>
          <Panel title="4 · Import">
            <ul className="impact">
              <li><b>{willCreate}</b> new question{willCreate === 1 ? '' : 's'} will be created as drafts</li>
              <li><b>{willUpdate}</b> existing question{willUpdate === 1 ? '' : 's'} will get a new draft version (you ticked Update)</li>
              <li><b>{result.counts.conflict - willUpdate}</b> conflict{result.counts.conflict - willUpdate === 1 ? '' : 's'} skipped · <b>{result.counts.unchanged}</b> unchanged · <b>{result.counts.invalid}</b> rejected</li>
              <li>Nothing goes live until you publish. Students' credit is never affected by an import.</li>
            </ul>
            <div className="row">
              <button className="btn primary" disabled={busy || !me.perms.includes('content.import') || willCreate + willUpdate + result.counts.unchanged === 0} onClick={apply}>{busy ? 'Importing…' : `Import ${willCreate + willUpdate} as drafts`}</button>
              {result.counts.invalid > 0 && <button className="btn" onClick={rejectedFile}>Download rejected rows ({result.counts.invalid})</button>}
            </div>
          </Panel>
        </>
      )}
      {done && (
        <Panel title={`Batch #${done.batch} saved`}>
          <ul className="impact">{Object.entries(done.counts).map(([k, v]) => <li key={k}><b>{v}</b> <Status s={k} /></li>)}</ul>
          <div className="row">
            <button className="btn primary" onClick={() => go(`/batches/${done.batch}`)}>Open the batch</button>
            <button className="btn" onClick={() => go('/questions', { batch: done.batch, status: 'all' })}>See its questions</button>
            {done.rejected.length > 0 && <button className="btn" onClick={rejectedFile}>Download rejected rows ({done.rejected.length})</button>}
            <button className="btn ghost" onClick={() => { setResult(null); setDone(null); setText(''); setFilename(''); }}>Import another file</button>
          </div>
        </Panel>
      )}
    </Page>
  );
}

// ------------------------------------------------------------------ batches
interface BatchRow { id: number; filename: string; uploader: string; at: number; counts: Record<string, number> }

export function BatchList({ route }: { route: Route }) {
  const q = route.params.get('q') ?? '';
  const { data, error } = useLoad<{ items: BatchRow[] }>(`/admin/batches?q=${encodeURIComponent(q)}`, [q]);
  useEffect(() => { rememberList('batches'); }, [q]);
  return (
    <Page title="Import batches" sub="Every upload, with its questions and outcomes. Search by file name, uploader or a question ID." actions={<a className="btn primary" href="#/import">Import questions</a>}>
      <form className="filters" onSubmit={(e) => { e.preventDefault(); go('/batches', { q: (e.currentTarget.elements.namedItem('q') as HTMLInputElement).value }); }}>
        <input className="search" name="q" type="search" defaultValue={q} placeholder="File name, uploader or question ID" aria-label="Search batches" />
        <button className="btn sm">Search</button>
      </form>
      <ErrorLine error={error} />
      {!data ? <Loading /> : data.items.length === 0 ? <Empty>No imports yet.</Empty> : (
        <table className="grid">
          <thead><tr><th>#</th><th>File</th><th>Uploaded by</th><th>Date</th><th>Outcome</th></tr></thead>
          <tbody>{data.items.map((b) => (
            <tr key={b.id}><td><a href={`#/batches/${b.id}`}>#{b.id}</a></td><td><a href={`#/batches/${b.id}`}>{b.filename}</a></td><td>{b.uploader}</td><td className="nowrap">{fmtDate(b.at)}</td>
              <td>{Object.entries(b.counts).filter(([k]) => k !== 'rows').map(([k, v]) => <span key={k} className="cnt"><Status s={k} /> {v}</span>)}</td></tr>
          ))}</tbody>
        </table>
      )}
    </Page>
  );
}

interface BatchDetail {
  batch: BatchRow & { file_hash: string };
  items: { id: string; outcome: string; importedVersion: number; currentVersion?: number; status: string; editedSince: boolean; skill?: string; difficulty?: string; domain?: string; usedBy: { id: string; title: string; where: string }[] }[];
  rejected: { row: number; id: string; problems?: { field: string; message: string }[] }[];
  missions: { id: string; title: string; where: string }[];
}

export function BatchDetailPage({ me, id }: { me: Me; id: string }) {
  const { data, error, reload } = useLoad<BatchDetail>(`/admin/batches/${id}`, [id]);
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [bulk, setBulk] = useState<string | null>(null);
  const items = useMemo(() => data?.items ?? [], [data]);
  if (!data) return <Page title={`Batch #${id}`}>{error ? <ErrorLine error={error} /> : <Loading />}</Page>;
  const b = data.batch;
  const edited = items.filter((i) => i.editedSince).length;
  return (
    <Page title={`Batch #${b.id} · ${b.filename}`} sub={<>Uploaded by {b.uploader} · {fmtDate(b.at)} · {Object.entries(b.counts).filter(([k]) => k !== 'rows').map(([k, v]) => `${v} ${k}`).join(' · ')}</>}
      actions={<><button className="btn ghost" onClick={() => { location.hash = '#/batches'; }}>← All batches</button><button className="btn" onClick={() => go('/questions', { batch: b.id, status: 'all' })}>Open in question bank</button></>}>
      <div className="tiles">
        <div className="tile"><b>{n(items.length)}</b><span>questions from this file</span></div>
        <div className="tile"><b>{n(items.filter((i) => i.status === 'published').length)}</b><span>live in the game</span></div>
        <div className="tile"><b>{n(edited)}</b><span>edited since import</span></div>
        <div className="tile"><b>{n(data.missions.length)}</b><span>missions use them</span></div>
      </div>
      {data.missions.length > 0 && <Panel title="Affected missions"><ul className="plain">{data.missions.map((m) => <li key={m.id + m.where}><a href={`#/missions/${m.id}`}>{m.title}</a> <Badge kind={m.where === 'live' ? 'published' : 'draft'}>{m.where}</Badge></li>)}</ul></Panel>}
      <Panel title="Questions" actions={me.perms.includes('content.edit') && (
        <div className="row">
          <span>{sel.size} selected</span>
          <button className="btn sm" disabled={!sel.size} onClick={() => setBulk('set')}>Correct tags & metadata…</button>
          <button className="btn sm" disabled={!sel.size} onClick={() => setBulk('archive')}>Withdraw from future sessions…</button>
        </div>)}>
        <table className="grid">
          <thead><tr><th className="cb"><input type="checkbox" aria-label="Select all" onChange={(e) => setSel(e.target.checked ? new Set(items.map((i) => i.id)) : new Set())} /></th><th>ID</th><th>Import outcome</th><th>Status now</th><th>Domain · skill · difficulty</th><th>Edited since import</th><th>Used by</th></tr></thead>
          <tbody>{items.map((i) => (
            <tr key={i.id} className={sel.has(i.id) ? 'on' : ''}>
              <td className="cb"><input type="checkbox" aria-label={`Select ${i.id}`} checked={sel.has(i.id)} onChange={() => setSel((s) => { const x = new Set(s); if (x.has(i.id)) x.delete(i.id); else x.add(i.id); return x; })} /></td>
              <td><a className="mono" href={`#/questions/${encodeURIComponent(i.id)}`}>{i.id}</a></td>
              <td><Status s={i.outcome} /></td><td><Status s={i.status} /></td>
              <td>{DOMAIN_LABEL[i.domain ?? ''] ?? i.domain} · {i.skill} · {i.difficulty}</td>
              <td>{i.editedSince ? <Badge kind="warn">v{i.importedVersion} → v{i.currentVersion}</Badge> : 'No'}</td>
              <td>{i.usedBy.map((m) => m.title).join(', ') || '—'}</td>
            </tr>
          ))}</tbody>
        </table>
      </Panel>
      {data.rejected.length > 0 && (
        <Panel title={`Rejected rows (${data.rejected.length})`} actions={<button className="btn sm" onClick={() => download(`batch-${b.id}-rejected.json`, { batch: b.id, file: b.filename, rows: data.rejected })}>Download</button>}>
          <ul className="plain">{data.rejected.map((r) => <li key={`${r.row}${r.id}`}>Row {r.row} · <span className="mono">{r.id}</span>: {r.problems?.map((p) => `${p.field}: ${p.message}`).join('; ')}</li>)}</ul>
        </Panel>
      )}
      {bulk && <BulkDialog action={bulk} ids={[...sel]} onClose={() => setBulk(null)} onDone={() => { setSel(new Set()); reload(); }} />}
    </Page>
  );
}

export { Text };
