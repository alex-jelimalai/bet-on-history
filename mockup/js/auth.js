/* Mock authentication for the simulator pages.

   This is a front-end mockup, NOT real security. Accounts live in this
   browser's storage and every check runs client-side, so anyone with dev tools
   can read or edit them. It exists to settle the sign-in and registration flow.
   A real build needs server-side auth over HTTPS, httpOnly session cookies,
   CSRF protection, server-side rate limiting and a real reset flow.

   Even so, it follows the habits a real one should keep: passwords are never
   stored, only a salted PBKDF2-SHA256 hash; sign-in failures give one generic
   message whether or not the email exists; repeated failures lock the email
   out for a while; sessions expire; and the post-login redirect only goes to
   pages on an allow-list. The demo account has no password at all, so nothing
   secret is written into this file.

   Loaded with a data-guard attribute, the script redirects to login.html
   before the rest of the page loads when nobody is signed in. */
(function (BOH) {
  'use strict';

  var USERS_KEY = 'boh-auth-users-v1';
  var SESSION_KEY = 'boh-auth-session-v1';
  var ATTEMPTS_KEY = 'boh-auth-attempts-v1';
  var FLASH_KEY = 'boh-auth-flash-v1';
  var HOUR = 3600000, DAY = 24 * HOUR;

  var config = {
    /* OWASP's 2023 figure for PBKDF2-HMAC-SHA256. Each user record keeps its
       own count, so raising this later leaves existing accounts working. The
       tests lower it to stay quick. */
    iterations: 600000,
    sessionMs: 8 * HOUR,
    rememberMs: 14 * DAY,
    maxAttempts: 5,
    lockMs: 30000
  };

  var SAFE_NEXT = ['simulator.html'];
  var DEFAULT_NEXT = 'simulator.html';

  /* A short list is enough to show the check; a real service would test
     against a breached-password corpus. */
  var COMMON = ['password', 'password1', 'password123', '123456789012', 'qwertyuiop', 'letmein123',
    'iloveyou123', 'football123', 'soccer12345', 'welcome12345', 'admin1234567', 'passw0rd1234',
    'bettingwin123', 'qwerty123456', 'abc123456789'];

  var DEMO = { id: 'demo', name: 'Demo Punter', email: 'demo@example.com', favLeague: 'EPL', favTeam: 'Arsenal', demo: true };

  /* ------------------------------------------------------------- storage */

  var memory = {};
  function memoryStore() {
    return {
      getItem: function (k) { return Object.prototype.hasOwnProperty.call(memory, k) ? memory[k] : null; },
      setItem: function (k, v) { memory[k] = String(v); },
      removeItem: function (k) { delete memory[k]; }
    };
  }
  /* Storage can be missing or throw (private windows, blocked site data), so
     every access is guarded and falls back to memory for the current page. */
  function store(kind) {
    try {
      var s = window[kind];
      s.setItem('boh-probe', '1');
      s.removeItem('boh-probe');
      return s;
    } catch (e) {
      return null;
    }
  }
  var local = store('localStorage');
  var session = store('sessionStorage');
  var persistent = !!local;
  if (!local) local = memoryStore();
  if (!session) session = local;

  function readJSON(s, key, fallback) {
    try {
      var raw = s.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch (e) {
      return fallback;
    }
  }
  function writeJSON(s, key, value) {
    try { s.setItem(key, JSON.stringify(value)); } catch (e) { /* quota or blocked: this page keeps working */ }
  }
  function remove(s, key) {
    try { s.removeItem(key); } catch (e) { /* ignore */ }
  }

  function users() { return readJSON(local, USERS_KEY, []); }
  function saveUsers(list) { writeJSON(local, USERS_KEY, list); }
  function findUser(email) {
    var e = normEmail(email), list = users();
    for (var i = 0; i < list.length; i++) if (list[i].email === e) return list[i];
    return null;
  }
  function findById(id) {
    if (id === DEMO.id) return DEMO;
    var list = users();
    for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i];
    return null;
  }

  /* -------------------------------------------------------------- crypto */

  function subtle() {
    var c = window.crypto;
    return c && c.subtle ? c.subtle : null;
  }
  function randomHex(bytes) {
    var a = new Uint8Array(bytes);
    window.crypto.getRandomValues(a);
    return toHex(a);
  }
  function toHex(buf) {
    var a = new Uint8Array(buf), s = '';
    for (var i = 0; i < a.length; i++) s += (a[i] < 16 ? '0' : '') + a[i].toString(16);
    return s;
  }
  function fromHex(hex) {
    var a = new Uint8Array(hex.length / 2);
    for (var i = 0; i < a.length; i++) a[i] = parseInt(hex.substr(i * 2, 2), 16);
    return a;
  }

  function derive(password, saltHex, iterations) {
    var sb = subtle();
    if (!sb) return Promise.reject(new Error('unsupported'));
    var enc = new TextEncoder();
    return sb.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveBits'])
      .then(function (key) {
        return sb.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: fromHex(saltHex), iterations: iterations }, key, 256);
      })
      .then(toHex);
  }

  /* Compare every character so the loop does not exit early on a mismatch. */
  function sameHex(a, b) {
    if (a.length !== b.length) return false;
    var diff = 0;
    for (var i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
    return diff === 0;
  }

  /* ---------------------------------------------------------- validation */

  function normEmail(e) { return String(e || '').trim().toLowerCase(); }
  function validEmail(e) {
    return e.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(e);
  }

  /* Rules shown live under the password field. Length carries most of the
     weight; the character mix only nudges the meter. */
  function passwordRules(pw, email) {
    var handle = normEmail(email).split('@')[0];
    return [
      { id: 'length', label: 'At least 12 characters', ok: pw.length >= 12 && pw.length <= 128 },
      { id: 'common', label: 'Not a common password', ok: pw.length > 0 && COMMON.indexOf(pw.toLowerCase()) < 0 },
      { id: 'email', label: 'Does not contain your email name', ok: pw.length > 0 && !(handle.length >= 4 && pw.toLowerCase().indexOf(handle) >= 0) }
    ];
  }
  function strength(pw) {
    if (!pw) return { score: 0, label: '' };
    var kinds = 0;
    if (/[a-z]/.test(pw)) kinds++;
    if (/[A-Z]/.test(pw)) kinds++;
    if (/[0-9]/.test(pw)) kinds++;
    if (/[^A-Za-z0-9]/.test(pw)) kinds++;
    var score = pw.length < 8 ? 1 : pw.length < 12 ? 1 + (kinds >= 3 ? 1 : 0) : pw.length < 16 ? 2 + (kinds >= 3 ? 1 : 0) : 3 + (kinds >= 2 ? 1 : 0);
    if (COMMON.indexOf(pw.toLowerCase()) >= 0) score = 1;
    score = Math.max(1, Math.min(4, score));
    return { score: score, label: ['', 'Weak', 'Fair', 'Good', 'Strong'][score] };
  }

  function validateRegistration(f) {
    var errors = {};
    var name = String(f.name || '').trim();
    var email = normEmail(f.email);
    if (name.length < 2 || name.length > 60) errors.name = 'Enter your name, 2 to 60 characters.';
    if (!validEmail(email)) errors.email = 'Enter a valid email address.';
    var failed = passwordRules(f.password || '', email).filter(function (r) { return !r.ok; });
    if (failed.length) errors.password = failed[0].label + ' is required.';
    if ((f.confirm || '') !== (f.password || '')) errors.confirm = 'The passwords do not match.';
    if (!f.adult) errors.adult = 'You need to confirm you are 18 or older.';
    if (!f.terms) errors.terms = 'Please confirm you understand this is a demo.';
    return errors;
  }

  /* ------------------------------------------------------------ attempts */

  function attempts() { return readJSON(local, ATTEMPTS_KEY, {}); }
  function lockedFor(email) {
    var a = attempts()[normEmail(email)];
    if (!a || !a.until) return 0;
    return Math.max(0, a.until - Date.now());
  }
  function recordFailure(email) {
    var all = attempts(), k = normEmail(email), a = all[k] || { count: 0, until: 0 };
    a.count++;
    if (a.count >= config.maxAttempts) { a.until = Date.now() + config.lockMs; a.count = 0; }
    all[k] = a;
    writeJSON(local, ATTEMPTS_KEY, all);
  }
  function clearFailures(email) {
    var all = attempts();
    delete all[normEmail(email)];
    writeJSON(local, ATTEMPTS_KEY, all);
  }

  /* ------------------------------------------------------------- session */

  function startSession(user, remember) {
    var s = { token: randomHex(16), userId: user.id, expires: Date.now() + (remember ? config.rememberMs : config.sessionMs) };
    remove(local, SESSION_KEY);
    remove(session, SESSION_KEY);
    writeJSON(remember ? local : session, SESSION_KEY, s);
    return publicUser(user);
  }

  function current() {
    var s = readJSON(session, SESSION_KEY, null) || readJSON(local, SESSION_KEY, null);
    if (!s || !s.userId || !s.expires || s.expires <= Date.now()) {
      if (s) signOut();
      return null;
    }
    var u = findById(s.userId);
    return u ? publicUser(u) : null;
  }

  function publicUser(u) {
    return { id: u.id, name: u.name, email: u.email, favLeague: u.favLeague || '', favTeam: u.favTeam || '', demo: !!u.demo };
  }

  function signOut() {
    remove(local, SESSION_KEY);
    remove(session, SESSION_KEY);
  }

  /* ---------------------------------------------------------------- flows */

  var GENERIC = 'That email and password do not match an account.';

  function register(f) {
    var errors = validateRegistration(f);
    var email = normEmail(f.email);
    if (!errors.email && (findUser(email) || email === DEMO.email)) errors.email = 'An account with this email already exists. Try signing in.';
    if (Object.keys(errors).length) return Promise.resolve({ ok: false, errors: errors });
    if (!subtle()) return Promise.resolve({ ok: false, errors: { form: 'This browser cannot run the demo sign-in. Please use a current browser.' } });
    var salt = randomHex(16);
    return derive(f.password, salt, config.iterations).then(function (hash) {
      var user = {
        id: 'u' + randomHex(8), name: String(f.name).trim(), email: email,
        salt: salt, hash: hash, iterations: config.iterations,
        favLeague: f.favLeague || '', favTeam: f.favTeam || '', createdAt: Date.now()
      };
      var list = users();
      list.push(user);
      saveUsers(list);
      return { ok: true, user: startSession(user, !!f.remember) };
    });
  }

  function signIn(email, password, remember) {
    var wait = lockedFor(email);
    if (wait) return Promise.resolve({ ok: false, locked: wait, error: 'Too many attempts. Try again in ' + Math.ceil(wait / 1000) + ' seconds.' });
    if (!validEmail(normEmail(email)) || !password) return Promise.resolve({ ok: false, error: 'Enter your email and password.' });
    if (!subtle()) return Promise.resolve({ ok: false, error: 'This browser cannot run the demo sign-in. Please use a current browser.' });
    var user = findUser(email);
    /* An unknown email still pays for a full hash, so response time does not
       reveal which emails have accounts. */
    var salt = user ? user.salt : '00000000000000000000000000000000';
    var iterations = user ? user.iterations : config.iterations;
    return derive(password, salt, iterations).then(function (hash) {
      if (!user || !sameHex(hash, user.hash)) {
        recordFailure(email);
        var now = lockedFor(email);
        return { ok: false, locked: now, error: now ? 'Too many attempts. Try again in ' + Math.ceil(now / 1000) + ' seconds.' : GENERIC };
      }
      clearFailures(email);
      return { ok: true, user: startSession(user, !!remember) };
    });
  }

  function startDemo() {
    return startSession(DEMO, false);
  }

  /* Always the same answer, so the reset form cannot be used to discover
     which emails are registered. Nothing is sent. */
  function requestReset(email) {
    var e = normEmail(email);
    if (!validEmail(e)) return { ok: false, error: 'Enter a valid email address.' };
    return { ok: true, message: 'If an account exists for ' + e + ', a reset link would be on its way. This demo does not send email.' };
  }

  /* Only same-folder pages on the allow-list, so a crafted ?next= link cannot
     bounce a signed-in user to another site. */
  function safeNext(next) {
    return SAFE_NEXT.indexOf(String(next || '')) >= 0 ? next : DEFAULT_NEXT;
  }

  function setFlash(msg) { writeJSON(session, FLASH_KEY, msg); }
  function takeFlash() {
    var m = readJSON(session, FLASH_KEY, null);
    remove(session, FLASH_KEY);
    return m;
  }

  BOH.auth = {
    config: config, persistent: persistent, DEMO_EMAIL: DEMO.email,
    normEmail: normEmail, validEmail: validEmail, passwordRules: passwordRules, strength: strength,
    validateRegistration: validateRegistration, register: register, signIn: signIn, startDemo: startDemo,
    requestReset: requestReset, current: current, signOut: signOut, safeNext: safeNext,
    lockedFor: lockedFor, setFlash: setFlash, takeFlash: takeFlash
  };

  /* Page guard. Runs as the script loads, before the page's other scripts, so
     a signed-out visitor never sees the protected page. Without working
     storage a session cannot survive the hop between pages, so the page opens
     and the app shows a guest notice instead of looping back to sign-in. */
  if (typeof document !== 'undefined' && document.currentScript && document.currentScript.hasAttribute('data-guard')) {
    var page = String(window.location.pathname.split('/').pop() || '');
    if (persistent && !current()) {
      window.location.replace('login.html?next=' + encodeURIComponent(safeNext(page)));
    }
  }
})(window.BOH = window.BOH || {});
