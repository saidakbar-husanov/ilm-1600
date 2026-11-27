import { useEffect, useRef, useState } from 'react';
import { api, Badge, CITY_LABEL, Dialog, DOMAIN_LABEL, Empty, ErrorLine, fmtDate, fmtDay, go, Loading, n, notify, Page, Panel, ReasonDialog, rememberList, backToList, Select, Text, useLoad, type Me, type Route } from '../lib';

interface Summary {
  id: string; username: string; displayName: string; email: string | null; status: string; isTest: boolean; createdAt: number; lastLogin: number | null; lastActivity: number | null;
  language: string | null; city: string | null; character: string | null;
  levels: { math: number; english: number; journey: number } | null; distinct: { math: number; english: number } | null;
  activeDays: number; xp: number; streak: number;
  activeRun: { id: string; missionId: string; title: string; step: number; of: number; startedAt: number; release: number | null } | null;
}

export function PlayerList({ route }: { route: Route }) {
  const q = route.params.get('q') ?? '';
  const city = route.params.get('city') ?? '';
  const { data, error } = useLoad<{ items: Summary[]; total: number }>(`/admin/players?q=${encodeURIComponent(q)}&city=${city}`, [q, city]);
  const box = useRef<HTMLInputElement>(null);
  useEffect(() => { rememberList('players'); if (route.params.get('focus')) box.current?.focus(); }, [q, city]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <Page title="Players" sub={data ? `${n(data.total)} player accounts` : undefined}>
      <form className="filters" onSubmit={(e) => { e.preventDefault(); go('/players', { q: box.current?.value ?? '', city }); }}>
        <input ref={box} className="search" type="search" defaultValue={q} placeholder="Username, player ID, email or name" aria-label="Find a player" />
        <Select label="City" value={city} onChange={(v) => go('/players', { q, city: v })} empty="Any city" options={Object.entries(CITY_LABEL)} />
        <button className="btn sm">Find</button>
      </form>
      <ErrorLine error={error} />
      {!data ? <Loading /> : data.items.length === 0 ? <Empty>No players match.</Empty> : (
        <table className="grid">
          <thead><tr><th>Player</th><th>Status</th><th>City</th><th>Math · English · Journey</th><th>Distinct correct</th><th>Days</th><th>XP</th><th>Mission in progress</th><th>Last activity</th></tr></thead>
          <tbody>{data.items.map((p) => (
            <tr key={p.id}>
              <td><a href={`#/players/${p.id}`}>{p.displayName}</a> <span className="mono fine">@{p.username}</span>{p.isTest && <Badge kind="info">test</Badge>}</td>
              <td>{p.status === 'suspended' ? <Badge kind="err">Suspended</Badge> : 'Active'}</td>
              <td>{CITY_LABEL[p.city ?? ''] ?? '—'}</td>
              <td>{p.levels ? `${p.levels.math} · ${p.levels.english} · ${p.levels.journey}` : '—'}</td>
              <td>{p.distinct ? `${n(p.distinct.math)} · ${n(p.distinct.english)}` : '—'}</td>
              <td>{p.activeDays}</td><td>{n(p.xp)}</td>
              <td>{p.activeRun ? `${p.activeRun.title} (${p.activeRun.step}/${p.activeRun.of})` : '—'}</td>
              <td className="nowrap">{fmtDate(p.lastActivity)}</td>
            </tr>
          ))}</tbody>
        </table>
      )}
    </Page>
  );
}

interface Detail {
  summary: Summary;
  skills: Record<string, { section: string; domain: string; attempts: number; correct: number; credited: number }>;
  runs: { id: string; missionId: string; title: string; startedAt: number; completedAt: number | null; abandonedAt: number | null; step: number; of: number; release: number | null; practiceOnly: boolean }[];
  trials: { section: string; gate: { unlocked: boolean; reasons: string[] }; state: { passed: boolean }; runs: { id: string; startedAt: number; finishedAt: number | null; score: number | null; passed: boolean | null }[] }[];
  events: { at: number; kind: string; city: string | null; mission_id: string | null; device: string | null; lang: string | null; step: string | null }[];
  audit: { at: number; actor_name: string; action: string; reason: string | null; details: string }[];
  completedMissions: string[]; activeDays: string[]; timeZone: string;
}

