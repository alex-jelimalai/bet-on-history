import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { ApiError } from '../api/client';
import { api } from '../api/endpoints';
import { useCatalogue, useEntrants, useMe } from '../api/queries';
import type { User } from '../api/types';
import { Brand, SyntheticBadge } from '../components/Header';
import { MoonIcon } from '../components/Icons';
import { personInitials } from '../lib/format';
import { toggleTheme } from '../lib/theme';
import { passwordRules, strength, validateRegistration } from './password';
import { safeNext } from './safeNext';

type View = 'signin' | 'register' | 'reset';

const viewFromHash = (): View => {
  const h = window.location.hash.replace('#', '');
  return h === 'register' || h === 'reset' ? h : 'signin';
};
const firstName = (name: string) => name.trim().split(/\s+/)[0] || 'there';

export function LoginPage() {
  const [params] = useSearchParams();
  const next = safeNext(params.get('next'));
  const cameFor = !!params.get('next');
  const me = useMe();
  const catalogue = useCatalogue();
  const synthetic = catalogue.data ? catalogue.data.dataset.synthetic : false;
  const [view, setView] = useState<View>(viewFromHash);
  const navigate = useNavigate();
  const qc = useQueryClient();

  useEffect(() => {
    document.body.classList.add('auth-body');
    return () => document.body.classList.remove('auth-body');
  }, []);
  useEffect(() => {
    const onHash = () => setView(viewFromHash());
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);
  const user = me.data?.user ?? null;
  useEffect(() => {
    document.title = user ? 'Signed In' : view === 'register' ? 'Create Account' : view === 'reset' ? 'Reset Password' : 'Sign In';
  }, [user, view]);

  function go(v: View) {
    setView(v);
    try { window.history.replaceState(null, '', '#' + v); } catch { window.location.hash = v; }
  }

  /* A new session means a new CSRF token, so fetch it before moving on. */
  async function succeed(u: User, welcome: string) {
    try { await api.csrf(); } catch { /* the next request will surface any problem */ }
    qc.setQueryData(['me'], { user: u, demoEnabled: me.data?.demoEnabled ?? false });
    navigate(next, { replace: true, state: { flash: welcome + ', ' + firstName(u.name) + '.' } });
  }

  async function signOut() {
    try { await api.logout(); } catch { /* already signed out */ }
    qc.clear();
    try { await api.csrf(); } catch { /* retried on next submit */ }
    await qc.invalidateQueries({ queryKey: ['me'] });
    go('signin');
  }

  let card: ReactNode;
  if (me.isPending) card = <p className="muted">Checking your session.</p>;
  else if (user) {
    card = (
      <div className="signed">
        <div className="avatar" aria-hidden="true">{personInitials(user.name)}</div>
        <div><h1>You are signed in</h1><p className="lead" style={{ marginBottom: 0 }}>as <b>{user.name}</b>, {user.email}</p></div>
        <Link className="btn btn-primary btn-auth" to={next}>Continue to the simulator</Link>
        <button type="button" className="btn btn-ghost" onClick={signOut}>Sign out</button>
      </div>
    );
  } else if (view === 'register') card = <Register go={go} synthetic={synthetic} onDone={succeed} />;
  else if (view === 'reset') card = <Reset go={go} />;
  else card = <SignIn go={go} cameFor={cameFor} demoEnabled={!!me.data?.demoEnabled} onDone={succeed} />;

  return (
    <div className="auth">
      <aside className="auth-brand">
        <div className="auth-brand-top">
          <Brand />
          {synthetic && <SyntheticBadge />}
        </div>
        <div className="auth-pitch">
          <h2>Try a betting idea on past seasons before you trust it</h2>
          <p>Call games yourself, let patterns bet for you, or get told when a live pattern fires. Every result shows the thin samples and bad runs as well as the good ones.</p>
          <ul className="auth-features">
            <li><span className="af-icon" aria-hidden="true"><svg viewBox="0 0 24 24" width="18" height="18"><path d="M8 5v14l11-7z" fill="currentColor" /></svg></span><div><strong>Manual play</strong><span>Read the form, pick a market, stake or skip.</span></div></li>
            <li><span className="af-icon" aria-hidden="true"><svg viewBox="0 0 24 24" width="18" height="18"><path d="M13 3L5 13.5h6L10 21l8-10.5h-6z" fill="currentColor" /></svg></span><div><strong>Auto patterns</strong><span>"After 2 wins in a row, back the team."</span></div></li>
            <li><span className="af-icon" aria-hidden="true"><svg viewBox="0 0 24 24" width="18" height="18"><circle cx="12" cy="12" r="3" fill="currentColor" /><path d="M7.1 7.1a7 7 0 0 0 0 9.8M16.9 7.1a7 7 0 0 1 0 9.8" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" /></svg></span><div><strong>Live alerts</strong><span>A heads-up before any game a pattern picks.</span></div></li>
          </ul>
        </div>
        <svg className="auth-art" viewBox="0 0 400 120" preserveAspectRatio="none" aria-hidden="true">
          <path d="M0 92 L40 80 L80 86 L120 64 L160 72 L200 50 L240 58 L280 36 L320 46 L360 24 L400 30 L400 120 L0 120 Z" fill="rgba(255,255,255,0.08)" />
          <path d="M0 92 L40 80 L80 86 L120 64 L160 72 L200 50 L240 58 L280 36 L320 46 L360 24 L400 30" fill="none" stroke="rgba(255,255,255,0.55)" strokeWidth="2" vectorEffect="non-scaling-stroke" />
        </svg>
      </aside>
      <main className="auth-main">
        <div className="auth-tools">
          <button className="icon-btn auth-theme" type="button" aria-label="Toggle dark mode" onClick={toggleTheme}><MoonIcon /></button>
        </div>
        <div className="auth-card">{card}</div>
        <p className="auth-foot">Please use a password you do not use on any other site.</p>
      </main>
    </div>
  );
}

function Alert({ text, info }: { text: string; info?: boolean }) {
  return <div className={'form-alert' + (info ? ' info' : '')} role="alert"><span className="ic">{info ? 'i' : '!'}</span><div>{text}</div></div>;
}

function Tabs({ view, go }: { view: View; go: (v: View) => void }) {
  return (
    <div className="auth-tabs" role="tablist" aria-label="Account">
      <button type="button" role="tab" aria-selected={view === 'signin'} onClick={() => go('signin')}>Sign in</button>
      <button type="button" role="tab" aria-selected={view === 'register'} onClick={() => go('register')}>Create account</button>
    </div>
  );
}

function PasswordField({ id, label, autoComplete, value, onChange, error, extra }: {
  id: string; label: string; autoComplete: string; value: string; onChange: (v: string) => void; error?: string; extra?: ReactNode;
}) {
  const [show, setShow] = useState(false);
  const errId = 'err-' + id;
  return (
    <div className="field">
      <div className="label-row"><label htmlFor={id}>{label}</label>{extra}</div>
      <div className="pw">
        <input className="input" id={id} type={show ? 'text' : 'password'} autoComplete={autoComplete} maxLength={128} value={value}
          onChange={(e) => onChange(e.target.value)} aria-invalid={error ? true : undefined} aria-describedby={error ? errId : undefined} />
        <button type="button" className="pw-toggle" aria-label={show ? 'Hide password' : 'Show password'} aria-pressed={show} onClick={() => setShow(!show)}>{show ? 'Hide' : 'Show'}</button>
      </div>
      {error && <p className="field-error" id={errId}>{error}</p>}
    </div>
  );
}

const busyLabel = (busy: boolean, text: string) => (busy ? <><span className="spinner" aria-hidden="true"></span>Checking</> : text);

function SignIn({ go, cameFor, demoEnabled, onDone }: { go: (v: View) => void; cameFor: boolean; demoEnabled: boolean; onDone: (u: User, w: string) => void }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [remember, setRemember] = useState(false);
  const [busy, setBusy] = useState(false);
  const [alert, setAlert] = useState<string | null>(null);
  const [lockedUntil, setLockedUntil] = useState(0);
  const [, setNow] = useState(Date.now());
  const pwRef = useRef<HTMLInputElement>(null);

  /* While an email is locked out, count down on the button. */
  const left = Math.max(0, lockedUntil - Date.now());
  useEffect(() => {
    if (!lockedUntil) return;
    const id = setInterval(() => {
      setNow(Date.now());
      if (Date.now() >= lockedUntil) { setLockedUntil(0); setAlert(null); }
    }, 1000);
    return () => clearInterval(id);
  }, [lockedUntil]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (busy || left) return;
    setBusy(true); setAlert(null);
    try {
      const u = await api.login(email, password, remember);
      onDone(u, 'Welcome back');
    } catch (err) {
      const ae = err as ApiError;
      setAlert(ae.body?.message || 'Something went wrong while checking your details. Please try again.');
      if (ae.status === 429 && ae.body?.retryAfterSeconds) setLockedUntil(Date.now() + ae.body.retryAfterSeconds * 1000);
      setBusy(false);
      pwRef.current?.focus();
    }
  }

  async function demo() {
    setBusy(true); setAlert(null);
    try { onDone(await api.demo(), 'Welcome'); } catch (err) { setAlert((err as Error).message); setBusy(false); }
  }

  return (
    <>
      <Tabs view="signin" go={go} />
      <h1>Welcome back</h1><p className="lead">Sign in to pick up your strategies and live alerts.</p>
      {cameFor && !alert && <div style={{ marginBottom: 14 }}><Alert info text="Sign in to open the simulator." /></div>}
      <form className="auth-form" noValidate onSubmit={submit}>
        {alert && <Alert text={alert} />}
        <div className="field">
          <label htmlFor="si-email">Email</label>
          <input className="input" id="si-email" type="email" autoComplete="email" inputMode="email" maxLength={254} value={email} onChange={(e) => setEmail(e.target.value)} autoFocus />
        </div>
        <div className="field">
          <div className="label-row"><label htmlFor="si-password">Password</label><button type="button" className="text-btn" onClick={() => go('reset')}>Forgot password?</button></div>
          <PwInput id="si-password" value={password} onChange={setPassword} inputRef={pwRef} />
        </div>
        <label className="check"><input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} /><span>Keep me signed in on this device for 14 days</span></label>
        <button type="submit" className="btn btn-primary btn-auth" disabled={busy || left > 0}>
          {left > 0 ? 'Try again in ' + Math.ceil(left / 1000) + 's' : busyLabel(busy, 'Sign in')}
        </button>
      </form>
      {demoEnabled && (
        <>
          <div className="divider" style={{ marginTop: 14 }}>or</div>
          <button type="button" className="btn btn-demo" disabled={busy} onClick={demo}>Explore with the demo account</button>
        </>
      )}
      <p className="switch-line">New here? <button type="button" className="text-btn" onClick={() => go('register')}>Create an account</button></p>
    </>
  );
}

