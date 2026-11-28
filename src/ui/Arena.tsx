// Blaster tag: a reticle, an energy meter, team scores, the warm-up targets and the way out.
// Your own pulse appears the instant you fire (with its predicted impact on cover); a tag only counts,
// and only shows as a tag, once the server has checked it.
import { useEffect, useRef, useState } from 'react';
import { ARENA, BLASTER, rayCircle, rayCover } from '../content/arena-layout';
import { TEAM_COLOR, type ImpactKind } from '../gfx/arenaFx';
import type { World } from '../gfx/world';
import { newRequestId, type MpClient } from '../mp/client';
import { sound } from '../audio/sound';
import { useMp } from './Friends';
import { Icon } from './common';

const SYMBOL = { A: '▲', B: '●' } as const;
const TEAM_NAME = { A: 'Orange', B: 'Teal' } as const;

export interface ArenaCtl {
  st: { energy: number; hitMarkAt: number; taggedAt: number; lowAt: number; skipped: boolean };
  frame: (w: World, dt: number) => void;
  fire: (w: World | null | undefined) => void;
}

export function createArena(mp: MpClient, opts: { onTagged: (by: string) => void; onTag: (who: string) => void; reducedFlash: () => boolean }): ArenaCtl {
  const st = { energy: BLASTER.energyMax, hitMarkAt: 0, taggedAt: 0, lowAt: 0, skipped: false };
  const mine = new Map<string, ImpactKind>();
  let seen = 0, seenResp = 0, placedAt = 0, lastShot = 0;
  const frame = (w: World, dt: number) => {
    w.aimMode = true;
    const fx = w.arenaFx(opts.reducedFlash());
    st.energy = Math.min(BLASTER.energyMax, st.energy + BLASTER.regen * dt);
    if (mp.denied) { st.energy = Math.min(st.energy, mp.denied.at > performance.now() - 2000 ? 0 : st.energy); mp.denied = null; }
    // Blasters in hand, in team colours.
    w.setBlaster('me', mp.arenaTeam);
    for (const p of mp.arena?.players ?? []) if (p.id !== mp.you) w.setBlaster(p.id, p.team);
    // Entering (or coming back after a dropped connection): start on the team's spawn pad, facing the court.
    if (mp.arenaSpawn && mp.arenaSpawnAt > placedAt) { placedAt = mp.arenaSpawnAt; w.teleportTo(mp.arenaSpawn.x, mp.arenaSpawn.z, mp.arenaTeam === 'A' ? Math.PI / 2 : -Math.PI / 2); }
    for (const sh of mp.shots) {
      if (sh.at <= seen) continue;
      const kind = (sh.impact?.kind ?? 'none') as ImpactKind;
      if (sh.from === mp.you) {
        // Confirmation of our own pulse: a tag shows only now; a surprise (lag) result is drawn too.
        if (kind === 'player') { fx.impact('player', sh.impact.x, sh.impact.z, sh.h, TEAM_COLOR[sh.team]); sound.tag(true); st.hitMarkAt = performance.now(); if (sh.hit) opts.onTag(sh.hit); }
        else if (mine.get(sh.sid) !== kind && kind !== 'none') { fx.impact(kind, sh.impact.x, sh.impact.z, sh.h); if (kind === 'target') sound.targetHit(sh.impact.x, sh.impact.z); else sound.surfaceHit(sh.impact.x, sh.impact.z, kind as 'concrete'); }
        mine.delete(sh.sid);
      } else {
        sound.fire(sh.x, sh.z, false);
        fx.fire(sh.x, sh.z, sh.h, sh.dist, TEAM_COLOR[sh.team], () => {
          fx.impact(kind, sh.impact.x, sh.impact.z, sh.h, TEAM_COLOR[sh.team]);
          if (kind === 'target') sound.targetHit(sh.impact.x, sh.impact.z);
          else if (kind === 'concrete' || kind === 'metal' || kind === 'shield') sound.surfaceHit(sh.impact.x, sh.impact.z, kind);
        });
        if (sh.hit === mp.you) { sound.tag(false); st.taggedAt = performance.now(); opts.onTagged(sh.from); }
      }
    }
    if (mp.shots.length) seen = Math.max(seen, ...mp.shots.map((x) => x.at));
    for (const r of mp.respawns) if (r.at > seenResp && r.uid === mp.you) w.teleportTo(r.x, r.z, mp.arenaTeam === 'A' ? Math.PI / 2 : -Math.PI / 2);
    if (mp.respawns.length) seenResp = Math.max(seenResp, ...mp.respawns.map((x) => x.at));
  };
  const fire = (w: World | null | undefined) => {
    if (!w) return;
    const me = mp.arena?.players.find((p) => p.id === mp.you);
    if (me && !me.alive) return;
    const now = performance.now();
    if (st.energy < BLASTER.cost || now - lastShot < BLASTER.minGap * 1000) { st.lowAt = now; sound.ui('error'); return; }
    st.energy -= BLASTER.cost; lastShot = now;
    const h = w.aimHeading(), x = w.player.x, z = w.player.z;
    // Predict locally with the same shapes the server uses, so cover reacts at once.
    const wall = rayCover(x, z, h, BLASTER.range);
    let dist = wall?.dist ?? BLASTER.range, kind: ImpactKind = wall?.mat ?? 'none';
    for (const p of mp.arena?.players ?? []) {
      if (p.id === mp.you || p.team === mp.arenaTeam || !p.alive) continue;
      const pos = mp.positions.get(`arena:${p.id}`);
      if (!pos) continue;
      const d = rayCircle(x, z, h, pos.x, pos.z, BLASTER.playerR, BLASTER.range);
      if (d !== null && d < dist) { dist = d; kind = 'neutral'; }
    }
    for (const t of ARENA.targets) { const d = rayCircle(x, z, h, t.x, t.z, BLASTER.targetR, BLASTER.range); if (d !== null && d < dist) { dist = d; kind = 'target'; } }
    const sid = newRequestId();
    mine.set(sid, kind);
    const fx = w.arenaFx(opts.reducedFlash());
    const ix = x + Math.sin(h) * dist, iz = z + Math.cos(h) * dist;
    fx.fire(x, z, h, dist, TEAM_COLOR[mp.arenaTeam], () => {
      fx.impact(kind, ix, iz, h);
      if (kind === 'target') sound.targetHit(ix, iz);
      else if (kind === 'concrete' || kind === 'metal' || kind === 'shield') sound.surfaceHit(ix, iz, kind);
    });
    sound.fire(x, z, true);
    mp.send({ t: 'arena.fire', sid, h: Math.round(h * 1000) / 1000 });
  };
  return { st, frame, fire };
}

