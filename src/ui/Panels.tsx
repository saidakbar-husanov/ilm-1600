import { useEffect, useMemo, useState } from 'react';
import { type PlacePhoto } from '../content/photos';
import { PhotoCredits, PhotoThumb, PhotoViewer } from './Photos';
import { CITIES, CITY_BY_ID, MISSIONS } from '../content/cities';
import { DOMAIN_LABEL, LANG_LABEL, skillLabel, t, tt } from '../content/i18n';
import { activePack } from '../content/mentors';
import { VOCAB } from '../content/vocab';
import type { GameContext } from '../engine/game';
import { trialGate } from '../engine/game';
import { CITY_BANDS, isCityUnlocked, nextGoal, overallLevel, REQUIRED_DAYS, sectionStatus } from '../engine/levels';
import { previewMission, type MissionPreview } from '../engine/missions';
import { currentRules } from '../engine/config';
import { buildDailyRoute, type RouteStop } from '../engine/routes';
import type { CityId, Lang, MissionDef, PlayerState, Section, VocabMode } from '../engine/types';
import { Bi, Icon, MentorFace, Sheet } from './common';
import { makeVocabQuestion, VocabCard } from './steps';
import type { JourneyStore, User } from './store';
import { STUDENT_BY_ID } from '../content/characters';
import { DEVICE_LABEL } from './device';

type Start = (missionId: string, options?: RouteStop['options']) => void;

// ---------------------------------------------------------------------------
// Compact HUD: city, both section levels, one obvious next action

export function Hud({ state, cityId, nextLabel, nextSub, onNext, onSheet, saveNote, extraNav = [] }: { state: PlayerState; cityId: CityId; nextLabel: string; nextSub?: string; onNext: () => void; onSheet: (s: string) => void; saveNote: string; extraNav?: { key: string; icon: string; label: string; badge?: number }[] }) {
  const m = sectionStatus(state, 'math'), r = sectionStatus(state, 'rw');
  const city = CITY_BY_ID.get(cityId)!;
  const lang = state.language;
  return (
    <>
      <header className="hud-top">
        <div className="hud-city">
          <span className="city-name">{city.name}</span>
          <span className="city-local" lang={lang}>{city.local[lang]} · {city.country}</span>
        </div>
        <button className="hud-levels" onClick={() => onSheet('me')} aria-label={`Math level ${m.level}, English level ${r.level}, Journey Level ${m.level + r.level}. Open progress.`}>
          <span className="lv math"><small>Math</small><b>{m.level}</b></span>
          <span className="lv rw"><small>English</small><b>{r.level}</b></span>
          <span className="lv total"><small>Journey</small><b>{m.level + r.level}</b></span>
          <span className="lv xp"><small>XP</small><b>{state.xp.toLocaleString('en')}</b>{state.streak > 1 && <em className="streak"><Icon name="flame" size={12} />{state.streak}</em>}</span>
        </button>
      </header>
      <footer className="hud-bottom">
        <button className="btn primary hero" onClick={onNext}>
          <span className="hero-main"><Icon name="play" size={18} /> {nextLabel}</span>
          {nextSub && <span className="hero-sub">{nextSub}</span>}
        </button>
        <nav className="hud-nav" aria-label="More">
          {[['map', 'map'], ['today', 'route'], ['missions', 'challenges'], ['words', 'words'], ['me', 'stats']].map(([icon, key]) => {
            const s = tt(key as 'map', lang);
            return <button key={icon} className="nav-btn" onClick={() => onSheet(icon)}><Icon name={icon} /><span>{s.en}</span></button>;
          })}
          {extraNav.map((x) => <button key={x.key} className="nav-btn" onClick={() => onSheet(x.key)} aria-label={x.badge ? `${x.label} (${x.badge} new)` : x.label}><Icon name={x.icon} /><span>{x.label}</span>{!!x.badge && <i className="badge-dot">{x.badge > 9 ? '9+' : x.badge}</i>}</button>)}
        </nav>
        <p className="save-note">{saveNote}</p>
      </footer>
    </>
  );
}

