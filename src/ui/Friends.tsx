// Play with friends: the group lobby and the group chat (side panel on desktop, drawer on phones).
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { lookFromAppearance, type Appearance } from '../content/appearance';
import { CITIES, MISSIONS } from '../content/cities';
import { ROLE_PLANS } from '../content/coop';
import type { Lang } from '../engine/types';
import type { ChatMsg, MpClient, MpMember } from '../mp/client';
import { Icon, Sheet, toast } from './common';

export function useMp(mp: MpClient | null) {
  useSyncExternalStore(mp ? mp.subscribe : noopSub, mp ? mp.getVersion : zero, mp ? mp.getVersion : zero);
  return mp;
}
const noopSub = () => () => undefined;
const zero = () => 0;

export const QUICK_LABELS: Record<string, Record<Lang | 'en', string>> = {
  ready: { en: 'I’m ready', uz: 'Men tayyorman', ru: 'Я готов(а)' },
  station: { en: 'Meet at the station', uz: 'Bekatda uchrashamiz', ru: 'Встречаемся на станции' },
  explain: { en: 'Can you explain that step?', uz: 'Bu qadamni tushuntirib bera olasanmi?', ru: 'Можешь объяснить этот шаг?' },
  wait: { en: 'Wait for me, please', uz: 'Meni kutib turinglar', ru: 'Подождите меня, пожалуйста' },
  thanks: { en: 'Thanks!', uz: 'Rahmat!', ru: 'Спасибо!' },
  done: { en: 'My part is done', uz: 'Mening qismim tayyor', ru: 'Моя часть готова' },
};

/** A small flat portrait drawn from the character's choices (lobby, chat, seats, results). */
export function Avatar2D({ appearance, size = 36, title }: { appearance: Appearance | null; size?: number; title?: string }) {
  const look = appearance ? lookFromAppearance(appearance) : null;
  const skin = look?.skin ?? '#d8a682', hair = look?.hair ?? '#2a1a12', outfit = look?.outfit ?? '#8a949b';
  const style = look?.hairStyle ?? 'short';
  return (
    <svg className="avatar2d" width={size} height={size} viewBox="0 0 40 40" role="img" aria-label={title ?? 'Character'}>
      <circle cx="20" cy="20" r="20" fill="#e9eef4" />
      <path d="M6 40c1-8 7-12 14-12s13 4 14 12z" fill={outfit} />
      {style === 'scarf' && <path d="M9 22c0-9 5-14 11-14s11 5 11 14c0 5-3 8-11 8s-11-3-11-8z" fill={look?.scarf ?? '#6b4a8a'} />}
      <circle cx="20" cy="19" r="8.5" fill={skin} />
      {style !== 'scarf' && style !== 'buzz' && <path d={style === 'long' ? 'M11 19c0-7 4-10.5 9-10.5S29 12 29 19v9h-3v-9c-2-3-10-3-12 0v9h-3z' : style === 'curls' ? 'M11 17c0-6 4-9 9-9s9 3 9 9c-1-2-2-3-3-3-1-2-11-2-12 0-1 0-2 1-3 3z' : 'M11.5 17c0-5.5 3.8-8.5 8.5-8.5s8.5 3 8.5 8.5c-2-3-5-4-8.5-4s-6.5 1-8.5 4z'} fill={hair} />}
      {style === 'buzz' && <path d="M12 16c1-5 4-7 8-7s7 2 8 7c-2-2-5-3-8-3s-6 1-8 3z" fill={hair} opacity="0.85" />}
      {style === 'bun' && <circle cx="20" cy="8" r="3.4" fill={hair} />}
      {style === 'ponytail' && <path d="M27 14c4 2 5 7 3 11-1-3-2-6-4-8z" fill={hair} />}
      <circle cx="17" cy="19" r="1" fill="#1c1c1c" /><circle cx="23" cy="19" r="1" fill="#1c1c1c" />
      <path d="M17.5 23c1.5 1.2 3.5 1.2 5 0" stroke="#8a3b33" strokeWidth="1.1" fill="none" strokeLinecap="round" />
      {look?.glasses && <g fill="none" stroke="#202428" strokeWidth="0.9"><circle cx="17" cy="19" r="2.4" /><circle cx="23" cy="19" r="2.4" /><path d="M19.4 19h1.2" /></g>}
      {look?.cap && <path d="M11.5 15c1-5 4.5-7 8.5-7s7.5 2 8.5 7c-3-1.5-14-1.5-17 0zM19 14.5h12v1.6H19z" fill={look.cap} />}
      {look?.hat === 'doppi' && <path d="M12.5 12.5h15v4h-15z" fill="#1d1d1f" />}
      {look?.headphones && <g fill="#e23b3b"><rect x="9.5" y="17" width="3" height="5" rx="1.2" /><rect x="27.5" y="17" width="3" height="5" rx="1.2" /></g>}
    </svg>
  );
}

