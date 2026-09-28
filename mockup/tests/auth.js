/* Checks over the mock sign-in: `node tests/auth.js`.

   Loads js/auth.js with Node's Web Crypto and in-memory storage, then walks
   registration, sign-in, lockout, sessions and the redirect allow-list. The
   hash iteration count is lowered so the run stays quick; the stored count per
   user is what verification uses, so that does not weaken what is tested.
   Finally checks login.html and simulator.html carry what the scripts expect. */
'use strict';

const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { webcrypto } = require('crypto');

const ROOT = path.join(__dirname, '..');
let failures = 0;
let checks = 0;

function check(name, condition, detail) {
  checks++;
  if (condition) console.log('  pass  ' + name);
  else { failures++; console.log('  FAIL  ' + name + (detail ? '  - ' + detail : '')); }
}
function section(t) { console.log('\n' + t); }

function fakeStorage() {
  const m = new Map();
  return {
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => m.set(k, String(v)),
    removeItem: (k) => m.delete(k),
    dump: () => [...m.values()].join('\n')
  };
}

function boot() {
  const local = fakeStorage(), session = fakeStorage();
  const window = { localStorage: local, sessionStorage: session, crypto: webcrypto };
  const ctx = vm.createContext({ window, TextEncoder, Uint8Array, Promise, Date, Math, JSON, String, Object, Array, parseInt });
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'js', 'auth.js'), 'utf8'), ctx, { filename: 'auth.js' });
  const A = window.BOH.auth;
  A.config.iterations = 2000;
  return { A, local, session };
}

const good = {
  name: 'Sam Taylor', email: 'Sam.Taylor@Example.com', password: 'blue harbour lantern 7',
  confirm: 'blue harbour lantern 7', adult: true, terms: true, favLeague: 'LIGA', favTeam: 'Sevilla'
};