// ---------------------------------------------------------------------------

export function MissionCard({ p, onStart, compact }: { p: MissionPreview; onStart: () => void; compact?: boolean }) {
  const d = p.def;
  const label = p.status === 'replay' ? 'Replay (practice only)' : p.status === 'empty' ? 'Nothing due' : t('begin');
  return (
    <article className={`mcard ${compact ? 'compact' : ''} ${p.completed ? 'done' : ''}`}>
      <div className="mcard-main">
        <h4>{d.title}{p.completed && <span className="done-tick" aria-label="completed"><Icon name="check" size={14} /></span>}</h4>
        {!compact && <p className="fine">{d.blurb}</p>}
        <ul className="meta">
          <li>{d.skills.slice(0, 2).join(' · ')}</li>
          <li className={`diff ${d.difficulty}`}>{d.difficulty}</li>
          <li>~{d.minutes} min</li>
          <li>{d.kind === 'vocab-hunt' ? 'Word points' : p.xpEstimate ? `~${p.xpEstimate} XP` : 'No XP'}</li>
          {p.countsAsDay && <li className="day">Counts as an active day</li>}
        </ul>
      </div>
      <button className="btn" onClick={onStart} disabled={p.status === 'empty'}>{label}</button>
    </article>
  );
}

export function LandmarkCard({ state, ctx, cityId, landmarkId, npc, onStart, onClose, onTravel }: { state: PlayerState; ctx: GameContext; cityId: CityId; landmarkId: string; npc?: { name: string; line: string } | null; onStart: Start; onClose: () => void; onTravel: (lm: string) => void }) {
  const city = CITY_BY_ID.get(cityId)!;
  const lm = city.landmarks.find((l) => l.id === landmarkId);
  const [photos, setPhotos] = useState<PlacePhoto[] | null>(null);
  if (!lm) return null;
  // The Map offers a taxi anywhere; the card lists stations once Tashkent's metro is open.
  const metroOpen = cityId === 'tashkent' && state.unlocks.includes('tashkent-metro');
  const metroLabel = 'Metro · tap a station to travel';
  return (
    <section className="lm-card" aria-label={lm.name}>
      {photos && <PhotoViewer photos={photos} onClose={() => setPhotos(null)} />}
      <header>
        <div><h3>{lm.name}</h3><p className="fine">{lm.blurb}</p></div>
        <PhotoThumb city={cityId} landmark={lm.id} onOpen={setPhotos} />
        <button className="icon-btn" onClick={onClose} aria-label="Close"><Icon name="close" /></button>
      </header>
      {npc && <div className="bubble-row"><div className="bubble"><strong>{npc.name}:</strong> {npc.line}</div></div>}
      {lm.id === 'trial-hall' && <TrialGates state={state} compact />}
      <div className="mlist">
        {lm.missions.map((id) => {
          const def = ctx.missions.find((m) => m.id === id)!;
          return <MissionCard key={id} p={previewMission(def, state, ctx)} onStart={() => onStart(id)} compact />;
        })}
      </div>
      {metroOpen && (
        <div className="metro">
          <p className="kicker">{metroLabel}</p>
          <div className="row wrap">{city.landmarks.filter((l) => l.id !== lm.id).map((l) => <button key={l.id} className="chip" onClick={() => onTravel(l.id)}>{l.name}</button>)}</div>
        </div>
      )}
    </section>
  );
}

// ---------------------------------------------------------------------------

