import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { ApiError } from '../api/client';
import { api } from '../api/endpoints';
import { useCatalogue, useEntrants, useMe } from '../api/queries';
import type { User } from '../api/types';
import { Brand, SyntheticBadge } from '../components/Header';
import { MoonIcon } from '../components/Icons';
import { personInitials } from '../lib/format';
import { useDocumentTitle } from '../lib/title';
import { toggleTheme } from '../lib/theme';
import { LanguagePicker } from '../components/LanguagePicker';
import { msgs, useT } from '../i18n';
import { passwordRules, strength, validateRegistration } from './password';
import { safeNext } from './safeNext';
import { rememberRef, signupRef } from '../lib/referral';
import { AgreeLine, LegalLinks } from '../features/legal/LegalPage';
import { LandingAbout } from './Landing';

type View = 'signin' | 'register' | 'reset' | 'newpass';

const viewFromHash = (): View => {
  /* The page is also rendered at build time, where there is no window. */
  if (typeof window === 'undefined') return 'signin';
  const h = window.location.hash.replace('#', '');
  return h === 'register' || h === 'reset' ? h : 'signin';
};
const firstName = (name: string) => name.trim().split(/\s+/)[0] || msgs().auth.there;

/* `home` is the public front page at /, the one page search engines index:
   the same pitch and sign-in, without a redirect in front of it. */
