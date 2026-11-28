import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { STUDENTS, STUDENT_BY_ID } from '../content/characters';
import { CITY_BY_ID, MISSIONS, SIGNATURE_BY_CITY } from '../content/cities';
import { t } from '../content/i18n';
import { activePack } from '../content/mentors';
import type { CompleteResult } from '../engine/game';
import { cityForLevel, isCityUnlocked, overallLevel } from '../engine/levels';
import { nextAction, type RouteStop } from '../engine/routes';
import { newId } from '../engine/rules';
import type { CityId, Section } from '../engine/types';
import { webgl2Available } from '../gfx/renderer';
import type { DriveEvent, Interactable, WorldNpc } from '../gfx/world';
import { AuthScreen, ChangePassword } from './Auth';
import { CharacterSelect } from './CharacterSelect';
import { Icon, Toasts, toast, useReducedMotion } from './common';
import { DevPreview } from './DevPreview';
import { useDeviceMode } from './device';
import { MissionRunner } from './MissionRunner';
import { Hud, Intro, LandmarkCard, MapSheet, MeSheet, MissionsSheet, TodaySheet, WordsSheet } from './Panels';
import { auth, createAccountStore, createDeviceStore, JourneyStore, serverAvailable, trackEvent, useJourney, type User } from './store';
import { TrialScreen } from './Trial';
import { sound } from '../audio/sound';
import { WorldView, type RemoteAvatar, type WorldHandle } from './WorldView';
import { lookFromAppearance, presetAppearance, type Appearance } from '../content/appearance';
import { MpClient } from '../mp/client';
import { ChatDock, FriendsSheet, useMp } from './Friends';
import { CharacterCreator } from './Creator';
import { CarPanel, ShopSheet } from './Shop';
import { ArenaHud, createArena } from './Arena';
import { BrakeChip } from './Braking';
import type { CarInfo } from './WorldView';
import { CITIES } from '../content/cities';

/** Set at build time: 'server' (accounts, scoring on the server) or 'demo' (saves on this device). */
declare const __ILM_MODE__: 'server' | 'demo';
const MODE: 'server' | 'demo' = typeof __ILM_MODE__ === 'undefined' ? 'demo' : __ILM_MODE__;

export function App() {
  const [hash, setHash] = useState(() => location.hash);
  const [phase, setPhase] = useState<'boot' | 'auth' | 'game' | 'error' | 'offline' | 'password'>('boot');
  const [store, setStore] = useState<JourneyStore | null>(null);
  const [user, setUser] = useState<User | null>(null);
  useEffect(() => { const on = () => setHash(location.hash); window.addEventListener('hashchange', on); return () => window.removeEventListener('hashchange', on); }, []);
  const dev = hash === '#dev';
  const enter = useCallback(async (u: User) => {
    if (u.mustChangePassword) { setUser(u); setPhase('password'); return; }
    try {
      const s = await createAccountStore();
      s.onSignedOut = () => { setStore(null); setUser(null); setPhase('auth'); };
      setUser(u);
      setStore(s);
      setPhase('game');
    } catch {
      setPhase('error');
    }
  }, []);
  useEffect(() => {
    if (dev || phase !== 'boot') return;
    if (MODE === 'demo') { setStore(createDeviceStore()); setPhase('game'); return; }
    (async () => {
      // The server build carries no answer keys, so it never falls back to a device-only demo.
      if (!(await serverAvailable())) { setPhase('offline'); return; }
      const u = await auth.me();
      if (u) await enter(u); else setPhase('auth');
    })();
  }, [dev, phase, enter]);
  if (dev) return <DevPreview />;
  if (phase === 'boot') return <div className="boot" role="status">Ilm 1600</div>;
  if (phase === 'auth') return <AuthScreen onDone={enter} />;
  if (phase === 'password' && user) return <ChangePassword user={user} onDone={enter} />;
  if (phase === 'offline') return <div className="boot"><p>Can’t reach the Ilm 1600 server. Check your connection and try again.</p><button className="btn primary" onClick={() => setPhase('boot')}>Try again</button></div>;
  if (phase === 'error' || !store) return <div className="boot"><p>Could not load your journey.</p><button className="btn" onClick={() => setPhase('boot')}>Try again</button></div>;
  return <Game store={store} user={user} onSignOut={async () => { await auth.signOut(); setStore(null); setUser(null); setPhase('auth'); }} />;
}

function autoLite(): boolean {
  if (!webgl2Available()) return true;
  const nav = navigator as Navigator & { deviceMemory?: number; connection?: { saveData?: boolean } };
  return (nav.deviceMemory ?? 8) <= 2 || !!nav.connection?.saveData;
}

