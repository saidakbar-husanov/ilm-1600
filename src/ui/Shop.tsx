// The city shop: Ilm Coins balance, blasters for the opt-in arena, car rentals, inventory and history.
import { useEffect, useRef, useState } from 'react';
import type { MpClient } from '../mp/client';
import { newRequestId } from '../mp/client';
import { useMp } from './Friends';
import { Icon, Sheet, toast } from './common';

type ShopData = Awaited<ReturnType<MpClient['shop']>> & { rates?: Record<string, number> };
type Ledger = Awaited<ReturnType<MpClient['ledger']>>;
type Pending = { kind: 'buy'; id: string; name: string; price: number; detail: string; requestId: string } | { kind: 'rent'; id: string; name: string; price: number; detail: string; requestId: string };

const KIND_LABEL: Record<string, string> = { 'reward.mission': 'Mission reward', 'reward.coop': 'Team mission reward', 'shop.buy': 'Bought', 'shop.rent': 'Car rental', 'shop.refund': 'Refund — car returned by a game update', correction: 'Correction by staff' };
const EFFECT_LABEL: Record<string, string> = { plain: 'Classic splash', trail: 'Comet trail', sparkle: 'Aurora sparkle' };

export function ShopSheet({ mp, city, onClose, onEnterArena }: { mp: MpClient; city: string; onClose: () => void; onEnterArena: () => void }) {
  useMp(mp);
  const [data, setData] = useState<ShopData | null>(null);
  const [ledger, setLedger] = useState<Ledger | null>(null);
  const [tab, setTab] = useState<'shop' | 'history'>('shop');
  const [pending, setPending] = useState<Pending | null>(null);
  const [busy, setBusy] = useState(false);
  const load = () => { mp.shop().then(setData).catch((e) => toast((e as Error).message)); mp.ledger().then(setLedger).catch(() => undefined); };
  useEffect(load, []); // eslint-disable-line react-hooks/exhaustive-deps
  const confirm = async () => {
    if (!pending || busy) return;
    setBusy(true);
    try {
      // The same request id is reused if this is clicked twice: the server charges once.
      if (pending.kind === 'buy') { const r = await mp.buy(pending.id, pending.requestId); toast(r.repeated ? 'Already bought — you were not charged again.' : `You bought the ${pending.name}.`); }
      else { const r = await mp.rent(pending.id, pending.requestId, city); toast(r.car ? `Your ${pending.name} is ready, and you’re in the driver’s seat. Friends can ride along from the Friends menu.` : 'Rental confirmed.'); onClose(); }
      setPending(null);
      load();
    } catch (e) { toast((e as Error).message); } finally { setBusy(false); }
  };
  const myCar = mp.allCars().find((c) => c.ownerId === mp.you);
  return (
    <Sheet title="City shop" onClose={onClose} wide>
      <div className="shop-head">
        <span className="coins"><Icon name="coin" /> <strong>{data?.coins ?? mp.coins}</strong> Ilm Coins</span>
        <div className="seg-group" role="tablist">
          <button role="tab" aria-selected={tab === 'shop'} className={`seg ${tab === 'shop' ? 'on' : ''}`} onClick={() => setTab('shop')}>Shop</button>
          <button role="tab" aria-selected={tab === 'history'} className={`seg ${tab === 'history' ? 'on' : ''}`} onClick={() => setTab('history')}>History</button>
        </div>
      </div>
      <p className="fine">Earn coins by solving SAT questions for the first time, finishing missions, teamwork, and fixing a skill you missed before. Coins are only for fun extras: they never change your levels, XP or credit, and missions and the map are always free.</p>
      {tab === 'shop' ? (
        !data ? <p>Loading…</p> : (
          <>
            {data.cars.length > 0 && (
              <section>
                <h3>Rent a car <span className="fine">· {data.rentalMinutes} minutes</span></h3>
                {myCar || data.rental ? (
                  <p className="callout">You have a car out{myCar ? ` (${myCar.name}, back in ${Math.max(0, Math.round((myCar.endsAt - Date.now()) / 60000))} min)` : ''}. {myCar && <button className="btn sm" onClick={async () => { const r = await mp.request({ t: 'car.return', rentalId: myCar.rentalId }); toast(r.ok ? 'Car returned.' : r.error); load(); }}>Return it now</button>}</p>
                ) : (
                  <div className="shop-grid">
                    {data.cars.map((c) => (
                      <article key={c.id} className="shop-item">
                        <span className="car-swatch" style={{ background: c.color }}><Icon name="car" /></span>
                        <strong>{c.name}</strong>
                        <span className="fine">{c.seats} seats · {data.rentalMinutes} min · friends ride free</span>
                        <button className="btn" disabled={(data.coins ?? 0) < c.price} onClick={() => setPending({ kind: 'rent', id: c.id, name: c.name, price: c.price, detail: `${c.seats} seats for ${data.rentalMinutes} minutes. Only you are charged; group members can ride with you.`, requestId: newRequestId() })}>Rent · {c.price} coins</button>
                      </article>
                    ))}
                  </div>
                )}
              </section>
            )}
            {data.items.length > 0 && (
              <section>
                <h3>Arcade blasters</h3>
                <p className="fine">For blaster tag in the arena only — every blaster plays the same; pricier ones just look different.</p>
                <div className="shop-grid">
                  {data.items.map((i) => {
                    const owned = data.owned.includes(i.id);
                    return (
                      <article key={i.id} className={`shop-item ${owned ? 'owned' : ''}`}>
                        <span className="blaster-swatch" style={{ background: i.color }}><Icon name="blaster" /></span>
                        <strong>{i.name}</strong>
                        <span className="fine">{EFFECT_LABEL[i.effect] ?? i.effect}</span>
                        {owned ? <span className="badge host">Yours</span> : <button className="btn" disabled={(data.coins ?? 0) < i.price} onClick={() => setPending({ kind: 'buy', id: i.id, name: i.name, price: i.price, detail: 'Use it in the blaster arena. It never affects SAT progress.', requestId: newRequestId() })}>Buy · {i.price} coins</button>}
                      </article>
                    );
                  })}
                </div>
                {data.owned.length > 0 && (mp.group ? <button className="btn primary" onClick={onEnterArena}>Go to the blaster arena</button> : <p className="fine">Join a group to play blaster tag with friends.</p>)}
              </section>
            )}
            {!data.cars.length && !data.items.length && <p>The shop is closed right now.</p>}
          </>
        )
      ) : (
        <section>
          <h3>Your coin history</h3>
          {!ledger ? <p>Loading…</p> : ledger.entries.length === 0 ? <p className="fine">Nothing yet. Finish a mission to earn your first coins.</p> : (
            <table className="ledger">
              <thead><tr><th>When</th><th>What</th><th className="num">Coins</th><th className="num">Balance</th></tr></thead>
              <tbody>{ledger.entries.map((e) => <tr key={e.id}><td>{new Date(e.at).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</td><td>{KIND_LABEL[e.kind] ?? e.kind}{typeof e.detail.name === 'string' ? `: ${e.detail.name}` : ''}{typeof e.detail.reason === 'string' ? ` — ${e.detail.reason}` : ''}</td><td className={`num ${e.delta > 0 ? 'ok' : ''}`}>{e.delta > 0 ? '+' : ''}{e.delta}</td><td className="num">{e.balance_after}</td></tr>)}</tbody>
            </table>
          )}
        </section>
      )}
      {pending && (
        <div className="scrim" onClick={() => !busy && setPending(null)}>
          <div className="sheet confirm-dlg" role="dialog" aria-modal="true" aria-label="Confirm purchase" onClick={(e) => e.stopPropagation()}>
            <h3>{pending.kind === 'rent' ? `Rent the ${pending.name}?` : `Buy the ${pending.name}?`}</h3>
            <p><strong>{pending.price} Ilm Coins</strong> · you’ll have {(data?.coins ?? 0) - pending.price} left.</p>
            <p className="fine">{pending.detail}</p>
            <div className="row end"><button className="btn ghost" disabled={busy} onClick={() => setPending(null)}>Cancel</button><button className="btn primary" disabled={busy} onClick={confirm}>{busy ? 'Working…' : pending.kind === 'rent' ? 'Rent it' : 'Buy it'}</button></div>
          </div>
        </div>
      )}
    </Sheet>
  );
}

/** While in a car: who is in it, time left, and the controls for leaving, driving and handing over. */
export function CarPanel({ mp, rentalId, touch, onExit }: { mp: MpClient; rentalId: string; touch: boolean; onExit: () => void }) {
  useMp(mp);
  const car = mp.allCars().find((c) => c.rentalId === rentalId);
  const [now, setNow] = useState(Date.now());
  const [open, setOpen] = useState(false);
  const start = useRef(Date.now());
  useEffect(() => { const h = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(h); }, []);
  if (!car) return null;
  const me = mp.you;
  const driver = car.seats[0]?.id === me;
  const owner = car.ownerId === me;
  const passengers = car.seats.slice(1).filter((x): x is { id: string; name: string } => !!x);
  const left = Math.max(0, Math.round((car.endsAt - now) / 1000));
  const act = async (m: Record<string, unknown>) => { const r = await mp.request({ ...m, rentalId }); if (!r.ok) toast(r.error); };
  // Touch screens: one line until opened, so the road stays visible.
  if (touch && !open) return (
    <button className="car-panel touch mini" onClick={() => setOpen(true)} aria-expanded={false} aria-label={`${car.name}: ${Math.floor(left / 60)} minutes left, ${car.seats.filter(Boolean).length} of ${car.seats.length} seats. Show seats and options.`}>
      <strong>{car.name}</strong> · {Math.floor(left / 60)}:{String(left % 60).padStart(2, '0')} · {car.seats.filter(Boolean).length}/{car.seats.length} seats ▾
    </button>
  );
  return (
    <div className={`car-panel ${touch ? 'touch' : ''}`} role="region" aria-label="Car">
      <p><strong>{car.name}</strong> · <span className="fine">{Math.floor(left / 60)}:{String(left % 60).padStart(2, '0')} left · {Math.round((now - start.current) / 1000)} s driving</span>{touch && <button className="btn ghost sm" onClick={() => setOpen(false)} aria-label="Hide car details">▴</button>}</p>
      <ul className="plain seats">{car.seats.map((s2, i) => <li key={i} className={s2 ? '' : 'empty'}>{i === 0 ? 'Driver' : `Seat ${i + 1}`}: {s2 ? (s2.id === me ? 'You' : s2.name) : 'free'}</li>)}</ul>
      {driver && <p className="fine car-hint">Slow down near crossings — officers are watching.</p>}
      <div className="row">
        <button className="btn sm" onClick={async () => { await act({ t: 'car.exit' }); onExit(); }}>Get out</button>
        {!driver && owner && !car.seats[0] && <button className="btn sm" onClick={() => act({ t: 'car.drive' })}>Drive</button>}
        {driver && passengers.map((p) => <button key={p.id} className="btn sm" onClick={() => act({ t: 'car.handover', to: p.id })}>Let {p.name} drive</button>)}
        {owner && <button className="btn ghost sm" onClick={async () => { await act({ t: 'car.return' }); onExit(); }}>Return car</button>}
      </div>
    </div>
  );
}