const timeOf = (at: number, lang: Lang) => new Date(at).toLocaleTimeString(lang === 'ru' ? 'ru-RU' : lang === 'uz' ? 'uz-Latn-UZ' : 'en-GB', { hour: '2-digit', minute: '2-digit' });

/** Messages, quick messages and the text box. Shared by the lobby, the side panel and the phone drawer. */
export function ChatBox({ mp, lang, autoFocus }: { mp: MpClient; lang: Lang; autoFocus?: boolean }) {
  useMp(mp);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [menu, setMenu] = useState<number | null>(null);
  const [reporting, setReporting] = useState<ChatMsg | null>(null);
  const list = useRef<HTMLOListElement>(null);
  const last = mp.messages[mp.messages.length - 1]?.id;
  useEffect(() => { const el = list.current; if (el) el.scrollTop = el.scrollHeight; }, [last]);
  if (!mp.features.chat) return <p className="fine chat-off">Group chat is switched off right now.</p>;
  const send = async (body: { text?: string; quick?: string }) => {
    setBusy(true);
    const r = await mp.request({ t: 'chat', ...body });
    setBusy(false);
    if (!r.ok) toast(r.error); else if (body.text) setText('');
  };
  const quickText = (m: ChatMsg) => QUICK_LABELS[m.text]?.[lang] ?? QUICK_LABELS[m.text]?.en ?? m.text;
  return (
    <div className="chatbox">
      <ol className="chat-list" ref={list} aria-live="polite" aria-label="Group chat messages">
        {mp.messages.length === 0 && <li className="chat-empty">No messages yet. Say hello!</li>}
        {mp.messages.map((m) => (
          <li key={m.id} className={`msg ${m.kind} ${m.uid === mp.you ? 'mine' : ''}`}>
            {m.kind === 'system' ? <span className="sys">{m.text}</span> : (
              <>
                <span className="who"><strong>{m.uid === mp.you ? 'You' : m.name}</strong> <time dateTime={new Date(m.at).toISOString()}>{timeOf(m.at, lang)}</time></span>
                <span className="text" dir="auto">{m.kind === 'quick' ? <>{QUICK_LABELS[m.text]?.en ?? m.text} <em className="fine" lang={lang}>· {quickText(m)}</em></> : m.text}</span>
                {m.uid !== mp.you && (
                  <span className="msg-actions">
                    <button className="icon-btn xs" aria-label={`Options for ${m.name}’s message`} onClick={() => setMenu(menu === m.id ? null : m.id)}>⋯</button>
                    {menu === m.id && (
                      <span className="msg-menu" role="menu">
                        <button role="menuitem" onClick={() => { setReporting(m); setMenu(null); }}>Report message</button>
                        <button role="menuitem" onClick={async () => { setMenu(null); const r = await mp.request({ t: 'mute', userId: m.uid, muted: true }); toast(r.ok ? `Muted ${m.name}. You won’t see their messages.` : r.error); }}>Mute {m.name}</button>
                      </span>
                    )}
                  </span>
                )}
              </>
            )}
          </li>
        ))}
      </ol>
      <div className="quick-row" role="group" aria-label="Quick messages">
        {Object.keys(QUICK_LABELS).map((k) => <button key={k} className="chip" disabled={busy || !mp.connected} title={QUICK_LABELS[k][lang]} onClick={() => send({ quick: k })}>{QUICK_LABELS[k].en}</button>)}
      </div>
      <form className="chat-input" onSubmit={(e) => { e.preventDefault(); if (text.trim()) send({ text }); }}>
        <input value={text} onChange={(e) => setText(e.target.value)} maxLength={500} placeholder={mp.connected ? 'Message your group…' : 'Reconnecting…'} aria-label="Message your group" autoFocus={autoFocus} lang={lang} dir="auto" />
        <button className="btn primary" disabled={busy || !text.trim() || !mp.connected} aria-label="Send"><Icon name="send" size={16} /></button>
      </form>
      {reporting && <ReportDialog m={reporting} onClose={() => setReporting(null)} onSend={async (reason) => { const r = await mp.request({ t: 'report', messageId: reporting.id, reason }); toast(r.ok ? 'Reported. A staff member will review it.' : r.error); setReporting(null); }} />}
    </div>
  );
}