function PwInput({ id, value, onChange, inputRef }: { id: string; value: string; onChange: (v: string) => void; inputRef: React.RefObject<HTMLInputElement | null> }) {
  const [show, setShow] = useState(false);
  return (
    <div className="pw">
      <input className="input" id={id} ref={inputRef} type={show ? 'text' : 'password'} autoComplete="current-password" maxLength={128} value={value} onChange={(e) => onChange(e.target.value)} />
      <button type="button" className="pw-toggle" aria-label={show ? 'Hide password' : 'Show password'} aria-pressed={show} onClick={() => setShow(!show)}>{show ? 'Hide' : 'Show'}</button>
    </div>
  );
}

function Register({ go, synthetic, onDone }: { go: (v: View) => void; synthetic: boolean; onDone: (u: User, w: string) => void }) {
  const catalogue = useCatalogue();
  const [f, setF] = useState({ name: '', email: '', password: '', confirm: '', favCompetition: '', favTeam: '', adult: false, terms: false });
  /* Clubs come from the favourite league's own latest season. */
  const favSeasons = catalogue.data?.competitions.find((c) => c.code === f.favCompetition)?.seasons ?? [];
  const entrants = useEntrants(favSeasons[favSeasons.length - 1]);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [alert, setAlert] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const set = (patch: Partial<typeof f>) => setF((x) => ({ ...x, ...patch }));
  const st = strength(f.password);
  const leagues = (catalogue.data?.competitions ?? []).filter((c) => c.kind === 'LEAGUE');
  const clubs = f.favCompetition ? entrants.data?.competitions[f.favCompetition] ?? [] : [];

  const ORDER = ['name', 'email', 'password', 'confirm', 'adult', 'terms'];
  const IDS: Record<string, string> = { name: 'reg-name', email: 'reg-email', password: 'reg-password', confirm: 'reg-confirm', adult: 'reg-adult', terms: 'reg-terms' };
  const focusFirst = (errs: Record<string, string>) => {
    const k = ORDER.find((x) => errs[x]);
    if (k) setTimeout(() => document.getElementById(IDS[k])?.focus(), 0);
  };

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    const errs = validateRegistration(f);
    setErrors(errs); setAlert(null);
    if (Object.keys(errs).length) { focusFirst(errs); return; }
    setBusy(true);
    try {
      const u = await api.register({
        name: f.name.trim(), email: f.email.trim(), password: f.password, adult: f.adult, terms: f.terms,
        favCompetition: f.favCompetition || undefined, favTeam: f.favTeam || undefined
      });
      onDone(u, 'Welcome');
    } catch (err) {
      const ae = err as ApiError;
      const fe = ae.body?.fieldErrors ?? {};
      setErrors(fe);
      if (!Object.keys(fe).length) setAlert(ae.body?.message || 'Something went wrong while creating your account. Please try again.');
      focusFirst(fe);
      setBusy(false);
    }
  }

  const err = (k: string) => errors[k] ? <p className="field-error" id={'err-' + k}>{errors[k]}</p> : null;
  const inv = (k: string) => (errors[k] ? { 'aria-invalid': true, 'aria-describedby': 'err-' + k } : {});

  return (
    <>
      <Tabs view="register" go={go} />
      <h1>Create your account</h1>
      <p className="lead">{synthetic ? 'Free to try. Every fixture and price is synthetic, so no real money is involved.' : 'Free to try. No real money is involved.'}</p>
      <form className="auth-form" noValidate onSubmit={submit}>
        {alert && <Alert text={alert} />}
        <div className="field">
          <label htmlFor="reg-name">Full name</label>
          <input className="input" id="reg-name" autoComplete="name" maxLength={60} value={f.name} onChange={(e) => set({ name: e.target.value })} {...inv('name')} autoFocus />
          {err('name')}
        </div>
        <div className="field">
          <label htmlFor="reg-email">Email</label>
          <input className="input" id="reg-email" type="email" autoComplete="email" inputMode="email" maxLength={254} value={f.email} onChange={(e) => set({ email: e.target.value })} {...inv('email')} />
          {err('email')}
        </div>
        <PasswordField id="reg-password" label="Password" autoComplete="new-password" value={f.password} onChange={(v) => set({ password: v })} error={errors.password} />
        <div className="pw-strength" data-score={st.score} aria-hidden="true"><i></i><i></i><i></i><i></i><span>{st.label}</span></div>
        <ul className="rules" aria-live="polite">
          {passwordRules(f.password, f.email).map((r) => <li key={r.id} className={r.ok ? 'ok' : ''}>{r.label}</li>)}
        </ul>
        <PasswordField id="reg-confirm" label="Confirm password" autoComplete="new-password" value={f.confirm} onChange={(v) => set({ confirm: v })} error={errors.confirm} />
        <fieldset className="optional">
          <legend>Personalise (optional)</legend>
          <p>We will open the simulator on your club.</p>
          <div className="grid-2">
            <div className="field">
              <label htmlFor="reg-league">Favourite league</label>
              <select className="select" id="reg-league" value={f.favCompetition} onChange={(e) => set({ favCompetition: e.target.value, favTeam: '' })}>
                <option value="">No preference</option>
                {leagues.map((l) => <option key={l.code} value={l.code}>{l.name}</option>)}
              </select>
            </div>
            <div className="field">
              <label htmlFor="reg-team">Favourite club</label>
              <select className="select" id="reg-team" disabled={!f.favCompetition} value={f.favTeam} onChange={(e) => set({ favTeam: e.target.value })}>
                {f.favCompetition ? <option value="">No preference</option> : <option value="">Pick a league first</option>}
                {clubs.map((t) => <option key={t.code} value={t.code}>{t.name}</option>)}
              </select>
            </div>
          </div>
        </fieldset>
        <label className="check">
          <input type="checkbox" id="reg-adult" checked={f.adult} onChange={(e) => set({ adult: e.target.checked })} {...inv('adult')} />
          <span>I am 18 or older</span>{err('adult')}
        </label>
        <label className="check">
          <input type="checkbox" id="reg-terms" checked={f.terms} onChange={(e) => set({ terms: e.target.checked })} {...inv('terms')} />
          <span>{synthetic ? 'I understand this is a demo on synthetic data and nothing here is betting advice' : 'I understand this is a simulator and nothing here is betting advice'}</span>{err('terms')}
        </label>
        <button type="submit" className="btn btn-primary btn-auth" disabled={busy}>{busyLabel(busy, 'Create account')}</button>
      </form>
      <p className="switch-line">Already have an account? <button type="button" className="text-btn" onClick={() => go('signin')}>Sign in</button></p>
    </>
  );
}

