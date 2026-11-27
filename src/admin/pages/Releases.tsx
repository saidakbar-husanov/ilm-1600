import { useEffect, useMemo, useState } from 'react';
import { api, ApiError, Badge, CITY_LABEL, DOMAIN_LABEL, Empty, ErrorLine, fmtDate, Loading, notify, Page, Panel, ReasonDialog, Select, Status, Text, useLoad, type Me, type Route } from '../lib';

interface Pending { id: string; status: string; updated_at: number; updated_by: string | null; section?: string; domain?: string; skill?: string; city?: string; title?: string; term?: string }
interface Changes { questionsAdded?: string[]; questionsUpdated?: string[]; questionsWithdrawn?: string[]; missionsAdded?: string[]; missionsUpdated?: string[]; missionsWithdrawn?: string[]; vocabChanged?: string[]; vocabWithdrawn?: string[]; vocab?: number; restoredFrom?: number; questions?: number; missions?: number }
interface Rel { id: number; at: number; by: string; kind: string; note: string; changes: Changes; based_on: number | null }
interface Plan { changes: Required<Pick<Changes, 'questionsAdded' | 'questionsUpdated' | 'questionsWithdrawn' | 'missionsAdded' | 'missionsUpdated' | 'missionsWithdrawn' | 'vocabChanged' | 'vocabWithdrawn'>>; problems: { kind: string; id: string; level: string; message: string }[]; ok: boolean; empty: boolean }

const summary = (c: Changes) => [
  c.questionsAdded?.length && `${c.questionsAdded.length} new question${c.questionsAdded.length === 1 ? '' : 's'}`,
  c.questionsUpdated?.length && `${c.questionsUpdated.length} updated`,
  c.questionsWithdrawn?.length && `${c.questionsWithdrawn.length} withdrawn`,
  c.missionsAdded?.length && `${c.missionsAdded.length} new mission${c.missionsAdded.length === 1 ? '' : 's'}`,
  c.missionsUpdated?.length && `${c.missionsUpdated.length} mission${c.missionsUpdated.length === 1 ? '' : 's'} updated`,
  c.missionsWithdrawn?.length && `${c.missionsWithdrawn.length} mission${c.missionsWithdrawn.length === 1 ? '' : 's'} withdrawn`,
  c.vocabChanged?.length && `${c.vocabChanged.length} word sense${c.vocabChanged.length === 1 ? '' : 's'} added or updated`,
  c.vocabWithdrawn?.length && `${c.vocabWithdrawn.length} word sense${c.vocabWithdrawn.length === 1 ? '' : 's'} withdrawn`,
  c.vocab !== undefined && `${c.vocab} word senses`,
  c.restoredFrom && `restored release #${c.restoredFrom}`,
  c.questions !== undefined && `${c.questions} questions, ${c.missions} missions`,
].filter(Boolean).join(' · ') || 'No changes';