function ReportDialog({ m, onClose, onSend }: { m: ChatMsg; onClose: () => void; onSend: (reason: string) => void }) {
  const [reason, setReason] = useState('unkind');
  return (
    <div className="scrim" onClick={onClose}>
      <div className="sheet report-dlg" role="dialog" aria-modal="true" aria-label="Report a message" onClick={(e) => e.stopPropagation()}>
        <h3>Report this message?</h3>
        <blockquote dir="auto">{m.name}: {m.text}</blockquote>
        <label>Why <select value={reason} onChange={(e) => setReason(e.target.value)}>
          <option value="unkind">Unkind or bullying</option><option value="inappropriate">Inappropriate</option><option value="personal-info">Asks for or shares personal information</option><option value="spam">Spam</option><option value="other">Something else</option>
        </select></label>
        <p className="fine">Staff will see this message and the messages around it. The sender isn’t told who reported it.</p>
        <div className="row end"><button className="btn ghost" onClick={onClose}>Cancel</button><button className="btn primary" onClick={() => onSend(reason)}>Report</button></div>
      </div>
    </div>
  );
}

/** Desktop: a collapsible side panel. Phone and tablet: a drawer with an unread badge. Either way the
 * mission underneath stays mounted, so draft answers, the camera and the current step are kept. */
export function ChatDock({ mp, lang, touch, open, onOpen }: { mp: MpClient; lang: Lang; touch: boolean; open: boolean; onOpen: (v: boolean) => void }) {
  useMp(mp);
  useEffect(() => { mp.setChatOpen(open); }, [open, mp]);
  if (!mp.group || !mp.features.chat) return null;
  if (!open) return (
    <button className={`chat-fab ${touch ? 'touch' : 'desk'}`} onClick={() => onOpen(true)} aria-label={mp.unread ? `Group chat, ${mp.unread} unread` : 'Group chat'}>
      <Icon name="chat" size={18} /> {!touch && <span>Group chat</span>}
      {mp.unread > 0 && <i className="badge-dot">{mp.unread > 9 ? '9+' : mp.unread}</i>}
    </button>
  );
  return (
    <aside className={`chat-dock ${touch ? 'drawer' : 'side'}`} aria-label="Group chat">
      <header className="row between">
        <strong>Group chat <span className="fine">· {mp.group.members.filter((m) => m.online).length} online</span></strong>
        <button className="icon-btn" onClick={() => onOpen(false)} aria-label="Close chat"><Icon name={touch ? 'close' : 'next'} /></button>
      </header>
      {/* Focus goes straight to the message box: the game releases any held keys or pedals the moment it does. */}
      <ChatBox mp={mp} lang={lang} autoFocus />
    </aside>
  );
}

// ------------------------------------------------------------------ the lobby