export function MapSheet({ state, current, onTravel, onClose, onLandmark }: { state: PlayerState; current: CityId; onTravel: (c: CityId) => void; onClose: () => void; onLandmark: (l: string) => void }) {
  const overall = overallLevel(state);
  const city = CITY_BY_ID.get(current)!;
  return (
    <Sheet title={t('map')} onClose={onClose} wide>
      <svg viewBox="0 0 100 70" className="journey-map" role="img" aria-label="Journey map from Tashkent to New York">
        <path d="M6 64 Q18 40 8 32" className="land" />
        <path d={`M${CITIES.map((c) => c.map.join(' ')).join(' L')}`} className="route-line" />
        {CITIES.map((c) => {
          const open = isCityUnlocked(state, c.id);
          return (
            <g key={c.id} className={`city-node ${open ? 'open' : 'locked'} ${c.id === current ? 'here' : ''}`}>
              <circle cx={c.map[0]} cy={c.map[1]} r={c.id === current ? 3.2 : 2.4} />
              <text x={c.map[0]} y={c.map[1] - 4.5} textAnchor="middle">{c.name}</text>
            </g>
          );
        })}
      </svg>
      <ol className="city-list">
        {CITY_BANDS.map((b) => {
          const c = CITY_BY_ID.get(b.city)!;
          const open = overall >= b.min;
          return (
            <li key={b.city} className={open ? 'open' : 'locked'}>
              <div><strong>{c.name}</strong> <span className="fine">Journey {b.min === 0 ? 'Start' : b.min}–{b.max} · days {b.days}</span><p className="fine">{c.tagline}</p></div>
              {open ? <button className="btn" onClick={() => onTravel(b.city)} disabled={b.city === current}>{b.city === current ? 'You are here' : t('travel')}</button> : <span className="lock"><Icon name="lock" size={16} /> {b.min - overall} levels to go</span>}
            </li>
          );
        })}
      </ol>
      <h3 className="sub">{city.name} landmarks</h3>
      <div className="row wrap">{city.landmarks.map((l) => <button key={l.id} className="chip" onClick={() => onLandmark(l.id)}>{l.name}</button>)}</div>
    </Sheet>
  );
}

// ---------------------------------------------------------------------------

export function TodaySheet({ state, ctx, store, onStart, onClose }: { state: PlayerState; ctx: GameContext; store: JourneyStore; onStart: Start; onClose: () => void }) {
  const route = useMemo(() => buildDailyRoute(state, ctx), [state, ctx]);
  const set = (f: Section | 'mixed') => store.dispatch({ type: 'setSettings', patch: { routeFocus: f } });
  return (
    <Sheet title="Today’s route" onClose={onClose}>
      <div className="seg-group" role="group" aria-label="Route focus">
        {(['mixed', 'math', 'rw'] as const).map((f) => <button key={f} className={`seg ${route.focus === f ? 'on' : ''}`} aria-pressed={route.focus === f} onClick={() => set(f)}>{f === 'mixed' ? 'Mixed' : f === 'math' ? 'Math' : 'English'}</button>)}
      </div>
      <div className="today-bars">
        {(['math', 'rw'] as const).map((s) => (
          <div key={s} className="meter-row">
            <span>{s === 'math' ? 'Math' : 'English'} today</span>
            <span className="meter"><span style={{ width: `${Math.min(100, (route.today[s] / route.target) * 100)}%` }} /></span>
            <span className="num">{route.today[s]} / {route.target}</span>
          </div>
        ))}
        <p className="fine">About {route.target} correct answers per section per active day keeps a 60-day pace. Taking longer is fine. {route.today.counted ? 'Today already counts as an active day.' : 'Finish one mission with 5+ scored questions (and review mistakes) to count today.'}</p>
      </div>
      {route.lagging && (
        <div className="callout">
          <p>{route.lagging.benefit}</p>
          <button className="btn" onClick={() => { set(route.lagging!.section); }}>Switch to a {route.lagging.section === 'math' ? 'Math' : 'English'} route</button>
        </div>
      )}
      <ol className="route">
        {route.stops.map((s, i) => (
          <li key={i}>
            <div><strong>{s.title}</strong><p className="fine">{s.reason} · ~{s.minutes} min</p></div>
            <button className="btn" onClick={() => onStart(s.missionId, s.options)}>{t('begin')}</button>
          </li>
        ))}
      </ol>
      <p className="fine">Split the route into short sessions — progress saves after every answer.</p>
    </Sheet>
  );
}

// ---------------------------------------------------------------------------

