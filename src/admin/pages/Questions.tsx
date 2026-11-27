import { useEffect, useMemo, useState } from 'react';
import type { ChoiceId, Figure, Question } from '../../engine/types';
import { QuestionPreview } from '../Preview';
import { KeyCorrection } from './More';
import {
  api, ApiError, backToList, Badge, CITY_LABEL, Dialog, download, DOMAIN_LABEL, DOMAINS, Empty, ErrorLine, fmtDate, go, Loading, n, notify,
  Page, Pager, Panel, ReasonDialog, rememberList, SECTION_LABEL, Select, setParam, Status, Text, useLoad, type Me, type Route,
} from '../lib';

interface QRow { id: string; status: string; section: string; domain: string; skill: string; difficulty: string; type: string; pool: string; langs: string; batch_id: number | null; updated_at: number; updated_by: string | null; stem: string; tags: string[]; draft_version: number; live_version: number | null }

const DIFFS: [string, string][] = [['easy', 'Easy'], ['medium', 'Medium'], ['hard', 'Hard']];
const STATUSES: [string, string][] = [['', 'Active (not archived)'], ['pending', 'Awaiting publish'], ['draft', 'Draft (never published)'], ['published', 'Published'], ['changed', 'Published, with changes'], ['archived', 'Archived'], ['all', 'Everything']];