export function FriendsSheet({ mp, lang, unlockedCities, onClose, onCreator, onOpenMission, hasCharacter, joinCode, onMeet }: {
  mp: MpClient; lang: Lang; unlockedCities: string[]; onClose: () => void; onCreator: () => void; onOpenMission: () => void; hasCharacter: boolean; joinCode?: string | null;
  /** Travel with the group: jump to a groupmate in the same city. */ onMeet?: (uid: string) => boolean;
}) {
  useMp(mp);
  const [code, setCode] = useState(joinCode ?? '');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const g = mp.group;
  const tried = useRef(false);
  const join = async (c: string) => {
    setBusy(true); setErr('');
    try { await mp.join(c); } catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
  };
  // An invite link opens the lobby and joins straight away (after the character is made).
  useEffect(() => { if (joinCode && hasCharacter && !g && !tried.current && mp.connected) { tried.current = true; void join(joinCode); } }, [joinCode, hasCharacter, g, mp.connected]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!hasCharacter) return (
    <Sheet title="Play with friends" onClose={onClose}>
      <p>Before your first group session, create your character. Friends will see it in the city, the lobby and the chat.</p>
      <button className="btn primary big" onClick={onCreator}>Create my character</button>
    </Sheet>
  );
  if (!g) return (
    <Sheet title="Play with friends" onClose={onClose}>
      {mp.notice && <p className="warn-line" role="status">{mp.notice} <button className="link" onClick={() => mp.dismissNotice()}>OK</button></p>}
      <p>Make a private group for 2–{mp.features.groupSize} students. Chat, explore the city together and finish SAT missions as a team. Everyone still earns credit only for the questions they solve themselves.</p>
      <div className="friends-start">
        <section>
          <h3>Start a group</h3>
          <button className="btn primary big" disabled={busy || !mp.connected} onClick={async () => { setBusy(true); setErr(''); try { await mp.createGroup(); } catch (e) { setErr((e as Error).message); } finally { setBusy(false); } }}>Create a private group</button>
        </section>
        <section>
          <h3>Join a friend</h3>
          <form className="row" onSubmit={(e) => { e.preventDefault(); if (code.trim()) void join(code); }}>
            <input value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} placeholder="Invite code" aria-label="Invite code" maxLength={8} className="code-input" autoCapitalize="characters" />
            <button className="btn" disabled={busy || !code.trim() || !mp.connected}>Join</button>
          </form>
        </section>
      </div>
      {!mp.connected && <p className="fine">Connecting…</p>}
      {err && <p className="error" role="alert">{err}</p>}
    </Sheet>
  );
  return <Lobby mp={mp} lang={lang} unlockedCities={unlockedCities} onClose={onClose} onCreator={onCreator} onOpenMission={onOpenMission} onMeet={onMeet} />;
}