export function MissionsSheet({ state, ctx, cityId, onStart, onClose }: { state: PlayerState; ctx: GameContext; cityId: CityId; onStart: Start; onClose: () => void }) {
  const [filterOpen, setFilterOpen] = useState(false);
  const [sec, setSec] = useState<'all' | 'math' | 'rw' | 'mixed' | 'vocab'>('all');
  const [maxMin, setMaxMin] = useState(30);
  const [kind, setKind] = useState<'all' | MissionDef['kind']>('all');
  const list = MISSIONS.filter((m) => m.city === cityId && m.kind !== 'targeted').filter((m) => (sec === 'all' || m.section === sec) && m.minutes <= maxMin && (kind === 'all' || m.kind === kind));
  const city = CITY_BY_ID.get(cityId)!;
  const active = (sec !== 'all' ? 1 : 0) + (maxMin < 30 ? 1 : 0) + (kind !== 'all' ? 1 : 0);
  return (
    <Sheet title={`${city.name} missions`} onClose={onClose} wide>
      <div className="filter-bar">
        <button className="btn ghost" aria-expanded={filterOpen} onClick={() => setFilterOpen((v) => !v)}><Icon name="filter" size={16} /> Filters{active ? ` (${active})` : ''}</button>
        {filterOpen && (
          <div className="popover" role="dialog" aria-label="Filters">
            <label>Section<select value={sec} onChange={(e) => setSec(e.target.value as 'all')}><option value="all">All</option><option value="math">Math</option><option value="rw">English</option><option value="mixed">Mixed</option><option value="vocab">Vocabulary</option></select></label>
            <label>Type<select value={kind} onChange={(e) => setKind(e.target.value as 'all')}>{['all', 'signature', 'skill-quest', 'mixed', 'evidence-duel', 'mentor-challenge', 'vocab-hunt', 'review', 'boss', 'timed'].map((k) => <option key={k} value={k}>{k.replace('-', ' ')}</option>)}</select></label>
            <label>Up to {maxMin} min<input type="range" min={5} max={30} step={5} value={maxMin} onChange={(e) => setMaxMin(+e.target.value)} /></label>
            <button className="link" onClick={() => { setSec('all'); setKind('all'); setMaxMin(30); }}>Reset</button>
          </div>
        )}
      </div>
      <div className="mlist">{list.map((m) => <MissionCard key={m.id} p={previewMission(m, state, ctx)} onStart={() => onStart(m.id)} />)}</div>
      {!list.length && <p className="fine">No missions match these filters.</p>}
    </Sheet>
  );
}

// ---------------------------------------------------------------------------
// Words: bilingual drills with their own progress

