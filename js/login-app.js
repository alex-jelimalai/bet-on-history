/* Sign-in, registration and password reset for login.html.

   Views are swapped by the URL hash (#signin, #register, #reset) so each one can
   be linked to. All checks go through BOH.auth; this file only renders and
   wires the forms. Values typed into a form survive a failed submit because the
   draft lives in state, and live feedback (password rules, club list) patches
   its own element rather than redrawing the form under the cursor. */
(function (BOH) {
  'use strict';

  var A = BOH.auth, D = BOH.data;

  function $(id) { return document.getElementById(id); }
  function esc(s) {
    return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }
  function initials(name) {
    var w = String(name).trim().split(/\s+/).filter(Boolean);
    return (w.length > 1 ? w[0][0] + w[w.length - 1][0] : (w[0] || '?').slice(0, 2)).toUpperCase();
  }
  function firstName(name) { return String(name).trim().split(/\s+/)[0] || 'there'; }

  function param(name) {
    var m = new RegExp('[?&]' + name + '=([^&#]*)').exec(window.location.search);
    return m ? decodeURIComponent(m[1].replace(/\+/g, ' ')) : '';
  }
  var NEXT = A.safeNext(param('next'));
  var CAME_FOR = param('next') ? NEXT : '';

  var S = {
    view: 'signin',
    busy: false,
    errors: {},
    alert: null,
    resetDone: null,
    signin: { email: '', remember: false },
    reg: { name: '', email: '', favLeague: '', favTeam: '', adult: false, terms: false },
    lockTimer: null
  };

  function viewFromHash() {
    var h = window.location.hash.replace('#', '');
    return h === 'register' || h === 'reset' ? h : 'signin';
  }

  /* ------------------------------------------------------------ rendering */

  function fieldError(key) {
    return S.errors[key] ? '<p class="field-error" id="err-' + key + '">' + esc(S.errors[key]) + '</p>' : '';
  }
  function invalid(key) {
    return S.errors[key] ? ' aria-invalid="true" aria-describedby="err-' + key + '"' : '';
  }
  function alertHTML() {
    if (!S.alert) return '';
    return '<div class="form-alert' + (S.alert.info ? ' info' : '') + '" role="alert" id="form-alert"><span class="ic">' + (S.alert.info ? 'i' : '!') + '</span><div>' + esc(S.alert.text) + '</div></div>';
  }
  function submitLabel(text) {
    return S.busy ? '<span class="spinner" aria-hidden="true"></span>Checking' : text;
  }
  function tabs() {
    return '<div class="auth-tabs" role="tablist" aria-label="Account">' +
      '<button type="button" role="tab" data-view="signin" aria-selected="' + (S.view === 'signin') + '">Sign in</button>' +
      '<button type="button" role="tab" data-view="register" aria-selected="' + (S.view === 'register') + '">Create account</button></div>';
  }
  function pwField(id, label, autocomplete, extra) {
    return '<div class="field"><div class="label-row"><label for="' + id + '">' + label + '</label>' + (extra || '') + '</div>' +
      '<div class="pw"><input class="input" id="' + id + '" type="password" autocomplete="' + autocomplete + '" maxlength="128"' + invalid(id === 'reg-confirm' ? 'confirm' : 'password') + '>' +
      '<button type="button" class="pw-toggle" data-toggle="' + id + '" aria-label="Show password" aria-pressed="false">Show</button></div>' +
      fieldError(id === 'reg-confirm' ? 'confirm' : 'password') + '</div>';
  }

  function signinHTML() {
    var locked = S.signin.email ? A.lockedFor(S.signin.email) : 0;
    return tabs() + '<h1>Welcome back</h1><p class="lead">Sign in to pick up your strategies and live alerts.</p>' +
      (CAME_FOR && !S.alert ? '<div class="form-alert info" style="margin-bottom:14px"><span class="ic">i</span><div>Sign in to open the simulator.</div></div>' : '') +
      '<form class="auth-form" id="signin-form" novalidate>' + alertHTML() +
      '<div class="field"><label for="si-email">Email</label><input class="input" id="si-email" type="email" autocomplete="email" inputmode="email" maxlength="254" value="' + esc(S.signin.email) + '"></div>' +
      pwField('si-password', 'Password', 'current-password', '<button type="button" class="text-btn" data-view="reset">Forgot password?</button>') +
      '<label class="check"><input type="checkbox" id="si-remember"' + (S.signin.remember ? ' checked' : '') + '><span>Keep me signed in on this device for 14 days</span></label>' +
      '<button type="submit" class="btn btn-primary btn-auth" id="si-submit"' + (S.busy || locked ? ' disabled' : '') + '>' + submitLabel('Sign in') + '</button></form>' +
      '<div class="divider" style="margin-top:14px">or</div>' +
      '<button type="button" class="btn btn-demo" data-action="demo">Explore with the demo account</button>' +
      '<p class="switch-line">New here? <button type="button" class="text-btn" data-view="register">Create an account</button></p>';
  }

  function leagueOptions(sel) {
    return '<option value="">No preference</option>' + D.LEAGUES.map(function (l) {
      return '<option value="' + l.id + '"' + (l.id === sel ? ' selected' : '') + '>' + esc(l.name) + '</option>';
    }).join('');
  }
  function teamOptions(league, sel) {
    var l = D.LEAGUES.filter(function (x) { return x.id === league; })[0];
    if (!l) return '<option value="">Pick a league first</option>';
    return '<option value="">No preference</option>' + l.teams.map(function (t) {
      return '<option value="' + esc(t) + '"' + (t === sel ? ' selected' : '') + '>' + esc(t) + '</option>';
    }).join('');
  }

  function registerHTML() {
    var r = S.reg;
    return tabs() + '<h1>Create your account</h1><p class="lead">Free to try. Every fixture and price is synthetic, so no real money is involved.</p>' +
      '<form class="auth-form" id="register-form" novalidate>' + alertHTML() +
      '<div class="field"><label for="reg-name">Full name</label><input class="input" id="reg-name" autocomplete="name" maxlength="60" value="' + esc(r.name) + '"' + invalid('name') + '>' + fieldError('name') + '</div>' +
      '<div class="field"><label for="reg-email">Email</label><input class="input" id="reg-email" type="email" autocomplete="email" inputmode="email" maxlength="254" value="' + esc(r.email) + '"' + invalid('email') + '>' + fieldError('email') + '</div>' +
      pwField('reg-password', 'Password', 'new-password') +
      '<div class="pw-strength" id="pw-meter" data-score="0" aria-hidden="true"><i></i><i></i><i></i><i></i><span></span></div>' +
      '<ul class="rules" id="pw-rules" aria-live="polite">' + rulesHTML('', r.email) + '</ul>' +
      pwField('reg-confirm', 'Confirm password', 'new-password') +
      '<fieldset class="optional"><legend>Personalise (optional)</legend><p>We will open the simulator on your club.</p><div class="grid-2">' +
      '<div class="field"><label for="reg-league">Favourite league</label><select class="select" id="reg-league">' + leagueOptions(r.favLeague) + '</select></div>' +
      '<div class="field"><label for="reg-team">Favourite club</label><select class="select" id="reg-team"' + (r.favLeague ? '' : ' disabled') + '>' + teamOptions(r.favLeague, r.favTeam) + '</select></div>' +
      '</div></fieldset>' +
      '<label class="check"><input type="checkbox" id="reg-adult"' + (r.adult ? ' checked' : '') + invalid('adult') + '><span>I am 18 or older</span>' + fieldError('adult') + '</label>' +
      '<label class="check"><input type="checkbox" id="reg-terms"' + (r.terms ? ' checked' : '') + invalid('terms') + '><span>I understand this is a demo on synthetic data and nothing here is betting advice</span>' + fieldError('terms') + '</label>' +
      '<button type="submit" class="btn btn-primary btn-auth" id="reg-submit"' + (S.busy ? ' disabled' : '') + '>' + submitLabel('Create account') + '</button></form>' +
      '<p class="switch-line">Already have an account? <button type="button" class="text-btn" data-view="signin">Sign in</button></p>';
  }

  function rulesHTML(pw, email) {
    return A.passwordRules(pw, email).map(function (rule) {
      return '<li class="' + (rule.ok ? 'ok' : '') + '">' + esc(rule.label) + '</li>';
    }).join('');
  }

  function resetHTML() {
    if (S.resetDone) {
      return '<h1>Check your inbox</h1><div class="form-alert info" style="margin:16px 0"><span class="ic">i</span><div>' + esc(S.resetDone) + '</div></div>' +
        '<button type="button" class="btn btn-primary btn-auth" data-view="signin">Back to sign in</button>';
    }
    return '<h1>Reset your password</h1><p class="lead">Enter the email you signed up with and we will send a reset link.</p>' +
      '<form class="auth-form" id="reset-form" novalidate>' + alertHTML() +
      '<div class="field"><label for="rs-email">Email</label><input class="input" id="rs-email" type="email" autocomplete="email" inputmode="email" maxlength="254" value="' + esc(S.signin.email) + '"></div>' +
      '<button type="submit" class="btn btn-primary btn-auth">Send reset link</button></form>' +
      '<p class="switch-line"><button type="button" class="text-btn" data-view="signin">Back to sign in</button></p>';
  }

  function signedHTML(u) {
    return '<div class="signed"><div class="avatar" aria-hidden="true">' + esc(initials(u.name)) + '</div>' +
      '<div><h1>You are signed in</h1><p class="lead" style="margin-bottom:0">as <b>' + esc(u.name) + '</b>, ' + esc(u.email) + '</p></div>' +
      '<a class="btn btn-primary btn-auth" href="' + esc(NEXT) + '">Continue to the simulator</a>' +
      '<button type="button" class="btn btn-ghost" data-action="signout">Sign out</button></div>';
  }

  function render(focusId) {
    var u = A.current();
    var html = u ? signedHTML(u) : S.view === 'register' ? registerHTML() : S.view === 'reset' ? resetHTML() : signinHTML();
    $('auth-card').innerHTML = html;
    document.title = u ? 'Signed In' : S.view === 'register' ? 'Create Account' : S.view === 'reset' ? 'Reset Password' : 'Sign In';
    if (!A.persistent && !u) {
      $('auth-card').insertAdjacentHTML('afterbegin', '<div class="form-alert" style="margin-bottom:14px"><span class="ic">!</span><div>This browser is blocking site storage, so a sign-in cannot carry over to the simulator. The simulator will open as a guest instead.</div></div>');
    }
    var target = focusId && $(focusId);
    if (target) target.focus();
    tickLock();
  }

  /* While an email is locked out, count down on the button and re-enable it
     when the lock lifts. */
  function tickLock() {
    clearTimeout(S.lockTimer);
    if (S.view !== 'signin' || !S.signin.email) return;
    var left = A.lockedFor(S.signin.email), btn = $('si-submit');
    if (!btn) return;
    if (left > 0) {
      btn.disabled = true;
      btn.textContent = 'Try again in ' + Math.ceil(left / 1000) + 's';
      S.lockTimer = setTimeout(tickLock, 1000);
    } else if (!S.busy && btn.disabled) {
      btn.disabled = false;
      btn.textContent = 'Sign in';
      S.alert = null;
      var al = $('form-alert');
      if (al) al.parentNode.removeChild(al);
    }
  }

  function go(view) {
    S.view = view; S.errors = {}; S.alert = null; S.resetDone = null;
    if (window.location.hash.replace('#', '') !== view) {
      try { history.replaceState(null, '', '#' + view); } catch (e) { window.location.hash = view; }
    }
    render(view === 'register' ? 'reg-name' : view === 'reset' ? 'rs-email' : 'si-email');
  }

  function succeed(user, welcome) {
    A.setFlash(welcome + ', ' + firstName(user.name) + '.');
    window.location.href = NEXT;
  }

  /* ------------------------------------------------------------ submits */

  function submitSignin() {
    var email = $('si-email').value, pw = $('si-password').value;
    S.signin.email = email.trim();
    S.signin.remember = $('si-remember').checked;
    S.busy = true; S.alert = null;
    render();
    A.signIn(email, pw, S.signin.remember).then(function (res) {
      S.busy = false;
      if (res.ok) { succeed(res.user, 'Welcome back'); return; }
      S.alert = { text: res.error };
      render('si-password');
    }, function () {
      S.busy = false;
      S.alert = { text: 'Something went wrong while checking your details. Please try again.' };
      render();
    });
  }

  function readReg() {
    var r = S.reg;
    r.name = $('reg-name').value;
    r.email = $('reg-email').value;
    r.favLeague = $('reg-league').value;
    r.favTeam = $('reg-team').value;
    r.adult = $('reg-adult').checked;
    r.terms = $('reg-terms').checked;
    return {
      name: r.name, email: r.email, password: $('reg-password').value, confirm: $('reg-confirm').value,
      favLeague: r.favLeague, favTeam: r.favTeam, adult: r.adult, terms: r.terms
    };
  }

  function submitRegister() {
    var f = readReg();
    S.errors = A.validateRegistration(f);
    S.alert = null;
    if (Object.keys(S.errors).length) {
      render(firstError());
      return;
    }
    S.busy = true;
    render();
    A.register(f).then(function (res) {
      S.busy = false;
      if (res.ok) { succeed(res.user, 'Welcome'); return; }
      S.errors = res.errors || {};
      if (S.errors.form) S.alert = { text: S.errors.form };
      render(firstError());
    }, function () {
      S.busy = false;
      S.alert = { text: 'Something went wrong while creating your account. Please try again.' };
      render();
    });
  }

  function firstError() {
    var order = ['name', 'email', 'password', 'confirm', 'adult', 'terms'];
    var ids = { name: 'reg-name', email: 'reg-email', password: 'reg-password', confirm: 'reg-confirm', adult: 'reg-adult', terms: 'reg-terms' };
    for (var i = 0; i < order.length; i++) if (S.errors[order[i]]) return ids[order[i]];
    return null;
  }

  function submitReset() {
    var res = A.requestReset($('rs-email').value);
    if (!res.ok) { S.alert = { text: res.error }; render('rs-email'); return; }
    S.resetDone = res.message;
    render();
  }

  /* ------------------------------------------------------------ events */

  function onClick(ev) {
    var t = ev.target.closest ? ev.target.closest('[data-view],[data-action],[data-toggle]') : null;
    if (!t) return;
    if (t.hasAttribute('data-view')) { go(t.getAttribute('data-view')); return; }
    if (t.hasAttribute('data-toggle')) {
      var input = $(t.getAttribute('data-toggle')), show = input.type === 'password';
      input.type = show ? 'text' : 'password';
      t.textContent = show ? 'Hide' : 'Show';
      t.setAttribute('aria-pressed', String(show));
      t.setAttribute('aria-label', show ? 'Hide password' : 'Show password');
      return;
    }
    var a = t.getAttribute('data-action');
    if (a === 'demo') succeed(A.startDemo(), 'Welcome');
    else if (a === 'signout') { A.signOut(); go('signin'); }
  }

  function onInput(ev) {
    var id = ev.target.id;
    if (id === 'reg-password' || id === 'reg-email') {
      var pw = $('reg-password').value, st = A.strength(pw);
      $('pw-rules').innerHTML = rulesHTML(pw, $('reg-email').value);
      var m = $('pw-meter');
      m.setAttribute('data-score', String(st.score));
      m.querySelector('span').textContent = st.label;
    }
    if (id === 'si-email') S.signin.email = ev.target.value.trim();
  }

  function onChange(ev) {
    if (ev.target.id === 'reg-league') {
      S.reg.favLeague = ev.target.value;
      S.reg.favTeam = '';
      var team = $('reg-team');
      team.innerHTML = teamOptions(S.reg.favLeague, '');
      team.disabled = !S.reg.favLeague;
    }
  }

  function onSubmit(ev) {
    ev.preventDefault();
    if (S.busy) return;
    var id = ev.target.id;
    if (id === 'signin-form') submitSignin();
    else if (id === 'register-form') submitRegister();
    else if (id === 'reset-form') submitReset();
  }

  function toggleTheme() {
    var root = document.documentElement;
    var cur = root.getAttribute('data-theme');
    var dark = cur ? cur === 'dark' : (window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches);
    root.setAttribute('data-theme', dark ? 'light' : 'dark');
    try { localStorage.setItem('boh-sim-theme', dark ? 'light' : 'dark'); } catch (e) { /* storage may be blocked */ }
  }

  function boot() {
    try {
      var saved = localStorage.getItem('boh-sim-theme');
      if (saved === 'dark' || saved === 'light') document.documentElement.setAttribute('data-theme', saved);
    } catch (e) { /* storage may be blocked */ }
    document.addEventListener('click', onClick);
    document.addEventListener('input', onInput);
    document.addEventListener('change', onChange);
    document.addEventListener('submit', onSubmit);
    $('theme').addEventListener('click', toggleTheme);
    window.addEventListener('hashchange', function () { if (viewFromHash() !== S.view) go(viewFromHash()); });
    S.view = viewFromHash();
    render();
  }

  BOH.loginApp = { state: S, render: render, go: go };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})(window.BOH = window.BOH || {});