export function PlayerDetail({ me, id }: { me: Me; id: string }) {
  const { data, error, reload } = useLoad<Detail>(`/admin/players/${id}`, [id]);
  const [dlg, setDlg] = useState<string | null>(null);
  const [why, setWhy] = useState<{ kind: string; target: string }>({ kind: 'trial', target: 'math' });
  const [whyOut, setWhyOut] = useState<{ locked: boolean; player: string[]; game: string[] } | null>(null);
  const [temp, setTemp] = useState<string | null>(null);
  const [corr, setCorr] = useState<{ kind: string; qid: string; day: string }>({ kind: 'grant-credit', qid: '', day: '' });
  const missions = useLoad<{ items: { id: string; title: string; city: string }[] }>('/admin/missions');
  if (!data) return <Page title="Player">{error ? <ErrorLine error={error} /> : <Loading />}</Page>;
  const s = data.summary;
  const manage = me.perms.includes('players.manage');
  const runWhy = async () => setWhyOut(await api(`/admin/players/${id}/why?kind=${why.kind}&id=${encodeURIComponent(why.target)}`));
  return (
    <Page title={`${s.displayName} (@${s.username})`} sub={<>Player ID <span className="mono">{s.id}</span>{s.email ? ` · ${s.email}` : ''} · joined {fmtDay(s.createdAt)} · last sign-in {fmtDate(s.lastLogin)} · time zone {data.timeZone}</>}
      actions={<button className="btn ghost" onClick={() => backToList('players', '#/players')}>← Back to players</button>}>
      <div className="tiles">
        <div className="tile"><b>{s.levels?.math ?? 0}</b><span>Math level</span><small>{n(s.distinct?.math ?? 0)} distinct correct</small></div>
        <div className="tile"><b>{s.levels?.english ?? 0}</b><span>English level</span><small>{n(s.distinct?.english ?? 0)} distinct correct</small></div>
        <div className="tile"><b>{s.levels?.journey ?? 0}</b><span>Journey level</span><small>{CITY_LABEL[s.city ?? ''] ?? '—'}</small></div>
        <div className="tile"><b>{s.activeDays}</b><span>active study days</span><small>of 60 needed for trials</small></div>
        <div className="tile"><b>{n(s.xp)}</b><span>XP</span><small>streak {s.streak}</small></div>
        <div className="tile"><b>{s.status === 'suspended' ? 'Suspended' : 'Active'}</b><span>account</span><small>language EN–{(s.language ?? 'uz').toUpperCase()}{s.isTest ? ' · test account' : ''}</small></div>
      </div>
      <div className="cols">
        <Panel title="Mission in progress">
          {s.activeRun ? (
            <>
              <p><strong>{s.activeRun.title}</strong> · step {s.activeRun.step} of {s.activeRun.of} · started {fmtDate(s.activeRun.startedAt)} · content release #{s.activeRun.release ?? '—'}</p>
              {manage && <button className="btn" onClick={() => setDlg('restart')}>Restart this mission…</button>}
              <p className="fine">Restarting ends only this run. Answers already given, credit, XP and active days stay.</p>
            </>
          ) : <Empty>No mission in progress.</Empty>}
        </Panel>
        <Panel title="Why is this locked?">
          <div className="row">
            <Select value={why.kind} onChange={(v) => { setWhy({ kind: v, target: v === 'trial' ? 'math' : v === 'city' ? 'astana' : missions.data?.items[0]?.id ?? '' }); setWhyOut(null); }} options={[['trial', 'Final trial'], ['city', 'City'], ['mission', 'Mission']]} label="" />
            {why.kind === 'trial' && <Select value={why.target} onChange={(v) => { setWhy({ ...why, target: v }); setWhyOut(null); }} options={[['math', 'Math trial'], ['english', 'English trial']]} label="" />}
            {why.kind === 'city' && <Select value={why.target} onChange={(v) => { setWhy({ ...why, target: v }); setWhyOut(null); }} options={Object.entries(CITY_LABEL)} label="" />}
            {why.kind === 'mission' && <Select value={why.target} onChange={(v) => { setWhy({ ...why, target: v }); setWhyOut(null); }} options={(missions.data?.items ?? []).map((m) => [m.id, `${CITY_LABEL[m.city]} · ${m.title}`])} label="" />}
            <button className="btn" onClick={runWhy}>Check</button>
          </div>
          {whyOut && (
            <div className="why">
              <p><strong>{whyOut.locked ? 'Locked.' : 'Not locked for this player.'}</strong></p>
              {whyOut.player.length > 0 && <><h4>Player hasn't met:</h4><ul>{whyOut.player.map((r, i) => <li key={i}>{r}</li>)}</ul></>}
              {whyOut.game.length > 0 && <><h4>Game-side issue (not the player's fault):</h4><ul>{whyOut.game.map((r, i) => <li key={i}>{r}</li>)}</ul></>}
            </div>
          )}
        </Panel>
      </div>
      <Panel title="Final trials">
        <table className="grid"><thead><tr><th>Section</th><th>Status</th><th>Attempts</th></tr></thead>
          <tbody>{data.trials.map((t) => <tr key={t.section}><td>{t.section === 'math' ? 'Math' : 'English'}</td><td>{t.state.passed ? <Badge kind="published">Passed — 800</Badge> : t.gate.unlocked ? 'Unlocked' : <>Locked: {t.gate.reasons.join('; ')}</>}</td><td>{t.runs.map((r) => `${fmtDay(r.startedAt)}: ${r.score !== null ? `${Math.round(r.score * 100)}%` : 'unfinished'}${r.passed ? ' ✓' : ''}`).join(' · ') || '—'}</td></tr>)}</tbody></table>
      </Panel>
      <Panel title="Skill history">
        {Object.keys(data.skills).length === 0 ? <Empty>No answers yet.</Empty> : (
          <table className="grid"><thead><tr><th>Skill</th><th>Domain</th><th>Attempts</th><th>Correct</th><th>Distinct credited</th></tr></thead>
            <tbody>{Object.entries(data.skills).sort((a, b) => b[1].attempts - a[1].attempts).map(([k, v]) => <tr key={k}><td>{k}</td><td>{DOMAIN_LABEL[v.domain] ?? v.domain}</td><td>{v.attempts}</td><td>{v.correct}</td><td>{v.credited}</td></tr>)}</tbody></table>
        )}
      </Panel>
      <Panel title="Recent missions">
        <table className="grid"><thead><tr><th>Mission</th><th>Started</th><th>Result</th><th>Steps</th><th>Release</th></tr></thead>
          <tbody>{data.runs.map((r) => <tr key={r.id}><td>{r.title}{r.practiceOnly && <Badge kind="info">practice</Badge>}</td><td className="nowrap">{fmtDate(r.startedAt)}</td><td>{r.completedAt ? `Completed ${fmtDate(r.completedAt)}` : r.abandonedAt ? 'Ended' : 'In progress'}</td><td>{r.step}/{r.of}</td><td>#{r.release ?? '—'}</td></tr>)}</tbody></table>
      </Panel>
      {manage && (
        <Panel title="Support">
          <div className="row wrap">
            <button className="btn" onClick={() => setDlg(s.status === 'suspended' ? 'reactivate' : 'suspend')}>{s.status === 'suspended' ? 'Reactivate account…' : 'Suspend account…'}</button>
            <button className="btn" onClick={() => setDlg('temp')}>Issue temporary password…</button>
            <button className="btn" onClick={async () => { await api(`/admin/players/${id}/test-account`, { body: { isTest: !s.isTest } }); notify(s.isTest ? 'No longer a test account.' : 'Marked as a test account (excluded from analytics).'); reload(); }}>{s.isTest ? 'Unmark test account' : 'Mark as test account'}</button>
            {me.perms.includes('players.sensitive') && <button className="btn danger" onClick={() => setDlg('reset')}>Full progress reset…</button>}
          </div>
          <h3>Correct a verified progress error</h3>
          <div className="row wrap">
            <Select value={corr.kind} onChange={(v) => setCorr({ ...corr, kind: v })} options={[['grant-credit', 'Grant credit for a question'], ['add-day', 'Add an active study day'], ...(me.perms.includes('players.sensitive') ? [['remove-credit', 'Remove credit for a question (Owner)'] as [string, string]] : [])]} label="" />
            {corr.kind !== 'add-day' ? <input placeholder="Question ID" value={corr.qid} onChange={(e) => setCorr({ ...corr, qid: e.target.value })} aria-label="Question ID" /> : <input type="date" value={corr.day} onChange={(e) => setCorr({ ...corr, day: e.target.value })} aria-label="Day" />}
            <button className="btn" disabled={corr.kind === 'add-day' ? !corr.day : !corr.qid} onClick={() => setDlg('correct')}>Review & apply…</button>
          </div>
        </Panel>
      )}
      <div className="cols">
        <Panel title="Recent journey events">{data.events.length === 0 ? <Empty>None recorded.</Empty> : <ul className="plain small">{data.events.map((e, i) => <li key={i}>{fmtDate(e.at)} · {e.kind.replace('_', ' ')} {e.mission_id ?? ''} {e.step ? `· step ${e.step}` : ''} {e.device ? `· ${e.device}` : ''}</li>)}</ul>}</Panel>
        <Panel title="Staff actions on this account">{data.audit.length === 0 ? <Empty>None.</Empty> : <ul className="plain small">{data.audit.map((a, i) => <li key={i}>{fmtDate(a.at)} · {a.actor_name} · {a.action}{a.reason ? ` — “${a.reason}”` : ''}</li>)}</ul>}</Panel>
      </div>
      {dlg === 'restart' && s.activeRun && <ReasonDialog title={`Restart “${s.activeRun.title}” for ${s.username}`} confirmLabel="Restart mission"
        body={<p>Ends this run at step {s.activeRun.step}. The player can start the mission again. Nothing else changes.</p>}
        onClose={() => setDlg(null)} onSubmit={async (reason) => { const r = await api<{ before: Record<string, unknown>; after: Record<string, unknown> }>(`/admin/players/${id}/restart-mission`, { body: { runId: s.activeRun!.id, reason } }); notify(`Restarted. XP ${r.before.xp} → ${r.after.xp}, credits ${r.before.credits} → ${r.after.credits} (unchanged).`); reload(); }} />}
      {(dlg === 'suspend' || dlg === 'reactivate') && <ReasonDialog title={`${dlg === 'suspend' ? 'Suspend' : 'Reactivate'} ${s.username}`} confirmLabel={dlg === 'suspend' ? 'Suspend' : 'Reactivate'} danger={dlg === 'suspend'}
        body={<p>{dlg === 'suspend' ? 'They are signed out everywhere and can’t sign in. Progress is kept.' : 'They can sign in again.'}</p>}
        onClose={() => setDlg(null)} onSubmit={async (reason) => { await api(`/admin/players/${id}/status`, { body: { status: dlg === 'suspend' ? 'suspended' : 'active', reason } }); notify('Done.'); reload(); }} />}
      {dlg === 'temp' && <ReasonDialog title={`Temporary password for ${s.username}`} confirmLabel="Create temporary password"
        body={<p>Creates a single-use password that expires in 24 hours. They must choose a new one when they sign in. Their other sessions are signed out. The password is shown once and never logged.</p>}
        onClose={() => setDlg(null)} onSubmit={async (reason) => { const r = await api<{ temporaryPassword: string }>(`/admin/players/${id}/temp-password`, { body: { reason } }); setTemp(r.temporaryPassword); reload(); }} />}
      {temp && <Dialog title="Give this to the student" onClose={() => setTemp(null)}><p className="big mono">{temp}</p><p>Username: <strong className="mono">{s.username}</strong> · expires in 24 hours · single use.</p><button className="btn" onClick={() => { navigator.clipboard?.writeText(temp).then(() => notify('Copied.')).catch(() => undefined); }}>Copy</button></Dialog>}
      {dlg === 'correct' && <ReasonDialog title="Correct a progress error" confirmLabel="Apply correction"
        body={<p>{corr.kind === 'grant-credit' ? `Grants one distinct correct answer for ${corr.qid} (only if they don't already have it).` : corr.kind === 'remove-credit' ? `Removes the credit for ${corr.qid}.` : `Adds ${corr.day} as an active study day.`} You'll see the before and after values. Describe how the error was verified.</p>}
        onClose={() => setDlg(null)} onSubmit={async (reason) => { const r = await api<{ before: Record<string, unknown>; after: Record<string, unknown> }>(`/admin/players/${id}/correct`, { body: { kind: corr.kind, qid: corr.qid, day: corr.day, reason } }); notify(`Applied. Before ${JSON.stringify(r.before)} → after ${JSON.stringify(r.after)}`); reload(); }} />}
      {dlg === 'reset' && <ReasonDialog title={`Reset ALL progress for ${s.username}`} danger confirmLabel="Reset all progress" confirmWord={s.username}
        body={<p className="warn-line">Erases levels, credit, XP, active days, missions and trials for this one player. This can’t be undone.</p>}
        onClose={() => setDlg(null)} onSubmit={async (reason, typed) => { await api(`/admin/players/${id}/reset`, { body: { reason, confirmUsername: typed } }); notify('Progress reset.'); reload(); }} />}
    </Page>
  );
}

// ------------------------------------------------------------------ staff
export function StaffPage({ me }: { me: Me }) {
  const { data, error, reload } = useLoad<{ items: { id: string; username: string; displayName: string; role: string; status: string; lastLogin: number | null }[] }>('/admin/staff');
  const [username, setUsername] = useState('');
  const [role, setRole] = useState('editor');
  const [reason, setReason] = useState('');
  const owner = me.perms.includes('staff.manage');
  const change = async (u: string, r: string) => { try { await api('/admin/staff/role', { body: { username: u, role: r, reason } }); notify(`${u} is now ${r === 'player' ? 'a player (no staff access)' : r}.`); setUsername(''); reload(); } catch (e) { notify((e as Error).message, 'err'); } };
  return (
    <Page title="Staff & roles" sub="Owner: everything, including staff, rules and rollback. Admin: players, publishing, trials. Content Editor: drafts, imports, reports, previews — publishing needs an Admin or Owner.">
      <ErrorLine error={error} />
      {!data ? <Loading /> : (
        <table className="grid"><thead><tr><th>Name</th><th>Username</th><th>Role</th><th>Last sign-in</th>{owner && <th>Change role</th>}</tr></thead>
          <tbody>{data.items.map((u) => <tr key={u.id}><td>{u.displayName}</td><td className="mono">{u.username}</td><td><Badge kind={u.role}>{u.role}</Badge></td><td>{fmtDate(u.lastLogin)}</td>
            {owner && <td><Select value={u.role} onChange={(v) => change(u.username, v)} options={[['owner', 'Owner'], ['admin', 'Admin'], ['editor', 'Content Editor'], ['player', 'Remove staff access']]} label="" /></td>}</tr>)}</tbody></table>
      )}
      {owner && (
        <Panel title="Give someone staff access">
          <p className="fine">They first create an ordinary account in the game, then you give that username a role here.</p>
          <div className="row wrap"><Text label="Username" value={username} onChange={setUsername} /><Select label="Role" value={role} onChange={setRole} options={[['editor', 'Content Editor'], ['admin', 'Admin'], ['owner', 'Owner']]} /><Text label="Reason (optional)" value={reason} onChange={setReason} /><button className="btn primary" disabled={!username} onClick={() => change(username.trim(), role)}>Grant role</button></div>
        </Panel>
      )}
    </Page>
  );
}

// ------------------------------------------------------------------ audit
export function AuditPage({ route }: { route: Route }) {
  const q = route.params.get('q') ?? '';
  const { data, error } = useLoad<{ items: { id: number; at: number; actor_name: string; actor_role: string; action: string; target_type: string | null; target_id: string | null; reason: string | null; details: Record<string, unknown> }[] }>(`/admin/audit?q=${encodeURIComponent(q)}`, [q]);
  return (
    <Page title="Audit history" sub="Staff role changes, imports, releases, rollbacks, recovery, withdrawals and player corrections.">
      <form className="filters" onSubmit={(e) => { e.preventDefault(); go('/audit', { q: (e.currentTarget.elements.namedItem('q') as HTMLInputElement).value }); }}>
        <input className="search" name="q" type="search" defaultValue={q} placeholder="Search action, person, record or reason" aria-label="Search audit history" /><button className="btn sm">Search</button>
      </form>
      <ErrorLine error={error} />
      {!data ? <Loading /> : data.items.length === 0 ? <Empty>Nothing found.</Empty> : (
        <table className="grid"><thead><tr><th>When</th><th>Who</th><th>Action</th><th>Record</th><th>Reason</th><th>Changes</th></tr></thead>
          <tbody>{data.items.map((a) => <tr key={a.id}><td className="nowrap">{fmtDate(a.at)}</td><td>{a.actor_name} <span className="fine">{a.actor_role}</span></td><td className="mono">{a.action}</td>
            <td>{a.target_type === 'user' ? <a href={`#/players/${a.target_id}`}>{a.target_id}</a> : a.target_type === 'question' ? <a href={`#/questions/${encodeURIComponent(a.target_id ?? '')}`}>{a.target_id}</a> : a.target_type === 'batch' ? <a href={`#/batches/${a.target_id}`}>batch #{a.target_id}</a> : `${a.target_type ?? ''} ${a.target_id ?? ''}`}</td>
            <td>{a.reason ?? '—'}</td><td><details><summary>details</summary><pre>{JSON.stringify(a.details, null, 1)}</pre></details></td></tr>)}</tbody></table>
      )}
    </Page>
  );
}