function Lobby({ mp, lang, unlockedCities, onClose, onCreator, onOpenMission, onMeet }: { mp: MpClient; lang: Lang; unlockedCities: string[]; onClose: () => void; onCreator: () => void; onOpenMission: () => void; onMeet?: (uid: string) => boolean }) {
  const g = mp.group!;
  const me = g.members.find((m) => m.id === mp.you);
  const host = mp.isHost;
  const [city, setCity] = useState(g.select?.city ?? 'tashkent');
  const [confirmRemove, setConfirmRemove] = useState<MpMember | null>(null);
  const link = `${location.origin}/?join=${g.code}`;
  const missions = useMemo(() => MISSIONS.filter((m) => m.city === city && m.kind !== 'targeted' && m.kind !== 'review'), [city]);
  const act = async (m: Record<string, unknown>) => { const r = await mp.request(m); if (!r.ok) toast(r.error); return r.ok; };
  const selected = g.select ? MISSIONS.find((m) => m.id === g.select!.missionId) : undefined;
  const startable = g.members.filter((m) => m.online && m.ready && m.eligible?.ok).length >= 2;
  const hoursLeft = Math.max(0, Math.round((g.inviteExpiresAt - Date.now()) / 3600_000));
  return (
    <Sheet title="Your group" onClose={onClose} wide>
      <div className="lobby">
        <div className="lobby-main">
          <section className="invite">
            <p className="kicker">Invite code</p>
            <div className="row"><span className="code" aria-label={`Invite code ${g.code.split('').join(' ')}`}>{g.code}</span>
              <button className="btn" onClick={async () => { try { await navigator.clipboard.writeText(link); toast('Invite link copied.'); } catch { toast(link); } }}>Copy invite link</button>
              {host && <button className="btn ghost sm" onClick={() => act({ t: 'newcode' })}>New code</button>}
            </div>
            <p className="fine">Share it only with friends. It works for {hoursLeft} more hour{hoursLeft === 1 ? '' : 's'}; up to {g.maxSize} students.</p>
          </section>
          <section>
            <h3>Members ({g.members.length}/{g.maxSize})</h3>
            <ul className="plain members">
              {g.members.map((m) => (
                <li key={m.id} className={m.online ? 'online' : 'offline'}>
                  <Avatar2D appearance={m.appearance} size={40} title={`${m.name}’s character`} />
                  <div className="grow">
                    <strong>{m.name}</strong>{m.id === mp.you && <span className="fine"> (you)</span>} {m.host && <span className="badge host">Host</span>}
                    <span className="fine status">{m.online ? 'online' : 'offline'}{g.select && (m.ready ? ' · ready' : ' · not ready')}{m.role ? ` · ${ROLE_PLANS[g.session?.missionId ?? '']?.roles.find((r) => r.id === m.role)?.title ?? m.role}` : ''}</span>
                    {g.select && m.eligible && <span className={`fine ${m.eligible.ok ? 'ok' : 'error'}`}>{m.eligible.ok ? `✓ can play${m.eligible.reason ? ` — ${m.eligible.reason}` : ''}` : `✗ ${m.eligible.reason}`}</span>}
                  </div>
                  {onMeet && m.id !== mp.you && m.online && <button className="btn sm" onClick={() => { if (onMeet(m.id)) onClose(); else toast(`${m.name} is in another city or hasn’t moved yet.`); }}>Go to {m.name.replace(/^@/, '')}</button>}
                  {host && m.id !== mp.you && <button className="btn ghost sm" onClick={() => setConfirmRemove(m)}>Remove</button>}
                  {!host && m.id !== mp.you && <button className="btn ghost sm" onClick={async () => { const r = await mp.request({ t: 'mute', userId: m.id, muted: true }); toast(r.ok ? `Muted ${m.name}.` : r.error); }}>Mute</button>}
                </li>
              ))}
            </ul>
            <button className="link" onClick={onCreator}>Change my character or name tag</button>
          </section>
          {g.cars.length > 0 && (
            <section>
              <h3>Cars</h3>
              <ul className="plain">{g.cars.map((c) => {
                const inside = c.seats.some((s2) => s2?.id === mp.you);
                const free = c.seats.slice(1).filter((s2) => !s2).length;
                return <li key={c.rentalId} className="row"><span className="grow">{c.ownerName}’s {c.name} · {c.seats.filter(Boolean).length}/{c.seats.length} seats</span>
                  {!inside && free > 0 && <button className="btn sm" onClick={async () => { const r = await mp.request({ t: 'car.enter', rentalId: c.rentalId }); if (r.ok) { toast(`You’re riding with ${c.ownerName}.`); onClose(); } else toast(r.error); }}>Ride along</button>}
                  {inside && <span className="fine">You’re in this car</span>}
                </li>;
              })}</ul>
              <p className="fine">Ride along to travel with the group without driving — free for passengers.</p>
            </section>
          )}
          {g.session ? (
            <section className="callout">
              <strong>Team mission: {g.session.title}</strong>
              <p className="fine">{g.session.participants.map((p) => mp.memberName(p)).join(', ')}</p>
              {g.session.participants.includes(mp.you) ? <button className="btn primary" onClick={onOpenMission}>Open the mission</button> : <p className="fine">You joined after it started — you can chat and play the next one together.</p>}
              {host && <button className="btn ghost sm" onClick={() => act({ t: 'end-session' })}>End team mission</button>}
            </section>
          ) : mp.features.coop ? (
            <section>
              <h3>Mission</h3>
              {host ? (
                <>
                  <label className="field">City <select value={city} onChange={(e) => setCity(e.target.value)}>{CITIES.map((c) => <option key={c.id} value={c.id} disabled={!unlockedCities.includes(c.id)}>{c.name}{unlockedCities.includes(c.id) ? '' : ' (locked for you)'}</option>)}</select></label>
                  <ul className="plain mission-pick">
                    {missions.map((m) => {
                      const roles = !!ROLE_PLANS[m.id];
                      const on = g.select?.missionId === m.id;
                      return (
                        <li key={m.id}><button className={`pick-row ${on ? 'on' : ''}`} onClick={() => act({ t: 'select', missionId: m.id, pattern: roles ? 'roles' : 'together' })}>
                          <strong>{m.title}</strong> <span className="fine">{roles ? 'Split roles + solve together' : 'Solve together'} · ~{m.minutes} min</span>
                        </button></li>
                      );
                    })}
                  </ul>
                  {selected && ROLE_PLANS[selected.id] && (
                    <div className="seg-group" role="group" aria-label="How to play">
                      <button className={`seg ${g.select?.pattern === 'roles' ? 'on' : ''}`} aria-pressed={g.select?.pattern === 'roles'} onClick={() => act({ t: 'select', missionId: selected.id, pattern: 'roles' })}>Split roles</button>
                      <button className={`seg ${g.select?.pattern === 'together' ? 'on' : ''}`} aria-pressed={g.select?.pattern === 'together'} onClick={() => act({ t: 'select', missionId: selected.id, pattern: 'together' })}>Solve together</button>
                    </div>
                  )}
                  <button className="btn primary big" disabled={!selected || !startable} onClick={() => act({ t: 'start' })}>Start team mission</button>
                  {selected && !startable && <p className="fine">Waiting until at least two online students are ready and able to play it.</p>}
                </>
              ) : (
                <>
                  <p>{selected ? <>The host chose <strong>{selected.title}</strong> ({g.select?.pattern === 'roles' ? 'split roles' : 'solve together'}).</> : 'The host will choose a city and mission.'}</p>
                  {selected && <button className={`btn ${me?.ready ? '' : 'primary'}`} onClick={() => act({ t: 'ready', ready: !me?.ready })}>{me?.ready ? 'Not ready yet' : 'I’m ready to play'}</button>}
                </>
              )}
              <p className="fine">Solve together: everyone answers privately first, then the answers are shown, you discuss, and agree. Split roles: each student does a different part, and both are needed. Credit only ever goes to the student who answered.</p>
            </section>
          ) : <p className="fine">Team missions are switched off right now — you can still chat and explore together.</p>}
          <button className="btn ghost" onClick={() => act({ t: 'leave' })}>Leave group</button>
        </div>
        <div className="lobby-chat">
          <h3>Chat</h3>
          <ChatBox mp={mp} lang={lang} />
        </div>
      </div>
      {confirmRemove && (
        <div className="scrim" onClick={() => setConfirmRemove(null)}>
          <div className="sheet" role="dialog" aria-modal="true" aria-label="Remove member" onClick={(e) => e.stopPropagation()}>
            <h3>Remove {confirmRemove.name}?</h3>
            <p>They leave the group straight away and can no longer see its chat. Their own progress is not affected.</p>
            <div className="row end"><button className="btn ghost" onClick={() => setConfirmRemove(null)}>Cancel</button><button className="btn danger" onClick={async () => { await act({ t: 'remove', userId: confirmRemove.id }); setConfirmRemove(null); }}>Remove</button></div>
          </div>
        </div>
      )}
    </Sheet>
  );
}
