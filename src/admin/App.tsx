import { useEffect, useState, type ReactNode } from 'react';
import { api, ApiError, ErrorLine, Loading, notify, Text, Toasts, useRoute, type Me, type Perm } from './lib';
import { Overview } from './pages/Overview';
import { QuestionEditor, QuestionList } from './pages/Questions';
import { BatchDetailPage, BatchList, ImportPage } from './pages/Import';
import { MissionEditor, MissionList } from './pages/Missions';
import { ReleasesPage, TrialsPage } from './pages/Releases';
import { AuditPage, PlayerDetail, PlayerList, StaffPage } from './pages/Players';
import { extraRoutes, EXTRA_NAV } from './pages/extra';

type NavItem = { path: string; label: string; perm?: Perm };
const NAV: { group: string; items: NavItem[] }[] = [
  { group: 'Overview', items: [{ path: '/overview', label: 'Overview' }] },
  { group: 'Players', items: [{ path: '/players', label: 'Players', perm: 'players.view' }, ...(EXTRA_NAV.Players ?? [])] },
  { group: 'Content', items: [{ path: '/questions', label: 'Questions' }, { path: '/import', label: 'Import questions', perm: 'content.import' }, { path: '/batches', label: 'Import batches' }, ...(EXTRA_NAV.Content ?? [])] },
  { group: 'World', items: [...(EXTRA_NAV.WorldFirst ?? []), { path: '/missions', label: 'Missions' }, ...(EXTRA_NAV.World ?? []), { path: '/trials', label: 'Final trials' }] },
  { group: 'Releases', items: [{ path: '/releases', label: 'Releases' }] },
  { group: 'Reports', items: [...(EXTRA_NAV.Reports ?? [])] },
  { group: 'Settings', items: [{ path: '/staff', label: 'Staff & roles' }, ...(EXTRA_NAV.Settings ?? []), { path: '/audit', label: 'Audit history', perm: 'audit.view' }] },
];

export function AdminApp() {
  const [me, setMe] = useState<Me | null>(null);
  const [phase, setPhase] = useState<'boot' | 'setup' | 'signin' | 'password' | 'denied' | 'ready'>('boot');
  const [err, setErr] = useState<string | null>(null);
  const load = async () => {
    try {
      const m = await api<Me>('/admin/me');
      setMe(m);
      setPhase(m.user.mustChangePassword ? 'password' : 'ready');
    } catch (e) {
      const status = (e as ApiError).status;
      if (status === 401) {
        const s = await api<{ needed: boolean }>('/admin/setup').catch(() => ({ needed: false }));
        setPhase(s.needed ? 'setup' : 'signin');
      } else if (status === 403) setPhase('denied');
      else setErr((e as Error).message);
    }
  };
  useEffect(() => { load(); }, []);
  if (err) return <div className="center"><ErrorLine error={err} /><button className="btn" onClick={() => location.reload()}>Try again</button></div>;
  if (phase === 'boot') return <div className="center"><Loading /></div>;
  if (phase === 'setup') return <Setup onDone={load} />;
  if (phase === 'signin' || phase === 'denied') return <SignIn denied={phase === 'denied'} onDone={load} />;
  if (phase === 'password' && me) return <ChangePassword me={me} onDone={load} />;
  return me ? <Shell me={me} /> : null;
}

function Brand() { return <div className="brand"><span>Ilm</span> <b>1600</b> <small>Admin</small></div>; }

function SignIn({ denied, onDone }: { denied: boolean; onDone: () => void }) {
  const [u, setU] = useState('');
  const [p, setP] = useState('');
  const [err, setErr] = useState<string | null>(denied ? 'This account does not have staff access. Sign in with a staff account, or ask the Owner for a role.' : null);
  const [busy, setBusy] = useState(false);
  useEffect(() => { document.title = 'Sign in · Ilm 1600 Admin'; }, []);
  return (
    <div className="login">
      <form className="login-card" onSubmit={async (e) => {
        e.preventDefault(); setBusy(true); setErr(null);
        try { if (denied) await api('/auth/signout', { body: {} }); await api('/auth/signin', { body: { username: u, password: p } }); onDone(); }
        catch (x) { setErr((x as Error).message); } finally { setBusy(false); }
      }}>
        <Brand />
        <h1>Staff sign-in</h1>
        <Text label="Username or email" value={u} onChange={setU} required />
        <Text label="Password" type="password" value={p} onChange={setP} required />
        <ErrorLine error={err} />
        <button className="btn primary big" disabled={busy || !u || !p}>{busy ? 'Signing in…' : 'Sign in'}</button>
        <p className="fine">Forgot your password? An Admin or the Owner can issue a temporary one from Staff & roles or the player page.</p>
        <p className="fine"><a href="/">← Back to the game</a></p>
      </form>
    </div>
  );
}

