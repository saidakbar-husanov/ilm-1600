// Multiplayer controls: feature switches (Owner), groups and invites, chat reports, coins, shop, cars and the arena.
import { useEffect, useState } from 'react';
import { api, Badge, Empty, ErrorLine, fmtDate, Loading, notify, Page, Panel, Text, useLoad, type Me } from '../lib';

interface Config {
  features: { coop: boolean; chat: boolean; rentals: boolean; police: boolean; arena: boolean; course: boolean };
  groupSize: number; inviteHours: number; chatRetentionDays: number; chatPerMinute: number; hostTimeoutSec: number;
  coins: { easy: number; medium: number; hard: number; missionBonus: number; coopBonus: number; comeback: number; minScored: number };
  shop: { id: string; kind: 'blaster'; name: string; price: number; color: string; effect: string; enabled: boolean }[];
  cars: { id: string; name: string; seats: number; price: number; color: string; enabled: boolean }[];
  rentalMinutes: number;
  arena: { roundSeconds: number; respawnSeconds: number; maxPlayers: number; scoreLimit: number };
  drive: { handling: 'gentle' | 'standard' | 'sporty'; intensity: number; courseCarMinutes: number; graphicsDefault: 'auto' | 'low' | 'high' };
}
interface Msg { id: number; uid: string | null; name: string | null; kind: string; text: string; at: number }
interface Report { id: number; group_id: string; message_id: number; reason: string; status: string; at: number; reporterName: string; reportedName: string | null; context: { message: Msg; around: Msg[]; members: { id: string; name: string; username?: string }[] }; note?: string; handled_by?: string }
interface Data { config: Config; groups: { id: string; code: string; hostName: string; created_at: number; invite_expires_at: number; members: number; online: number; messages: number; session: { title: string; pattern: string } | null }[]; reports: Report[]; economy: { kind: string; n: number; total: number }[]; canFeatures: boolean }

const FEATURES: [keyof Config['features'], string, string][] = [
  ['coop', 'Team missions', 'Groups can play missions together (solve together and split roles).'],
  ['chat', 'Group chat', 'Text chat inside private groups only.'],
  ['rentals', 'City driving (car rentals)', 'Students spend earned coins to rent the sedan and give friends a ride. Cars ghost through each other in the city.'],
  ['course', 'Driving course', 'The closed course in Tashkent: free course cars, slalom, braking strip and parking box, with full car-to-car contact. Needed for the Braking Test mission.'],
  ['police', 'Traffic police', 'Friendly officers signal drivers to stop, warn about red lights and speeding, and guide stuck cars back to the road. Never affects progress.'],
  ['arena', 'Blaster tag arena', 'Opt-in arena with training targets and the blaster shop. Never affects SAT progress.'],
];
const KIND: Record<string, string> = { 'reward.mission': 'Mission rewards', 'reward.coop': 'Team mission rewards', 'shop.buy': 'Blasters bought', 'shop.rent': 'Car rentals', 'shop.refund': 'Refunds', correction: 'Staff corrections' };