export function QuestionList({ me, route }: { me: Me; route: Route }) {
  const p = route.params;
  const query = p.toString();
  const { data, error, loading, reload } = useLoad<{ total: number; page: number; size: number; items: QRow[] }>(`/admin/questions?${query}`, [query]);
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [bulk, setBulk] = useState<string | null>(null);
  const [search, setSearch] = useState(p.get('q') ?? '');
  useEffect(() => { rememberList('questions'); }, [query]);
  useEffect(() => setSearch(p.get('q') ?? ''), [p.get('q')]); // eslint-disable-line react-hooks/exhaustive-deps
  const section = p.get('section') ?? '';
  const domains = section ? DOMAINS[section] : [...DOMAINS.math, ...DOMAINS.rw];
  const items = data?.items ?? [];
  const allOn = items.length > 0 && items.every((r) => sel.has(r.id));
  const toggle = (id: string) => setSel((s) => { const x = new Set(s); if (x.has(id)) x.delete(id); else x.add(id); return x; });
  const canEdit = me.perms.includes('content.edit');

  return (
    <Page title="Questions" sub={data ? `${n(data.total)} matching question${data.total === 1 ? '' : 's'}` : undefined}
      actions={<>
        {canEdit && <button className="btn primary" onClick={() => go('/questions/new')}>New question</button>}
        <button className="btn" onClick={async () => download(`ilm1600-questions-${new Date().toISOString().slice(0, 10)}.json`, await api('/admin/questions/export'))}>Export all (JSON)</button>
      </>}>
      <form className="filters" onSubmit={(e) => { e.preventDefault(); setParam(route, 'q', search.trim() || null); }}>
        <input className="search" type="search" placeholder="Search by ID or question text" value={search} onChange={(e) => setSearch(e.target.value)} aria-label="Search questions" />
        <Select label="Section" value={section} onChange={(v) => { const q = new URLSearchParams(p); if (v) q.set('section', v); else q.delete('section'); q.delete('domain'); q.delete('page'); go(route.path, q); }} empty="Any section" options={[['math', 'Math'], ['rw', 'English']]} />
        <Select label="Domain" value={p.get('domain') ?? ''} onChange={(v) => setParam(route, 'domain', v)} empty="Any domain" options={domains} />
        <Select label="Difficulty" value={p.get('difficulty') ?? ''} onChange={(v) => setParam(route, 'difficulty', v)} empty="Any" options={DIFFS} />
        <Select label="Type" value={p.get('type') ?? ''} onChange={(v) => setParam(route, 'type', v)} empty="Any" options={[['mc', 'Multiple choice'], ['spr', 'Student-produced']]} />
        <Select label="Pool" value={p.get('pool') ?? ''} onChange={(v) => setParam(route, 'pool', v)} empty="Practice + trial" options={[['practice', 'Practice'], ['trial', 'Final trial (reserved)']]} />
        <Select label="Languages" value={p.get('lang') ?? ''} onChange={(v) => setParam(route, 'lang', v)} empty="Any" options={[['missing', 'Missing UZ or RU'], ['uz', 'Has Uzbek'], ['ru', 'Has Russian']]} />
        <Select label="Status" value={p.get('status') ?? ''} onChange={(v) => setParam(route, 'status', v)} options={STATUSES} />
        <label className="field"><span>Skill</span><input defaultValue={p.get('skill') ?? ''} onBlur={(e: { target: HTMLInputElement }) => setParam(route, 'skill', e.target.value.trim() || null)} placeholder="Exact skill" /></label>
        <label className="field narrow"><span>Batch</span><input defaultValue={p.get('batch') ?? ''} onBlur={(e: { target: HTMLInputElement }) => setParam(route, 'batch', e.target.value.trim() || null)} placeholder="#" /></label>
        <button className="btn sm" type="submit">Search</button>
        {query && <button className="btn sm ghost" type="button" onClick={() => go('/questions')}>Clear filters</button>}
      </form>
      {sel.size > 0 && (
        <div className="selbar" role="region" aria-label="Selected questions">
          <strong>{sel.size} selected</strong>
          {canEdit && <><button className="btn sm" onClick={() => setBulk('set')}>Change tags & metadata…</button><button className="btn sm" onClick={() => setBulk('archive')}>Withdraw / archive…</button><button className="btn sm" onClick={() => setBulk('restore')}>Restore…</button></>}
          <button className="btn sm" onClick={async () => download(`ilm1600-selected-${sel.size}.json`, await api(`/admin/questions/export?ids=${[...sel].join(',')}`))}>Export selected</button>
          {me.perms.includes('content.publish') && <button className="btn sm primary" onClick={() => go('/releases', { questions: [...sel].join(',') })}>Publish selected…</button>}
          <button className="btn sm ghost" onClick={() => setSel(new Set())}>Clear selection</button>
        </div>
      )}
      <ErrorLine error={error} />
      {!data && loading ? <Loading /> : items.length === 0 ? <Empty>No questions match these filters.</Empty> : (
        <div className="table-wrap">
          <table className="grid">
            <thead><tr>
              <th className="cb"><input type="checkbox" aria-label="Select all on this page" checked={allOn} onChange={() => setSel((s) => { const x = new Set(s); for (const r of items) { if (allOn) x.delete(r.id); else x.add(r.id); } return x; })} /></th>
              <th>ID</th><th>Status</th><th>Section · domain</th><th>Skill</th><th>Diff.</th><th>Type</th><th>Pool</th><th>Lang.</th><th>Question</th><th>Updated</th>
            </tr></thead>
            <tbody>{items.map((r) => (
              <tr key={r.id} className={sel.has(r.id) ? 'on' : ''}>
                <td className="cb"><input type="checkbox" aria-label={`Select ${r.id}`} checked={sel.has(r.id)} onChange={() => toggle(r.id)} /></td>
                <td><a href={`#/questions/${encodeURIComponent(r.id)}`} className="mono">{r.id}</a>{r.tags.map((t) => <span key={t} className="tag">{t}</span>)}</td>
                <td><Status s={r.status} /></td>
                <td>{SECTION_LABEL[r.section]} · {DOMAIN_LABEL[r.domain] ?? r.domain}</td>
                <td>{r.skill}</td>
                <td>{r.difficulty}</td>
                <td>{r.type === 'mc' ? 'MC' : 'SPR'}</td>
                <td>{r.pool === 'trial' ? <Badge kind="trial">Trial</Badge> : 'Practice'}</td>
                <td className="mono">{r.langs.replace(/,/g, ' ')}</td>
                <td className="clip">{r.stem}</td>
                <td className="nowrap">{fmtDate(r.updated_at)}</td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      )}
      {data && <Pager page={data.page} size={data.size} total={data.total} onPage={(pg) => setParam(route, 'page', String(pg))} />}
      {bulk && <BulkDialog action={bulk} ids={[...sel]} onClose={() => setBulk(null)} onDone={() => { setSel(new Set()); reload(); }} />}
    </Page>
  );
}

interface Impact { id: string; status?: string; live?: boolean; editedSince?: boolean; usedBy?: { id: string; title: string; where: string; how: string }[]; missing?: boolean }

/** Bulk changes always show their impact first: live items, later edits, missions using them. */
export function BulkDialog({ action, ids, onClose, onDone }: { action: string; ids: string[]; onClose: () => void; onDone: () => void }) {
  const [impact, setImpact] = useState<Impact[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [set, setSet] = useState<{ difficulty: string; domain: string; skill: string; pool: string }>({ difficulty: '', domain: '', skill: '', pool: '' });
  const [tagAdd, setTagAdd] = useState('');
  const [tagRemove, setTagRemove] = useState('');
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const title = action === 'archive' ? `Withdraw ${ids.length} question${ids.length === 1 ? '' : 's'}` : action === 'restore' ? `Restore ${ids.length} question${ids.length === 1 ? '' : 's'}` : `Change ${ids.length} question${ids.length === 1 ? '' : 's'}`;
  const preview = async () => { setErr(null); try { setImpact(((await api('/admin/questions/bulk', { body: { ids, action: action === 'set' ? 'set' : action, preview: true } })) as { impact: Impact[] }).impact); } catch (e) { setErr((e as Error).message); } };
  useEffect(() => { preview(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const apply = async () => {
    setBusy(true); setErr(null);
    try {
      const metaSet = Object.fromEntries(Object.entries(set).filter(([, v]) => v));
      if (action === 'set' && Object.keys(metaSet).length) await api('/admin/questions/bulk', { body: { ids, action: 'set', set: metaSet, reason } });
      if (action === 'set' && (tagAdd.trim() || tagRemove.trim())) await api('/admin/questions/bulk', { body: { ids, action: 'tag', add: tagAdd.split(',').map((x) => x.trim()).filter(Boolean), remove: tagRemove.split(',').map((x) => x.trim()).filter(Boolean), reason } });
      if (action !== 'set') await api('/admin/questions/bulk', { body: { ids, action, reason } });
      notify(action === 'archive' ? 'Withdrawn. Live questions leave the game when you next publish.' : 'Saved as new draft versions. Publish to make them live.');
      onDone(); onClose();
    } catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
  };
  const live = impact?.filter((i) => i.live).length ?? 0;
  const edited = impact?.filter((i) => i.editedSince).length ?? 0;
  const used = impact?.filter((i) => i.usedBy?.length).length ?? 0;
  return (
    <Dialog title={title} onClose={onClose} wide>
      {action === 'set' && (
        <div className="form-grid">
          <Select label="Difficulty" value={set.difficulty} onChange={(v) => setSet({ ...set, difficulty: v })} empty="Keep as is" options={DIFFS} />
          <Select label="Domain" value={set.domain} onChange={(v) => setSet({ ...set, domain: v })} empty="Keep as is" options={[...DOMAINS.math, ...DOMAINS.rw]} />
          <Text label="Skill" value={set.skill} onChange={(v) => setSet({ ...set, skill: v })} placeholder="Keep as is" />
          <Select label="Pool" value={set.pool} onChange={(v) => setSet({ ...set, pool: v })} empty="Keep as is" options={[['practice', 'Practice'], ['trial', 'Final trial (reserved)']]} />
          <Text label="Add tags (comma-separated)" value={tagAdd} onChange={setTagAdd} />
          <Text label="Remove tags" value={tagRemove} onChange={setTagRemove} />
        </div>
      )}
      <h3>Impact</h3>
      {!impact ? <Loading /> : (
        <>
          <ul className="impact">
            <li><b>{live}</b> currently live in the game{action === 'archive' && live ? ' — they stay live until the next publish' : ''}</li>
            <li className={edited ? 'warn' : ''}><b>{edited}</b> edited by staff after they were imported</li>
            <li className={used ? 'warn' : ''}><b>{used}</b> used by missions</li>
            <li>Completed attempts and earned credit are never changed.</li>
          </ul>
          <div className="table-wrap short"><table className="grid"><thead><tr><th>ID</th><th>Status</th><th>Edited since import</th><th>Used by</th></tr></thead>
            <tbody>{impact.map((i) => <tr key={i.id}><td className="mono">{i.id}</td><td>{i.status ? <Status s={i.status} /> : 'missing'}</td><td>{i.editedSince ? <Badge kind="warn">Yes</Badge> : 'No'}</td><td>{i.usedBy?.map((m) => `${m.title} (${m.where}${m.how === 'pool' ? ', pool' : ''})`).join('; ') || '—'}</td></tr>)}</tbody></table></div>
        </>
      )}
      <Text label="Reason (kept in the audit log)" value={reason} onChange={setReason} />
      <ErrorLine error={err} />
      <div className="row"><button className="btn primary" disabled={busy || !impact} onClick={apply}>{busy ? 'Applying…' : 'Apply'}</button><button className="btn" onClick={onClose}>Cancel</button></div>
    </Dialog>
  );
}

// ------------------------------------------------------------------ editor
interface Detail {
  row: QRow & { rev: number; status: string };
  draft: Question; live: Question | null;
  versions: { version: number; kind: string; reason: string | null; at: number; by: string | null }[];
  usedBy: { id: string; title: string; where: string; how: string }[];
  batch: { id: number; filename: string; at: number; uploader: string } | null;
  problems: { level: string; message: string }[];
  attempts: { firstAttempts: number; retries: number; correctFirst: number; distribution: Record<string, number> };
}

const blank = (): Question => ({
  id: '', section: 'math', domain: 'algebra', skill: '', difficulty: 'medium', type: 'mc', stem: '', passage: '',
  choices: (['A', 'B', 'C', 'D'] as ChoiceId[]).map((id) => ({ id, text: '' })), answer: { kind: 'choice', correct: 'A' },
  explanation: { en: '', uz: '', ru: '', whyWrong: {} }, pool: 'practice', source: { origin: 'ilm1600-admin' },
});

export function QuestionEditor({ me, id }: { me: Me; id: string }) {
  const isNew = id === 'new';
  const { data, error, reload } = useLoad<Detail>(isNew ? null : `/admin/questions/${encodeURIComponent(id)}`, [id]);
  const [q, setQ] = useState<Question | null>(isNew ? blank() : null);
  const [rev, setRev] = useState(0);
  const [busy, setBusy] = useState(false);
  const [problems, setProblems] = useState<{ level: string; message: string }[]>([]);
  const [conflict, setConflict] = useState<string | null>(null);
  const [reason, setReason] = useState('');
  const [view, setView] = useState<{ v: number; q: Question } | null>(null);
  const [dlg, setDlg] = useState<string | null>(null);
  useEffect(() => { if (data) { setQ(structuredClone(data.draft)); setRev(data.row.rev); setProblems(data.problems); setConflict(null); } }, [data]);
  const dirty = useMemo(() => !!q && !!data && JSON.stringify(q) !== JSON.stringify(data.draft), [q, data]);
  const keyChanged = !!q && !!data?.live && JSON.stringify(q.answer) !== JSON.stringify(data.live.answer);
  const canEdit = me.perms.includes('content.edit');
  if (!isNew && !data) return <Page title={id}>{error ? <ErrorLine error={error} /> : <Loading />}</Page>;
  if (!q) return <Loading />;
  const set = (patch: Partial<Question>) => setQ({ ...q, ...patch });
  const setEx = (patch: Partial<Question['explanation']>) => setQ({ ...q, explanation: { ...q.explanation, ...patch } });

  const save = async () => {
    setBusy(true); setConflict(null);
    try {
      if (isNew) {
        const r = await api<{ id: string; problems: { level: string; message: string }[] }>('/admin/questions', { body: { question: q, reason } });
        notify(`Created ${r.id} as a draft.`);
        go(`/questions/${encodeURIComponent(r.id)}`);
      } else {
        const r = await api<{ version: number; rev: number; unchanged: boolean; problems: { level: string; message: string }[] }>(`/admin/questions/${encodeURIComponent(id)}`, { method: 'PUT', body: { question: q, rev, reason } });
        setProblems(r.problems);
        notify(r.unchanged ? 'No changes to save.' : `Saved draft version ${r.version}. Publish to make it live.`);
        setReason('');
        reload();
      }
    } catch (e) {
      if (e instanceof ApiError && e.status === 409) setConflict(e.message); else notify((e as Error).message, 'err');
    } finally { setBusy(false); }
  };
  const publish = async () => {
    setBusy(true);
    try { const r = await api<{ release: number }>('/admin/releases/publish', { body: { questions: [id], note: `Publish ${id}` } }); notify(`Published in release #${r.release}.`); reload(); }
    catch (e) { const plan = (e as ApiError).data?.plan as { problems: { message: string; id: string }[] } | undefined; notify(plan?.problems?.length ? plan.problems.map((p) => `${p.id}: ${p.message}`).join(' · ') : (e as Error).message, 'err'); }
    finally { setBusy(false); }
  };

  const mc = q.type === 'mc';
  const correct = q.answer.kind === 'choice' ? q.answer.correct : 'A';
  const accepted = q.answer.kind === 'numeric' ? q.answer.accepted.join(', ') : '';
  const dist = data?.attempts.distribution ?? {};
  const distTotal = Object.values(dist).reduce((a, b) => a + b, 0);

  return (
    <Page title={isNew ? 'New question' : id}
      sub={data && <><Status s={data.row.status} /> · draft v{data.row.draft_version}{data.row.live_version ? ` · live v${data.row.live_version}` : ' · not live'}{data.batch && <> · from import <a href={`#/batches/${data.batch.id}`}>#{data.batch.id} {data.batch.filename}</a></>}</>}
      actions={<>
        <button className="btn ghost" onClick={() => backToList('questions', '#/questions')}>← Back to list</button>
        {!isNew && canEdit && <button className="btn" onClick={async () => { const r = await api<{ id: string }>(`/admin/questions/${encodeURIComponent(id)}/duplicate`, { body: {} }); notify(`Duplicated as draft ${r.id}.`); go(`/questions/${encodeURIComponent(r.id)}`); }}>Duplicate as draft</button>}
        {!isNew && canEdit && (data?.row.status === 'archived' || data?.row.status === 'withdrawing'
          ? <button className="btn" onClick={() => setDlg('restore')}>Restore</button>
          : <button className="btn" onClick={() => setDlg('archive')}>{data?.row.live_version ? 'Withdraw…' : 'Archive'}</button>)}
        {!isNew && data?.live && me.perms.includes('content.publish') && <button className="btn" onClick={() => setDlg('key')}>Answer-key correction…</button>}
        {!isNew && me.perms.includes('content.publish') && <button className="btn primary" disabled={busy || dirty || data?.row.status === 'published'} title={dirty ? 'Save first' : undefined} onClick={publish}>Publish</button>}
      </>}>
      {conflict && <div className="banner err">{conflict} <button className="btn sm" onClick={() => reload()}>Reload their version</button></div>}
      <div className="editor">
        <div className="editor-form">
          <Panel title="Basics">
            <div className="form-grid">
              <Text label="Question ID (never changes)" value={q.id} onChange={(v) => isNew && set({ id: v.trim() })} required hint={isNew ? 'Letters, digits and . _ : - · student credit is tied to this id' : undefined} />
              <Select label="Section" value={q.section} onChange={(v) => set({ section: v as Question['section'], domain: DOMAINS[v][0][0] as Question['domain'] })} options={[['math', 'Math'], ['rw', 'English (Reading & Writing)']]} />
              <Select label="Domain" value={q.domain} onChange={(v) => set({ domain: v as Question['domain'] })} options={DOMAINS[q.section]} />
              <Text label="Skill" value={q.skill} onChange={(v) => set({ skill: v })} required />
              <Select label="Difficulty" value={q.difficulty} onChange={(v) => set({ difficulty: v as Question['difficulty'] })} options={DIFFS} />
              <Select label="Type" value={q.type} onChange={(v) => set(v === 'mc' ? { type: 'mc', choices: q.choices ?? blank().choices, answer: { kind: 'choice', correct: 'A' } } : { type: 'spr', choices: undefined, answer: { kind: 'numeric', accepted: [] } })} options={[['mc', 'Multiple choice'], ['spr', 'Student-produced response']]} />
              <Select label="Pool" value={q.pool} onChange={(v) => set({ pool: v as Question['pool'] })} options={[['practice', 'Practice'], ['trial', 'Final trial (reserved, never in practice)']]} />
              <Select label="City theme" value={q.city ?? ''} onChange={(v) => set({ city: (v || undefined) as Question['city'] })} empty="Any city" options={Object.entries(CITY_LABEL)} />
            </div>
          </Panel>
          <Panel title="Content">
            <Text label="Passage" value={q.passage ?? ''} onChange={(v) => set({ passage: v })} area rows={5} hint={<>Use <code>______</code> for a blank and <code>[[text]]</code> to underline. Math: x², √(x + 1), ≤, π.</>} />
            <Text label="Question" value={q.stem} onChange={(v) => set({ stem: v })} area rows={3} required />
            <FigureEditor figure={q.figure} onChange={(f) => set({ figure: f })} />
          </Panel>
          <Panel title="Answer">
            {mc ? (
              <div className="choices-edit">
                {(q.choices ?? []).map((c, i) => (
                  <div key={c.id} className="choice-row">
                    <label className="radio"><input type="radio" name="correct" checked={correct === c.id} onChange={() => set({ answer: { kind: 'choice', correct: c.id } })} /> {c.id}</label>
                    <input value={c.text} aria-label={`Choice ${c.id}`} onChange={(e) => { const ch = [...(q.choices ?? [])]; ch[i] = { ...c, text: e.target.value }; set({ choices: ch }); }} />
                    {correct !== c.id && <input className="why" placeholder={`Why ${c.id} is wrong (recommended)`} value={q.explanation.whyWrong?.[c.id] ?? ''} onChange={(e) => setEx({ whyWrong: { ...q.explanation.whyWrong, [c.id]: e.target.value } })} />}
                  </div>
                ))}
              </div>
            ) : (
              <Text label="Accepted answers (comma-separated)" value={accepted} onChange={(v) => set({ answer: { kind: 'numeric', accepted: v.split(',').map((x) => x.trim()).filter(Boolean) } })} hint="Compared as numbers: 3/2, 1.5 and 1.50 all match each other." />
            )}
            {keyChanged && <div className="banner warn">You're changing the answer key of a live question. Students' past attempts stay as they were until you run an answer-key correction (Admin or Owner), which previews who is affected.</div>}
          </Panel>
          <Panel title="Explanations">
            <div className="tri">
              <Text label="English" value={q.explanation.en} onChange={(v) => setEx({ en: v })} area rows={4} required />
              <Text label="Uzbek (Latin)" value={q.explanation.uz} onChange={(v) => setEx({ uz: v })} area rows={4} />
              <Text label="Russian (Cyrillic)" value={q.explanation.ru} onChange={(v) => setEx({ ru: v })} area rows={4} />
            </div>
            {q.explanation.ru && !/[а-яё]/i.test(q.explanation.ru) && <p className="warn-line">The Russian field has no Cyrillic letters.</p>}
            {q.explanation.uz && /[а-я]/i.test(q.explanation.uz) && <p className="warn-line">The Uzbek field contains Cyrillic; Ilm 1600 uses Uzbek in Latin script.</p>}
          </Panel>
          {q.source && <p className="fine">Source: {q.source.origin}{q.source.ref ? ` · ${q.source.ref}` : ''}{q.source.version ? ` · v${q.source.version}` : ''}</p>}
          {problems.length > 0 && <Panel title="Check before publishing"><ul className="problems">{problems.map((p, i) => <li key={i} className={p.level}>{p.message}</li>)}</ul></Panel>}
          {canEdit && (
            <div className="save-bar">
              <input placeholder="What changed? (optional, kept in the version history)" value={reason} onChange={(e) => setReason(e.target.value)} aria-label="Change note" />
              <button className="btn primary" disabled={busy || (!isNew && !dirty)} onClick={save}>{busy ? 'Saving…' : isNew ? 'Create draft' : 'Save draft'}</button>
            </div>
          )}
        </div>
        <aside className="editor-side">
          <Panel title="Student preview"><QuestionPreview question={q} /></Panel>
          {data && (
            <>
              <Panel title={`Used by ${data.usedBy.length} mission${data.usedBy.length === 1 ? '' : 's'}`}>
                {data.usedBy.length ? <ul className="plain">{data.usedBy.map((m) => <li key={`${m.id}${m.where}`}><a href={`#/missions/${m.id}`}>{m.title}</a> <Badge kind={m.where === 'live' ? 'published' : 'draft'}>{m.where}</Badge> {m.how === 'pool' && <small>via rule-based pool</small>}</li>)}</ul> : <Empty>Not used by any mission yet.</Empty>}
              </Panel>
              <Panel title="How students answer">
                {data.attempts.firstAttempts === 0 ? <Empty>No student attempts yet.</Empty> : (
                  <>
                    <p>{data.attempts.correctFirst} of {data.attempts.firstAttempts} first attempts correct ({Math.round((data.attempts.correctFirst / data.attempts.firstAttempts) * 100)}%) · {data.attempts.retries} retries</p>
                    <ul className="bars">{Object.entries(dist).sort().map(([k, v]) => <li key={k}><span>{k}{q.answer.kind === 'choice' && k === q.answer.correct ? ' ✓' : ''}</span><i style={{ width: `${(v / distTotal) * 100}%` }} /><b>{v}</b></li>)}</ul>
                  </>
                )}
              </Panel>
              <Panel title="Version history">
                <ol className="versions">{data.versions.map((v) => (
                  <li key={v.version}><button className="link" onClick={async () => setView({ v: v.version, q: ((await api(`/admin/questions/${encodeURIComponent(id)}/version?v=${v.version}`)) as { question: Question }).question })}>v{v.version}</button> {v.kind}{v.version === data.row.live_version && <Badge kind="published">live</Badge>} · {fmtDate(v.at)} · {v.by ?? 'system'}{v.reason && <div className="fine">{v.reason}</div>}</li>
                ))}</ol>
              </Panel>
            </>
          )}
        </aside>
      </div>
      {view && <Dialog title={`${id} · version ${view.v}`} onClose={() => setView(null)} wide><QuestionPreview question={view.q} /></Dialog>}
      {dlg === 'key' && data?.live && <KeyCorrection question={data.live} onClose={() => setDlg(null)} onDone={reload} />}
      {dlg && dlg !== 'key' && <ReasonDialog title={dlg === 'restore' ? `Restore ${id}` : data?.row.live_version ? `Withdraw ${id} from future sessions` : `Archive ${id}`}
        body={dlg !== 'restore' && data?.usedBy.length ? <p className="warn-line">Used by {data.usedBy.map((m) => m.title).join(', ')}. A live mission that still uses it will block the next publish.</p> : <p>{dlg === 'restore' ? 'It returns as a draft change; publish to make it live again.' : 'Past attempts and earned credit stay. It leaves the game at the next publish.'}</p>}
        confirmLabel={dlg === 'restore' ? 'Restore' : 'Withdraw'} onClose={() => setDlg(null)}
        onSubmit={async (r) => { await api('/admin/questions/bulk', { body: { ids: [id], action: dlg, reason: r } }); notify('Done.'); reload(); }} />}
    </Page>
  );
}

function FigureEditor({ figure, onChange }: { figure?: Figure; onChange: (f?: Figure) => void }) {
  const kind = figure?.kind ?? '';
  const [raw, setRaw] = useState(() => (figure && figure.kind !== 'image' && figure.kind !== 'table' ? JSON.stringify(figure, null, 1) : ''));
  const tableText = figure?.kind === 'table' ? [figure.columns.join(' | '), ...figure.rows.map((r) => r.join(' | '))].join('\n') : '';
  return (
    <div className="figure-edit">
      <Select label="Figure" value={kind} onChange={(v) => onChange(v === 'image' ? { kind: 'image', src: '', alt: '' } : v === 'table' ? { kind: 'table', caption: '', columns: ['Column 1', 'Column 2'], rows: [['', '']] } : v ? JSON.parse(raw || '{"kind":"line-graph","caption":"","xLabel":"x","yLabel":"y","series":[]}') : undefined)}
        empty="None" options={[['image', 'Picture'], ['table', 'Table'], ['right-triangle', 'Right triangle (built-in)'], ['line-graph', 'Line graph (built-in)']]} />
      {figure?.kind === 'image' && (
        <div className="form-grid">
          <Text label="Picture URL" value={figure.src.startsWith('data:') ? '(uploaded picture — saved on Save)' : figure.src} onChange={(v) => onChange({ ...figure, src: v })} />
          <label className="field"><span>…or upload</span><input type="file" accept="image/png,image/jpeg,image/gif,image/webp,image/svg+xml" onChange={(e) => { const f = e.target.files?.[0]; if (!f) return; if (f.size > 3 * 1024 * 1024) { notify('Pictures must be 3 MB or smaller.', 'err'); return; } const fr = new FileReader(); fr.onload = () => onChange({ ...figure, src: String(fr.result) }); fr.readAsDataURL(f); }} /></label>
          <Text label="Description for screen readers (alt text)" value={figure.alt} onChange={(v) => onChange({ ...figure, alt: v })} required />
        </div>
      )}
      {figure?.kind === 'table' && (
        <div className="form-grid">
          <Text label="Caption" value={figure.caption} onChange={(v) => onChange({ ...figure, caption: v })} />
          <Text label="Table (first line = headers, columns separated by |)" area rows={5} value={tableText} onChange={(v) => { const lines = v.split('\n').map((l) => l.split('|').map((c) => c.trim())); onChange({ ...figure, columns: lines[0] ?? [], rows: lines.slice(1).filter((r) => r.some(Boolean)) }); }} />
        </div>
      )}
      {(figure?.kind === 'right-triangle' || figure?.kind === 'line-graph') && (
        <Text label="Figure settings (JSON)" area rows={5} value={raw || JSON.stringify(figure, null, 1)} onChange={(v) => { setRaw(v); try { onChange(JSON.parse(v)); } catch { /* keep typing */ } }} />
      )}
    </div>
  );
}