export function ArenaHud({ mp, ctl, world, onLeave, touch, reducedFlash }: { mp: MpClient; ctl: ArenaCtl; world: () => World | null | undefined; onLeave: () => void; touch: boolean; reducedFlash: boolean }) {
  useMp(mp);
  const [now, setNow] = useState(performance.now());
  useEffect(() => { const h = setInterval(() => setNow(performance.now()), 100); return () => clearInterval(h); }, []);
  // A short click on the court fires (dragging still looks around).
  const down = useRef<{ x: number; y: number; t: number } | null>(null);
  useEffect(() => {
    const pd = (e: PointerEvent) => { if ((e.target as HTMLElement)?.classList?.contains('city-canvas') && e.button === 0) down.current = { x: e.clientX, y: e.clientY, t: performance.now() }; };
    const pu = (e: PointerEvent) => { const d = down.current; down.current = null; if (d && Math.hypot(e.clientX - d.x, e.clientY - d.y) < 6 && performance.now() - d.t < 350) ctl.fire(world()); };
    window.addEventListener('pointerdown', pd); window.addEventListener('pointerup', pu);
    // Gamepad: the right trigger (or A) fires; the left stick walks, as in the city.
    let was = false, raf = 0;
    const poll = () => {
      const gp = typeof navigator !== 'undefined' && navigator.getGamepads ? [...(navigator.getGamepads() ?? [])].find((g) => g && g.connected) : null;
      const now2 = !!gp && ((gp.buttons[7]?.value ?? 0) > 0.5 || !!gp.buttons[0]?.pressed);
      if (now2 && !was) ctl.fire(world());
      was = now2; raf = requestAnimationFrame(poll);
    };
    raf = requestAnimationFrame(poll);
    return () => { window.removeEventListener('pointerdown', pd); window.removeEventListener('pointerup', pu); cancelAnimationFrame(raf); };
  }, [ctl, world]);
  const a = mp.arena;
  const me = a?.players.find((p) => p.id === mp.you);
  const left = a ? Math.max(0, Math.round((a.endsAt - Date.now()) / 1000)) : 0;
  const st = ctl.st;
  const energyPct = Math.round((st.energy / BLASTER.energyMax) * 100);
  const lowEnergy = st.energy < BLASTER.cost;
  const warm = mp.practice < 3 && !st.skipped && a?.state !== 'playing';
  const tagged = now - st.taggedAt < 450;
  return (
    <>
      <div className={`reticle ${now - st.hitMarkAt < 320 ? 'hit' : ''}`} aria-hidden="true"><span /><span /><span /><span /></div>
      {tagged && <div className={`tag-flash ${reducedFlash ? 'soft' : ''}`} aria-hidden="true" />}
      <aside className="arena-board" aria-label="Scoreboard">
        <p className="kicker">Blaster tag · {a?.state === 'playing' ? `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')} left · first to ${a.scoreLimit}` : a?.state === 'ended' ? 'Round over' : 'Waiting for a player on the other team'}</p>
        <div className="team-score" role="status" aria-label={`Orange ${a?.score.A ?? 0}, Teal ${a?.score.B ?? 0}`}>
          <span className="t a">{SYMBOL.A} Orange <b>{a?.score.A ?? 0}</b></span>
          <span className="t b"><b>{a?.score.B ?? 0}</b> Teal {SYMBOL.B}</span>
        </div>
        <ol className="plain">{(a?.players ?? []).slice().sort((x, y) => (x.team === y.team ? y.tags - x.tags : x.team < y.team ? -1 : 1)).map((p) => (
          <li key={p.id} className={p.id === mp.you ? 'me' : ''}><span className="sym" style={{ color: TEAM_COLOR[p.team] }}>{SYMBOL[p.team]}</span>{p.id === mp.you ? 'You' : p.name}<b>{p.tags}</b><span className="fine">{p.away ? 'reconnecting…' : p.alive ? `tagged ${p.tagged}×` : 'respawning'}</span></li>
        ))}</ol>
        {a?.state === 'ended' && <p className="result"><strong>{a.winner === 'draw' ? 'A draw!' : `${SYMBOL[a.winner as 'A']} ${TEAM_NAME[a.winner as 'A']} wins`}</strong> {a.score.A}–{a.score.B}</p>}
        <p className="fine">Just for fun: nothing here changes SAT progress.</p>
        <div className="row">
          {a?.state === 'ended' && <button className="btn sm" onClick={() => mp.request({ t: 'arena.again' })}>Play again</button>}
          <button className="btn sm" onClick={onLeave}>Leave the arena</button>
        </div>
      </aside>
      {warm && (
        <aside className="warmup" aria-label="Warm-up">
          <strong>Warm-up: hit a training target ({mp.practice}/3)</strong>
          <p className="fine">The bullseye targets stand along the west wall, by the orange end. Aim with the reticle; {touch ? 'tap Fire' : 'click or press F'}.</p>
          <button className="btn sm" onClick={() => { st.skipped = true; setNow(performance.now()); }}>Skip warm-up</button>
        </aside>
      )}
      <div className={`energy ${lowEnergy ? 'low' : ''}`} role="meter" aria-label="Blaster energy" aria-valuemin={0} aria-valuemax={100} aria-valuenow={energyPct}>
        <span style={{ width: `${energyPct}%` }} /><em>{lowEnergy ? 'Recharging…' : 'Energy'}</em>
      </div>
      <button className={`fire-btn ${touch ? 'touch' : ''}`} onClick={() => ctl.fire(world())} disabled={!!me && !me.alive} aria-label="Fire">
        <Icon name="blaster" size={22} /> {touch ? 'Fire' : 'Fire (F / click)'}
      </button>
    </>
  );
}