function signatureLandmark(city: CityId) {
  return MISSIONS.find((m) => m.id === SIGNATURE_BY_CITY[city])!.landmark;
}

/** Mentors wait at the city's story mission; the other three students are around the city. */
function cityNpcs(city: CityId, playerId: string): WorldNpc[] {
  const pack = activePack();
  const sig = signatureLandmark(city);
  const others = CITY_BY_ID.get(city)!.landmarks.map((l) => l.id).filter((id) => id !== sig);
  const mentors: WorldNpc[] = (['sage', 'spark', 'challenger'] as const).map((role) => ({ id: role, name: pack.mentors[role].name, landmark: sig, role: 'mentor', look: pack.mentors[role].look }));
  const mates: WorldNpc[] = STUDENTS.filter((s) => s.id !== playerId).map((s, i) => ({ id: s.id, name: s.name, landmark: others[i % others.length], role: 'classmate', look: s.look }));
  return [...mentors, ...mates];
}

export function Game({ store, sandboxBanner, user, onSignOut }: { store: JourneyStore; sandboxBanner?: React.ReactNode; user?: User | null; onSignOut?: () => void }) {
  const state = useJourney(store);
  const ctx = useMemo(() => store.ctx(), [store, state]); // eslint-disable-line react-hooks/exhaustive-deps
  const lang = state.language;
  const reduced = useReducedMotion(state.settings.reducedMotion);
  const device = useDeviceMode(state.settings.device ?? 'auto');
  const [glFailed, setGlFailed] = useState(false);
  const lite = state.settings.liteMode === 'on' || (state.settings.liteMode === 'auto' && autoLite()) || glFailed;
  const phone = device === 'phone';
  const gfxSetting = state.settings.graphics ?? 'auto';
  const st0 = state.settings;
  useEffect(() => { sound.setVolumes({ vehicles: (st0.volVehicles ?? 80) / 100, arena: (st0.volArena ?? 80) / 100, ambience: (st0.volAmbience ?? 50) / 100, ui: (st0.volUi ?? 70) / 100 }); }, [st0.volVehicles, st0.volArena, st0.volAmbience, st0.volUi]);

  const startCity: CityId = isCityUnlocked(state, state.location.city) ? state.location.city : cityForLevel(overallLevel(state));
  const [city, setCity] = useState<CityId>(startCity);
  const [selected, setSelected] = useState<string | null>(null);
  const [npcIntro, setNpcIntro] = useState<{ name: string; line: string } | null>(null);
  const [sheet, setSheet] = useState<string | null>(null);
  // A team mission in progress reopens straight away after a reload or reconnect.
  const [runOpen, setRunOpen] = useState(() => { const r = state.activeRunId ? state.runs[state.activeRunId] : undefined; return !!(r?.coop && !r.completedAt); });
  const [trialId, setTrialId] = useState<string | null>(null);
  const [intro, setIntro] = useState(!state.onboarding.seenIntro && !state.activeRunId);
  const [choosing, setChoosing] = useState(false);
  const [objective, setObjective] = useState<string | null>(null);
  const [, tick] = useState(0);
  const world = useRef<WorldHandle | null>(null);
  const lastCarPose = useRef(0);
  const resumeOnArrive = useRef<string | null>(null);
  const startOnArrive = useRef<{ missionId: string; options?: RouteStop['options'] } | null>(null);
  useEffect(() => { document.documentElement.style.setProperty('--text-scale', String(state.settings.textScale)); }, [state.settings.textScale]);
  useEffect(() => { document.documentElement.classList.toggle('reduced', reduced); }, [reduced]);

  const student = STUDENT_BY_ID.get(state.settings.character as 'ruxshona') ?? STUDENTS[0];
  // Multiplayer (signed-in students only): group, chat, team missions and synced characters.
  const mp = useMemo(() => (store.mode === 'account' ? new MpClient() : null), [store]);
  useMp(mp);
  const graphics: 'low' | 'high' = gfxSetting !== 'auto' ? gfxSetting : (mp?.features.graphicsDefault && mp.features.graphicsDefault !== 'auto' ? mp.features.graphicsDefault : phone ? 'low' : 'high');
  const [profile, setProfile] = useState<{ appearance: Appearance | null; nameplate: 'display' | 'username'; displayName: string; username: string } | null>(null);
  const [chatOpen, setChatOpen] = useState(false);
  const [savingChar, setSavingChar] = useState(false);
  const [joinCode] = useState(() => { const c = new URLSearchParams(location.search).get('join'); if (c) history.replaceState(null, '', location.pathname + location.hash); return c; });
  useEffect(() => {
    if (!mp) return;
    mp.onState = () => { void store.refresh(); };
    mp.onToast = (text) => toast(text);
    mp.connect();
    // Read by automated tests and accessibility tools: the student's own live client.
    (globalThis as { __ilmMp?: MpClient }).__ilmMp = mp;
    mp.profile().then((p) => setProfile(p)).catch(() => undefined);
    return () => mp.close();
  }, [mp, store]);
  // An invite link skips the first-visit intro and opens the lobby once a character is chosen.
  useEffect(() => {
    if (!(joinCode && mp && state.settings.character && !choosing)) return;
    setIntro(false);
    if (!state.onboarding.seenIntro) store.dispatch({ type: 'markOnboarding', key: 'seenIntro' });
    setSheet('friends');
  }, [joinCode, mp, state.settings.character]); // eslint-disable-line react-hooks/exhaustive-deps
  const playerLook = useMemo(() => (profile?.appearance ? lookFromAppearance(profile.appearance) : { ...student.look, outfit: state.settings.avatar && state.settings.character ? state.settings.avatar : student.look.outfit }), [profile?.appearance, student, state.settings.avatar, state.settings.character]);
  const npcs = useMemo(() => cityNpcs(city, student.id), [city, student.id]);
  const activeRun = state.activeRunId ? state.runs[state.activeRunId] : undefined;
  const worldMode = !lite;

  // Journey analytics (account mode only; the server ignores test accounts).
  useEffect(() => { if (store.mode === 'account') trackEvent({ kind: 'city_enter', city, device, lang }); }, [city]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (store.mode === 'account' && glFailed) trackEvent({ kind: 'asset_error', city, device, lang, detail: '3D unavailable; switched to the light map' }); }, [glFailed]); // eslint-disable-line react-hooks/exhaustive-deps

  const sessionId = mp?.group?.session?.id;
  useEffect(() => { if (sessionId && sheet === 'friends' && mp?.group?.session?.participants.includes(mp.you)) setSheet(null); }, [sessionId]); // eslint-disable-line react-hooks/exhaustive-deps
  const inArena = !!mp?.arenaJoined;
  const seatOf = (uid: string) => mp?.allCars().find((c) => c.seats.some((x) => x?.id === uid));
  const remotes = (): RemoteAvatar[] => {
    if (!mp?.group) return [];
    if (inArena) return (mp.arena?.players ?? []).filter((p) => p.id !== mp.you).map((p) => {
      const m = mp.group!.members.find((x) => x.id === p.id);
      const a = m?.appearance ?? presetAppearance('sanjar');
      const pos = mp.positions.get(`arena:${p.id}`);
      return { id: p.id, name: p.name, look: lookFromAppearance(a), key: JSON.stringify(a), pos: pos ?? null, hidden: !p.alive };
    });
    return mp.group.members.filter((m) => m.id !== mp.you && m.online).map((m) => {
      const p = mp.positions.get(m.id);
      const a = m.appearance ?? presetAppearance('sanjar');
      return { id: m.id, name: m.name, look: lookFromAppearance(a), key: JSON.stringify(a), pos: p && p.city === city ? p : null, hidden: !!seatOf(m.id) };
    });
  };
  const myCar = mp ? seatOf(mp.you) : undefined;
  const carInfos = (): CarInfo[] => (mp && !inArena ? mp.allCars().filter((c) => c.city === city).map((c) => {
    const pose = mp.carPoses.get(c.rentalId) ?? { x: c.x, z: c.z, h: c.h, s: 0 };
    const mine = c.seats[0]?.id === mp.you ? 'driver' : c.seats.some((x, i) => i > 0 && x?.id === mp.you) ? 'passenger' : null;
    const names = c.seats.filter((x): x is { id: string; name: string } => !!x).map((x) => (x.id === mp.you ? 'You' : x.name));
    const free = c.seats.some((x, i) => !x && (i > 0 || c.ownerId === mp.you));
    return { id: c.rentalId, color: c.color, label: names.length ? `🚗 ${names.join(' · ')}` : c.kind === 'course' ? `🏁 ${c.ownerName}’s course car` : `🚗 ${c.ownerName}’s car`, pose, mine, canEnter: free, damage: c.damage };
  }) : []);
  const flashRef = useRef(false);
  flashRef.current = !!state.settings.reducedFlash;
  const [arenaCtl] = useState(() => (mp ? createArena(mp, { onTagged: (by) => toast(`Tagged by ${mp.memberName(by)}! Back in a moment.`), onTag: (who) => toast(`You tagged ${mp.memberName(who)}!`), reducedFlash: () => flashRef.current }) : undefined));
  const fire = () => arenaCtl?.fire(world.current?.world());
  useEffect(() => {
    if (!inArena) return;
    const key = (e: KeyboardEvent) => { if (e.key.toLowerCase() === 'f' && !(e.target as HTMLElement)?.closest?.('input, textarea')) fire(); };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [inArena]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!mp) return;
    mp.onCarEnd = (e) => { if (e.occupants.includes(mp.you)) { world.current?.leaveCar(true); toast(e.reason); } };
    mp.onCarRecovered = (e) => { world.current?.world()?.placeCar(e.rentalId, e.x, e.z, e.h); if (seatOf(mp.you)?.rentalId === e.rentalId) toast('Back on the road at a clear spot. Rental time and seats are unchanged.'); };
    mp.onCarImpact = (e) => { if (e.by !== mp.you) world.current?.world()?.carImpact(e.rentalId, e.strength, e.mat, e.x, e.z); };
  }, [mp]); // eslint-disable-line react-hooks/exhaustive-deps
  const exitCar = async () => {
    const seat = mp ? seatOf(mp.you) : undefined;
    world.current?.leaveCar();
    if (mp && seat) { const r = await mp.request({ t: 'car.exit', rentalId: seat.rentalId }); if (!r.ok) toast(r.error); }
  };
  const recoverCar = async () => {
    const seat = mp ? seatOf(mp.you) : undefined;
    const w = world.current?.world();
    if (!mp || !seat || !w) return;
    const pose = mp.carPoses.get(seat.rentalId) ?? { x: seat.x, z: seat.z };
    const cp = w.drive ? w.carPose(seat.rentalId) : null;
    const spot = w.recoveryFor(cp?.x ?? pose.x, cp?.z ?? pose.z);
    if (!spot) { toast('No clear road nearby.'); return; }
    const r = await mp.request({ t: 'car.recover', rentalId: seat.rentalId, x: Math.round(spot.x * 100) / 100, z: Math.round(spot.z * 100) / 100, h: Math.round(spot.h * 1000) / 1000 });
    if (!r.ok) toast(r.error);
  };
  const lastFlags = useRef(0);
  const sendCarPose = (id: string, cp: { x: number; z: number; h: number; s: number; st?: number; f?: number }) => {
    if (!mp) return;
    const t = performance.now();
    // 10 updates a second, and at once when a light changes (brake lights show before the car stops).
    if (t - lastCarPose.current < 100 && (cp.f ?? 0) === lastFlags.current) return;
    lastCarPose.current = t; lastFlags.current = cp.f ?? 0;
    mp.send({ t: 'car.pose', rentalId: id, x: Math.round(cp.x * 100) / 100, z: Math.round(cp.z * 100) / 100, h: Math.round(cp.h * 1000) / 1000, s: Math.round(cp.s * 10) / 10, st: Math.round((cp.st ?? 0) * 100) / 100, f: cp.f ?? 0, city });
  };
  const onDriveEvent = (e: DriveEvent) => {
    const seat = mp ? seatOf(mp.you) : undefined;
    if (e.type === 'impact' && mp && seat && e.strength >= 0.18) mp.send({ t: 'car.impact', rentalId: seat.rentalId, strength: Math.round(e.strength * 100) / 100, side: e.side, mat: e.mat, other: e.other, x: Math.round(e.x * 10) / 10, z: Math.round(e.z * 10) / 10 });
    if (e.type === 'course') { toast(`🏁 ${e.text}`, e.ok ? 'level' : undefined); sound.ui(e.ok ? 'confirm' : 'warn'); }
    if (e.type === 'brake-run') window.dispatchEvent(new CustomEvent('ilm-brake-run', { detail: e }));
  };
  const leaveArena = async () => { if (!mp) return; await mp.request({ t: 'arena.leave' }); mp.leaveArenaHere(); };
  const openTeamRun = () => {
    const sid = mp?.group?.session?.id;
    const run = Object.values(state.runs).find((r) => r.coop?.session === sid);
    if (!run) { void store.refresh(); toast('Loading your part of the mission…'); return; }
    if (run.city !== city) setCity(run.city);
    setSheet(null);
    setRunOpen(true);
  };
  // Missions started elsewhere (developer preview) open the runner too.
  const lastRun = useRef(state.activeRunId);
  useEffect(() => {
    if (state.activeRunId && state.activeRunId !== lastRun.current && activeRun && !activeRun.completedAt) {
      if (activeRun.city !== city) setCity(activeRun.city);
      setIntro(false);
      setRunOpen(true);
    }
    lastRun.current = state.activeRunId;
  }, [state.activeRunId]); // eslint-disable-line react-hooks/exhaustive-deps

  const start = async (missionId: string, options?: RouteStop['options']) => {
    const def = MISSIONS.find((m) => m.id === missionId)!;
    if (activeRun && !activeRun.completedAt && activeRun.missionId === missionId) { setRunOpen(true); setSheet(null); setSelected(null); return; }
    if (activeRun && !activeRun.completedAt) toast(`Left “${activeRun.title}”. Your answers there are kept.`);
    const r = await store.dispatch({ type: 'startMission', missionId, runId: newId('run'), options });
    if (!r.ok) { toast(r.error); return; }
    setSheet(null);
    setSelected(null);
    setObjective(null);
    if (def.city !== city) setCity(def.city);
    setRunOpen(true);
    if (!state.onboarding.seenIntro) store.dispatch({ type: 'markOnboarding', key: 'seenIntro' });
  };
  const startTrial = async (section: Section) => {
    const id = newId('trial');
    const r = await store.dispatch({ type: 'startTrial', section, trialRunId: id });
    if (!r.ok) { toast(r.error); return; }
    setSheet(null);
    setTrialId(id);
  };
  const travelCity = (c: CityId) => {
    setCity(c);
    setSelected(null);
    setSheet(null);
    setObjective(null);
    store.dispatch({ type: 'setLocation', city: c, landmark: CITY_BY_ID.get(c)!.hub });
  };
  const taxiTo = (lm: string) => {
    setSelected(null);
    setSheet(null);
    // Taking a taxi means getting out of a rented car first (the car stays parked for the group).
    const seat = mp ? seatOf(mp.you) : undefined;
    if (mp && seat) { world.current?.leaveCar(); void mp.request({ t: 'car.exit', rentalId: seat.rentalId }); }
    world.current?.teleport(lm);
    if (objective === lm) setObjective(null);
    store.dispatch({ type: 'setLocation', city, landmark: lm, pos: world.current?.position() });
    tick((n) => n + 1);
  };
  const onCompleted = (r: CompleteResult, unlock?: string) => {
    if (unlock) toast(`Unlocked: ${CITY_BY_ID.get(activeRun?.city ?? city)?.unlock.title ?? unlock}`, 'city');
    if (r.newActiveDay) toast(`Active day ${state.activeDays.length + 1} counted`, 'level');
  };
  const onInteract = (i: Interactable) => {
    if (runOpen || trialId || sheet) return;
    if (i.kind === 'car' && mp) {
      const c = mp.allCars().find((x) => x.rentalId === i.id);
      if (!c) return;
      void mp.request({ t: c.ownerId === mp.you && !c.seats[0] ? 'car.drive' : 'car.enter', rentalId: c.rentalId }).then((r) => { if (!r.ok) toast(r.error); });
      return;
    }
    if (inArena && i.landmark === 'arena-exit') { void leaveArena(); return; }
    if (i.kind === 'kiosk') { if (mp?.features.rentals) setSheet('shop'); else toast('Car rentals aren’t open right now.'); return; }
    if (i.kind === 'arena-gate') { if (mp?.features.arena) setSheet('shop'); else toast('The blaster arena is closed right now.'); return; }
    const mate = STUDENT_BY_ID.get(i.id as 'madina');
    const mentor = (['sage', 'spark', 'challenger'] as const).find((r) => r === i.id);
    setNpcIntro(i.kind === 'npc' ? { name: i.name ?? '', line: mate ? mate.greeting : mentor ? activePack().mentors[mentor].intro : '' } : null);
    setSelected(i.landmark);
    if (objective === i.landmark) setObjective(null);
  };
  const onArrive = (lm: string) => {
    if (lm !== objective) return;
    setObjective(null);
    store.dispatch({ type: 'setLocation', city, landmark: lm });
    if (resumeOnArrive.current) { resumeOnArrive.current = null; setRunOpen(true); return; }
    if (startOnArrive.current) { const s = startOnArrive.current; startOnArrive.current = null; start(s.missionId, s.options); return; }
    setSelected(lm);
  };

  const na = nextAction(state, ctx);
  const nextDef = na.missionId ? MISSIONS.find((m) => m.id === na.missionId) : undefined;
  const onNext = () => {
    if (na.kind === 'resume' && activeRun) { if (activeRun.city !== city) setCity(activeRun.city); setRunOpen(true); return; }
    if (nextDef && worldMode && nextDef.steps && nextDef.city === city && world.current && world.current.distanceTo(nextDef.landmark) > 45) {
      startOnArrive.current = { missionId: nextDef.id, options: na.options };
      setObjective(nextDef.landmark);
      toast(`Walk to the light — ${CITY_BY_ID.get(city)!.landmarks.find((l) => l.id === nextDef.landmark)?.name}. Or take a taxi.`);
      return;
    }
    if (na.missionId) start(na.missionId, na.options);
    else setSheet('today');
  };
  const nextLabel = na.kind === 'resume' ? t('continue') : na.label;
  const nextSub = na.kind === 'resume' && activeRun ? `${activeRun.title} · step ${activeRun.stepIndex + 1} of ${activeRun.steps.length}` : nextDef ? `${nextDef.title} · ~${nextDef.minutes} min` : undefined;
  const sigDone = state.completedMissions.includes(SIGNATURE_BY_CITY[city]);
  const showRunner = runOpen && activeRun && !trialId;
  const finishedRun = runOpen && !activeRun ? Object.values(state.runs).sort((a, b) => (b.completedAt ?? 0) - (a.completedAt ?? 0))[0] : undefined;
  const runnerRun = showRunner ? activeRun : finishedRun?.completedAt && Date.now() - finishedRun.completedAt < 3600_000 ? finishedRun : undefined;
  const viewKey = runnerRun && !runnerRun.completedAt ? `${runnerRun.id}:${runnerRun.stepIndex}` : '';
  useEffect(() => {
    if (store.mode !== 'account' || !runnerRun || runnerRun.completedAt) return;
    const step = runnerRun.steps[runnerRun.stepIndex];
    trackEvent({ kind: runnerRun.stepIndex === 0 ? 'mission_view' : 'step_view', city: runnerRun.city, missionId: runnerRun.missionId, step: step ? `${runnerRun.stepIndex + 1}:${step.kind}` : undefined, device, lang });
  }, [viewKey]); // eslint-disable-line react-hooks/exhaustive-deps
  const saveNote = store.mode === 'device' ? (store.status === 'unavailable' ? 'Demo — saving is unavailable in this browser' : 'Demo — saved on this device only') : store.mode === 'account' ? (store.status === 'offline' ? 'Offline — retrying' : `Saved to ${user?.displayName ?? 'your'} account`) : 'Developer preview · not saved';
  const firstVisit = !state.onboarding.seenIntro;
  const spawnLandmark = firstVisit ? signatureLandmark(city) : state.location.city === city && state.location.landmark ? state.location.landmark : CITY_BY_ID.get(city)!.hub;
  const spawn = !firstVisit && state.worldPos?.city === city ? state.worldPos : undefined;
  const cityName = (lm: string) => CITY_BY_ID.get(city)!.landmarks.find((l) => l.id === lm)?.name ?? lm;
  const needCharacter = !state.settings.character || choosing;
  const overlayOpen = !!(runnerRun || trialId || sheet || selected || needCharacter || intro);

  return (
    <div className={`game ${runnerRun || trialId ? 'running' : ''} ${lite ? 'lite' : 'world'} ${myCar && !inArena ? 'in-car' : ''} device-${device}`} data-device={device}>
      {sandboxBanner}
      {lite ? (
        <LiteCity cityId={city} state={state} selected={selected} onSelect={(lm) => setSelected(lm)} />
      ) : (
        <WorldView
          city={city} completed={sigDone} quality={graphics} device={device} reduced={reduced}
          paused={(phone && !!runnerRun) || !!trialId || needCharacter}
          overlay={!!(runnerRun || trialId || sheet || selected || intro)}
          playerLook={playerLook} npcs={npcs} spawn={spawn} spawnLandmark={spawnLandmark} objective={objective}
          onReady={(h) => { world.current = h; tick((n) => n + 1); }}
          onNear={() => undefined}
          onInteract={(i) => { if (!overlayOpen || selected) onInteract(i); }}
          onArrive={onArrive}
          onPosition={(lm, pos) => { if (!runnerRun) store.dispatch({ type: 'setLocation', city, landmark: lm, pos }); }}
          onFail={() => setGlFailed(true)}
          remotes={mp ? remotes : undefined}
          onMove={mp ? (x, z, h, sp) => mp.sendPos(inArena ? 'arena' : city, x, z, h, sp, inArena) : undefined}
          arena={inArena}
          police={!!mp?.features.police}
          onPolice={(e) => { toast(`👮 ${e.text}`); sound.ui('warn'); if (e.kind === 'reset') void recoverCar(); }}
          cars={mp ? carInfos : undefined}
          onCarPose={mp ? sendCarPose : undefined}
          drive={{ handling: mp?.features.handling ?? 'standard', intensity: mp?.features.intensity ?? 1, courseContact: !!mp?.features.course, reducedCamera: !!state.settings.reducedCamera || reduced }}
          onDriveEvent={onDriveEvent}
          onExitCar={() => void exitCar()}
          onRecover={() => void recoverCar()}
          showFps={!!state.settings.showFps}
          onFrame={inArena ? arenaCtl?.frame : undefined}
        />
      )}
      {inArena && mp && arenaCtl && <ArenaHud mp={mp} ctl={arenaCtl} world={() => world.current?.world()} touch={device !== 'laptop'} onLeave={leaveArena} reducedFlash={!!state.settings.reducedFlash} />}
      {myCar && mp && !inArena && <CarPanel mp={mp} rentalId={myCar.rentalId} touch={device !== 'laptop'} onExit={() => world.current?.leaveCar()} />}
      {mp?.features.preview && <div className="preview-banner" role="status">Staff preview — nothing is charged or saved</div>}
      {mp && activeRun && !activeRun.completedAt && !runOpen && activeRun.steps[activeRun.stepIndex]?.kind === 'braking' && <BrakeChip mp={mp} run={activeRun} onOpen={() => setRunOpen(true)} />}
      {!(runnerRun && phone) && !needCharacter && !inArena && (
        <Hud state={state} cityId={city} nextLabel={nextLabel} nextSub={nextSub} onNext={onNext} onSheet={setSheet} saveNote={saveNote}
          extraNav={mp ? [{ key: 'friends', icon: 'friends', label: 'Friends', badge: chatOpen ? 0 : mp.unread }, ...(mp.features.rentals || mp.features.arena ? [{ key: 'shop', icon: 'coin', label: 'Shop' }] : [])] : []} />
      )}
      {objective && worldMode && !runnerRun && (
        <button className="taxi" onClick={() => { const lm = objective; if (startOnArrive.current || resumeOnArrive.current) onArrive(lm); taxiTo(lm); }}><Icon name="map" size={16} /> Taxi to {cityName(objective)}</button>
      )}
      {selected && !runnerRun && (
        <LandmarkCard state={state} ctx={ctx} cityId={city} landmarkId={selected} npc={npcIntro} onStart={start} onClose={() => { setSelected(null); setNpcIntro(null); }}
          onTravel={(lm) => { if (worldMode) taxiTo(lm); else setSelected(lm); }} />
      )}
      {needCharacter && (
        <CharacterSelect current={state.settings.character} colour={state.settings.avatar} onCancel={state.settings.character ? () => setChoosing(false) : undefined}
          onPick={(id, colour) => { store.dispatch({ type: 'setSettings', patch: { character: id, avatar: colour } }); setChoosing(false); }} />
      )}
      {intro && !needCharacter && !runnerRun && <Intro state={state} store={store} player={student.name} onStart={() => { setIntro(false); start(SIGNATURE_BY_CITY[city]); }} onDismiss={() => { setIntro(false); store.dispatch({ type: 'markOnboarding', key: 'seenIntro' }); }} />}
      {sheet === 'friends' && mp && (
        <FriendsSheet mp={mp} lang={lang} unlockedCities={CITIES.filter((c) => isCityUnlocked(state, c.id)).map((c) => c.id)} hasCharacter={!!profile?.appearance} joinCode={joinCode}
          onClose={() => setSheet(null)} onCreator={() => setSheet('creator')} onOpenMission={openTeamRun}
          onMeet={worldMode ? (uid) => { const p = mp.positions.get(uid); if (!p || p.city !== city || !world.current) return false; world.current.teleportXY(p.x, p.z); return true; } : undefined} />
      )}
      {sheet === 'creator' && mp && profile && (
        <CharacterCreator initial={profile.appearance ?? presetAppearance(state.settings.character ?? 'ruxshona')} displayName={profile.displayName} username={profile.username} nameplate={profile.nameplate} saving={savingChar}
          onClose={() => setSheet(mp.group ? 'friends' : null)}
          onSave={async (a, np) => { setSavingChar(true); try { await mp.saveProfile(a, np); setProfile({ ...profile, appearance: a, nameplate: np }); toast('Character saved.'); setSheet('friends'); } catch (e) { toast((e as Error).message); } finally { setSavingChar(false); } }} />
      )}
      {mp && sheet !== 'friends' && sheet !== 'creator' && !needCharacter && <ChatDock mp={mp} lang={lang} touch={device !== 'laptop'} open={chatOpen} onOpen={setChatOpen} />}
      {sheet === 'shop' && mp && <ShopSheet mp={mp} city={city} onClose={() => setSheet(null)} onEnterArena={async () => { const seat = seatOf(mp.you); if (seat) { world.current?.leaveCar(); await mp.request({ t: 'car.exit', rentalId: seat.rentalId }); } const r = await mp.request({ t: 'arena.join' }); if (r.ok) setSheet(null); else toast(r.error); }} />}
      {sheet === 'map' && <MapSheet state={state} current={city} onTravel={travelCity} onClose={() => setSheet(null)} onLandmark={(lm) => { setSheet(null); if (worldMode) taxiTo(lm); else setSelected(lm); }} />}
      {sheet === 'today' && <TodaySheet state={state} ctx={ctx} store={store} onStart={start} onClose={() => setSheet(null)} />}
      {sheet === 'missions' && <MissionsSheet state={state} ctx={ctx} cityId={city} onStart={start} onClose={() => setSheet(null)} />}
      {sheet === 'words' && <WordsSheet state={state} store={store} onClose={() => setSheet(null)} />}
      {sheet === 'me' && <MeSheet state={state} store={store} user={user ?? null} onSignOut={onSignOut} onChangeCharacter={() => { setSheet(null); setChoosing(true); }} onClose={() => setSheet(null)} onStartTrial={startTrial} onStart={start} />}
      {runnerRun && (
        <MissionRunner key={runnerRun.id} store={store} state={state} runId={runnerRun.id} lang={lang} reduced={reduced} lite={lite} mp={mp}
          onClose={() => setRunOpen(false)} onFlyTo={() => undefined} onCompleted={onCompleted}
          travel={worldMode && world.current ? {
            distanceTo: (lm) => world.current?.distanceTo(lm) ?? 0,
            name: cityName,
            walk: (lm) => { resumeOnArrive.current = runnerRun.id; setObjective(lm); setRunOpen(false); },
            taxi: (lm) => taxiTo(lm),
          } : undefined} />
      )}
      {trialId && state.trialRuns[trialId] && <TrialScreen store={store} state={state} trialRunId={trialId} lang={lang} onClose={() => setTrialId(null)} />}
      <Toasts />
    </div>
  );
}