export function LoginPage({ home = false }: { home?: boolean }) {
  const [params] = useSearchParams();
  const next = safeNext(params.get('next'));
  const cameFor = !!params.get('next');
  const me = useMe();
  const catalogue = useCatalogue();
  const synthetic = catalogue.data?.dataset?.synthetic ?? false;
  /* /reset?token=... is the link from a reset email: it opens the new-password
     form. Without a token it falls back to asking for a link. */
  const location = useLocation();
  const token = location.pathname === '/reset' ? params.get('token') : null;
  const [view, setView] = useState<View>(() => (location.pathname === '/reset' ? (token ? 'newpass' : 'reset') : viewFromHash()));
  const navigate = useNavigate();
  const qc = useQueryClient();
  const t = useT();

  useEffect(() => {
    document.body.classList.add('auth-body');
    return () => document.body.classList.remove('auth-body');
  }, []);
  /* A shared link's channel tag, kept until the visitor registers. */
  useEffect(() => { rememberRef(params.get('ref')); }, [params]);
  useEffect(() => {
    const onHash = () => setView(viewFromHash());
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);
  const user = me.data?.user ?? null;
  useDocumentTitle(user ? t.auth.titleSignedIn : view === 'register' ? t.auth.titleRegister : view === 'reset' ? t.auth.titleReset
    : view === 'newpass' ? t.auth.titleNewPassword : home ? undefined : t.auth.titleSignIn);

  function go(v: View) {
    setView(v);
    /* Leaving the email link's page drops the token from the address bar. */
    if (location.pathname === '/reset') { navigate('/login#' + v, { replace: true }); return; }
    try { window.history.replaceState(null, '', '#' + v); } catch { window.location.hash = v; }
  }

  /* A new session means a new CSRF token, so fetch it before moving on. */
  async function succeed(u: User, welcome: string) {
    try { await api.csrf(); } catch { /* the next request will surface any problem */ }
    qc.setQueryData(['me'], { user: u, demoEnabled: me.data?.demoEnabled ?? false });
    navigate(next, { replace: true, state: { flash: msgs().auth.greeting(welcome, firstName(u.name)) } });
  }

  async function signOut() {
    try { await api.logout(); } catch { /* already signed out */ }
    qc.clear();
    try { await api.csrf(); } catch { /* retried on next submit */ }
    await qc.invalidateQueries({ queryKey: ['me'] });
    go('signin');
  }

  let card: ReactNode;
  if (me.isPending) card = <p className="muted">{t.common.checkingSession}</p>;
  else if (user) {
    card = (
      <div className="signed">
        <div className="avatar" aria-hidden="true">{personInitials(user.name)}</div>
        <div><h2>{t.auth.signedInTitle}</h2><p className="lead" style={{ marginBottom: 0 }}>{t.auth.signedInAs} <b>{user.name}</b>, {user.email}</p></div>
        <Link className="btn btn-primary btn-auth" to={next}>{t.auth.continue}</Link>
        <button type="button" className="btn btn-ghost" onClick={signOut}>{t.common.signOut}</button>
      </div>
    );
  } else if (view === 'register') card = <Register go={go} synthetic={synthetic} onDone={succeed} />;
  else if (view === 'reset') card = <Reset go={go} missingToken={location.pathname === '/reset'} />;
  else if (view === 'newpass') card = <SetPassword token={token ?? ''} go={go} />;
  else card = <SignIn go={go} cameFor={cameFor} demoEnabled={!!me.data?.demoEnabled} onDone={succeed} />;

  /* The front page's call to action switches to the register card. */
  function register() {
    go('register');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  return (
    <>
    <div className="auth">
      <aside className="auth-brand">
        <div className="auth-brand-top">
          <Brand />
          {synthetic && <SyntheticBadge />}
        </div>
        <div className="auth-pitch">
          <h1>{t.auth.pitchTitle}</h1>
          <p>{t.auth.pitchText}</p>
          <ul className="auth-features">
            <li><span className="af-icon" aria-hidden="true"><svg viewBox="0 0 24 24" width="18" height="18"><path d="M8 5v14l11-7z" fill="currentColor" /></svg></span><div><strong>{t.auth.featManual}</strong><span>{t.auth.featManualText}</span></div></li>
            <li><span className="af-icon" aria-hidden="true"><svg viewBox="0 0 24 24" width="18" height="18"><path d="M13 3L5 13.5h6L10 21l8-10.5h-6z" fill="currentColor" /></svg></span><div><strong>{t.auth.featAuto}</strong><span>{t.auth.featAutoText}</span></div></li>
            <li><span className="af-icon" aria-hidden="true"><svg viewBox="0 0 24 24" width="18" height="18"><circle cx="12" cy="12" r="3" fill="currentColor" /><path d="M7.1 7.1a7 7 0 0 0 0 9.8M16.9 7.1a7 7 0 0 1 0 9.8" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" /></svg></span><div><strong>{t.auth.featLive}</strong><span>{t.auth.featLiveText}</span></div></li>
          </ul>
        </div>
        <svg className="auth-art" viewBox="0 0 400 120" preserveAspectRatio="none" aria-hidden="true">
          <path d="M0 92 L40 80 L80 86 L120 64 L160 72 L200 50 L240 58 L280 36 L320 46 L360 24 L400 30 L400 120 L0 120 Z" fill="rgba(255,255,255,0.08)" />
          <path d="M0 92 L40 80 L80 86 L120 64 L160 72 L200 50 L240 58 L280 36 L320 46 L360 24 L400 30" fill="none" stroke="rgba(255,255,255,0.55)" strokeWidth="2" vectorEffect="non-scaling-stroke" />
        </svg>
      </aside>
      <main className="auth-main">
        <div className="auth-tools">
          <LanguagePicker />
          <button className="icon-btn auth-theme" type="button" aria-label={t.common.toggleDark} onClick={toggleTheme}><MoonIcon /></button>
        </div>
        <div className="auth-card">{card}</div>
        <p className="auth-foot">{t.auth.foot}</p>
        <LegalLinks />
      </main>
    </div>
    {!user && <LandingAbout onRegister={register} />}
    </>
  );
}

function Alert({ text, info }: { text: string; info?: boolean }) {
  return <div className={'form-alert' + (info ? ' info' : '')} role="alert"><span className="ic">{info ? 'i' : '!'}</span><div>{text}</div></div>;
}

function Tabs({ view, go }: { view: View; go: (v: View) => void }) {
  const t = useT();
  return (
    <div className="auth-tabs" role="tablist" aria-label={t.header.account}>
      <button type="button" role="tab" aria-selected={view === 'signin'} onClick={() => go('signin')}>{t.auth.tabSignIn}</button>
      <button type="button" role="tab" aria-selected={view === 'register'} onClick={() => go('register')}>{t.auth.tabRegister}</button>
    </div>
  );
}

function PasswordField({ id, label, autoComplete, value, onChange, error, extra }: {
  id: string; label: string; autoComplete: string; value: string; onChange: (v: string) => void; error?: string; extra?: ReactNode;
}) {
  const [show, setShow] = useState(false);
  const t = useT();
  const errId = 'err-' + id;
  return (
    <div className="field">
      <div className="label-row"><label htmlFor={id}>{label}</label>{extra}</div>
      <div className="pw">
        <input className="input" id={id} type={show ? 'text' : 'password'} autoComplete={autoComplete} maxLength={128} value={value}
          onChange={(e) => onChange(e.target.value)} aria-invalid={error ? true : undefined} aria-describedby={error ? errId : undefined} />
        <button type="button" className="pw-toggle" aria-label={show ? t.auth.hidePassword : t.auth.showPassword} aria-pressed={show} onClick={() => setShow(!show)}>{show ? t.auth.hide : t.auth.show}</button>
      </div>
      {error && <p className="field-error" id={errId}>{error}</p>}
    </div>
  );
}

const busyLabel = (busy: boolean, text: string) => (busy ? <><span className="spinner" aria-hidden="true"></span>{msgs().auth.checking}</> : text);

function SignIn({ go, cameFor, demoEnabled, onDone }: { go: (v: View) => void; cameFor: boolean; demoEnabled: boolean; onDone: (u: User, w: string) => void }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [remember, setRemember] = useState(false);
  const [busy, setBusy] = useState(false);
  const [alert, setAlert] = useState<string | null>(null);
  const [lockedUntil, setLockedUntil] = useState(0);
  const [, setNow] = useState(Date.now());
  const pwRef = useRef<HTMLInputElement>(null);
  const t = useT();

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
      onDone(u, msgs().auth.welcomeBack);
    } catch (err) {
      const ae = err as ApiError;
      setAlert(ae.body?.message || msgs().auth.signInFailed);
      if (ae.status === 429 && ae.body?.retryAfterSeconds) setLockedUntil(Date.now() + ae.body.retryAfterSeconds * 1000);
      setBusy(false);
      pwRef.current?.focus();
    }
  }

  async function demo() {
    setBusy(true); setAlert(null);
    try { onDone(await api.demo(), msgs().auth.welcome); } catch (err) { setAlert((err as Error).message); setBusy(false); }
  }

  return (
    <>
      <Tabs view="signin" go={go} />
      <h2>{t.auth.welcomeBack}</h2><p className="lead">{t.auth.signInLead}</p>
      {cameFor && !alert && <div style={{ marginBottom: 14 }}><Alert info text={t.auth.signInToOpen} /></div>}
      <form className="auth-form" noValidate onSubmit={submit}>
        {alert && <Alert text={alert} />}
        <div className="field">
          <label htmlFor="si-email">{t.auth.email}</label>
          <input className="input" id="si-email" type="email" autoComplete="email" inputMode="email" maxLength={254} value={email} onChange={(e) => setEmail(e.target.value)} autoFocus />
        </div>
        <div className="field">
          <div className="label-row"><label htmlFor="si-password">{t.auth.password}</label><button type="button" className="text-btn" onClick={() => go('reset')}>{t.auth.forgot}</button></div>
          <PwInput id="si-password" value={password} onChange={setPassword} inputRef={pwRef} />
        </div>
        <label className="check"><input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} /><span>{t.auth.remember}</span></label>
        <button type="submit" className="btn btn-primary btn-auth" disabled={busy || left > 0}>
          {left > 0 ? t.auth.tryAgainIn(Math.ceil(left / 1000)) : busyLabel(busy, t.auth.signIn)}
        </button>
      </form>
      {demoEnabled && (
        <>
          <div className="divider" style={{ marginTop: 14 }}>{t.auth.or}</div>
          <button type="button" className="btn btn-demo" disabled={busy} onClick={demo}>{t.auth.demo}</button>
        </>
      )}
      <p className="switch-line">{t.auth.newHere} <button type="button" className="text-btn" onClick={() => go('register')}>{t.auth.createAnAccount}</button></p>
    </>
  );
}