export function MultiplayerPage({ me }: { me: Me }) {
  const { data, error, reload } = useLoad<Data>('/admin/mp');
  const [c, setC] = useState<Config | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (data) setC(structuredClone(data.config)); }, [data]);
  const manage = me.perms.includes('players.manage');
  if (!data || !c) return <Page title="Multiplayer">{error ? <ErrorLine error={error} /> : <Loading />}</Page>;
  const changed = JSON.stringify(c) !== JSON.stringify(data.config);
  const save = async () => {
    setBusy(true);
    try { await api('/admin/mp/config', { body: { config: c } }); notify('Multiplayer settings saved. They apply to everyone straight away.'); reload(); }
    catch (e) { notify((e as Error).message, 'err'); } finally { setBusy(false); }
  };
  // Isolated preview: these (unsaved) settings apply only to this staff member, in a new tab; no coins, no progress.
  const preview = async () => {
    try { const r = await api<{ url: string }>('/admin/mp/preview', { body: { config: c } }); window.open(r.url, '_blank', 'noopener'); notify('Preview opened in a new tab. Rentals and blasters are free there and nothing is saved.'); }
    catch (e) { notify((e as Error).message, 'err'); }
  };
  const num = (label: string, v: number, set: (n: number) => void, hint?: string) => <Text label={label} type="number" value={String(v)} onChange={(x) => set(Number(x))} hint={hint} />;
  return (
    <Page title="Multiplayer" sub="Private groups, chat, team missions, Ilm Coins, the shop, cars and the arena. Switched-off features disappear for students and are refused by the server.">
      <Panel title="Features">
        <ul className="plain feature-list">
          {FEATURES.map(([k, label, hint]) => (
            <li key={k}><label className="chk"><input type="checkbox" checked={c.features[k]} disabled={!data.canFeatures} onChange={(e) => setC({ ...c, features: { ...c.features, [k]: e.target.checked } })} /> <strong>{label}</strong> {data.config.features[k] ? <Badge kind="published">on</Badge> : <Badge kind="archived">off</Badge>}</label><p className="fine">{hint}</p></li>
          ))}
        </ul>
        {!data.canFeatures && <p className="fine">Only the Owner can switch features on or off. A safe order: team missions and chat first, then cars, police and the arena once they have been tried.</p>}
      </Panel>
      <fieldset className="plain" disabled={!manage}>
        <Panel title="Groups and chat">
          <div className="form-grid">
            {num('Largest group (students)', c.groupSize, (n) => setC({ ...c, groupSize: n }), 'Default 4. Groups start with the host.')}
            {num('Invite codes expire after (hours)', c.inviteHours, (n) => setC({ ...c, inviteHours: n }))}
            {num('Chat messages a student may send per minute', c.chatPerMinute, (n) => setC({ ...c, chatPerMinute: n }))}
            {num('Wait before the host can continue without someone (seconds)', c.hostTimeoutSec, (n) => setC({ ...c, hostTimeoutSec: n }))}
            <Text label="Keep chat messages for (days) — Owner" type="number" value={String(c.chatRetentionDays)} onChange={(x) => setC({ ...c, chatRetentionDays: Number(x) })} hint="Older messages are deleted. Reports keep their own copy for review." />
          </div>
        </Panel>
        <Panel title="Ilm Coins earned">
          <p className="fine">Coins are separate from XP, levels and credit, and are only spent in the shop. Rewards are paid once per mission run.</p>
          <div className="form-grid">
            {num('Per new correct easy answer', c.coins.easy, (n) => setC({ ...c, coins: { ...c.coins, easy: n } }))}
            {num('Per new correct medium answer', c.coins.medium, (n) => setC({ ...c, coins: { ...c.coins, medium: n } }))}
            {num('Per new correct hard answer', c.coins.hard, (n) => setC({ ...c, coins: { ...c.coins, hard: n } }))}
            {num('Mission completed', c.coins.missionBonus, (n) => setC({ ...c, coins: { ...c.coins, missionBonus: n } }))}
            {num('…if it had at least this many scored questions', c.coins.minScored, (n) => setC({ ...c, coins: { ...c.coins, minScored: n } }))}
            {num('Teamwork bonus (team missions)', c.coins.coopBonus, (n) => setC({ ...c, coins: { ...c.coins, coopBonus: n } }))}
            {num('Recovering a previously missed skill', c.coins.comeback, (n) => setC({ ...c, coins: { ...c.coins, comeback: n } }))}
          </div>
        </Panel>
        <Panel title="Shop: blasters (arena)">
          <table className="grid mp-table"><thead><tr><th>Name</th><th>Price</th><th>Colour</th><th>Effect</th><th>In shop</th></tr></thead>
            <tbody>{c.shop.map((it, i) => (
              <tr key={it.id}>
                <td><input aria-label={`${it.id} name`} value={it.name} onChange={(e) => setC({ ...c, shop: c.shop.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)) })} /></td>
                <td><input aria-label={`${it.name} price`} type="number" value={it.price} onChange={(e) => setC({ ...c, shop: c.shop.map((x, j) => (j === i ? { ...x, price: Number(e.target.value) } : x)) })} /></td>
                <td><input aria-label={`${it.name} colour`} type="color" value={it.color} onChange={(e) => setC({ ...c, shop: c.shop.map((x, j) => (j === i ? { ...x, color: e.target.value } : x)) })} /></td>
                <td>{it.effect}</td>
                <td><input type="checkbox" aria-label={`${it.name} in shop`} checked={it.enabled} onChange={(e) => setC({ ...c, shop: c.shop.map((x, j) => (j === i ? { ...x, enabled: e.target.checked } : x)) })} /></td>
              </tr>
            ))}</tbody></table>
          <p className="fine">Every blaster has the same rate, range and effect on a match; price only changes its look.</p>
        </Panel>
        <Panel title="Car rentals">
          <table className="grid mp-table"><thead><tr><th>Name</th><th>Seats</th><th>Price</th><th>Colour</th><th>Available</th></tr></thead>
            <tbody>{c.cars.map((it, i) => (
              <tr key={it.id}>
                <td><input aria-label={`${it.id} name`} value={it.name} onChange={(e) => setC({ ...c, cars: c.cars.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)) })} /></td>
                <td><input aria-label={`${it.name} seats`} type="number" value={it.seats} onChange={(e) => setC({ ...c, cars: c.cars.map((x, j) => (j === i ? { ...x, seats: Number(e.target.value) } : x)) })} /></td>
                <td><input aria-label={`${it.name} price`} type="number" value={it.price} onChange={(e) => setC({ ...c, cars: c.cars.map((x, j) => (j === i ? { ...x, price: Number(e.target.value) } : x)) })} /></td>
                <td><input aria-label={`${it.name} colour`} type="color" value={it.color} onChange={(e) => setC({ ...c, cars: c.cars.map((x, j) => (j === i ? { ...x, color: e.target.value } : x)) })} /></td>
                <td><input type="checkbox" aria-label={`${it.name} available`} checked={it.enabled} onChange={(e) => setC({ ...c, cars: c.cars.map((x, j) => (j === i ? { ...x, enabled: e.target.checked } : x)) })} /></td>
              </tr>
            ))}</tbody></table>
          <div className="form-grid">{num('Rental length (minutes)', c.rentalMinutes, (n) => setC({ ...c, rentalMinutes: n }))}</div>
        </Panel>
        <Panel title="Driving">
          <div className="form-grid">
            <label className="field"><span>Handling preset</span>
              <select aria-label="Handling preset" value={c.drive.handling} onChange={(e) => setC({ ...c, drive: { ...c.drive, handling: e.target.value as Config['drive']['handling'] } })}>
                <option value="gentle">Gentle — 50 km/h top speed, soft steering</option>
                <option value="standard">Standard — 60 km/h, balanced</option>
                <option value="sporty">Sporty — 80 km/h, quicker steering</option>
              </select>
            </label>
            <Text label="Collision intensity (0.5 soft – 1.5 strong)" type="number" value={String(c.drive.intensity)} onChange={(x) => setC({ ...c, drive: { ...c.drive, intensity: Number(x) } })} hint="Scales bounce and spin after a knock. Damage is cosmetic and fades." />
            {num('Course car time (minutes)', c.drive.courseCarMinutes, (n) => setC({ ...c, drive: { ...c.drive, courseCarMinutes: n } }))}
            <label className="field"><span>Graphics default</span>
              <select aria-label="Graphics default" value={c.drive.graphicsDefault} onChange={(e) => setC({ ...c, drive: { ...c.drive, graphicsDefault: e.target.value as Config['drive']['graphicsDefault'] } })}>
                <option value="auto">Automatic (by device)</option><option value="low">Low for everyone</option><option value="high">High for everyone</option>
              </select>
            </label>
          </div>
          <p className="fine">Students can still choose their own graphics level in Settings; this is what “Automatic” means for them.</p>
        </Panel>
        <Panel title="Arena">
          <div className="form-grid">
            {num('First team to this many tags wins', c.arena.scoreLimit, (n) => setC({ ...c, arena: { ...c.arena, scoreLimit: n } }))}
            {num('Round length (seconds)', c.arena.roundSeconds, (n) => setC({ ...c, arena: { ...c.arena, roundSeconds: n } }))}
            {num('Respawn after (seconds)', c.arena.respawnSeconds, (n) => setC({ ...c, arena: { ...c.arena, respawnSeconds: n } }))}
            {num('Most players in one arena', c.arena.maxPlayers, (n) => setC({ ...c, arena: { ...c.arena, maxPlayers: n } }))}
          </div>
        </Panel>
      </fieldset>
      {(manage || data.canFeatures) && <div className="row sticky-save"><button className="btn primary" disabled={!changed || busy} onClick={save}>{busy ? 'Saving…' : 'Save multiplayer settings'}</button>{changed && <Badge kind="warn">unsaved changes</Badge>}
        {manage && <button className="btn" onClick={preview} title="Opens the game in a new tab with these settings for you only. Nothing is charged or saved.">Preview these settings</button>}</div>}
      <ChatReports reports={data.reports} canAct={manage} onDone={reload} />
      <Panel title={`Active groups (${data.groups.length})`}>
        {data.groups.length === 0 ? <Empty>No groups right now.</Empty> : (
          <table className="grid"><thead><tr><th>Code</th><th>Host</th><th>Members</th><th>Online</th><th>Team mission</th><th>Invite expires</th><th>Messages</th></tr></thead>
            <tbody>{data.groups.map((g) => <tr key={g.id}><td className="mono">{g.code}</td><td>{g.hostName}</td><td>{g.members}</td><td>{g.online}</td><td>{g.session ? `${g.session.title} (${g.session.pattern === 'roles' ? 'split roles' : 'together'})` : '—'}</td><td>{fmtDate(g.invite_expires_at)}</td><td>{g.messages}</td></tr>)}</tbody></table>
        )}
        <p className="fine">Staff can’t read group chats here; only messages a student reports are shown, with the messages around them.</p>
      </Panel>
      <Coins canAct={manage} economy={data.economy} />
    </Page>
  );
}