function Reset({ go }: { go: (v: View) => void }) {
  const [email, setEmail] = useState('');
  const [done, setDone] = useState<string | null>(null);
  const [alert, setAlert] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    setBusy(true); setAlert(null);
    try {
      const res = await api.reset(email);
      setDone(res.message);
    } catch (err) {
      setAlert((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  if (done) {
    return (
      <>
        <h1>Check your inbox</h1>
        <div style={{ margin: '16px 0' }}><Alert info text={done} /></div>
        <button type="button" className="btn btn-primary btn-auth" onClick={() => { setDone(null); go('signin'); }}>Back to sign in</button>
      </>
    );
  }
  return (
    <>
      <h1>Reset your password</h1><p className="lead">Enter the email you signed up with and we will send a reset link.</p>
      <form className="auth-form" noValidate onSubmit={submit}>
        {alert && <Alert text={alert} />}
        <div className="field">
          <label htmlFor="rs-email">Email</label>
          <input className="input" id="rs-email" type="email" autoComplete="email" inputMode="email" maxLength={254} value={email} onChange={(e) => setEmail(e.target.value)} autoFocus />
        </div>
        <button type="submit" className="btn btn-primary btn-auth" disabled={busy}>{busyLabel(busy, 'Send reset link')}</button>
      </form>
      <p className="switch-line"><button type="button" className="text-btn" onClick={() => go('signin')}>Back to sign in</button></p>
    </>
  );
}