function PwInput({ id, value, onChange, inputRef }: { id: string; value: string; onChange: (v: string) => void; inputRef: React.RefObject<HTMLInputElement | null> }) {
  const [show, setShow] = useState(false);
  const t = useT();
  return (
    <div className="pw">
      <input className="input" id={id} ref={inputRef} type={show ? 'text' : 'password'} autoComplete="current-password" maxLength={128} value={value} onChange={(e) => onChange(e.target.value)} />
      <button type="button" className="pw-toggle" aria-label={show ? t.auth.hidePassword : t.auth.showPassword} aria-pressed={show} onClick={() => setShow(!show)}>{show ? t.auth.hide : t.auth.show}</button>
    </div>
  );
}

function Register({ go, synthetic, onDone }: { go: (v: View) => void; synthetic: boolean; onDone: (u: User, w: string) => void }) {
  const catalogue = useCatalogue();
  const t = useT();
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
        favCompetition: f.favCompetition || undefined, favTeam: f.favTeam || undefined, ref: signupRef()
      });
      onDone(u, msgs().auth.welcome);
    } catch (err) {
      const ae = err as ApiError;
      const fe = ae.body?.fieldErrors ?? {};
      setErrors(fe);
      if (!Object.keys(fe).length) setAlert(ae.body?.message || msgs().auth.registerFailed);
      focusFirst(fe);
      setBusy(false);
    }
  }

  const err = (k: string) => errors[k] ? <p className="field-error" id={'err-' + k}>{errors[k]}</p> : null;
  const inv = (k: string) => (errors[k] ? { 'aria-invalid': true, 'aria-describedby': 'err-' + k } : {});

  return (
    <>
      <Tabs view="register" go={go} />
      <h2>{t.auth.registerTitle}</h2>
      <p className="lead">{synthetic ? t.auth.registerLeadSynthetic : t.auth.registerLead}</p>
      <form className="auth-form" noValidate onSubmit={submit}>
        {alert && <Alert text={alert} />}
        <div className="field">
          <label htmlFor="reg-name">{t.auth.fullName}</label>
          <input className="input" id="reg-name" autoComplete="name" maxLength={60} value={f.name} onChange={(e) => set({ name: e.target.value })} {...inv('name')} autoFocus />
          {err('name')}
        </div>
        <div className="field">
          <label htmlFor="reg-email">{t.auth.email}</label>
          <input className="input" id="reg-email" type="email" autoComplete="email" inputMode="email" maxLength={254} value={f.email} onChange={(e) => set({ email: e.target.value })} {...inv('email')} />
          {err('email')}
        </div>
        <PasswordField id="reg-password" label={t.auth.password} autoComplete="new-password" value={f.password} onChange={(v) => set({ password: v })} error={errors.password} />
        <div className="pw-strength" data-score={st.score} aria-hidden="true"><i></i><i></i><i></i><i></i><span>{st.label}</span></div>
        <ul className="rules" aria-live="polite">
          {passwordRules(f.password, f.email).map((r) => <li key={r.id} className={r.ok ? 'ok' : ''}>{r.label}</li>)}
        </ul>
        <PasswordField id="reg-confirm" label={t.auth.confirmPassword} autoComplete="new-password" value={f.confirm} onChange={(v) => set({ confirm: v })} error={errors.confirm} />
        <fieldset className="optional">
          <legend>{t.auth.personalise}</legend>
          <p>{t.auth.personaliseText}</p>
          <div className="grid-2">
            <div className="field">
              <label htmlFor="reg-league">{t.auth.favLeague}</label>
              <select className="select" id="reg-league" value={f.favCompetition} onChange={(e) => set({ favCompetition: e.target.value, favTeam: '' })}>
                <option value="">{t.auth.noPreference}</option>
                {leagues.map((l) => <option key={l.code} value={l.code}>{l.name}</option>)}
              </select>
            </div>
            <div className="field">
              <label htmlFor="reg-team">{t.auth.favClub}</label>
              <select className="select" id="reg-team" disabled={!f.favCompetition} value={f.favTeam} onChange={(e) => set({ favTeam: e.target.value })}>
                {f.favCompetition ? <option value="">{t.auth.noPreference}</option> : <option value="">{t.auth.pickLeagueFirst}</option>}
                {clubs.map((t) => <option key={t.code} value={t.code}>{t.name}</option>)}
              </select>
            </div>
          </div>
        </fieldset>
        <label className="check">
          <input type="checkbox" id="reg-adult" checked={f.adult} onChange={(e) => set({ adult: e.target.checked })} {...inv('adult')} />
          <span>{t.auth.adult}</span>{err('adult')}
        </label>
        <label className="check">
          <input type="checkbox" id="reg-terms" checked={f.terms} onChange={(e) => set({ terms: e.target.checked })} {...inv('terms')} />
          <span>{synthetic ? t.auth.termsSynthetic : t.auth.terms}</span>{err('terms')}
        </label>
        <AgreeLine />
        <button type="submit" className="btn btn-primary btn-auth" disabled={busy}>{busyLabel(busy, t.auth.createAccount)}</button>
      </form>
      <p className="switch-line">{t.auth.haveAccount} <button type="button" className="text-btn" onClick={() => go('signin')}>{t.auth.signIn}</button></p>
    </>
  );
}

