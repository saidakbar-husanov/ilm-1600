import { useState } from 'react';
import { LANG_LABEL } from '../content/i18n';
import type { Lang } from '../engine/types';
import { auth, type User } from './store';

/** Sign in / create an account. */
export function AuthScreen({ onDone }: { onDone: (u: User) => void }) {
  const [mode, setMode] = useState<'in' | 'up'>('up');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [language, setLanguage] = useState<Lang>('uz');
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<{ text: string; field?: string } | null>(null);
  const submit = async (e: { preventDefault(): void }) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setErr(null);
    const r = mode === 'in' ? await auth.signIn(username, password) : await auth.signUp({ username, password, displayName: displayName || username, email: email || undefined, language });
    setBusy(false);
    if (r.ok) onDone(r.user); else setErr({ text: r.error, field: r.field });
  };
  const fieldErr = (f: string) => (err?.field === f ? <span className="error" role="alert">{err.text}</span> : null);
  return (
    <div className="auth">
      <div className="auth-art" aria-hidden="true">
        <svg viewBox="0 0 800 200" preserveAspectRatio="xMidYMax slice">
          <path d="M0 200V150h40v-20h30v70zM90 200V120q40-50 80 0v80zM190 200V140h50v60zM260 200l6-120h6l3-60 3 60h6l6 120zM330 200V100h40v100zM390 200l40-90 40 90zM500 200V90h14l12-60 12 60h14v110zM580 200V70h24v130zM620 200l20-160 20 160zM680 200V110h40v90zM740 200V130h60v70z" />
        </svg>
      </div>
      <form className="auth-card" onSubmit={submit} noValidate>
        <h1>Ilm <span>1600</span></h1>
        <p className="tag">English 800 + Math 800. Five cities, from Tashkent to New York.</p>
        <div className="seg-group" role="tablist" aria-label="Account">
          <button type="button" role="tab" aria-selected={mode === 'up'} className={`seg ${mode === 'up' ? 'on' : ''}`} onClick={() => { setMode('up'); setErr(null); }}>Create account</button>
          <button type="button" role="tab" aria-selected={mode === 'in'} className={`seg ${mode === 'in' ? 'on' : ''}`} onClick={() => { setMode('in'); setErr(null); }}>Sign in</button>
        </div>
        <label>Username{mode === 'in' && ' or email'}
          <input name="username" autoComplete="username" value={username} onChange={(e) => setUsername(e.target.value)} required aria-invalid={err?.field === 'username'} />
          {fieldErr('username')}
        </label>
        {mode === 'up' && (
          <>
            <label>Your name (shown in the game)
              <input name="name" autoComplete="name" value={displayName} onChange={(e) => setDisplayName(e.target.value)} maxLength={40} placeholder={username || 'e.g. Ruxshona'} />
              {fieldErr('displayName')}
            </label>
            <label>Email (optional)
              <input name="email" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />
              {fieldErr('email')}
            </label>
          </>
        )}
        <label>Password
          <span className="pw">
            <input name="password" type={show ? 'text' : 'password'} autoComplete={mode === 'up' ? 'new-password' : 'current-password'} value={password} onChange={(e) => setPassword(e.target.value)} minLength={8} required aria-invalid={err?.field === 'password'} />
            <button type="button" className="link" onClick={() => setShow((v) => !v)}>{show ? 'Hide' : 'Show'}</button>
          </span>
          {mode === 'up' && <span className="fine">At least 8 characters.</span>}
          {fieldErr('password')}
        </label>
        {mode === 'up' && (
          <div className="seg-group" role="group" aria-label="Language mode">
            {(['uz', 'ru'] as Lang[]).map((l) => <button type="button" key={l} className={`seg ${language === l ? 'on' : ''}`} aria-pressed={language === l} onClick={() => setLanguage(l)}>{LANG_LABEL[l]}</button>)}
          </div>
        )}
        {err && !err.field && <p className="error" role="alert">{err.text}</p>}
        <button className="btn primary big" disabled={busy || !username || !password}>{busy ? 'Please wait…' : mode === 'up' ? 'Create account' : 'Sign in'}</button>
        <p className="fine">Your progress is saved to your account and works on any device.</p>
      </form>
    </div>
  );
}

/** After staff issue a temporary password, the student chooses a new one before playing. */
export function ChangePassword({ user, onDone }: { user: User; onDone: (u: User) => void }) {
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [again, setAgain] = useState('');
  const [err, setErr] = useState<{ text: string; field?: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const submit = async (e: { preventDefault(): void }) => {
    e.preventDefault();
    if (next !== again) { setErr({ text: 'The two new passwords don’t match.', field: 'again' }); return; }
    setBusy(true);
    const r = await auth.changePassword(current, next);
    setBusy(false);
    if (!r.ok) { setErr({ text: r.error, field: r.field }); return; }
    onDone(r.user);
  };
  return (
    <div className="auth">
      <form className="auth-card" onSubmit={submit}>
        <h1>Ilm <span>1600</span></h1>
        <p className="tag">Hi {user.displayName}! Choose a new password to continue. Your progress is safe.</p>
        <label>Temporary password<input type="password" name="current" autoComplete="current-password" value={current} onChange={(e) => setCurrent(e.target.value)} required />{err?.field === 'current' && <span className="error" role="alert">{err.text}</span>}</label>
        <label>New password<input type="password" name="next" autoComplete="new-password" value={next} onChange={(e) => setNext(e.target.value)} required minLength={8} />{err?.field === 'next' && <span className="error" role="alert">{err.text}</span>}</label>
        <label>New password again<input type="password" name="again" autoComplete="new-password" value={again} onChange={(e) => setAgain(e.target.value)} required />{err?.field === 'again' && <span className="error" role="alert">{err.text}</span>}</label>
        {err && !err.field && <p className="error" role="alert">{err.text}</p>}
        <button className="btn primary big" disabled={busy || !current || !next}>{busy ? 'Please wait…' : 'Save and continue'}</button>
      </form>
    </div>
  );
}