function ChatReports({ reports, canAct, onDone }: { reports: Report[]; canAct: boolean; onDone: () => void }) {
  const [note, setNote] = useState<Record<number, string>>({});
  const act = async (id: number, action: string) => {
    try { await api(`/admin/mp/reports/${id}`, { body: { action, note: note[id] ?? '' } }); notify(action === 'dismiss' ? 'Report dismissed.' : action === 'hide-message' ? 'Message hidden from the group.' : 'Student removed from the group.'); onDone(); }
    catch (e) { notify((e as Error).message, 'err'); }
  };
  return (
    <Panel title={`Chat reports (${reports.length} open)`}>
      {reports.length === 0 ? <Empty>No open chat reports.</Empty> : reports.map((r) => (
        <article key={r.id} className="chat-report">
          <p><strong>{r.reason}</strong> · reported by {r.reporterName} · {fmtDate(r.at)} · about <strong>{r.reportedName ?? 'unknown'}</strong></p>
          <ol className="plain ctx">{r.context.around.map((m) => <li key={m.id} className={m.id === r.message_id ? 'hl' : ''}><span className="fine">{fmtDate(m.at)}</span> <strong>{m.name ?? 'system'}</strong>: <span dir="auto">{m.text}</span></li>)}</ol>
          <p className="fine">Group members: {r.context.members.map((m) => `${m.name}${m.username ? ` (@${m.username})` : ''}`).join(', ')}</p>
          {canAct && (
            <div className="row">
              <Text label="Note (kept in the audit history)" value={note[r.id] ?? ''} onChange={(v) => setNote({ ...note, [r.id]: v })} className="grow" />
              <button className="btn" onClick={() => act(r.id, 'dismiss')}>Dismiss</button>
              <button className="btn" onClick={() => act(r.id, 'hide-message')}>Hide the message</button>
              <button className="btn danger" onClick={() => act(r.id, 'remove-member')}>Remove sender from group</button>
            </div>
          )}
        </article>
      ))}
    </Panel>
  );
}

