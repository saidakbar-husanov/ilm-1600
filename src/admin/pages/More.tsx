import { useState } from 'react';
import type { AnswerKey, Lang, MissionDef, Question } from '../../engine/types';
import { MissionPreview, PreviewControls, QuestionPreview } from '../Preview';
import { api, Badge, CITY_LABEL, Dialog, Empty, ErrorLine, fmtDate, go, Loading, n, notify, Page, Panel, ReasonDialog, Select, Text, useLoad, type Me, type Route } from '../lib';

const KIND_LABEL: Record<string, string> = { 'wrong-answer': 'Wrong answer', 'unclear-explanation': 'Unclear explanation', translation: 'Translation', 'broken-diagram': 'Broken diagram', 'broken-3d': 'Broken 3D scene', other: 'Other' };

// ------------------------------------------------------------------ reports
interface Group { key: string; kind: string; questionId: string | null; questionVersion: number | null; missionId: string | null; status: string; assignee: string | null; lastAt: number; count: number; reports: { id: number; at: number; username: string; message: string; lang: string; device: string; city: string; step: number | null; status: string }[] }

export function ReportsPage({ route }: { route: Route }) {
  const status = route.params.get('status') ?? 'open';
  const kind = route.params.get('kind') ?? '';
  const { data, error } = useLoad<{ groups: Group[] }>(`/admin/reports?status=${status}&kind=${kind}`, [status, kind]);
  return (
    <Page title="Student reports" sub="Reports about the same question version and issue are grouped; each student's report is kept.">
      <div className="filters">
        <Select label="Status" value={status} onChange={(v) => go('/reports', { status: v, kind })} options={[['open', 'Open & investigating'], ['resolved', 'Resolved'], ['wont-fix', 'Won’t fix'], ['all', 'All']]} />
        <Select label="Kind" value={kind} onChange={(v) => go('/reports', { status, kind: v })} empty="Any kind" options={Object.entries(KIND_LABEL)} />
        <a className="btn sm" href="#/review">Teacher review queue →</a>
      </div>
      <ErrorLine error={error} />
      {!data ? <Loading /> : data.groups.length === 0 ? <Empty>No reports here.</Empty> : (
        <table className="grid">
          <thead><tr><th>Issue</th><th>About</th><th>Reports</th><th>Latest</th><th>Status</th><th>Assigned</th></tr></thead>
          <tbody>{data.groups.map((g) => (
            <tr key={g.key}>
              <td><a href={`#/reports/${g.reports[0].id}`}>{KIND_LABEL[g.kind] ?? g.kind}</a></td>
              <td>{g.questionId ? <><span className="mono">{g.questionId}</span> v{g.questionVersion ?? '?'}</> : g.missionId ?? 'General'}</td>
              <td><b>{g.count}</b> {g.reports.slice(0, 2).map((r) => r.message && <div key={r.id} className="fine clip">“{r.message}”</div>)}</td>
              <td className="nowrap">{fmtDate(g.lastAt)}</td>
              <td><Badge kind={g.status === 'resolved' ? 'published' : g.status === 'open' ? 'warn' : 'info'}>{g.status}</Badge></td>
              <td>{g.assignee ?? '—'}</td>
            </tr>
          ))}</tbody>
        </table>
      )}
    </Page>
  );
}

interface ReportDetail {
  report: { id: number; at: number; username: string; kind: string; message: string; question_id: string | null; question_version: number | null; mission_id: string | null; step_index: number | null; city: string; lang: Lang; device: string; release: number; status: string; assignee: string | null; fix_release: number | null; notes: { at: number; by: string; text: string }[] };
  question: Question | null; mission: MissionDef | null; currentVersion: number | null;
  group: { id: number; at: number; message: string; lang: string; device: string; status: string }[];
  stats: { firstAttempts: number; retries: number; correctFirst: number; distribution: Record<string, number> } | null;
}

