import { useEffect, useState } from 'react';
import type { GameRules } from '../../engine/config';
import { api, ApiError, Badge, CITY_LABEL, ErrorLine, fmtDate, Loading, notify, Page, Panel, Text, useLoad, type Me } from '../lib';

interface RulesData { current: GameRules; defaults: GameRules; versions: { id: number; rules: GameRules; effective_at: number; note: string; by: string; at: number; active: boolean; pending: boolean }[] }
interface Sim { players: { total: number; affected: number; levelUp: number; levelDown: number; trialEligibilityChanged: number }; learners: { profile: string; before: { day60: { overall: number; math: number; rw: number }; cityDays: Record<string, number> }; after: { day60: { overall: number; math: number; rw: number }; cityDays: Record<string, number> } }[] }

export function RulesPage({ me }: { me: Me }) {
  const { data, error, reload } = useLoad<RulesData>('/admin/rules');
  const [r, setR] = useState<GameRules | null>(null);
  const [sim, setSim] = useState<Sim | null>(null);
  const [problems, setProblems] = useState<string[]>([]);
  const [note, setNote] = useState('');
  const [when, setWhen] = useState('');
  const owner = me.perms.includes('rules.edit');
  useEffect(() => { if (data) setR(structuredClone(data.current)); }, [data]);
  if (!data || !r) return <Page title="Game rules">{error ? <ErrorLine error={error} /> : <Loading />}</Page>;
  const set = (p: Partial<GameRules>) => { setR({ ...r, ...p }); setSim(null); };
  const num = (label: string, key: keyof GameRules, hint?: string) => <Text label={label} type="number" value={String(r[key] as number)} onChange={(v) => set({ [key]: Number(v) } as Partial<GameRules>)} hint={hint} />;
  const changed = JSON.stringify(r) !== JSON.stringify(data.current);
  const simulate = async () => { setProblems([]); try { setSim(await api<Sim>('/admin/rules/simulate', { body: { rules: r } })); } catch (e) { setProblems(((e as ApiError).data?.problems as string[]) ?? [(e as Error).message]); setSim(null); } };
  const save = async () => {
    try { const res = await api<{ id: number; players: Sim['players'] }>('/admin/rules', { body: { rules: r, note, effectiveAt: when ? new Date(when).getTime() : Date.now() } }); notify(`Rules version ${res.id} saved${when ? ` — takes effect ${new Date(when).toLocaleString('en-GB')}` : ' and live now'}. ${res.players.affected} existing players affected.`); setNote(''); setWhen(''); setSim(null); reload(); }
    catch (e) { setProblems(((e as ApiError).data?.problems as string[]) ?? [(e as Error).message]); }
  };
  return (
    <Page title="Game rules" sub={owner ? 'Owner only: changes are validated, simulated with the same scoring and eligibility functions as the live game, and versioned.' : 'The effective live rules. Only the Owner can change them.'}>
      <fieldset className="plain" disabled={!owner}>
      <Panel title="Progression">
        <p className="fine">Math and English each reach Level 800 (1600 together) — 800 only by passing that section’s final trial. Journey ranges: {Object.entries(CITY_LABEL).map(([k, v]) => v).join(' → ')} (Start–400, 410–800, 810–1200, 1210–1400, 1410–1600).</p>
        <h3>Anchors (effective progress → section level)</h3>
        <div className="row wrap">{r.anchors.map(([p, l], i) => (
          <span key={i} className="anchor"><input type="number" aria-label={`Anchor ${i + 1} progress`} value={p} onChange={(e) => set({ anchors: r.anchors.map((a, j) => (j === i ? [Number(e.target.value), a[1]] : a)) })} /> → <input type="number" aria-label={`Anchor ${i + 1} level`} value={l} onChange={(e) => set({ anchors: r.anchors.map((a, j) => (j === i ? [a[0], Number(e.target.value)] : a)) })} /></span>
        ))}</div>
        <div className="form-grid">
          {num('Distinct correct answers required per section', 'requiredDistinct')}
          {num('Active study days required', 'requiredDays')}
          {num('Highest level before the trial', 'preTrialCap')}
          {num('Difficulty bonus cap', 'bonusCap', 'Never counts toward the distinct-answer gate.')}
          <Text label="Bonus per medium answer" type="number" value={String(r.bonusWeights.medium)} onChange={(v) => set({ bonusWeights: { ...r.bonusWeights, medium: Number(v) } })} />
          <Text label="Bonus per hard answer" type="number" value={String(r.bonusWeights.hard)} onChange={(v) => set({ bonusWeights: { ...r.bonusWeights, hard: Number(v) } })} />
          {num('Scored questions for an active day', 'minScoredForDay', 'Plus a completed mission with every mistake reviewed, in the player’s time zone.')}
        </div>
      </Panel>
      <Panel title="XP (kept separate from credit and levels)">
        <div className="form-grid">
          <Text label="Base XP · easy" type="number" value={String(r.baseXp.easy)} onChange={(v) => set({ baseXp: { ...r.baseXp, easy: Number(v) } })} />
          <Text label="Base XP · medium" type="number" value={String(r.baseXp.medium)} onChange={(v) => set({ baseXp: { ...r.baseXp, medium: Number(v) } })} />
          <Text label="Base XP · hard" type="number" value={String(r.baseXp.hard)} onChange={(v) => set({ baseXp: { ...r.baseXp, hard: Number(v) } })} />
          {num('Streak growth per answer', 'streakGrowth', 'Multiplier = min(growth^(streak−1), cap).')}
          {num('Multiplier cap', 'maxMultiplier')}
          {num('Comeback bonus XP', 'comebackXp', 'Once per resolved review assignment.')}
        </div>
      </Panel>
      <Panel title="Final trials">
        <div className="form-grid">
          {num('Questions per trial', 'trialSize')}
          {num('Questions per domain', 'trialPerDomain')}
          <Text label="Passing score (0–1)" type="number" value={String(r.trialPass)} onChange={(v) => set({ trialPass: Number(v) })} />
          {num('Targeted practice before a retry (correct answers)', 'remediationRequired')}
        </div>
      </Panel>
      </fieldset>
      {owner && (
        <Panel title="Check and apply">
          {problems.length > 0 && <ul className="problems">{problems.map((p) => <li key={p} className="error">{p}</li>)}</ul>}
          <div className="row"><button className="btn" disabled={!changed} onClick={simulate}>Simulate these rules</button><button className="btn ghost" onClick={() => { setR(structuredClone(data.defaults)); setSim(null); }}>Load the original defaults</button>{changed && <Badge kind="warn">unsaved changes</Badge>}</div>
          {sim && (
            <div className="plan ok">
              <p><strong>{sim.players.affected} of {sim.players.total} existing players</strong> would see different levels or trial eligibility ({sim.players.levelUp} up, {sim.players.levelDown} down, {sim.players.trialEligibilityChanged} trial-eligibility changes).</p>
              <table className="grid"><thead><tr><th>Representative learner</th><th>Journey level on day 60</th><th>Day reaching Astana / Dubai / London / New York</th></tr></thead>
                <tbody>{sim.learners.map((l) => <tr key={l.profile}><td>{l.profile}</td><td>{l.before.day60.overall} → <b>{l.after.day60.overall}</b></td><td>{['astana', 'dubai', 'london', 'newyork'].map((c) => `${l.before.cityDays[c] ?? '—'}→${l.after.cityDays[c] ?? '—'}`).join(' / ')}</td></tr>)}</tbody></table>
              <p className="fine">Effect on existing progress: from the effective date, everyone’s levels and eligibility are computed with the new rules. XP already earned, distinct-answer credit, active days already counted and passed trials are never recalculated or taken away.</p>
              <div className="form-grid"><Text label="Effective from (leave empty for now)" type="datetime-local" value={when} onChange={setWhen} /><Text label="Why (required, kept in the history)" value={note} onChange={setNote} /></div>
              <button className="btn primary" disabled={!note.trim()} onClick={save}>Save rules version</button>
            </div>
          )}
        </Panel>
      )}
      <Panel title="Version history">
        {data.versions.length === 0 ? <p>The original rules (built in) have always been in effect.</p> : (
          <table className="grid"><thead><tr><th>#</th><th>Effective</th><th>By</th><th>Why</th><th></th></tr></thead>
            <tbody>{data.versions.map((v) => <tr key={v.id}><td>{v.id}</td><td>{fmtDate(v.effective_at)}</td><td>{v.by}</td><td>{v.note}</td><td>{v.active ? <Badge kind="published">live</Badge> : v.pending ? <Badge kind="warn">scheduled</Badge> : ''}{owner && <button className="btn xs" onClick={() => { setR(structuredClone(v.rules)); setSim(null); window.scrollTo(0, 0); }}>Load</button>}</td></tr>)}</tbody></table>
        )}
      </Panel>
    </Page>
  );
}