function Reset({ go, missingToken = false }: { go: (v: View) => void; missingToken?: boolean }) {
  const [email, setEmail] = useState('');
  const [done, setDone] = useState<string | null>(null);
  const [alert, setAlert] = useState<string | null>(missingToken ? msgs().auth.resetLinkMissing : null);
  const [busy, setBusy] = useState(false);
  const t = useT();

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
        <h2>{t.auth.checkInbox}</h2>
        <div style={{ margin: '16px 0' }}><Alert info text={done} /></div>
        <button type="button" className="btn btn-primary btn-auth" onClick={() => { setDone(null); go('signin'); }}>{t.auth.backToSignIn}</button>
      </>
    );
  }
  return (
    <>
      <h2>{t.auth.resetTitle}</h2><p className="lead">{t.auth.resetLead}</p>
      <form className="auth-form" noValidate onSubmit={submit}>
        {alert && <Alert text={alert} />}
        <div className="field">
          <label htmlFor="rs-email">{t.auth.email}</label>
          <input className="input" id="rs-email" type="email" autoComplete="email" inputMode="email" maxLength={254} value={email} onChange={(e) => setEmail(e.target.value)} autoFocus />
        </div>
        <button type="submit" className="btn btn-primary btn-auth" disabled={busy}>{busyLabel(busy, t.auth.sendReset)}</button>
      </form>
      <p className="switch-line"><button type="button" className="text-btn" onClick={() => go('signin')}>{t.auth.backToSignIn}</button></p>
    </>
  );
}