export function ReleasesPage({ me, route }: { me: Me; route: Route }) {
  const { data, error, reload } = useLoad<{ active: number; pending: { questions: Pending[]; missions: Pending[]; vocab: Pending[] }; history: Rel[] }>('/admin/releases');
  const pre = route.params.get('questions')?.split(',').filter(Boolean);
  const [selQ, setSelQ] = useState<Set<string>>(new Set());
  const [selM, setSelM] = useState<Set<string>>(new Set());
  const [selV, setSelV] = useState<Set<string>>(new Set());
  const [plan, setPlan] = useState<Plan | null>(null);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [rollback, setRollback] = useState<number | null>(null);
  useEffect(() => {
    if (!data) return;
    setSelQ(new Set(pre?.length ? data.pending.questions.filter((q) => pre.includes(q.id)).map((q) => q.id) : data.pending.questions.map((q) => q.id)));
    setSelM(new Set(pre?.length ? [] : data.pending.missions.map((m) => m.id)));
    setSelV(new Set(pre?.length ? [] : data.pending.vocab.map((v) => v.id)));
    setPlan(null);
  }, [data]); // eslint-disable-line react-hooks/exhaustive-deps
  const key = useMemo(() => `${[...selQ].sort().join()}|${[...selM].sort().join()}|${[...selV].sort().join()}`, [selQ, selM, selV]);
  useEffect(() => { setPlan(null); }, [key]);
  const check = async () => { setBusy(true); try { setPlan(await api<Plan>('/admin/releases/plan', { body: { questions: [...selQ], missions: [...selM], vocab: [...selV] } })); } catch (e) { notify((e as Error).message, 'err'); } finally { setBusy(false); } };
  const publish = async () => {
    setBusy(true);
    try { const r = await api<{ release: number }>('/admin/releases/publish', { body: { questions: [...selQ], missions: [...selM], vocab: [...selV], note } }); notify(`Release #${r.release} is live. New sessions get it; sessions already in progress keep their version.`); setNote(''); reload(); }
    catch (e) { const p = (e as ApiError).data?.plan as Plan | undefined; if (p) setPlan(p); notify((e as Error).message, 'err'); }
    finally { setBusy(false); }
  };
  // A city bundle: that city's changed missions and words, plus the draft questions those missions use.
  const pickCity = async (c: string) => {
    if (!data) return;
    const ms = data.pending.missions.filter((m) => m.city === c).map((m) => m.id);
    const pendingQ = new Set(data.pending.questions.map((q) => q.id));
    const qids = new Set<string>();
    for (const id of ms) {
      const d = await api<{ questions?: { id: string; status: string }[] }>(`/admin/missions/${encodeURIComponent(id)}`);
      for (const q of d.questions ?? []) if (pendingQ.has(q.id)) qids.add(q.id);
    }
    setSelM(new Set(ms)); setSelV(new Set(data.pending.vocab.filter((v) => v.city === c).map((v) => v.id))); setSelQ(qids);
    notify(`${CITY_LABEL[c]} bundle: ${ms.length} mission${ms.length === 1 ? '' : 's'}, ${qids.size} draft question${qids.size === 1 ? '' : 's'} they use, and the city's words.`);
  };
  const toggle = (set: Set<string>, setter: (s: Set<string>) => void, id: string) => { const x = new Set(set); if (x.has(id)) x.delete(id); else x.add(id); setter(x); };
  if (!data) return <Page title="Releases">{error ? <ErrorLine error={error} /> : <Loading />}</Page>;
  const nothing = !data.pending.questions.length && !data.pending.missions.length && !data.pending.vocab.length;
  return (
    <Page title="Releases" sub={<>Live release: <strong>#{data.active}</strong>. Publishing creates a new release in one step; if anything fails, the current release stays live.</>}>
      <Panel title="Ready to publish">
        {nothing ? <Empty>No drafts or changes waiting. Edit or import questions and missions first.</Empty> : (
          <>
            <div className="cols">
              <div>
                <h3>Questions ({selQ.size}/{data.pending.questions.length})</h3>
                <div className="table-wrap short"><table className="grid"><thead><tr><th className="cb"><input type="checkbox" aria-label="All questions" checked={selQ.size === data.pending.questions.length} onChange={(e) => setSelQ(e.target.checked ? new Set(data.pending.questions.map((q) => q.id)) : new Set())} /></th><th>ID</th><th>Change</th><th>Domain</th><th>By</th></tr></thead>
                  <tbody>{data.pending.questions.map((q) => <tr key={q.id}><td className="cb"><input type="checkbox" aria-label={q.id} checked={selQ.has(q.id)} onChange={() => toggle(selQ, setSelQ, q.id)} /></td><td><a className="mono" href={`#/questions/${encodeURIComponent(q.id)}`}>{q.id}</a></td><td><Status s={q.status} /></td><td>{DOMAIN_LABEL[q.domain ?? ''] ?? q.domain}</td><td>{q.updated_by ?? '—'}</td></tr>)}</tbody></table></div>
              </div>
              <div>
                <h3>Missions ({selM.size}/{data.pending.missions.length})</h3>
                {data.pending.missions.length === 0 ? <Empty>None.</Empty> : <table className="grid"><thead><tr><th className="cb"></th><th>Mission</th><th>Change</th><th>City</th></tr></thead>
                  <tbody>{data.pending.missions.map((m) => <tr key={m.id}><td className="cb"><input type="checkbox" aria-label={m.title} checked={selM.has(m.id)} onChange={() => toggle(selM, setSelM, m.id)} /></td><td><a href={`#/missions/${m.id}`}>{m.title}</a></td><td><Status s={m.status} /></td><td>{CITY_LABEL[m.city ?? '']}</td></tr>)}</tbody></table>}
                {data.pending.vocab.length > 0 && <>
                  <h3>Vocabulary ({selV.size}/{data.pending.vocab.length})</h3>
                  <table className="grid"><thead><tr><th className="cb"></th><th>Word sense</th><th>Change</th><th>City</th></tr></thead>
                    <tbody>{data.pending.vocab.map((v) => <tr key={v.id}><td className="cb"><input type="checkbox" aria-label={v.term} checked={selV.has(v.id)} onChange={() => toggle(selV, setSelV, v.id)} /></td><td><a href={`#/vocab/${encodeURIComponent(v.id)}`}>{v.term}</a></td><td><Status s={v.status} /></td><td>{CITY_LABEL[v.city ?? '']}</td></tr>)}</tbody></table>
                </>}
              </div>
            </div>
            <div className="row">
              <Select label="City bundle" value="" empty="Choose a city to select only its changes…" onChange={(c) => { if (c) void pickCity(c); }} options={Object.entries(CITY_LABEL)} />
              <button className="btn" disabled={busy || (!selQ.size && !selM.size && !selV.size)} onClick={check}>Check this release</button>
            </div>
            {plan && (
              <div className={`plan ${plan.ok ? 'ok' : 'bad'}`}>
                <p><strong>{plan.ok ? 'Ready to go live.' : plan.empty ? 'Nothing would change.' : 'Not ready — the whole bundle stays unpublished until these are fixed:'}</strong> {summary(plan.changes)}</p>
                {plan.problems.length > 0 && <ul className="problems">{plan.problems.map((p, i) => <li key={i} className={p.level}><a href={`#/${p.kind === 'mission' ? 'missions' : p.kind === 'vocab' ? 'vocab' : 'questions'}/${encodeURIComponent(p.id)}`}>{p.id}</a>: {p.message}</li>)}</ul>}
                {plan.ok && me.perms.includes('content.publish') && (
                  <div className="row"><Text label="Release note" value={note} onChange={setNote} placeholder="e.g. London bridge missions + 40 geometry questions" className="grow" /><button className="btn primary" disabled={busy} onClick={publish}>{busy ? 'Publishing…' : 'Publish release'}</button></div>
                )}
                {plan.ok && !me.perms.includes('content.publish') && <p className="fine">An Admin or the Owner can publish this.</p>}
              </div>
            )}
          </>
        )}
      </Panel>
      <Panel title="History">
        <table className="grid">
          <thead><tr><th>#</th><th>When</th><th>By</th><th>Kind</th><th>What changed</th><th>Note</th><th></th></tr></thead>
          <tbody>{data.history.map((r) => (
            <tr key={r.id} className={r.id === data.active ? 'on' : ''}>
              <td>#{r.id} {r.id === data.active && <Badge kind="published">live</Badge>}</td><td className="nowrap">{fmtDate(r.at)}</td><td>{r.by}</td><td>{r.kind}</td><td>{summary(r.changes)}</td><td>{r.note}</td>
              <td>{me.perms.includes('release.rollback') && r.id !== data.active && <button className="btn xs" onClick={() => setRollback(r.id)}>Roll back to this</button>}</td>
            </tr>
          ))}</tbody>
        </table>
      </Panel>
      {rollback && <ReasonDialog title={`Roll back to release #${rollback}`} danger confirmLabel="Roll back"
        body={<p>The content of release #{rollback} becomes live again as a new release. Students in the middle of a mission keep the version they started with, and nobody gets duplicate credit for questions they already answered.</p>}
        onClose={() => setRollback(null)} onSubmit={async (reason) => { const r = await api<{ release: number }>(`/admin/releases/${rollback}/rollback`, { body: { reason } }); notify(`Rolled back. Release #${r.release} is live.`); reload(); }} />}
    </Page>
  );
}

interface Pool { section: string; total: number; target: number; perAttempt: number; attemptsSupported: number; limitingDomain?: string; limiting: string | null; domains: { domain: string; total: number; unseen: number }[] }

export function TrialsPage({ route }: { route: Route }) {
  const { data, error } = useLoad<{ pools: Pool[]; rules: { trialSize: number; trialPerDomain: number; trialPass: number; remediationRequired: number } }>('/admin/trials');
  const only = route.params.get('section');
  return (
    <Page title="Final trials" sub={data ? `Each section's trial uses ${data.rules.trialSize} fresh reserved questions (${data.rules.trialPerDomain} per domain), passes at ${Math.round(data.rules.trialPass * 100)}%, and assigns ${data.rules.remediationRequired} targeted practice answers before a retry. Reserved items never appear in practice and their keys never reach students before submission.` : undefined}>
      <ErrorLine error={error} />
      {!data ? <Loading /> : data.pools.filter((p) => !only || p.section === only).map((p) => (
        <Panel key={p.section} title={`${p.section === 'math' ? 'Math' : 'English'} reserve`} actions={<a className="btn sm" href={`#/questions?section=${p.section}&pool=trial`}>Open reserved questions</a>}>
          <p><strong>{p.total}</strong> of {p.target} recommended reserved items · supports <strong>{p.attemptsSupported}</strong> fresh attempt{p.attemptsSupported === 1 ? '' : 's'} · limiting domain: <strong>{DOMAIN_LABEL[p.limitingDomain ?? ''] ?? '—'}</strong></p>
          {p.limiting && <p className="warn-line">Not enough for a fresh attempt: {p.limiting}.</p>}
          <ul className="bars">{p.domains.map((d) => <li key={d.domain}><span>{DOMAIN_LABEL[d.domain]}</span><i style={{ width: `${Math.min(100, (d.total / (p.target / 4)) * 100)}%` }} className={d.total < p.perAttempt ? 'low' : ''} /><b>{d.total}</b></li>)}</ul>
          <p className="fine">To check whether a particular player has enough unseen items for a fresh attempt, open the player and use “Why is this locked?” → Final trial.</p>
        </Panel>
      ))}
    </Page>
  );
}