export function WordsSheet({ state, store, onClose }: { state: PlayerState; store: JourneyStore; onClose: () => void }) {
  const lang = state.language;
  const [session, setSession] = useState<{ ids: string[]; i: number; seed: string } | null>(null);
  const [answered, setAnswered] = useState(false);
  const now = Date.now();
  const due = VOCAB.filter((v) => state.vocab[v.id] && state.vocab[v.id].dueAt <= now);
  const fresh = VOCAB.filter((v) => !state.vocab[v.id]);
  const mastered = VOCAB.filter((v) => (state.vocab[v.id]?.box ?? 0) >= 4).length;
  const start = () => { setSession({ ids: [...due, ...fresh].slice(0, 8).map((v) => v.id), i: 0, seed: String(Date.now()) }); setAnswered(false); };
  const modes: VocabMode[] = ['match', 'reverse', 'context', 'recall'];
  return (
    <Sheet title={t('words')} onClose={onClose}>
      <p className="fine">Translation practice has its own points and never changes your SAT section totals. Words in Context questions inside missions count as scored English.</p>
      <div className="stat-row">
        <div><strong>{state.vocabPoints}</strong><span>word points</span></div>
        <div><strong>{mastered}/{VOCAB.length}</strong><span>mastered</span></div>
        <div><strong>{due.length}</strong><span>due now</span></div>
      </div>
      <div className="seg-group" role="group" aria-label={t('language')}>
        {(['uz', 'ru'] as Lang[]).map((l) => <button key={l} className={`seg ${lang === l ? 'on' : ''}`} aria-pressed={lang === l} onClick={() => store.dispatch({ type: 'setLanguage', lang: l })}>{LANG_LABEL[l]}</button>)}
      </div>
      {!session ? (
        <button className="btn primary" onClick={start} disabled={!due.length && !fresh.length}>{due.length ? `Review ${Math.min(8, due.length + fresh.length)} words` : fresh.length ? 'Learn 8 new words' : 'All caught up'}</button>
      ) : session.i < session.ids.length ? (
        <>
          <VocabCard key={`${session.seed}-${session.i}-${lang}`} q={makeVocabQuestion(VOCAB.find((v) => v.id === session.ids[session.i])!, modes[session.i % 4], lang, `${session.seed}:${session.i}`)} lang={lang} attemptId={`words:${session.seed}:${session.i}:${lang}`} store={store} onAnswered={() => setAnswered(true)} />
          {answered && <button className="btn" onClick={() => { setSession({ ...session, i: session.i + 1 }); setAnswered(false); }}>{session.i < session.ids.length - 1 ? t('next') : 'Finish'}</button>}
        </>
      ) : (
        <div className="ok-note">Session done. Words you missed come back sooner; the rest are spaced out further.<button className="btn" onClick={() => setSession(null)}>Back</button></div>
      )}
      <details className="word-list"><summary>All words ({VOCAB.length})</summary>
        <table className="stack"><thead><tr><th>Word (sense)</th><th>{lang === 'uz' ? 'Oʻzbekcha' : 'Русский'}</th><th>Box</th></tr></thead>
          <tbody>{VOCAB.map((v) => <tr key={v.id}><td>{v.term}<br /><small>{v.sense}</small></td><td lang={lang}>{v[lang]}</td><td>{state.vocab[v.id]?.box ?? 0}/5</td></tr>)}</tbody></table>
      </details>
    </Sheet>
  );
}

// ---------------------------------------------------------------------------
// Progress, trials, settings

export function TrialGates({ state, compact, onStartTrial }: { state: PlayerState; compact?: boolean; onStartTrial?: (s: Section) => void }) {
  return (
    <div className={`gates ${compact ? 'compact' : ''}`}>
      {(['math', 'rw'] as Section[]).map((s) => {
        const g = trialGate(state, s);
        return (
          <div key={s} className={`gate ${g.passed ? 'passed' : g.unlocked ? 'open' : 'locked'}`}>
            <strong>{s === 'math' ? 'Math' : 'English'} final trial</strong>
            {g.passed ? <p className="ok-note">Passed — {s === 'math' ? 'Math' : 'English'} Level 800.</p> : (
              <ul>
                <li className={g.days >= REQUIRED_DAYS ? 'met' : ''}>Active days: {g.days} / {REQUIRED_DAYS}</li>
                <li className={g.needDistinct === 0 ? 'met' : ''}>Distinct correct: {g.distinct.toLocaleString('en')} / {currentRules().requiredDistinct.toLocaleString('en')}</li>
                {g.remediation && <li className={g.remediation.progress >= g.remediation.required ? 'met' : ''}>Targeted practice: {g.remediation.progress} / {g.remediation.required} in {g.remediation.domains.map((d) => DOMAIN_LABEL[d]).join(', ')}</li>}
                <li>{currentRules().trialSize} fresh questions, all four domains, pass at {Math.round(currentRules().trialPass * 100)}% ({Math.ceil(currentRules().trialPass * currentRules().trialSize - 1e-9)}/{currentRules().trialSize})</li>
              </ul>
            )}
            {!g.passed && onStartTrial && <button className="btn" disabled={!g.unlocked} onClick={() => onStartTrial(s)}>{g.unlocked ? 'Start trial' : g.needDays || g.needDistinct ? `Locked: ${g.reasons[0]}` : 'Locked: finish targeted practice first'}</button>}
          </div>
        );
      })}
    </div>
  );
}