/* The page a reset email links to. The token never leaves the request body;
   the checklist mirrors the server's password rules, which still decide. */
function SetPassword({ token, go }: { token: string; go: (v: View) => void }) {
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [alert, setAlert] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const t = useT();
  const st = strength(password);
  const rules = passwordRules(password, '').filter((r) => r.id !== 'email');

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    const failed = rules.find((r) => !r.ok);
    const next: Record<string, string> = {};
    if (failed) next.password = failed.id === 'length' ? t.auth.errPasswordLength : t.auth.errPasswordCommon;
    if (confirm !== password) next.confirm = t.auth.errConfirm;
    setErrors(next);
    if (Object.keys(next).length) return;
    setBusy(true); setAlert(null);
    try {
      await api.resetConfirm(token, password);
      setDone(true);
    } catch (err) {
      if (err instanceof ApiError && err.body.fieldErrors) setErrors(err.body.fieldErrors);
      else setAlert((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  if (done) {
    return (
      <>
        <h2>{t.auth.passwordChangedTitle}</h2>
        <div style={{ margin: '16px 0' }}><Alert info text={t.auth.passwordChangedText} /></div>
        <button type="button" className="btn btn-primary btn-auth" onClick={() => go('signin')}>{t.auth.signIn}</button>
      </>
    );
  }
  return (
    <>
      <h2>{t.auth.newPasswordTitle}</h2><p className="lead">{t.auth.newPasswordLead}</p>
      <form className="auth-form" noValidate onSubmit={submit}>
        {alert && (
          <>
            <Alert text={alert} />
            <p className="switch-line"><button type="button" className="text-btn" onClick={() => go('reset')}>{t.auth.requestNewLink}</button></p>
          </>
        )}
        <PasswordField id="np-password" label={t.auth.newPassword} autoComplete="new-password" value={password} onChange={setPassword} error={errors.password} />
        <div className="pw-strength" data-score={st.score} aria-hidden="true"><i></i><i></i><i></i><i></i><span>{st.label}</span></div>
        <ul className="rules" aria-live="polite">
          {rules.map((r) => <li key={r.id} className={r.ok ? 'ok' : ''}>{r.label}</li>)}
        </ul>
        <PasswordField id="np-confirm" label={t.auth.confirmPassword} autoComplete="new-password" value={confirm} onChange={setConfirm} error={errors.confirm} />
        <button type="submit" className="btn btn-primary btn-auth" disabled={busy}>{busyLabel(busy, t.auth.setPassword)}</button>
      </form>
      <p className="switch-line"><button type="button" className="text-btn" onClick={() => go('signin')}>{t.auth.backToSignIn}</button></p>
    </>
  );
}