export function ReportDetailPage({ me, id }: { me: Me; id: string }) {
  const { data, error, reload } = useLoad<ReportDetail>(`/admin/reports/${id}`, [id]);
  const [replay, setReplay] = useState(false);
  const [note, setNote] = useState('');
  const [assignee, setAssignee] = useState('');
  const [fix, setFix] = useState('');
  if (!data) return <Page title="Report">{error ? <ErrorLine error={error} /> : <Loading />}</Page>;
  const r = data.report;
  const update = async (body: Record<string, unknown>) => { await api(`/admin/reports/${id}`, { body: { ...body, wholeGroup: true } }); notify('Saved for every report in this group.'); setNote(''); reload(); };
  return (
    <Page title={`${KIND_LABEL[r.kind] ?? r.kind} · ${data.group.length} report${data.group.length === 1 ? '' : 's'}`}
      sub={<>Reported by @{r.username} · {fmtDate(r.at)} · {CITY_LABEL[r.city] ?? r.city} · EN–{r.lang.toUpperCase()} · {r.device || 'device unknown'} · release #{r.release}</>}
      actions={<><a className="btn ghost" href="#/reports">← All reports</a>{data.question && <button className="btn primary" onClick={() => setReplay(true)}>Replay student view</button>}</>}>
      <div className="cols">
        <Panel title="What the student saw">
          {r.message && <blockquote>“{r.message}”</blockquote>}
          {data.question ? <p>Question <a className="mono" href={`#/questions/${encodeURIComponent(r.question_id!)}`}>{r.question_id}</a> version {r.question_version}{data.currentVersion && data.currentVersion !== r.question_version ? <> — the live version is now v{data.currentVersion}</> : ''}</p> : <p>No question on this step.</p>}
          {data.mission && <p>Mission <a href={`#/missions/${data.mission.id}`}>{data.mission.title}</a>, step {(r.step_index ?? 0) + 1} of {data.mission.steps?.length ?? '?'}.</p>}
          {data.stats && data.stats.firstAttempts > 0 && <p className="fine">{data.stats.correctFirst} of {data.stats.firstAttempts} first attempts correct · {data.stats.retries} retries</p>}
          <h3>All reports in this group</h3>
          <ul className="plain small">{data.group.map((g) => <li key={g.id}>{fmtDate(g.at)} · EN–{g.lang.toUpperCase()} · {g.device || '?'}{g.message ? ` — “${g.message}”` : ''}</li>)}</ul>
        </Panel>
        <Panel title="Handle it">
          <div className="row wrap">
            {(['open', 'investigating', 'resolved', 'wont-fix'] as const).map((s) => <button key={s} className={`btn sm ${r.status === s ? 'primary' : ''}`} onClick={() => update({ status: s })}>{s === 'wont-fix' ? 'Won’t fix' : s[0].toUpperCase() + s.slice(1)}</button>)}
          </div>
          <div className="row"><Text label="Assign to (staff username)" value={assignee} onChange={setAssignee} placeholder={r.assignee ?? ''} /><button className="btn sm" onClick={() => update({ assignee })}>Assign</button></div>
          <div className="row"><Text label="Fixed in release #" value={fix} onChange={setFix} placeholder={r.fix_release ? String(r.fix_release) : ''} /><button className="btn sm" onClick={() => update({ fixRelease: Number(fix) })}>Link fix</button>{r.fix_release && <a href="#/releases">Release #{r.fix_release}</a>}</div>
          <Text label="Internal note (staff only)" value={note} onChange={setNote} area rows={2} />
          <button className="btn sm" disabled={!note.trim()} onClick={() => update({ note })}>Add note</button>
          <ul className="plain small">{r.notes.map((x, i) => <li key={i}>{fmtDate(x.at)} · {x.by}: {x.text}</li>)}</ul>
          {data.question && me.perms.includes('content.edit') && <p><a className="btn sm" href={`#/questions/${encodeURIComponent(r.question_id!)}`}>Edit the question</a> <a className="btn sm" href={`#/review/${encodeURIComponent(r.question_id!)}`}>Review with answer data</a></p>}
        </Panel>
      </div>
      {replay && data.question && (
        <Dialog title={`Replay: ${r.question_id} v${r.question_version} as @${r.username} saw it`} onClose={() => setReplay(false)} wide>
          <ReplayView question={data.question} mission={data.mission} lang={r.lang} device={r.device === 'phone' ? 'phone' : 'laptop'} />
        </Dialog>
      )}
    </Page>
  );
}

function ReplayView({ question, lang, device }: { question: Question; mission: MissionDef | null; lang: Lang; device: 'laptop' | 'phone' }) {
  const [d, setD] = useState(device);
  const [l, setL] = useState<Lang>(lang);
  const [nonce, setNonce] = useState(0);
  const mission: MissionDef = { id: '__replay', city: question.city ?? 'tashkent', kind: 'skill-quest', title: 'Replay', blurb: '', section: question.section, skills: [], difficulty: question.difficulty, minutes: 1, landmark: 'metro', steps: [{ kind: 'question', id: 'q', qid: question.id }, { kind: 'review', id: 'review' }] };
  return (
    <>
      <PreviewControls device={d} setDevice={setD} lang={l} setLang={setL} onRestart={() => setNonce((x) => x + 1)} />
      <MissionPreview mission={mission} questions={[question]} lang={l} device={d} nonce={nonce} />
      <p className="fine">The exact version the student reported, in their language mode and device. Nothing here is saved.</p>
    </>
  );
}

// ------------------------------------------------------------------ teacher review queue
interface ReviewItem { id: string; stem: string; key: AnswerKey | undefined; reports: number; kinds: string[]; signals: string[]; source: string; review: { status: string; by: string; at: number; note: string } | null }

export function ReviewQueue({ route }: { route: Route }) {
  const status = route.params.get('status') ?? 'unreviewed';
  const { data, error } = useLoad<{ items: ReviewItem[]; minSample: number }>(`/admin/review?status=${status === 'all' ? '' : status}`, [status]);
  return (
    <Page title="Teacher review queue" sub={data ? `Questions flagged by student reports or by how students answer (at least ${data.minSample} first attempts). Popular answers never change a key automatically.` : undefined}>
      <div className="filters"><Select label="Review status" value={status} onChange={(v) => go('/review', { status: v })} options={[['unreviewed', 'Not reviewed yet'], ['needs-revision', 'Needs revision'], ['recommend-withdrawal', 'Recommend withdrawal'], ['verified', 'Verified'], ['all', 'All']]} /></div>
      <ErrorLine error={error} />
      {!data ? <Loading /> : data.items.length === 0 ? <Empty>Nothing flagged here.</Empty> : (
        <table className="grid"><thead><tr><th>Question</th><th>Why it's here</th><th>Source</th><th>Review</th></tr></thead>
          <tbody>{data.items.map((i) => <tr key={i.id}><td><a className="mono" href={`#/review/${encodeURIComponent(i.id)}`}>{i.id}</a><div className="fine clip">{i.stem}</div></td>
            <td>{i.signals.map((s) => <div key={s}>{s}</div>)}{i.reports > 0 && <div>{i.reports} open report{i.reports === 1 ? '' : 's'} ({i.kinds.map((k) => KIND_LABEL[k] ?? k).join(', ')})</div>}</td>
            <td>{i.source}</td><td>{i.review ? <Badge kind={i.review.status === 'verified' ? 'published' : 'warn'}>{i.review.status}</Badge> : '—'}</td></tr>)}</tbody></table>
      )}
    </Page>
  );
}

interface ReviewDetail { question: Question; stats: { firstAttempts: number; retries: number; correctFirst: number; distribution: Record<string, number>; retryDistribution: Record<string, number> }; reports: { id: number; at: number; kind: string; message: string; lang: string }[]; review: { status: string; history: { status: string; note: string; by: string; at: number }[] } | null; corrections: { id: number; at: number; by: string; reason: string; old_answer: string; new_answer: string; impact: string }[] }

export function ReviewDetailPage({ me, id }: { me: Me; id: string }) {
  const { data, error, reload } = useLoad<ReviewDetail>(`/admin/review/${encodeURIComponent(id)}`, [id]);
  const [note, setNote] = useState('');
  const [fix, setFix] = useState(false);
  if (!data) return <Page title={id}>{error ? <ErrorLine error={error} /> : <Loading />}</Page>;
  const q = data.question;
  const key = q.answer.kind === 'choice' ? q.answer.correct : q.answer.accepted.join(', ');
  const total = Object.values(data.stats.distribution).reduce((a, b) => a + b, 0);
  const rTotal = Object.values(data.stats.retryDistribution).reduce((a, b) => a + b, 0);
  const mark = async (status: string) => { await api(`/admin/review/${encodeURIComponent(id)}`, { body: { status, note } }); notify(`Marked ${status.replace('-', ' ')}.`); setNote(''); reload(); };
  return (
    <Page title={`Review ${id}`} sub={<>Key: <strong>{key}</strong> · sample: {data.stats.firstAttempts} first attempts, {data.stats.retries} retries</>} actions={<><a className="btn ghost" href="#/review">← Queue</a><a className="btn" href={`#/questions/${encodeURIComponent(id)}`}>Open in editor</a>{me.perms.includes('content.publish') && <button className="btn primary" onClick={() => setFix(true)}>Correct the answer key…</button>}</>}>
      <div className="editor">
        <div>
          <Panel title="First attempts">
            {total === 0 ? <Empty>No first attempts yet.</Empty> : <ul className="bars">{Object.entries(data.stats.distribution).sort().map(([k, v]) => <li key={k}><span>{k}{k === key ? ' ✓ key' : ''}</span><i style={{ width: `${(v / total) * 100}%` }} className={k === key ? '' : 'low'} /><b>{v}</b></li>)}</ul>}
          </Panel>
          <Panel title="Retries (shown separately)">
            {rTotal === 0 ? <Empty>No retries.</Empty> : <ul className="bars">{Object.entries(data.stats.retryDistribution).sort().map(([k, v]) => <li key={k}><span>{k}{k === key ? ' ✓' : ''}</span><i style={{ width: `${(v / rTotal) * 100}%` }} /><b>{v}</b></li>)}</ul>}
          </Panel>
          <Panel title="Explanation">
            <p>{q.explanation.en}</p>
            {q.explanation.uz && <p className="fine">UZ: {q.explanation.uz}</p>}
            {q.explanation.ru && <p className="fine">RU: {q.explanation.ru}</p>}
          </Panel>
          <Panel title={`Student reports (${data.reports.length})`}>{data.reports.length === 0 ? <Empty>None.</Empty> : <ul className="plain small">{data.reports.map((r) => <li key={r.id}><a href={`#/reports/${r.id}`}>{KIND_LABEL[r.kind]}</a> · {fmtDate(r.at)} · EN–{r.lang.toUpperCase()}{r.message ? ` — “${r.message}”` : ''}</li>)}</ul>}</Panel>
          <Panel title="Decision">
            <Text label="Note (why)" value={note} onChange={setNote} area rows={2} />
            <div className="row"><button className="btn" onClick={() => mark('verified')}>Verified — the key is right</button><button className="btn" onClick={() => mark('needs-revision')}>Needs revision</button><button className="btn" onClick={() => mark('recommend-withdrawal')}>Recommend withdrawal</button></div>
            <p className="fine">Withdrawing a live question needs an Admin or the Owner (Questions → Withdraw).</p>
            {data.review && <ul className="plain small">{data.review.history.map((h, i) => <li key={i}>{fmtDate(h.at)} · {h.by}: {h.status}{h.note ? ` — ${h.note}` : ''}</li>)}</ul>}
            {data.corrections.length > 0 && <><h3>Key corrections</h3><ul className="plain small">{data.corrections.map((c) => <li key={c.id}>{fmtDate(c.at)} · {c.by}: {c.old_answer} → {c.new_answer} — {c.reason}</li>)}</ul></>}
          </Panel>
        </div>
        <aside className="editor-side"><Panel title="Student view"><QuestionPreview question={q} /></Panel></aside>
      </div>
      {fix && <KeyCorrection question={q} onClose={() => setFix(false)} onDone={reload} />}
    </Page>
  );
}

/** Answer-key correction: preview who is affected, then apply with a reason. */
export function KeyCorrection({ question, onClose, onDone }: { question: Question; onClose: () => void; onDone: () => void }) {
  const [answer, setAnswer] = useState(question.answer.kind === 'choice' ? question.answer.correct : question.answer.accepted.join(', '));
  const [impact, setImpact] = useState<{ students: number; attempts: number; creditsGained: number; creditsLost: number; trialAttempts: number; versions: { version: number; kind: string; at: number; answer: AnswerKey }[]; affected: { username: string; attempts: { response: string; was: boolean; now: boolean; at: number; mode: string }[]; credit: { before: boolean; after: boolean } }[] } | null>(null);
  const [confirm, setConfirm] = useState(false);
  const key = (): AnswerKey => (question.type === 'mc' ? { kind: 'choice', correct: answer.trim().toUpperCase() as 'A' } : { kind: 'numeric', accepted: answer.split(',').map((x) => x.trim()).filter(Boolean) });
  const preview = async () => setImpact(await api(`/admin/questions/${encodeURIComponent(question.id)}/key-impact`, { body: { answer: key() } }));
  return (
    <Dialog title={`Correct the answer key of ${question.id}`} onClose={onClose} wide>
      <div className="row">{question.type === 'mc' ? <Select label="Correct choice" value={answer} onChange={(v) => { setAnswer(v); setImpact(null); }} options={['A', 'B', 'C', 'D'].map((c) => [c, c])} /> : <Text label="Accepted answers" value={answer} onChange={(v) => { setAnswer(v); setImpact(null); }} />}<button className="btn" onClick={preview}>Preview impact</button></div>
      {impact && (
        <>
          <ul className="impact">
            <li><b>{impact.students}</b> student{impact.students === 1 ? '' : 's'} and <b>{impact.attempts}</b> past attempt{impact.attempts === 1 ? '' : 's'} change outcome</li>
            <li><b>{impact.creditsGained}</b> gain and <b>{impact.creditsLost}</b> lose one distinct correct answer. XP already earned is not changed.</li>
            {impact.trialAttempts > 0 && <li className="warn"><b>{impact.trialAttempts}</b> final-trial attempts would change; trial results are not rescored automatically.</li>}
            <li>Every regraded attempt keeps its original record plus the old and new outcome, the reason and the version.</li>
          </ul>
          <h3>Versions</h3>
          <ul className="plain small">{impact.versions.map((v) => <li key={v.version}>v{v.version} ({v.kind}) · {fmtDate(v.at)} · key {v.answer.kind === 'choice' ? v.answer.correct : v.answer.accepted.join(', ')}</li>)}</ul>
          {impact.affected.length > 0 && <div className="table-wrap short"><table className="grid"><thead><tr><th>Student</th><th>Attempts (answer: before → after)</th><th>Distinct credit</th></tr></thead>
            <tbody>{impact.affected.map((a) => <tr key={a.username}><td>@{a.username}</td><td>{a.attempts.map((x) => `${x.response}: ${x.was ? '✓' : '✗'} → ${x.now ? '✓' : '✗'}${x.mode === 'trial' ? ' (trial)' : ''}`).join(' · ')}</td><td>{a.credit.before ? 'yes' : 'no'} → {a.credit.after ? 'yes' : 'no'}</td></tr>)}</tbody></table></div>}
          <button className="btn primary" onClick={() => setConfirm(true)}>Apply correction…</button>
        </>
      )}
      {confirm && <ReasonDialog title="Apply the answer-key correction" confirmLabel="Correct and publish" body={<p>The corrected question goes live in a new release, and the attempts above are regraded with this reason.</p>}
        onClose={() => setConfirm(false)} onSubmit={async (reason) => { const r = await api<{ summary: { students: number; creditsGained: number; creditsLost: number } }>(`/admin/questions/${encodeURIComponent(question.id)}/key-correct`, { body: { answer: key(), reason } }); notify(`Corrected. ${r.summary.students} students regraded (+${r.summary.creditsGained} / −${r.summary.creditsLost} credits).`); onDone(); onClose(); }} />}
    </Dialog>
  );
}

// ------------------------------------------------------------------ analytics
interface Funnel { from: number; to: number; trackingSince: number | null; noData: boolean; definitions: Record<string, string>; cities: { id: string; name: string; entered: number }[]; missions: { id: string; title: string; city: string; entered: number; started: number; completed: number; unlockedNext: number }[] }

export function AnalyticsPage({ route }: { route: Route }) {
  const p = route.params;
  const days = Number(p.get('days') ?? 30);
  const qs = new URLSearchParams({ from: String(Date.now() - days * 86400000) });
  for (const k of ['city', 'device', 'lang', 'release']) if (p.get(k)) qs.set(k, p.get(k)!);
  const { data, error } = useLoad<Funnel>(`/admin/analytics?${qs}`, [qs.toString()]);
  const [drill, setDrill] = useState<string | null>(null);
  const set = (k: string, v: string) => { const x = new URLSearchParams(p); if (v) x.set(k, v); else x.delete(k); go('/analytics', x); };
  const pct = (a: number, b: number) => (b ? `${Math.round((a / b) * 100)}%` : '—');
  return (
    <Page title="Journey analytics" sub={`Last ${days} days · admin previews and test accounts excluded`}>
      <div className="filters">
        <Select label="Period" value={String(days)} onChange={(v) => set('days', v)} options={[['7', '7 days'], ['30', '30 days'], ['90', '90 days']]} />
        <Select label="City" value={p.get('city') ?? ''} onChange={(v) => set('city', v)} empty="All cities" options={Object.entries(CITY_LABEL)} />
        <Select label="Device" value={p.get('device') ?? ''} onChange={(v) => set('device', v)} empty="All devices" options={[['laptop', 'Laptop'], ['tablet', 'Tablet'], ['phone', 'Phone']]} />
        <Select label="Language mode" value={p.get('lang') ?? ''} onChange={(v) => set('lang', v)} empty="Both" options={[['uz', 'EN–UZ'], ['ru', 'EN–RU']]} />
        <label className="field narrow"><span>Release</span><input defaultValue={p.get('release') ?? ''} onBlur={(e: { target: HTMLInputElement }) => set('release', e.target.value.trim())} placeholder="#" /></label>
      </div>
      <ErrorLine error={error} />
      {!data ? <Loading /> : (
        <>
          {data.noData && <div className="banner warn">No tracking data for this period{data.trackingSince ? ` — tracking began ${fmtDate(data.trackingSince)}` : ' yet'}. Blank cells mean “not recorded”, not zero.</div>}
          <Panel title="Cities entered"><ul className="bars">{data.cities.map((c) => <li key={c.id}><span>{c.name}</span><i style={{ width: `${Math.min(100, c.entered * 10)}%` }} /><b>{data.noData ? '—' : n(c.entered)}</b></li>)}</ul></Panel>
          <Panel title="Missions">
            <table className="grid"><thead><tr><th>Mission</th><th>Entered</th><th>Started</th><th>Completed</th><th>Unlocked next</th><th></th></tr></thead>
              <tbody>{data.missions.map((m) => <tr key={m.id}><td>{CITY_LABEL[m.city]} · {m.title}</td>
                <td>{data.noData ? '—' : m.entered}</td><td>{data.noData ? '—' : `${m.started} (${pct(m.started, m.entered)})`}</td><td>{data.noData ? '—' : `${m.completed} (${pct(m.completed, m.started)})`}</td><td>{data.noData ? '—' : `${m.unlockedNext} (${pct(m.unlockedNext, m.completed)})`}</td>
                <td><button className="btn xs" onClick={() => setDrill(m.id)}>Steps & errors</button></td></tr>)}</tbody></table>
            <details><summary>How these numbers are defined</summary><ul className="small">{Object.entries(data.definitions).map(([k, v]) => <li key={k}><b>{k}</b>: {v}</li>)}</ul></details>
          </Panel>
        </>
      )}
      {drill && <DropOff missionId={drill} query={qs.toString()} onClose={() => setDrill(null)} />}
    </Page>
  );
}

function DropOff({ missionId, query, onClose }: { missionId: string; query: string; onClose: () => void }) {
  const { data } = useLoad<{ steps: { step: string; n: number }[]; errors: { step: string | null; device: string | null; meta: string; n: number }[] }>(`/admin/analytics/${encodeURIComponent(missionId)}?${query}`, [missionId, query]);
  const max = Math.max(1, ...(data?.steps.map((s) => s.n) ?? [1]));
  return (
    <Dialog title={`Where players leave: ${missionId}`} onClose={onClose} wide>
      {!data ? <Loading /> : (
        <>
          {data.steps.length === 0 ? <Empty>No step data recorded for this mission and filter.</Empty> : <ul className="bars">{data.steps.map((s) => <li key={s.step}><span>Step {s.step}</span><i style={{ width: `${(s.n / max) * 100}%` }} /><b>{s.n}</b></li>)}</ul>}
          <h3>Asset-load errors</h3>
          {data.errors.length === 0 ? <Empty>None recorded.</Empty> : <ul className="plain small">{data.errors.map((e, i) => <li key={i}>{e.n}× {e.device ?? 'unknown device'} · step {e.step ?? '—'} · {JSON.parse(e.meta).detail ?? ''}</li>)}</ul>}
          <p><a className="btn sm" href={`#/missions/${missionId}`}>Open the mission (preview on phone from there)</a></p>
        </>
      )}
    </Dialog>
  );
}

// ------------------------------------------------------------------ world
interface World {
  cities: { id: string; name: string; country: string; band?: { min: number; max: number }; hub: string; unlock: { title: string; body: string }; landmarks: { id: string; name: string; blurb: string; live: { id: string; title: string; kind: string; prerequisites: string[] }[]; drafts: { id: string; title: string }[] }[] }[];
  travel: { from: string; to: string; at: number | null }[];
  mentors: { role: string; name: string; title: string; intro: string }[];
  packId: string;
  scripts: { id: string; title: string; wrong: string; steps: number; claim: string }[];
  problems: { level: string; text: string; link?: string }[];
}

export function WorldPage() {
  const { data, error } = useLoad<World>('/admin/world');
  return (
    <Page title="Cities & mentors" sub="Each city's level range, landmarks, mission order, travel links and unlock conditions — checked for gaps, missing landmarks and unreachable missions.">
      <ErrorLine error={error} />
      {!data ? <Loading /> : (
        <>
          <Panel title={data.problems.length ? `${data.problems.length} problem${data.problems.length === 1 ? '' : 's'} found` : 'Checks passed'}>
            {data.problems.length === 0 ? <p>No level gaps or overlaps, every mission points to a real landmark, every prerequisite is live, and no prerequisite chain loops.</p> : <ul className="problems">{data.problems.map((p, i) => <li key={i} className={p.level}>{p.link ? <a href={p.link}>{p.text}</a> : p.text}</li>)}</ul>}
          </Panel>
          {data.cities.map((c) => (
            <Panel key={c.id} title={<>{c.name}, {c.country} <small>Journey {c.band?.min === 0 ? 'Start' : c.band?.min}–{c.band?.max}</small></>}>
              <p className="fine">Unlock: {c.unlock.title}. {data.travel.find((t) => t.from === c.id) ? `Travel on to ${CITY_LABEL[data.travel.find((t) => t.from === c.id)!.to]} at Journey Level ${data.travel.find((t) => t.from === c.id)!.at}.` : 'Final city.'}</p>
              <table className="grid"><thead><tr><th>Landmark</th><th>Live missions (in order)</th><th>Drafts</th></tr></thead>
                <tbody>{c.landmarks.map((l) => <tr key={l.id}><td><strong>{l.name}</strong><div className="fine">{l.blurb}</div></td>
                  <td>{l.live.map((m) => <div key={m.id}><a href={`#/missions/${m.id}`}>{m.title}</a> <span className="fine">{m.kind}{m.prerequisites.length ? ` · after ${m.prerequisites.join(', ')}` : ''}</span></div>)}{!l.live.length && '—'}</td>
                  <td>{l.drafts.map((m) => <div key={m.id}><a href={`#/missions/${m.id}`}>{m.title}</a></div>)}{!l.drafts.length && '—'}</td></tr>)}</tbody></table>
            </Panel>
          ))}
          <Panel title={`Mentors (character pack “${data.packId}”)`}>
            <table className="grid"><thead><tr><th>Role</th><th>Name</th><th>Introduction</th></tr></thead><tbody>{data.mentors.map((m) => <tr key={m.role}><td>{m.role}</td><td>{m.name}<div className="fine">{m.title}</div></td><td>{m.intro}</td></tr>)}</tbody></table>
            <h3>“Catch the mentor’s mistake” scripts</h3>
            <ul className="plain small">{data.scripts.map((s) => <li key={s.id}><b>{s.title}</b> — {s.steps} steps, mistake by {s.wrong}: “{s.claim}”</li>)}</ul>
          </Panel>
        </>
      )}
    </Page>
  );
}
