// Blaster tag: a scoreboard, the fire button and the way out. Only players who joined are in the arena.
import { useEffect, useState } from 'react';
import type { World } from '../gfx/world';
import type { MpClient } from '../mp/client';
import { useMp } from './Friends';
import { Icon } from './common';

/** Turns server shot events into projectiles and handles this player's respawn. */
export function arenaFrame(mp: MpClient, onTagged: (by: string) => void, onTag: (who: string) => void) {
  let seenShots = 0, seenResp = 0, placedIn: World | null = null;
  return (w: World) => {
    // Entering the arena: start at the spawn point the server gave this player.
    if (placedIn !== w && mp.arenaSpawn) { placedIn = w; w.teleportTo(mp.arenaSpawn.x, mp.arenaSpawn.z, Math.atan2(-mp.arenaSpawn.x, -mp.arenaSpawn.z)); }
    for (const sh of mp.shots) {
      if (sh.at <= seenShots) continue;
      w.fireFx(sh.color, sh.effect, sh.x, sh.z, sh.h, sh.dist, !!sh.hit);
      if (sh.hit === mp.you) onTagged(sh.from);
      else if (sh.hit && sh.from === mp.you) onTag(sh.hit);
    }
    if (mp.shots.length) seenShots = Math.max(seenShots, ...mp.shots.map((x) => x.at));
    for (const r of mp.respawns) if (r.at > seenResp && r.uid === mp.you) w.teleportTo(r.x, r.z, w.player.heading);
    if (mp.respawns.length) seenResp = Math.max(seenResp, ...mp.respawns.map((x) => x.at));
  };
}

export function ArenaHud({ mp, onFire, onLeave, touch }: { mp: MpClient; onFire: () => void; onLeave: () => void; touch: boolean }) {
  useMp(mp);
  const [now, setNow] = useState(Date.now());
  useEffect(() => { const h = setInterval(() => setNow(Date.now()), 500); return () => clearInterval(h); }, []);
  const a = mp.arena;
  const me = a?.players.find((p) => p.id === mp.you);
  const left = a ? Math.max(0, Math.round((a.endsAt - now) / 1000)) : 0;
  const board = [...(a?.players ?? [])].sort((x, y) => y.tags - x.tags || x.tagged - y.tagged);
  return (
    <>
      <aside className="arena-board" aria-label="Scoreboard">
        <p className="kicker">Blaster tag · {a?.state === 'playing' ? `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')} left` : a?.state === 'ended' ? 'Round over' : 'Waiting for a second player'}</p>
        <ol className="plain">{board.map((p) => <li key={p.id} className={p.id === mp.you ? 'me' : ''}><span className="dot" style={{ background: p.color }} />{p.id === mp.you ? 'You' : p.name}<b>{p.tags}</b><span className="fine">tagged {p.tagged}×{p.alive ? '' : ' · respawning'}</span></li>)}</ol>
        <p className="fine">Just for fun: nothing here changes SAT progress.</p>
        <div className="row">
          {a?.state === 'ended' && <button className="btn sm" onClick={() => mp.request({ t: 'arena.again' })}>Play again</button>}
          <button className="btn sm" onClick={onLeave}>Leave the arena</button>
        </div>
      </aside>
      <button className={`fire-btn ${touch ? 'touch' : ''}`} onClick={onFire} disabled={!me?.alive || a?.state !== 'playing'} aria-label="Fire">
        <Icon name="blaster" size={22} /> {touch ? '' : 'Fire (F)'}
      </button>
    </>
  );
}