function Setup({ onDone }: { onDone: () => void }) {
  const [f, setF] = useState({ code: '', username: '', displayName: '', password: '', email: '' });
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => { document.title = 'First Owner setup · Ilm 1600 Admin'; }, []);
  return (
    <div className="login">
      <form className="login-card wide" onSubmit={async (e) => {
        e.preventDefault(); setBusy(true); setErr(null);
        try { await api('/admin/setup', { body: f }); await api('/auth/signin', { body: { username: f.username, password: f.password } }); notify('You are the Owner of Ilm 1600.'); onDone(); }
        catch (x) { setErr((x as Error).message); } finally { setBusy(false); }
      }}>
        <Brand />
        <h1>Set up the first Owner</h1>
        <p>No Owner exists yet. The server printed a one-time setup code in its log when it started (on Render: your service → <em>Logs</em>). The code stops working as soon as an Owner exists.</p>
        <Text label="Setup code from the server log" value={f.code} onChange={(v) => setF({ ...f, code: v.trim() })} required />
        <Text label="Username" value={f.username} onChange={(v) => setF({ ...f, username: v })} required hint="If you already have a game account, use it and its current password; it becomes the Owner." />
        <Text label="Your name" value={f.displayName} onChange={(v) => setF({ ...f, displayName: v })} />
        <Text label="Email (optional)" value={f.email} onChange={(v) => setF({ ...f, email: v })} />
        <Text label="Password (at least 8 characters)" type="password" value={f.password} onChange={(v) => setF({ ...f, password: v })} required />
        <ErrorLine error={err} />
        <button className="btn primary big" disabled={busy || !f.code || !f.username || !f.password}>{busy ? 'Setting up…' : 'Become the Owner'}</button>
      </form>
    </div>
  );
}

function ChangePassword({ me, onDone }: { me: Me; onDone: () => void }) {
  const [cur, setCur] = useState('');
  const [next, setNext] = useState('');
  const [err, setErr] = useState<string | null>(null);
  return (
    <div className="login">
      <form className="login-card" onSubmit={async (e) => { e.preventDefault(); setErr(null); try { await api('/auth/password', { body: { current: cur, next } }); onDone(); } catch (x) { setErr((x as Error).message); } }}>
        <Brand />
        <h1>Choose a new password</h1>
        <p>Hi {me.user.displayName}. You signed in with a temporary password; choose your own to continue.</p>
        <Text label="Temporary password" type="password" value={cur} onChange={setCur} required />
        <Text label="New password" type="password" value={next} onChange={setNext} required />
        <ErrorLine error={err} />
        <button className="btn primary big" disabled={!cur || next.length < 8}>Save</button>
      </form>
    </div>
  );
}

function Shell({ me }: { me: Me }) {
  const route = useRoute();
  const [open, setOpen] = useState(false);
  const top = `/${route.parts[0] ?? 'overview'}`;
  const allowed = (i: NavItem) => !i.perm || me.perms.includes(i.perm);
  useEffect(() => { setOpen(false); window.scrollTo(0, 0); }, [route.path]);
  const id = route.parts[1] ? decodeURIComponent(route.parts.slice(1).join('/')) : undefined;
  let page: ReactNode;
  switch (top) {
    case '/overview': page = <Overview me={me} days={Number(route.params.get('days') ?? 7)} />; break;
    case '/questions': page = id ? <QuestionEditor key={id} me={me} id={id} /> : <QuestionList me={me} route={route} />; break;
    case '/import': page = <ImportPage me={me} />; break;
    case '/batches': page = id ? <BatchDetailPage me={me} id={id} /> : <BatchList route={route} />; break;
    case '/missions': page = id ? <MissionEditor key={id} me={me} id={id} /> : <MissionList me={me} route={route} />; break;
    case '/releases': page = <ReleasesPage me={me} route={route} />; break;
    case '/trials': page = <TrialsPage route={route} />; break;
    case '/players': page = me.perms.includes('players.view') ? (id ? <PlayerDetail key={id} me={me} id={id} /> : <PlayerList route={route} />) : <NoAccess />; break;
    case '/staff': page = <StaffPage me={me} />; break;
    case '/audit': page = me.perms.includes('audit.view') ? <AuditPage route={route} /> : <NoAccess />; break;
    default: page = extraRoutes(top, id, me, route) ?? <main className="page"><h1>Not found</h1><p><a href="#/overview">Go to the overview</a></p></main>;
  }
  return (
    <div className={`shell ${open ? 'nav-open' : ''}`}>
      <aside className="nav" aria-label="Admin sections">
        <Brand />
        {NAV.map((g) => {
          const items = g.items.filter(allowed);
          if (!items.length) return null;
          return <div key={g.group} className="nav-group"><h3>{g.group}</h3>{items.map((i) => <a key={i.path} href={`#${i.path}`} className={top === i.path ? 'on' : ''} aria-current={top === i.path ? 'page' : undefined}>{i.label}</a>)}</div>;
        })}
        <div className="nav-foot">
          <div>{me.user.displayName} · <b>{me.role === 'editor' ? 'Content Editor' : me.role[0].toUpperCase() + me.role.slice(1)}</b></div>
          <a href="/" target="_blank" rel="noreferrer">Open the game</a>
          <button className="link" onClick={async () => { await api('/auth/signout', { body: {} }).catch(() => undefined); location.reload(); }}>Sign out</button>
        </div>
      </aside>
      <button className="nav-toggle btn sm" onClick={() => setOpen(!open)} aria-expanded={open}>Menu</button>
      <div className="content">{page}</div>
      <Toasts />
    </div>
  );
}

function NoAccess() { return <main className="page"><h1>No access</h1><p>Your role can’t open this page.</p></main>; }
