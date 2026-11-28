// The Tashkent Braking Test: two measured runs on the closed course. One student drives, the other records
// what the game measured (speed at the first brake input, distance until the car stops); then they swap.
// With the mission panel closed, a small chip keeps the table and the Record button on screen.
import { useEffect } from 'react';
import type { MissionRun } from '../engine/types';
import type { MpClient } from '../mp/client';
import { useMp } from './Friends';
import { toast } from './common';

export interface BrakeState {
  key: string; participants: { id: string; name: string }[]; drivers: [string, string];
  runs: { driver: string; driverName: string; speed: string; distance: string }[];
  pending: { driver: string; driverName: string; speed: string; distance: string } | null; done: boolean;
}

function useBrake(mp: MpClient | null, run: MissionRun): BrakeState | null {
  useMp(mp);
  useEffect(() => { if (mp) void mp.request({ t: 'brake.get', runId: run.id }); }, [mp, run.id]);
  // The driver's own measurement goes to the server as soon as the car stops on the braking strip.
  useEffect(() => {
    if (!mp) return;
    const h = (e: Event) => {
      const d = (e as CustomEvent).detail as { onStrip: boolean; speedKmh: number; distanceM: number; durationS: number };
      if (!d.onStrip) return;
      void mp.request({ t: 'brake.run', runId: run.id, speedKmh: d.speedKmh, distanceM: d.distanceM, durationS: d.durationS }).then((r) => { if (!r.ok) toast(r.error); });
    };
    window.addEventListener('ilm-brake-run', h);
    return () => window.removeEventListener('ilm-brake-run', h);
  }, [mp, run.id]);
  return mp?.brake && mp.brake.runId === run.id ? (mp.brake.state as BrakeState) : null;
}

const roles = (st: BrakeState) => {
  const i = Math.min(1, st.runs.length);
  const driver = st.drivers[i];
  const recorder = st.participants.length >= 2 ? st.participants.find((p) => p.id !== driver)?.id ?? driver : driver;
  const name = (id: string) => st.participants.find((p) => p.id === id)?.name ?? '';
  return { i, driver, recorder, driverName: name(driver), recorderName: name(recorder) };
};

function Table({ st }: { st: BrakeState }) {
  return (
    <table className="grid brake-table">
      <caption>Measurements from the game simulation</caption>
      <thead><tr><th>Run</th><th>Driver</th><th>Speed when braking began</th><th>Stopping distance</th></tr></thead>
      <tbody>
        {[0, 1].map((i) => { const r = st.runs[i]; return <tr key={i}><td>{i + 1}</td><td>{r?.driverName ?? '—'}</td><td>{r ? `${r.speed} km/h` : '—'}</td><td>{r ? `${r.distance} m` : '—'}</td></tr>; })}
      </tbody>
    </table>
  );
}

export function BrakingStep({ mp, run, setCanNext, onDrive }: { mp: MpClient | null; run: MissionRun; setCanNext: (v: boolean) => void; onDrive: () => void }) {
  const st = useBrake(mp, run);
  useEffect(() => { const h = setTimeout(() => setCanNext(!!st?.done), 0); return () => clearTimeout(h); }, [st?.done, setCanNext]);
  if (!mp) return <p className="note">The braking test needs the online game (two students on the driving course).</p>;
  if (!st) return <p className="fine">Loading the braking test…</p>;
  const r = roles(st);
  const meDrive = r.driver === mp.you, meRecord = r.recorder === mp.you;
  const inCourseCar = mp.allCars().some((c) => c.kind === 'course' && c.seats[0]?.id === mp.you);
  return (
    <div className="braking">
      <Table st={st} />
      {st.done ? (
        <p className="callout ok">Both runs recorded. Next: two questions built from your own numbers.</p>
      ) : (
        <>
          <p><strong>Run {r.i + 1}:</strong> {meDrive ? 'you drive' : `${r.driverName} drives`}{st.participants.length >= 2 ? `, ${meRecord ? 'you record' : `${r.recorderName} records`}` : ' and records'}.</p>
          {st.pending ? (
            <div className="callout">
              <p>The game measured <strong>{st.pending.speed} km/h</strong> when braking began and a stopping distance of <strong>{st.pending.distance} m</strong>.</p>
              <div className="row">
                {meRecord ? <button className="btn primary" onClick={() => void mp.request({ t: 'brake.record', runId: run.id }).then((x) => { if (!x.ok) toast(x.error); })}>Record this run</button> : <span className="fine">Waiting for {r.recorderName} to record it…</span>}
                <button className="btn ghost sm" onClick={() => void mp.request({ t: 'brake.retry', runId: run.id })}>Discard and drive again</button>
              </div>
            </div>
          ) : meDrive ? (
            <>
              <p className="fine">Drive along the braking strip (the lane with the distance boards), reach about 30–60 km/h, and brake at the red BRAKE board. Keep the brake held until the car stops — the game measures from your first brake input.</p>
              <div className="row">
                {!inCourseCar && <button className="btn primary" onClick={() => void mp.request({ t: 'car.course' }).then((x) => { if (x.ok) { onDrive(); toast('Your course car is at the start bays. Drive to the braking strip.'); } else toast(x.error); })}>Get a course car</button>}
                <button className="btn" onClick={onDrive}>{inCourseCar ? 'Drive now' : 'Hide the panel'}</button>
              </div>
            </>
          ) : (
            <p className="fine">Watch the run (you can ride along from the Friends menu). When the car stops, the reading appears here for you to record.</p>
          )}
        </>
      )}
    </div>
  );
}

/** With the mission panel closed: the table, whose turn it is, and the Record button. */
export function BrakeChip({ mp, run, onOpen }: { mp: MpClient; run: MissionRun; onOpen: () => void }) {
  const st = useBrake(mp, run);
  if (!st) return null;
  const r = roles(st);
  return (
    <aside className="brake-chip" aria-label="Braking test">
      <strong>Braking test</strong>
      <span className="fine">{st.done ? 'Both runs recorded' : `Run ${r.i + 1}: ${r.driver === mp.you ? 'you drive' : `${r.driverName} drives`}`}</span>
      {st.runs.map((x, i) => <span key={i} className="fine">Run {i + 1}: {x.speed} km/h → {x.distance} m</span>)}
      {st.pending && <span>Measured: <b>{st.pending.speed} km/h → {st.pending.distance} m</b></span>}
      <div className="row">
        {st.pending && r.recorder === mp.you && <button className="btn primary sm" onClick={() => void mp.request({ t: 'brake.record', runId: run.id }).then((x) => { if (!x.ok) toast(x.error); })}>Record this run</button>}
        <button className="btn sm" onClick={onOpen}>Open the mission</button>
      </div>
    </aside>
  );
}