export function MeSheet({ state, store, user, onSignOut, onChangeCharacter, onClose, onStartTrial, onStart }: { state: PlayerState; store: JourneyStore; user: User | null; onSignOut?: () => void; onChangeCharacter: () => void; onClose: () => void; onStartTrial: (s: Section) => void; onStart: Start }) {
  const [tab, setTab] = useState<'progress' | 'settings'>('progress');
  const m = sectionStatus(state, 'math'), r = sectionStatus(state, 'rw');
  const goal = nextGoal(state);
  const lang = state.language;
  const set = (patch: Partial<PlayerState['settings']>) => store.dispatch({ type: 'setSettings', patch });
  const openReviews = Object.values(state.reviews).filter((x) => x.status === 'open');
  const [tz, setTz] = useState(state.timeZone);
  const [tzMsg, setTzMsg] = useState('');
  return (
    <Sheet title={tab === 'progress' ? t('stats') : t('settings')} onClose={onClose} wide>
      <div className="seg-group" role="tablist">
        <button role="tab" aria-selected={tab === 'progress'} className={`seg ${tab === 'progress' ? 'on' : ''}`} onClick={() => setTab('progress')}>Progress</button>
        <button role="tab" aria-selected={tab === 'settings'} className={`seg ${tab === 'settings' ? 'on' : ''}`} onClick={() => setTab('settings')}>Settings</button>
      </div>
      {tab === 'progress' ? (
        <>
          <p className="level-note">Journey Levels are game levels (Math + English, 0–800 each). They track your practice here and do not predict an official SAT score.</p>
          <div className="sections">
            {[m, r].map((s) => (
              <div key={s.section} className="sec-card">
                <h3>{s.section === 'math' ? 'Math' : 'English'} · Level {s.level}</h3>
                <p><strong>{s.counts.distinct.toLocaleString('en')}</strong> distinct correct answers (easy {s.counts.easy}, medium {s.counts.medium}, hard {s.counts.hard})</p>
                <p className="fine">Map progress {s.effective.toFixed(1)} = {s.counts.distinct} + harder-work bonus {s.bonus.toFixed(1)} (max {currentRules().bonusCap}). The bonus never counts toward {currentRules().requiredDistinct.toLocaleString('en')}.</p>
                <p>{s.trialPassed ? 'Final trial passed.' : s.remainingForGate ? `${s.remainingForGate.toLocaleString('en')} more distinct correct answers for the ${currentRules().requiredDistinct.toLocaleString('en')} requirement.` : `${currentRules().requiredDistinct.toLocaleString('en')} requirement met.`}</p>
                {s.toNextStep !== null && <p className="fine">Next level ({s.level + 10}): {s.toNextStep} more correct (fewer if medium or hard).</p>}
              </div>
            ))}
          </div>
          <div className="callout">
            <strong>Next landmark:</strong> {goal.label}{goal.kind === 'city' && <> — {CITY_BY_ID.get(goal.city!)!.name} at Journey {goal.overallTarget}. {goal.levelsNeeded} levels to go: about {goal.mathOnly ?? '—'} more Math answers, or {goal.rwOnly ?? '—'} more English answers, or a mix.</>}
          </div>
          <div className="stat-row">
            <div><strong>{state.activeDays.length}</strong><span>active days / {REQUIRED_DAYS}</span></div>
            <div><strong>{state.xp.toLocaleString('en')}</strong><span>XP</span></div>
            <div><strong>{state.streak}</strong><span>streak (best {state.bestStreak})</span></div>
            <div><strong>{state.comebacks.length}</strong><span>comebacks</span></div>
          </div>
          <p className="fine">XP is separate from Journey Levels. Streak bonus: ×{currentRules().streakGrowth} per correct answer in a row, up to ×{currentRules().maxMultiplier}; a miss resets it.</p>
          <h3 className="sub">{t('trials')}</h3>
          <TrialGates state={state} onStartTrial={onStartTrial} />
          {state.trials.math.remediation || state.trials.rw.remediation ? <button className="btn" onClick={() => onStart('targeted', { section: state.trials.math.remediation ? 'math' : 'rw' })}>Start targeted practice</button> : null}
          <h3 className="sub">Skills to recover ({openReviews.length})</h3>
          {openReviews.length ? <ul className="plain">{openReviews.map((x) => <li key={x.id}>{skillLabel(x.skill)} <span className="fine">· {DOMAIN_LABEL[x.domain]} · {x.missedQids.length} missed</span></li>)}</ul> : <p className="fine">None open.</p>}
          {state.comebacks.length > 0 && <p className="fine">Recovered: {state.comebacks.map((c) => skillLabel(c.skill)).join(', ')}</p>}
          <details><summary>Active days ({state.activeDays.length})</summary><p className="fine">{state.activeDays.join(', ') || 'None yet.'}</p></details>
        </>
      ) : (
        <div className="settings">
          <fieldset><legend>{t('language')}</legend>
            {(['uz', 'ru'] as Lang[]).map((l) => <label key={l} className="radio"><input type="radio" name="lang" checked={lang === l} onChange={() => store.dispatch({ type: 'setLanguage', lang: l })} /> {LANG_LABEL[l]}</label>)}
            <p className="fine">Scored SAT content stays in English. Explanations, vocabulary and menus add your chosen language. Switching never changes progress.</p>
          </fieldset>
          <fieldset><legend>Time zone for active days</legend>
            <div className="row"><input value={tz} onChange={(e) => setTz(e.target.value)} aria-label="Time zone" /><button className="btn" onClick={async () => { const r2 = await store.dispatch({ type: 'setTimeZone', timeZone: tz }); setTzMsg(r2.ok ? 'Saved.' : r2.error); }}>Save</button></div>
            {tzMsg && <p className="fine">{tzMsg}</p>}
          </fieldset>
          <fieldset><legend>Motion and display</legend>
            <label>Reduced motion <select value={state.settings.reducedMotion} onChange={(e) => set({ reducedMotion: e.target.value as 'auto' })}><option value="auto">Follow device</option><option value="on">On</option><option value="off">Off</option></select></label>
            <label>Light map mode (no 3D) <select value={state.settings.liteMode} onChange={(e) => set({ liteMode: e.target.value as 'auto' })}><option value="auto">Automatic</option><option value="on">On</option><option value="off">Off</option></select></label>
            <label>Text size <select value={state.settings.textScale} onChange={(e) => set({ textScale: +e.target.value as 1 })}><option value={1}>Standard</option><option value={1.15}>Large</option><option value={1.3}>Extra large</option></select></label>
            <label>Graphics <select aria-label="Graphics" value={state.settings.graphics ?? 'auto'} onChange={(e) => set({ graphics: e.target.value as 'auto' })}><option value="auto">Automatic</option><option value="low">Low (smoother on older phones)</option><option value="high">High</option></select></label>
            <label className="chk"><input type="checkbox" checked={!!state.settings.reducedCamera} onChange={(e) => set({ reducedCamera: e.target.checked })} /> Steady driving camera (no shake or speed zoom)</label>
            <label className="chk"><input type="checkbox" checked={!!state.settings.reducedFlash} onChange={(e) => set({ reducedFlash: e.target.checked })} /> Reduce flashes in the arena</label>
            <label className="chk"><input type="checkbox" checked={!!state.settings.showFps} onChange={(e) => set({ showFps: e.target.checked })} /> Show frame rate</label>
            <p className="fine">Mentor dialogue is always shown as text, with Skip and Replay on every scene. Cars, the arena and the city have sound.</p>
          </fieldset>
          <fieldset><legend>Sound</legend>
            {([['volVehicles', 'Vehicles', 80], ['volArena', 'Arena effects', 80], ['volAmbience', 'City ambience', 50], ['volUi', 'Interface sounds', 70]] as const).map(([k, label, def]) => (
              <VolumeSlider key={k} label={label} value={state.settings[k] ?? def} onCommit={(v) => set({ [k]: v })} />
            ))}
          </fieldset>
          <fieldset><legend>Your character</legend>
            <div className="row"><strong>{STUDENT_BY_ID.get(state.settings.character as 'ruxshona')?.name ?? 'Not chosen'}</strong><button className="btn" onClick={onChangeCharacter}>Change character</button></div>
          </fieldset>
          <fieldset><legend>Screen layout</legend>
            <label>Device <select value={state.settings.device ?? 'auto'} onChange={(e) => set({ device: e.target.value as 'auto' })}><option value="auto">Automatic</option><option value="laptop">{DEVICE_LABEL.laptop}</option><option value="tablet">{DEVICE_LABEL.tablet}</option><option value="phone">{DEVICE_LABEL.phone}</option></select></label>
            <p className="fine">Laptop: keyboard and mouse. Tablet and phone: on-screen joystick and buttons.</p>
          </fieldset>
          {user && (
            <fieldset><legend>Account</legend>
              <p>Signed in as <strong>{user.displayName}</strong> (@{user.username})</p>
              <button className="btn" onClick={onSignOut}>Sign out</button>
            </fieldset>
          )}
          <fieldset><legend>Mentors</legend>
            <div className="mentor-row">{(['sage', 'spark', 'challenger'] as const).map((role) => { const mm = activePack().mentors[role]; return <div key={role} className="mentor-mini"><MentorFace m={mm} size={48} /><div><strong>{mm.name}</strong><p className="fine">{mm.intro}</p></div></div>; })}</div>
            <p className="fine">Character pack: {activePack().name}.</p>
          </fieldset>
          <details className="credits-box"><summary>Photo credits</summary><PhotoCredits /></details>
          <p className="fine">{store.mode === 'device' ? 'Demo mode: progress is saved on this device only. Run the Ilm 1600 server for accounts.' : store.mode === 'account' ? 'Progress is saved to your account and scored on the server.' : 'Developer preview: nothing is saved.'}</p>
        </div>
      )}
    </Sheet>
  );
}