async function main() {
  section('validation');
  {
    const { A } = boot();
    const e1 = A.validateRegistration(Object.assign({}, good, { email: 'not-an-email' }));
    check('a malformed email is rejected', !!e1.email);
    const e2 = A.validateRegistration(Object.assign({}, good, { password: 'short', confirm: 'short' }));
    check('a password under 12 characters is rejected', !!e2.password);
    const e3 = A.validateRegistration(Object.assign({}, good, { password: 'password123', confirm: 'password123' }));
    check('a common password is rejected', !!e3.password);
    const e4 = A.validateRegistration(Object.assign({}, good, { password: 'samtaylor-rocks-99', confirm: 'samtaylor-rocks-99', email: 'samtaylor@example.com' }));
    check('a password containing the email name is rejected', !!e4.password);
    const e5 = A.validateRegistration(Object.assign({}, good, { confirm: 'something else entirely' }));
    check('mismatched confirmation is rejected', !!e5.confirm);
    const e6 = A.validateRegistration(Object.assign({}, good, { adult: false, terms: false }));
    check('both consents are required', !!e6.adult && !!e6.terms);
    check('a good registration has no errors', Object.keys(A.validateRegistration(good)).length === 0,
      JSON.stringify(A.validateRegistration(good)));
    check('the strength meter rates a long mixed password strong', A.strength('Blue harbour lantern 7!').score === 4);
    check('the strength meter rates a common password weak', A.strength('password123').score === 1);
  }

  section('registration and storage');
  {
    const { A, local, session } = boot();
    const res = await A.register(good);
    check('a valid registration succeeds and signs in', res.ok && A.current() && A.current().email === 'sam.taylor@example.com');
    check('the password is never written to storage', !local.dump().includes(good.password) && !session.dump().includes(good.password));
    const stored = JSON.parse(local.getItem('boh-auth-users-v1'))[0];
    check('a salted hash is stored instead', /^[0-9a-f]{64}$/.test(stored.hash) && /^[0-9a-f]{32}$/.test(stored.salt));
    check('the profile handed to pages carries no hash or salt', !('hash' in A.current()) && !('salt' in A.current()));
    check('favourites are kept', A.current().favLeague === 'LIGA' && A.current().favTeam === 'Sevilla');
    const dup = await A.register(Object.assign({}, good, { email: 'SAM.TAYLOR@example.com' }));
    check('the same email in another case cannot register twice', !dup.ok && !!dup.errors.email);
    await A.register(Object.assign({}, good, { email: 'other@example.com' }));
    const list = JSON.parse(local.getItem('boh-auth-users-v1'));
    check('the same password gets a different salt and hash per user', list[0].salt !== list[1].salt && list[0].hash !== list[1].hash);
    check('a registration without "keep me signed in" uses the tab session', session.getItem('boh-auth-session-v1') && !local.getItem('boh-auth-session-v1'));
  }

  section('sign in');
  {
    const { A, local } = boot();
    await A.register(good);
    A.signOut();
    check('signing out clears the session', A.current() === null);
    const ok = await A.signIn('  SAM.taylor@example.com ', good.password, true);
    check('the right password signs in, email case and spaces ignored', ok.ok && A.current().name === 'Sam Taylor');
    check('"keep me signed in" stores the session on the device', !!local.getItem('boh-auth-session-v1'));
    A.signOut();
    const wrong = await A.signIn(good.email, 'blue harbour lantern 8', false);
    const unknown = await A.signIn('nobody@example.com', good.password, false);
    check('a wrong password fails', !wrong.ok && A.current() === null);
    check('wrong password and unknown email get the same message', wrong.error === unknown.error, wrong.error + ' | ' + unknown.error);
    check('the demo email cannot be signed into with a password', !(await A.signIn(A.DEMO_EMAIL, 'anything at all 123', false)).ok);
  }

  section('lockout');
  {
    const { A } = boot();
    await A.register(good);
    A.signOut();
    let last;
    for (let i = 0; i < A.config.maxAttempts; i++) last = await A.signIn(good.email, 'wrong password number ' + i, false);
    check('the fifth failure locks the email', last.locked > 0 && /Too many attempts/.test(last.error));
    const blocked = await A.signIn(good.email, good.password, false);
    check('even the right password is refused while locked', !blocked.ok && A.current() === null);
    check('other emails are not locked', A.lockedFor('other@example.com') === 0);
  }

  section('sessions');
  {
    const { A, session } = boot();
    await A.register(good);
    const s = JSON.parse(session.getItem('boh-auth-session-v1'));
    check('sessions carry a random token', /^[0-9a-f]{32}$/.test(s.token));
    check('a tab session lasts eight hours', Math.abs(s.expires - Date.now() - 8 * 3600000) < 5000);
    s.expires = Date.now() - 1;
    session.setItem('boh-auth-session-v1', JSON.stringify(s));
    check('an expired session is treated as signed out', A.current() === null);
    check('and is cleared from storage', session.getItem('boh-auth-session-v1') === null);
    const demo = A.startDemo();
    check('the demo account signs in without a password', demo.demo === true && A.current().email === A.DEMO_EMAIL);
    const reset = A.requestReset('nobody@example.com'), reset2 = A.requestReset('sam.taylor@example.com');
    check('password reset answers the same way for any email', reset.ok && reset2.ok &&
      reset.message.replace('nobody@example.com', '') === reset2.message.replace('sam.taylor@example.com', ''));
    A.setFlash('Welcome, Sam.');
    check('the welcome message is read once', A.takeFlash() === 'Welcome, Sam.' && A.takeFlash() === null);
  }

  section('redirect allow-list');
  {
    const { A } = boot();
    check('simulator.html is allowed', A.safeNext('simulator.html') === 'simulator.html');
    check('a page off the list is refused', A.safeNext('index.html') === 'simulator.html');
    check('an outside site is refused', A.safeNext('https://example.org/') === 'simulator.html');
    check('a protocol-relative link is refused', A.safeNext('//example.org') === 'simulator.html');
    check('a script URL is refused', A.safeNext('javascript:alert(1)') === 'simulator.html');
    check('an empty value falls back to the simulator', A.safeNext('') === 'simulator.html');
  }

  section('page wiring');
  {
    const login = fs.readFileSync(path.join(ROOT, 'login.html'), 'utf8');
    const app = fs.readFileSync(path.join(ROOT, 'js', 'login-app.js'), 'utf8');
    const sim = fs.readFileSync(path.join(ROOT, 'simulator.html'), 'utf8');
    const scripts = (login.match(/<script src="([^"]+)"><\/script>/g) || []).map((s) => /src="([^"]+)"/.exec(s)[1]);
    check('login.html loads auth, data, then its app', JSON.stringify(scripts) === JSON.stringify(['js/auth.js', 'js/data.js', 'js/login-app.js']), scripts.join(', '));
    check('login.html is not itself guarded', !/data-guard/.test(login));
    const wanted = [...new Set([...app.matchAll(/\$\('([^']+)'\)/g)].map((m) => m[1]))];
    const built = ['si-', 'reg-', 'rs-', 'pw-', 'form-alert'];
    const missing = wanted.filter((id) => !login.includes('id="' + id + '"') && !built.some((b) => id.startsWith(b)));
    check('every static id the login script asks for exists', missing.length === 0, missing.join(', '));
    const built2 = [...app.matchAll(/id="([a-z-]+)"/g), ...app.matchAll(/pwField\('([a-z-]+)'/g)].map((m) => m[1]);
    const unbuilt = wanted.filter((id) => !login.includes('id="' + id + '"') && !built2.includes(id));
    check('every dynamic id the login script asks for is rendered by it', unbuilt.length === 0, unbuilt.join(', '));
    const head = /<head>([\s\S]*?)<\/head>/.exec(sim)[1];
    check('simulator.html runs the guard in its head, before any app script', /<script src="js\/auth.js" data-guard><\/script>/.test(head) && !/sim-app/.test(head));
    check('simulator.html has the account menu', ['user-btn', 'user-avatar', 'user-name', 'user-panel'].every((id) => sim.includes('id="' + id + '"')));
    check('login page keeps the synthetic-data badge', /class="badge"[^>]*>[\s\S]*Synthetic data/.test(login));
    const copy = login + [...app.matchAll(/'([^'\\]|\\.)*'/g)].map((m) => m[0]).join('\n');
    check('no en or em dashes in login copy', !/[–—]/.test(copy));
    check('password inputs declare their autocomplete purpose', /current-password/.test(app) && /new-password/.test(app));
  }

  console.log('\n' + (checks - failures) + ' of ' + checks + ' checks passed');
  if (failures) process.exit(1);
}

main().catch((e) => { console.log('crashed: ' + e.stack); process.exit(1); });