/** Lightweight map mode: no WebGL, every mission still playable. */
function LiteCity({ cityId, state, selected, onSelect }: { cityId: CityId; state: ReturnType<typeof useJourney>; selected: string | null; onSelect: (l: string) => void }) {
  const city = CITY_BY_ID.get(cityId)!;
  const here = state.location.city === cityId ? state.location.landmark : city.hub;
  return (
    <div className={`lite-city lite-${cityId}`}>
      <svg className="lite-skyline" viewBox="0 0 400 120" preserveAspectRatio="xMidYMax slice" aria-hidden="true">{SKYLINES[cityId]}</svg>
      <ul className="lite-landmarks" aria-label={`${city.name} landmarks`}>
        {city.landmarks.map((l) => (
          <li key={l.id}>
            <button className={`lite-lm ${selected === l.id ? 'on' : ''}`} onClick={() => onSelect(l.id)}>
              <strong>{l.name}</strong>
              <span className="fine">{l.blurb}</span>
              {here === l.id && <span className="you"><Icon name="me" size={14} /> You are here</span>}
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

const SKYLINES: Record<CityId, React.ReactNode> = {
  tashkent: <g className="sil"><path d="M0 120V96h30v-8h24v32zM60 120V78q30-34 60 0v42zM130 120V90h40v30zM180 120V60h40v60z" /><path d="M250 120l4-60h4l2-40 2 40h4l4 60z" /><circle cx="258" cy="66" r="7" /><path d="M300 120V86h70v34z" /></g>,
  astana: <g className="sil"><path d="M40 120l40-70 40 70zM150 120V70h6l8-30 8 30h6v50z" /><circle cx="164" cy="34" r="12" /><path d="M220 120V40h22v80zM250 120V58h20v62zM300 120q30-50 60 0z" /></g>,
  dubai: <g className="sil"><path d="M120 120V60l10-4V30l6-4V8l2-8 2 8v18l6 4v26l10 4v60zM40 120V70h20v50zM200 120V40h10v60h50V40h10v80zM300 120q10-90 40-60l-10 60z" /></g>,
  london: <g className="sil"><path d="M30 120V44l8-14 8 14v76zM70 120V90h80v30zM180 120q0-60 40-60t40 60z" /><circle cx="300" cy="70" r="40" fill="none" strokeWidth="3" /><path d="M350 120l14-110 14 110z" /></g>,
  newyork: <g className="sil"><path d="M20 120V60h20v60zM50 120V30h10V10h4v20h10v90zM90 120V50h24v70zM130 120V70h20v50zM160 120l8-110 8 110zM190 120V40h30v80zM230 120V64h24v56zM270 120l6-30h4l6 30z" /><path d="M300 120V80h6l4-14 4 14h6v40z" /></g>,
};