export function Intro({ state, store, player, onStart, onDismiss }: { state: PlayerState; store: JourneyStore; player: string; onStart: () => void; onDismiss: () => void }) {
  const sage = activePack().mentors.sage;
  const lang = state.language;
  return (
    <div className="intro" role="dialog" aria-label="Welcome">
      <div className="intro-card">
        <div className="bubble-row big"><MentorFace m={sage} size={64} talking /><div className="bubble"><strong>{sage.name}</strong><p>Assalomu alaykum, {player}! You’re at the metro by Amir Timur Square. Your road to New York starts right here — Bilol and Muxlisa are waiting with me.</p></div></div>
        <h1>Ilm <span>1600</span></h1>
        <p>Five cities. Two goals: Level 800 in English and Level 800 in Math — 1600 together. Walk the streets, meet your classmates, and each city unlocks as your Journey Level grows.</p>
        <p className="level-note">Journey Levels are game levels — they show your progress here and don’t predict an official SAT score.</p>
        <div className="seg-group" role="group" aria-label={t('language')}>
          {(['uz', 'ru'] as Lang[]).map((l) => <button key={l} className={`seg ${lang === l ? 'on' : ''}`} aria-pressed={lang === l} onClick={() => store.dispatch({ type: 'setLanguage', lang: l })}>{LANG_LABEL[l]}</button>)}
        </div>
        <button className="btn primary hero" onClick={onStart}><span className="hero-main"><Icon name="play" size={18} /> <Bi en="Start: Metro Fare Showdown" tr={t('startFirst', lang)} lang={lang} /></span><span className="hero-sub">~15 min · counts as your first active day</span></button>
        <button className="link" onClick={onDismiss}>Look around first</button>
      </div>
    </div>
  );
}

/** A volume slider that previews locally while dragging and saves once when released. */
function VolumeSlider({ label, value, onCommit }: { label: string; value: number; onCommit: (v: number) => void }) {
  const [v, setV] = useState(value);
  useEffect(() => setV(value), [value]);
  const commit = () => { if (v !== value) onCommit(v); };
  return (
    <label className="vol">{label} <input type="range" min={0} max={100} step={5} aria-label={`${label} volume`} value={v}
      onChange={(e) => setV(Number(e.target.value))} onPointerUp={commit} onKeyUp={commit} onBlur={commit} /> <span className="fine">{v}%</span></label>
  );
}
