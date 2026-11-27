import { CITY_LABEL, go, Loading, n, Page, Panel, ErrorLine, useLoad, type Me } from '../lib';

interface OverviewData {
  period: { days: number; label: string; from: number; to: number };
  players: { total: number; active: number };
  completions: number;
  byCity: Record<string, number>;
  pendingQuestions: number;
  openReports: number;
  trial: { section: string; total: number; target: number; limiting: string | null; limitingDomain?: string; attemptsSupported: number }[];
  release: number;
  alerts: { level: 'warn' | 'info'; text: string; link: string }[];
}

export function Overview({ me, days }: { me: Me; days: number }) {
  const { data, error } = useLoad<OverviewData>(`/admin/overview?days=${days}`, [days]);
  const maxCity = Math.max(1, ...Object.values(data?.byCity ?? {}));
  return (
    <Page title="Overview" sub={data ? <>Reporting period: <strong>{data.period.label}</strong> ({new Date(data.period.from).toLocaleDateString('en-GB')} – {new Date(data.period.to).toLocaleDateString('en-GB')}) · Live release #{data.release}</> : undefined}
      actions={<div className="seg" role="group" aria-label="Reporting period">{[7, 30, 90].map((d) => <button key={d} className={days === d ? 'on' : ''} onClick={() => go('/overview', { days: d })}>{d} days</button>)}</div>}>
      <div className="quick">
        <button className="btn primary big" onClick={() => go('/import')} disabled={!me.perms.includes('content.import')}>Import questions</button>
        <button className="btn primary big" onClick={() => go('/missions/new')} disabled={!me.perms.includes('content.edit')}>Create mission</button>
        <button className="btn primary big" onClick={() => go('/players', { focus: 1 })} disabled={!me.perms.includes('players.view')}>Find player</button>
      </div>
      <ErrorLine error={error} />
      {!data ? <Loading /> : (
        <>
          {data.alerts.length > 0 && (
            <Panel title="Needs attention">
              <ul className="alerts">{data.alerts.map((a) => <li key={a.text} className={a.level}><a href={a.link}>{a.text} →</a></li>)}</ul>
            </Panel>
          )}
          <div className="tiles">
            <a className="tile" href="#/players"><b>{n(data.players.active)}</b><span>active players</span><small>of {n(data.players.total)} registered · test accounts excluded</small></a>
            <a className="tile" href="#/analytics"><b>{n(data.completions)}</b><span>mission completions</span><small>{data.period.label.toLowerCase()}</small></a>
            <a className="tile" href="#/reports?status=open"><b>{n(data.openReports)}</b><span>open student reports</span><small>all time</small></a>
            <a className="tile" href="#/questions?status=pending"><b>{n(data.pendingQuestions)}</b><span>questions awaiting publish</span><small>drafts and changes</small></a>
          </div>
          <div className="cols">
            <Panel title="Students by city">
              <ul className="bars">{Object.entries(data.byCity).map(([c, v]) => <li key={c}><a href={`#/players?city=${c}`}><span>{CITY_LABEL[c]}</span><i style={{ width: `${(v / maxCity) * 100}%` }} /><b>{n(v)}</b></a></li>)}</ul>
              <p className="fine">Where each student's journey currently is (saved location).</p>
            </Panel>
            <Panel title="Final-trial pool readiness">
              {data.trial.map((t) => (
                <a key={t.section} className="ready" href={`#/trials?section=${t.section}`}>
                  <strong>{t.section === 'math' ? 'Math' : 'English'}</strong>
                  <span className="meter"><i style={{ width: `${Math.min(100, (t.total / t.target) * 100)}%` }} /></span>
                  <span>{t.total} / {t.target} reserved items · supports {t.attemptsSupported} fresh attempt{t.attemptsSupported === 1 ? '' : 's'}</span>
                  {t.limiting && <small className="warn">Limiting: {t.limiting}</small>}
                </a>
              ))}
            </Panel>
          </div>
        </>
      )}
    </Page>
  );
}