function Coins({ canAct, economy }: { canAct: boolean; economy: Data['economy'] }) {
  const [q, setQ] = useState('');
  const [found, setFound] = useState<{ id: string; username: string; displayName: string }[]>([]);
  const [pick, setPick] = useState<{ id: string; username: string; displayName: string } | null>(null);
  const [ledger, setLedger] = useState<{ balance: number; entries: { id: number; delta: number; balance_after: number; kind: string; detail: string; at: number; by: string | null }[] } | null>(null);
  const [delta, setDelta] = useState('');
  const [reason, setReason] = useState('');
  const load = async (u: { id: string }) => setLedger(await api(`/admin/mp/coins?userId=${encodeURIComponent(u.id)}`));
  return (
    <Panel title="Ilm Coins">
      {economy.length > 0 && <p className="fine">Students (not staff or test accounts): {economy.map((e) => `${KIND[e.kind] ?? e.kind}: ${e.n} (${e.total > 0 ? '+' : ''}${e.total})`).join(' · ')}</p>}
      <form className="row" onSubmit={async (e) => { e.preventDefault(); const r = await api<{ items: { id: string; username: string; displayName: string }[] }>(`/admin/players?q=${encodeURIComponent(q)}`); setFound(r.items); }}>
        <Text label="Find a student" value={q} onChange={setQ} placeholder="username, name or email" className="grow" /><button className="btn">Search</button>
      </form>
      {found.length > 0 && <ul className="plain">{found.slice(0, 8).map((u) => <li key={u.id}><button className="link" onClick={() => { setPick(u); void load(u); }}>{u.displayName} (@{u.username})</button></li>)}</ul>}
      {pick && ledger && (
        <>
          <h3>{pick.displayName} · {ledger.balance} coins</h3>
          <table className="grid"><thead><tr><th>When</th><th>What</th><th>Coins</th><th>Balance</th><th>By</th></tr></thead>
            <tbody>{ledger.entries.map((e) => <tr key={e.id}><td>{fmtDate(e.at)}</td><td>{KIND[e.kind] ?? e.kind}{(() => { try { const d = JSON.parse(e.detail); return d.name ? `: ${d.name}` : d.reason ? ` — ${d.reason}` : ''; } catch { return ''; } })()}</td><td>{e.delta > 0 ? '+' : ''}{e.delta}</td><td>{e.balance_after}</td><td>{e.by ?? '—'}</td></tr>)}</tbody></table>
          {canAct && (
            <div className="row">
              <Text label="Correction (+ or −)" type="number" value={delta} onChange={setDelta} />
              <Text label="Reason (required, audited)" value={reason} onChange={setReason} className="grow" />
              <button className="btn primary" disabled={!delta || !reason.trim()} onClick={async () => { try { const r = await api<{ balance: number }>('/admin/mp/coins', { body: { userId: pick.id, delta: Number(delta), reason } }); notify(`Balance is now ${r.balance}.`); setDelta(''); setReason(''); void load(pick); } catch (e) { notify((e as Error).message, 'err'); } }}>Apply correction</button>
            </div>
          )}
        </>
      )}
    </Panel>
  );
}
