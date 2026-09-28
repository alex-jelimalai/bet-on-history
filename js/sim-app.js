/* Simulator UI: state, rendering and event wiring for simulator.html.

   Three modes share one state object and one delegated event layer:
   - manual: the user calls each game of the chosen teams in date order;
   - auto: team-relative patterns run over a season and report back;
   - live: saved patterns watch a synthetic "current season" on a demo clock
     and raise alerts before any game where a pattern fires.

   Rendering is template strings into a panel, then charts are mounted into the
   fresh markup. Controls carry data-action (clicks) or data-role (inputs), so a
   re-render never needs listeners rebinding. */
(function (BOH) {
  'use strict';

  var E = BOH.sim, D = BOH.data;
  var HOUR = E.HOUR, DAY = E.DAY;
  var LOW_SAMPLE = 25;
  var PAGE = 25;
  var WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

  function $(id) { return document.getElementById(id); }
  var uid = 0;
  function nextId(prefix) { uid++; return prefix + uid; }

  /* ------------------------------------------------------------ formatting */

  function esc(s) {
    return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }
  function num(x, dp) {
    return x.toLocaleString('en-AU', { minimumFractionDigits: dp, maximumFractionDigits: dp });
  }
  function money(x) { return (x < 0 ? '-$' : '$') + num(Math.abs(x), 2); }
  function money0(x) { return (x < 0 ? '-$' : '$') + num(Math.abs(Math.round(x)), 0); }
  function signed(x) { return (x > 0 ? '+' : x < 0 ? '-' : '') + '$' + num(Math.abs(x), 2); }
  function pct(x) { return (x > 0 ? '+' : x < 0 ? '-' : '') + num(Math.abs(x * 100), 1) + '%'; }
  function pct0(x) { return num(x * 100, 0) + '%'; }
  function odds(x) { return x.toFixed(2); }
  function pad2(n) { return (n < 10 ? '0' : '') + n; }
  function plClass(x) { return x > 0 ? 'gain' : x < 0 ? 'loss' : ''; }
  function plural(n, one, many) { return n + ' ' + (n === 1 ? one : many); }

  /* Historical fixtures are stamped at UTC midnight, live ones in local time. */
  function dateUTC(ts) {
    var d = new Date(ts);
    return pad2(d.getUTCDate()) + '/' + pad2(d.getUTCMonth() + 1) + '/' + d.getUTCFullYear();
  }
  function dayUTC(ts) { return WEEKDAYS[new Date(ts).getUTCDay()] + ' ' + dateUTC(ts); }
  function dateLocal(ts) {
    var d = new Date(ts);
    return pad2(d.getDate()) + '/' + pad2(d.getMonth() + 1) + '/' + d.getFullYear();
  }
  function dayLocal(ts) { return WEEKDAYS[new Date(ts).getDay()] + ' ' + dateLocal(ts); }
  function shortDay(ts) { var d = new Date(ts); return WEEKDAYS[d.getDay()] + ' ' + pad2(d.getDate()) + '/' + pad2(d.getMonth() + 1); }
  function timeLocal(ts) { var d = new Date(ts); return pad2(d.getHours()) + ':' + pad2(d.getMinutes()); }
  function countdown(ms) {
    if (ms <= 0) return 'now';
    var m = Math.round(ms / 60000);
    if (m < 60) return 'in ' + m + 'm';
    var h = Math.floor(m / 60);
    if (h < 24) return 'in ' + h + 'h ' + pad2(m % 60) + 'm';
    return 'in ' + Math.floor(h / 24) + 'd ' + (h % 24) + 'h';
  }
  function ago(ms) {
    var m = Math.round(ms / 60000);
    if (m < 1) return 'just now';
    if (m < 60) return m + 'm ago';
    var h = Math.floor(m / 60);
    if (h < 24) return h + 'h ago';
    return Math.floor(h / 24) + 'd ago';
  }
  function initials(team) {
    var words = team.replace(/[^A-Za-z ]/g, '').split(' ').filter(Boolean);
    if (words.length === 1) return words[0].slice(0, 3).toUpperCase();
    return words.slice(0, 3).map(function (w) { return w[0]; }).join('').toUpperCase();
  }
  function leagueName(id) { return D.leagueName(id); }
  function compTag(id) {
    return '<span class="ctag" title="' + esc(leagueName(id)) + '">' + esc(D.compShort(id)) + '</span>';
  }

  var ICON = {
    check: '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    x: '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg>',
    search: '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><circle cx="11" cy="11" r="6.5" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M16 16l4 4" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>',
    copy: '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><rect x="8" y="8" width="12" height="12" rx="2.5" fill="none" stroke="currentColor" stroke-width="1.7"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2" fill="none" stroke="currentColor" stroke-width="1.7"/></svg>',
    trash: '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d="M5 7h14M10 7V5h4v2M7 7l1 12h8l1-12" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/></svg>',
    plus: '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d="M12 5v14M5 12h14" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>',
    bolt: '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M13 3L5 13.5h6L10 21l8-10.5h-6z" fill="currentColor"/></svg>',
    play: '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M8 5v14l11-7z" fill="currentColor"/></svg>',
    radio: '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><circle cx="12" cy="12" r="3" fill="currentColor"/><path d="M7.1 7.1a7 7 0 0 0 0 9.8M16.9 7.1a7 7 0 0 1 0 9.8" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>',
    clock: '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><circle cx="12" cy="12" r="8.5" fill="none" stroke="currentColor" stroke-width="1.7"/><path d="M12 7.5V12l3 2" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/></svg>',
    bell: '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M6 16V11a6 6 0 1 1 12 0v5l1.5 2h-15z M10 20.5a2 2 0 0 0 4 0" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/></svg>',
    chart: '<svg viewBox="0 0 24 24" width="26" height="26" aria-hidden="true"><path d="M4 19h16M6 15l4-4 3 3 5-6" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    form: '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M4 18V9M10 18V5M16 18v-6M22 18H2" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>',
    coin: '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><circle cx="12" cy="12" r="8" fill="none" stroke="currentColor" stroke-width="1.7"/><path d="M14.5 9.2c-.5-.8-1.4-1.2-2.5-1.2-1.4 0-2.5.7-2.5 1.9 0 2.7 5 1.4 5 4.2 0 1.2-1.1 1.9-2.5 1.9-1.1 0-2.1-.5-2.6-1.3M12 6.5v11" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg>',
    eye: '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M2.5 12s3.5-6.5 9.5-6.5 9.5 6.5 9.5 6.5-3.5 6.5-9.5 6.5S2.5 12 2.5 12z" fill="none" stroke="currentColor" stroke-width="1.7"/><circle cx="12" cy="12" r="2.8" fill="none" stroke="currentColor" stroke-width="1.7"/></svg>'
  };

  /* ------------------------------------------------------------ state */

  function makePattern(p) {
    return { id: nextId('p'), on: true, n: p.n, trigger: p.trigger, venue: p.venue || 'any',
      bet: p.bet, stake: p.stake || 10 };
  }
  function clonePatterns(list) {
    return list.map(function (p) { var c = makePattern(p); c.on = p.on; c.stake = p.stake; return c; });
  }

  var S = {
    tab: 'manual',
    manual: {
      scope: { leagues: ['EPL'], season: '2023/24', teams: ['Arsenal'] },
      query: '', bankroll: 1000, stake: 10,
      phase: 'setup', games: [], idx: 0, pick: null, reveal: null,
      bets: [], log: [], balance: 1000, endedEarly: false
    },
    auto: {
      scope: { leagues: ['EPL'], season: '2023/24', teams: ['Arsenal', 'Liverpool', 'Man City', 'Newcastle', 'Tottenham'] },
      query: '', bankroll: 1000, name: 'Streaks and bounces',
      patterns: [makePattern(E.PRESETS[0].p), makePattern(E.PRESETS[2].p)],
      result: null, ran: null, dirty: false, filter: 'all', page: 0, saved: []
    },
    live: {
      season: E.buildLiveSeason(Date.now()),
      clock: Date.now(), lead: 3 * HOUR,
      strategies: [], marks: {}, notified: {}, notes: [], desktop: false, flash: null
    },
    modal: null,
    notifOpen: false,
    user: null,
    userOpen: false
  };

  /* ------------------------------------------------------------ rendering core */

  /* Re-rendering replaces the controls, so remember which input had focus
     (by its data-role identity) and put the caret back afterwards. */
  function focusKey(node) {
    if (!node || !node.getAttribute) return null;
    var role = node.getAttribute('data-role');
    if (!role) return null;
    return role + '|' + (node.getAttribute('data-pid') || '') + '|' + (node.getAttribute('data-mode') || '');
  }
  function patch(host, html) {
    var active = document.activeElement;
    var key = active && host.contains && host.contains(active) ? focusKey(active) : null;
    var caret = null;
    try { if (key && active.selectionStart != null) caret = active.selectionStart; } catch (e) { caret = null; }
    host.innerHTML = html;
    if (!key) return;
    var cands = host.querySelectorAll('[data-role]');
    for (var i = 0; i < cands.length; i++) {
      if (focusKey(cands[i]) === key) {
        cands[i].focus();
        try { if (caret != null && cands[i].setSelectionRange) cands[i].setSelectionRange(caret, caret); } catch (e) { /* number inputs refuse selection */ }
        break;
      }
    }
  }

  var pendingCharts = [];
  function chartSlot(id, cfg) {
    pendingCharts.push({ id: id, cfg: cfg });
    return '<div class="chart" id="' + id + '" style="height:' + (cfg.height || 240) + 'px"></div>' +
      '<div class="chart-legend"><span><i></i>Balance after each bet</span><span><i class="base"></i>Starting bankroll, ' + money0(cfg.base) + '</span></div>';
  }
  function mountCharts() {
    var list = pendingCharts;
    pendingCharts = [];
    list.forEach(function (c) {
      var host = $(c.id);
      if (host) lineChart(host, c.cfg);
    });
  }

  function render() {
    ['manual', 'auto', 'live'].forEach(function (t) {
      $('tab-' + t).setAttribute('aria-selected', String(S.tab === t));
      $('panel-' + t).hidden = S.tab !== t;
    });
    if (S.tab === 'manual') renderManual();
    else if (S.tab === 'auto') renderAuto();
    else renderLive();
    renderModal();
    renderBadges();
    mountCharts();
  }

  /* ------------------------------------------------------------ scope picker */

  function scopeOf(mode) {
    if (mode === 'manual') return S.manual.scope;
    if (mode === 'auto') return S.auto.scope;
    return S.modal && S.modal.draft;
  }
  function queryOf(mode) {
    if (mode === 'manual') return S.manual.query;
    if (mode === 'auto') return S.auto.query;
    return (S.modal && S.modal.query) || '';
  }
  function setQuery(mode, q) {
    if (mode === 'manual') S.manual.query = q;
    else if (mode === 'auto') S.auto.query = q;
    else if (S.modal) S.modal.query = q;
  }

  /* The modal picks clubs for the live season, which is the last synthetic
     season shifted forward, so it reads under the live label. */
  function seasonLabel(mode, scope) { return mode === 'modal' ? S.live.season.label : scope.season; }

  function leaguesHTML(mode, scope) {
    function chips(list) {
      return '<div class="chips">' + list.map(function (l) {
        var on = scope.leagues.indexOf(l.id) >= 0;
        return '<button type="button" class="chip" data-action="league" data-mode="' + mode + '" data-id="' + l.id +
          '" aria-pressed="' + on + '"><span class="code">' + esc(l.code) + '</span>' + esc(l.name) + '</button>';
      }).join('') + '</div>';
    }
    return '<div class="comp-groups"><div><div class="comp-label">Domestic leagues</div>' + chips(D.LEAGUES) + '</div>' +
      '<div><div class="comp-label">European competitions</div>' + chips(D.EUROPE) + '</div></div>';
  }

  function seasonsHTML(mode, scope) {
    return '<div class="seg" role="group" aria-label="Season">' + D.SEASONS.map(function (s) {
      return '<button type="button" data-action="season" data-mode="' + mode + '" data-id="' + s +
        '" aria-pressed="' + (scope.season === s) + '">' + s + '</button>';
    }).join('') + '</div>';
  }

  function teamsHTML(mode, scope) {
    var idle = 0;
    var picked = scope.teams.length ? scope.teams.map(function (t) {
      var on = E.inScope(t, scope.leagues, scope.season);
      if (!on) idle++;
      return '<span class="tag' + (on ? '' : ' off') + '"' + (on ? '' : ' title="Not in the chosen competitions in ' + esc(seasonLabel(mode, scope)) + '"') + '>' + esc(t) +
        '<button type="button" data-action="team" data-mode="' + mode + '" data-id="' + esc(t) + '" aria-label="Remove ' + esc(t) + '">&times;</button></span>';
    }).join('') + (scope.teams.length > 1 ? '<button type="button" class="btn btn-ghost btn-sm" data-action="clear-teams" data-mode="' + mode + '">Clear all</button>' : '')
      : '<span class="muted">No teams picked yet. Tick one or more below.</span>';
    if (idle) picked += '<span class="muted idle-note">' + (idle === 1 ? 'The greyed club is' : 'Greyed clubs are') + ' not in these competitions in ' + esc(seasonLabel(mode, scope)) + ', so ' + (idle === 1 ? 'it is' : 'they are') + ' left out.</span>';
    return '<div class="team-picked">' + picked + '</div>' +
      '<div class="team-box"><label class="team-search"><span class="muted">' + ICON.search + '</span>' +
      '<input type="search" placeholder="Search clubs" autocomplete="off" data-role="team-query" data-mode="' + mode +
      '" value="' + esc(queryOf(mode)) + '" aria-label="Search clubs"></label>' +
      '<div class="team-list" id="teams-' + mode + '">' + teamListHTML(mode, scope) + '</div></div>';
  }

  /* One group per chosen competition. A club in both a league and Europe is
     listed under each, and ticking it in either picks the same club. */
  function teamListHTML(mode, scope) {
    var q = queryOf(mode).trim().toLowerCase();
    if (!scope.leagues.length) return '<div class="empty-note">Pick at least one competition to see its clubs.</div>';
    var out = '';
    D.COMPETITIONS.forEach(function (c) {
      if (scope.leagues.indexOf(c.id) < 0) return;
      var europe = D.isEurope(c.id);
      var all = D.participants(c.id, scope.season);
      var teams = all.filter(function (t) { return !q || t.toLowerCase().indexOf(q) >= 0; });
      if (!teams.length) return;
      var n = all.filter(function (t) { return scope.teams.indexOf(t) >= 0; }).length;
      out += '<div class="team-group">' + esc(c.name) + (europe ? ' ' + esc(seasonLabel(mode, scope)) : '') + '<span class="count">' + n + ' of ' + all.length + '</span>' +
        '<button type="button" data-action="league-all" data-mode="' + mode + '" data-id="' + c.id + '">' + (n === all.length ? 'Clear all' : 'Select all') + '</button></div><div class="team-grid">' +
        teams.map(function (t) {
          return '<button type="button" class="team-opt" data-action="team" data-mode="' + mode + '" data-id="' + esc(t) +
            '" aria-pressed="' + (scope.teams.indexOf(t) >= 0) + '"><span class="box"></span><span class="tn">' + esc(t) + '</span>' +
            (europe ? '<span class="cc">' + esc(D.competition(D.teamLeague(t)).code) + '</span>' : '') + '</button>';
        }).join('') + '</div>';
    });
    return out || '<div class="empty-note">No clubs match "' + esc(q) + '".</div>';
  }

  function scopeTeams(scope) { return E.scopeTeams(scope); }
  function teamsSummary(teams) {
    if (!teams.length) return 'no teams';
    if (teams.length <= 3) return teams.join(', ');
    return teams.slice(0, 2).join(', ') + ' and ' + (teams.length - 2) + ' more';
  }

  /* ------------------------------------------------------------ charts */

  var mounted = [];

  function niceTicks(min, max, count) {
    var span = max - min;
    if (!isFinite(span) || span <= 0) span = Math.abs(max) || 1;
    var step = Math.pow(10, Math.floor(Math.log(span / count) / Math.LN10));
    var err = span / count / step;
    if (err >= 7.5) step *= 10; else if (err >= 3.5) step *= 5; else if (err >= 1.5) step *= 2;
    var ticks = [];
    for (var v = Math.ceil(min / step) * step; v <= max + 1e-9; v += step) ticks.push(Math.round(v / step) * step);
    return ticks;
  }

  function lineChart(host, cfg) {
    host._cfg = cfg;
    if (mounted.indexOf(host) < 0) mounted.push(host);
    drawLine(host);
  }

  /* Single-series bankroll line: one hue, 2px, area wash at 10%, hairline
     grid, an end marker with a surface ring and the only direct label. The
     starting bankroll gets its own reference line so above and below read at
     a glance, and the sign always rides in the text. */
  function drawLine(host) {
    var cfg = host._cfg, pts = cfg.points;
    var W = host.clientWidth;
    if (!W || !pts.length) return;
    var H = cfg.height || 240;
    var m = { l: 58, r: 92, t: 14, b: 28 };
    if (W < 420) m.r = 70;
    var iw = Math.max(40, W - m.l - m.r), ih = H - m.t - m.b;
    var lo = cfg.base, hi = cfg.base;
    pts.forEach(function (p) { if (p.y < lo) lo = p.y; if (p.y > hi) hi = p.y; });
    var padV = (hi - lo) * 0.08 || Math.max(10, Math.abs(cfg.base) * 0.02);
    lo -= padV; hi += padV;
    var ticks = niceTicks(lo, hi, 4);
    lo = Math.min(lo, ticks[0]); hi = Math.max(hi, ticks[ticks.length - 1]);
    var n = pts.length;
    function X(i) { return m.l + (n > 1 ? i / (n - 1) : 0.5) * iw; }
    function Y(v) { return m.t + (1 - (v - lo) / (hi - lo)) * ih; }

    var s = '<svg width="' + W + '" height="' + H + '" role="img" aria-label="' + esc(cfg.label || 'Bankroll over time') + '">';
    ticks.forEach(function (t) {
      var y = Y(t).toFixed(1);
      s += '<line x1="' + m.l + '" x2="' + (m.l + iw) + '" y1="' + y + '" y2="' + y + '" style="stroke:var(--grid)" stroke-width="1"/>';
      s += '<text x="' + (m.l - 8) + '" y="' + y + '" dy="0.32em" text-anchor="end" font-size="11" style="fill:var(--text-muted)" class="num">' + money0(t) + '</text>';
    });
    var by = Y(cfg.base).toFixed(1);
    s += '<line x1="' + m.l + '" x2="' + (m.l + iw) + '" y1="' + by + '" y2="' + by + '" style="stroke:var(--axis)" stroke-width="1.5"/>';

    var line = '', area = '';
    pts.forEach(function (p, i) {
      line += (i ? 'L' : 'M') + X(i).toFixed(1) + ' ' + Y(p.y).toFixed(1);
    });
    area = line + 'L' + X(n - 1).toFixed(1) + ' ' + (m.t + ih) + 'L' + X(0).toFixed(1) + ' ' + (m.t + ih) + 'Z';
    s += '<path d="' + area + '" style="fill:var(--series-1)" fill-opacity="0.1"/>';
    s += '<path d="' + line + '" fill="none" style="stroke:var(--series-1)" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>';

    var xl = cfg.xLabels || [0, n - 1];
    xl.forEach(function (i, k) {
      var anchor = k === 0 ? 'start' : k === xl.length - 1 ? 'end' : 'middle';
      s += '<text x="' + X(i).toFixed(1) + '" y="' + (H - 8) + '" text-anchor="' + anchor + '" font-size="11" style="fill:var(--text-muted)">' + esc(cfg.xLabel(i)) + '</text>';
    });

    var last = pts[n - 1], ex = X(n - 1), ey = Y(last.y);
    var diff = last.y - cfg.base;
    s += '<circle cx="' + ex.toFixed(1) + '" cy="' + ey.toFixed(1) + '" r="4.5" style="fill:var(--series-1);stroke:var(--surface-1)" stroke-width="2"/>';
    s += '<text x="' + (ex + 10).toFixed(1) + '" y="' + (ey - 3).toFixed(1) + '" font-size="12.5" font-weight="700" style="fill:var(--text-primary)" class="num">' + money0(last.y) + '</text>';
    s += '<text x="' + (ex + 10).toFixed(1) + '" y="' + (ey + 12).toFixed(1) + '" font-size="11.5" font-weight="600" style="fill:var(' + (diff >= 0 ? '--gain-text' : '--loss-text') + ')" class="num">' + signed(diff) + '</text>';

    s += '<line class="hx" x1="0" x2="0" y1="' + m.t + '" y2="' + (m.t + ih) + '" style="stroke:var(--axis)" stroke-width="1" visibility="hidden"/>';
    s += '<circle class="hd" r="5" style="fill:var(--series-1);stroke:var(--surface-1)" stroke-width="2" visibility="hidden"/>';
    s += '<rect class="hit" x="' + m.l + '" y="0" width="' + iw + '" height="' + H + '" fill="transparent"/>';
    s += '</svg><div class="tip" hidden></div>';
    host.innerHTML = s;

    var svg = host.querySelector('svg'), hx = host.querySelector('.hx'), hd = host.querySelector('.hd'), tip = host.querySelector('.tip');
    var hit = host.querySelector('.hit');
    function move(ev) {
      var r = svg.getBoundingClientRect();
      var mx = ev.clientX - r.left;
      var i = Math.max(0, Math.min(n - 1, Math.round((mx - m.l) / iw * (n - 1))));
      var x = X(i), y = Y(pts[i].y);
      hx.setAttribute('x1', x); hx.setAttribute('x2', x); hx.setAttribute('visibility', 'visible');
      hd.setAttribute('cx', x); hd.setAttribute('cy', y); hd.setAttribute('visibility', 'visible');
      tip.innerHTML = cfg.tip(i);
      tip.hidden = false;
      var tw = tip.offsetWidth || 180;
      var left = x + 14;
      if (left + tw > W) left = x - tw - 14;
      tip.style.left = Math.max(0, left) + 'px';
      tip.style.top = Math.max(0, Math.min(H - 90, y - 30)) + 'px';
    }
    function leave() {
      hx.setAttribute('visibility', 'hidden'); hd.setAttribute('visibility', 'hidden'); tip.hidden = true;
    }
    hit.addEventListener('pointermove', move);
    hit.addEventListener('pointerdown', move);
    hit.addEventListener('pointerleave', leave);
  }

  function redrawAll() {
    mounted = mounted.filter(function (h) { return document.body.contains(h); });
    mounted.forEach(drawLine);
  }

  function sparkline(values) {
    if (values.length < 2) return '<svg width="100%" height="54"></svg>';
    var lo = Math.min.apply(null, values), hi = Math.max.apply(null, values);
    if (hi === lo) { hi += 1; lo -= 1; }
    var n = values.length, pts = values.map(function (v, i) {
      return (i / (n - 1) * 100).toFixed(2) + ',' + (4 + (1 - (v - lo) / (hi - lo)) * 46).toFixed(2);
    });
    return '<svg width="100%" height="54" viewBox="0 0 100 54" preserveAspectRatio="none" aria-hidden="true">' +
      '<polygon points="0,54 ' + pts.join(' ') + ' 100,54" fill="rgba(255,255,255,0.12)"/>' +
      '<polyline points="' + pts.join(' ') + '" fill="none" stroke="#fff" stroke-width="2" vector-effect="non-scaling-stroke" stroke-linejoin="round"/></svg>';
  }

  /* Signed bars are HTML so every value stays selectable text: the chart is
     its own table view. */
  function barsHTML(groups, label) {
    if (!groups.length) return '<p class="muted">Nothing to break down yet.</p>';
    var max = 0;
    groups.forEach(function (g) { if (Math.abs(g.pl) > max) max = Math.abs(g.pl); });
    max = max || 1;
    return '<div class="bars">' + groups.map(function (g) {
      var w = (Math.abs(g.pl) / max * 50).toFixed(1);
      return '<div class="bar-row"><div class="k" title="' + esc(label(g)) + '">' + esc(label(g)) +
        (g.n < LOW_SAMPLE ? '<span class="lowflag" title="Fewer than ' + LOW_SAMPLE + ' bets, treat as noise">Low sample</span>' : '') +
        '<small>' + plural(g.n, 'bet', 'bets') + ', ' + pct0(g.won / g.n) + ' won</small></div>' +
        '<div class="bar-track" aria-hidden="true"><span class="bar-fill ' + (g.pl >= 0 ? 'pos' : 'neg') + '" style="width:' + w + '%"></span></div>' +
        '<div class="v ' + plClass(g.pl) + '">' + signed(g.pl) + '<small>' + pct(g.roi) + ' ROI</small></div></div>';
    }).join('') + '</div>';
  }

  function tilesHTML(r, extra) {
    var tiles = [
      ['Bets placed', num(r.n, 0), extra && extra.skipped != null ? plural(extra.skipped, 'game skipped', 'games skipped') : plural(r.won, 'winner', 'winners')],
      ['Win rate', r.n ? pct0(r.hit) : 'n/a', r.n ? 'at average odds ' + odds(r.avgOdds) : ''],
      ['Total staked', money(r.staked), 'returned ' + money(r.returned)],
      ['Return on stake', r.n ? pct(r.roi) : 'n/a', 'profit divided by stakes'],
      ['Worst drawdown', money(-r.maxDD), 'peak to trough'],
      ['Longest losing run', plural(r.worstRun, 'bet', 'bets'), 'in a row']
    ];
    var luck = Math.abs(r.t) < 2;
    var h = '<div class="tiles">' + tiles.map(function (t) {
      return '<div class="tile"><span>' + t[0] + '</span><strong class="num">' + t[1] + '</strong><small>' + t[2] + '</small></div>';
    }).join('');
    if (r.n >= 2) {
      h += '<div class="tile' + (luck ? ' flag' : '') + '" title="t-statistic of the return per bet. Below about 2, the result cannot be told apart from chance at this sample size.">' +
        '<span>Skill or luck?</span><strong class="num">t = ' + num(r.t, 2) + '</strong><small>' +
        (luck ? 'Could easily be chance' : 'Unlikely to be pure chance') + '</small></div>';
    }
    return h + '</div>';
  }

  function noticesHTML(r) {
    var out = '';
    if (r.n > 0 && r.n < LOW_SAMPLE) {
      out += '<div class="notice"><span class="ic">!</span><div><strong>Thin sample.</strong> ' + plural(r.n, 'bet is', 'bets are') +
        ' not enough to tell a pattern from luck. Widen the teams or leagues before trusting this.</div></div>';
    }
    if (r.ruinAt > 0) {
      out += '<div class="notice"><span class="ic">!</span><div><strong>Bankroll ran out at bet ' + r.ruinAt + '.</strong> ' +
        'Stakes stay level, so the balance kept going below zero after that. In real life you would have stopped there.</div></div>';
    }
    return out;
  }

  function pickText(f, marketId) {
    switch (marketId) {
      case '1': return f.home;
      case 'X': return 'Draw';
      case '2': return f.away;
      case '1X': return f.home + ' or draw';
      case '12': return 'Either team wins';
      case 'X2': return 'Draw or ' + f.away;
      case 'O': return '3 or more goals';
      case 'U': return '0 to 2 goals';
    }
    return '';
  }
  function teamPick(team, betId) {
    switch (betId) {
      case 'win': return team + ' to win';
      case 'lose': return team + ' to lose';
      case 'windraw': return team + ' to win or draw';
      case 'losedraw': return team + ' to lose or draw';
      case 'draw': return 'Draw';
      case 'nodraw': return 'No draw';
      case 'over': return 'Over 2.5 goals';
      case 'under': return 'Under 2.5 goals';
    }
    return '';
  }
  function triggerText(team, p) {
    var t = E.find(E.TRIGGERS, p.trigger);
    return team + (p.n === 1 ? ': last game a ' + t.one : ': ' + p.n + ' ' + t.many + ' in a row');
  }

  /* How a knockout tie ended. Only ever shown once the game is over. */
  function tieText(f) {
    var t = f.tie;
    if (!t) return '';
    var w = t.winner, wi = t.teams.indexOf(w);
    var score = t.agg[wi] + '-' + t.agg[1 - wi];
    if (f.stage === 'F') {
      return t.via === 'penalties' ? 'Level at full time, ' + w + ' win the final on penalties.' : w + ' win the final.';
    }
    return t.via === 'penalties' ? 'Level ' + score + ' on aggregate, ' + w + ' go through on penalties.'
      : w + ' go through ' + score + ' on aggregate.';
  }
  function firstLegText(f) {
    var l = f.firstLeg;
    return l ? 'First leg: ' + l.home + ' ' + l.homeGoals + '-' + l.awayGoals + ' ' + l.away : '';
  }
  function fixtureCell(f) { return esc(f.home + ' v ' + f.away) + ' ' + compTag(f.league); }

  /* Money by competition, shown only when a run spans more than one. */
  function compBarsHTML(bets) {
    var groups = E.groupBy(bets, function (b) { return b.f.league; });
    if (groups.length < 2) return '';
    return '<div class="card"><div class="card-head"><h3>By competition</h3></div>' +
      barsHTML(groups.sort(function (a, b) { return b.pl - a.pl; }), function (g) { return leagueName(g.key); }) + '</div>';
  }

  /* ============================================================ MANUAL */

  function renderManual() {
    var M = S.manual, html;
    if (M.phase === 'setup') html = manualSetupHTML();
    else if (M.phase === 'play') html = manualPlayHTML();
    else html = manualDoneHTML();
    patch($('panel-manual'), html);
  }

  function manualSetupHTML() {
    var M = S.manual, sc = M.scope, teams = scopeTeams(sc);
    var games = E.scopeFixtures(sc);
    var ok = games.length > 0 && M.bankroll > 0 && M.stake > 0;
    return '<div class="intro"><div><div class="eyebrow">Manual play</div><h2>Bet a season, one game at a time</h2>' +
      '<p>Pick the competitions and clubs to follow. Each of their games appears in date order with both sides\' recent form and the prices on offer. Form counts every competition a club plays in, so a midweek European game shows up before the weekend league game. Choose a market and a stake, or skip the game. The result shows once you commit.</p></div></div>' +
      '<div class="setup-wrap"><div class="card">' +
      step(1, sc.leagues.length, 'Competitions', 'pick one or more to bet on', leaguesHTML('manual', sc)) +
      step(2, true, 'Season', '', seasonsHTML('manual', sc)) +
      step(3, teams.length, 'Teams', teams.length ? plural(teams.length, 'club', 'clubs') + ' picked' : 'pick one or more', teamsHTML('manual', sc)) +
      step(4, ok, 'Money', 'your starting bankroll and usual stake',
        '<div class="grid-2"><div class="field"><label for="m-bankroll">Starting bankroll</label><div class="money"><span>$</span>' +
        '<input class="input num" id="m-bankroll" type="number" min="10" step="10" data-role="m-bankroll" value="' + M.bankroll + '"></div>' +
        '<div class="quick">' + [500, 1000, 5000].map(function (v) {
          return '<button type="button" data-action="m-bankroll" data-id="' + v + '" aria-pressed="' + (M.bankroll === v) + '">' + money0(v) + '</button>';
        }).join('') + '</div></div>' +
        '<div class="field"><label for="m-stake">Default stake per game</label><div class="money"><span>$</span>' +
        '<input class="input num" id="m-stake" type="number" min="1" step="1" data-role="m-stake" value="' + M.stake + '"></div>' +
        '<div class="quick">' + [5, 10, 25, 50].map(function (v) {
          return '<button type="button" data-action="m-stake" data-id="' + v + '" aria-pressed="' + (M.stake === v) + '">' + money0(v) + '</button>';
        }).join('') + '</div></div></div>' +
        '<p class="muted" style="margin-top:8px;font-size:12.5px">You can change the stake on every game as you go.</p>') +
      '<div class="start-bar"><div class="what"><strong>' + (games.length ? plural(games.length, 'game', 'games') + ' to call' : 'Nothing to play yet') + '</strong>' +
      '<span>' + (teams.length ? esc(teamsSummary(teams)) + ', ' + sc.season : 'Pick at least one team to build a fixture list') + '</span></div>' +
      '<button type="button" class="btn btn-primary btn-lg" data-action="m-start"' + (ok ? '' : ' disabled') + '>' + ICON.play + 'Start simulation</button></div>' +
      '</div><div class="card"><h3 style="margin-bottom:14px">How it works</h3><div class="howto">' +
      howto(ICON.form, 'Read the form', 'The last five results for both sides in every competition, with scores, venue and table position.') +
      howto(ICON.coin, 'Pick a market', '1, X or 2 for the result, 1X, 12 or X2 for double chance, or over and under 2.5 goals.') +
      howto(ICON.check, 'Stake or skip', 'Set any stake up to your balance, or skip games you have no view on.') +
      howto(ICON.chart, 'See where you ended', 'A season summary with your balance curve and every call you made.') +
      '</div><div class="notice info" style="margin-top:16px"><span class="ic">i</span><div>Keyboard: <b>1</b>, <b>X</b>, <b>2</b>, <b>O</b>, <b>U</b> pick a market, <b>S</b> skips, <b>Enter</b> places the bet or moves on.</div></div></div></div>';
  }

  function step(n, done, title, hint, body) {
    return '<div class="step"><div class="step-n' + (done ? ' done' : '') + '">' + (done ? ICON.check : n) + '</div><div>' +
      '<div class="step-title">' + title + (hint ? '<small>' + esc(hint) + '</small>' : '') + '</div>' + body + '</div></div>';
  }
  function howto(icon, title, text) {
    return '<div class="howto-item"><div class="ico">' + icon + '</div><div><strong>' + title + '</strong><span>' + text + '</span></div></div>';
  }

  function startManual() {
    var M = S.manual;
    M.games = E.scopeFixtures(M.scope);
    if (!M.games.length) return;
    M.phase = 'play'; M.idx = 0; M.pick = null; M.reveal = null;
    M.bets = []; M.log = []; M.balance = M.bankroll; M.endedEarly = false;
    M.current = M.stake;
    render();
  }

  function formColHTML(team, ts, isYours) {
    var games = E.lastN(team, ts, 5);
    var sum = E.formSummary(games);
    var pills = '';
    for (var i = 0; i < 5; i++) {
      var o = games[i];
      pills += o ? '<span class="fp ' + o.res + '" title="' + o.res + ' ' + o.gf + '-' + o.ga + ' v ' + esc(o.opp) + ', ' + esc(leagueName(o.f.league)) + '">' + o.res + '</span>' : '<span class="fp none" title="No earlier game"></span>';
    }
    var rows = games.map(function (o) {
      return '<div class="fl" title="' + dayUTC(o.f.ts) + ', ' + esc(leagueName(o.f.league) + ', ' + D.roundLabel(o.f)) + '"><span class="fp ' + o.res + '">' + o.res + '</span><span class="ha">' + (o.f.neutral ? 'NEUT' : o.home ? 'HOME' : 'AWAY') +
        '</span>' + compTag(o.f.league) + '<span class="opp">v ' + esc(o.opp) + '</span><span class="sc">' + o.gf + '-' + o.ga + '</span></div>';
    }).join('') || '<div class="muted" style="font-size:12.5px">No earlier games on record.</div>';
    return '<div class="form-col"><div class="form-head"><strong>' + esc(team) + '</strong>' + (isYours ? '<span class="yours tag" style="height:20px;font-size:11px;padding:0 8px">Following</span>' : '') +
      '<span class="spacer"></span><span class="pills" aria-label="Last five, most recent first">' + pills + '</span></div>' +
      '<div class="form-list">' + rows + '</div>' +
      (games.length ? '<div class="form-sum"><span><b>' + sum.pts + '</b> pts from ' + games.length + '</span><span>Scored <b>' + sum.gf + '</b></span><span>Conceded <b>' + sum.ga + '</b></span></div>' : '') +
      '</div>';
  }

  /* Table position and points per game belong to this fixture's competition:
     the league table, the European group, or none once a tie is a knockout. */
  function sideHTML(f, which) {
    var team = f[which], home = which === 'home';
    var played = home ? f.pre.homePlayed : f.pre.awayPlayed;
    var pos = home ? f.pre.homePos : f.pre.awayPos;
    var ppg = home ? f.pre.homePpg : f.pre.awayPpg;
    var yours = S.manual.scope.teams.indexOf(team) >= 0;
    var meta;
    if (f.stage === 'league') meta = played ? ordinal(pos) + ' in table, ' + num(ppg, 2) + ' pts per game' : 'First game of the season';
    else if (f.stage === 'group') meta = played ? ordinal(pos) + ' in Group ' + f.group + ', ' + num(ppg, 2) + ' pts per game' : 'First group game';
    else meta = num(ppg, 2) + ' pts per game in this competition';
    var venue = f.neutral ? 'Neutral venue' : home ? 'Home' : 'Away';
    return '<div class="side ' + which + '"><div class="crest" aria-hidden="true">' + initials(team) + '</div>' +
      '<div class="name">' + esc(team) + '</div><div class="meta">' + venue + ', ' + meta + '</div>' +
      (yours ? '<span class="yours">Following</span>' : '') + '</div>';
  }
  function ordinal(n) {
    var s = ['th', 'st', 'nd', 'rd'], v = n % 100;
    return n + (s[(v - 20) % 10] || s[v] || s[0]);
  }

  function manualPlayHTML() {
    var M = S.manual, f = M.games[M.idx], rv = M.reveal;
    var total = M.games.length;
    var h = '<div class="split"><div class="stack"><div class="card match">';
    h += '<div class="match-top"><span class="pill">' + esc(leagueName(f.league)) + '</span><span>' + esc(D.roundLabel(f)) + '</span><span>' + dayUTC(f.ts) + '</span>' +
      (f.firstLeg ? '<span>' + esc(firstLegText(f)) + '</span>' : '') +
      '<span class="spacer"></span><span class="num"><b>Game ' + (M.idx + 1) + '</b> of ' + total + '</span></div>' +
      '<div class="progress"><span style="width:' + ((M.idx + (rv ? 1 : 0)) / total * 100).toFixed(1) + '%"></span></div>';
    h += '<div class="fixture">' + sideHTML(f, 'home') + '<div class="vs">' +
      (rv ? '<div class="score">' + f.homeGoals + ' : ' + f.awayGoals + '</div><div class="ft">FULL TIME</div>' : '<div class="v">VS</div>') +
      '</div>' + sideHTML(f, 'away') + '</div>';
    h += '<div class="form-grid"><div class="form-note">Last five games in any competition, most recent first</div>' + formColHTML(f.home, f.ts, M.scope.teams.indexOf(f.home) >= 0) + formColHTML(f.away, f.ts, M.scope.teams.indexOf(f.away) >= 0) + '</div>';

    h += '<div class="markets">' + E.MARKET_GROUPS.map(function (g) {
      return '<div><div class="mgroup-title">' + g.title + '</div><div class="mgrid' + (g.ids.length === 2 ? ' two' : '') + '">' + g.ids.map(function (id) {
        var mk = E.MARKETS[id], cls = 'mkt';
        var picked = rv ? rv.market === id : M.pick === id;
        if (rv) cls += mk.won(f) ? ' hit' : ' miss';
        if (rv && picked) cls += ' picked';
        return '<button type="button" class="' + cls + '" data-action="pick" data-id="' + id + '" aria-pressed="' + (!rv && picked) + '"' + (rv ? ' disabled' : '') + '>' +
          '<span class="lbl">' + mk.label + '</span><span class="desc">' + esc(pickText(f, id)) + '</span>' +
          '<span class="odds">' + odds(mk.price(f)) + '</span>' + (mk.key ? '<span class="key">' + mk.key.toUpperCase() + '</span>' : '') + '</button>';
      }).join('') + '</div></div>';
    }).join('') + '</div>';

    if (!rv) {
      h += '<div class="betbar"><div class="field"><label for="m-now">Stake on this game</label><div class="money"><span>$</span>' +
        '<input class="input num" id="m-now" type="number" min="1" step="1" data-role="m-now" value="' + M.current + '"></div>' +
        '<div class="quick">' + [5, 10, 25, 50, 100].map(function (v) {
          return '<button type="button" data-action="m-now" data-id="' + v + '" aria-pressed="' + (M.current === v) + '">' + money0(v) + '</button>';
        }).join('') + '</div></div>' +
        '<div class="ret" id="m-return">' + returnText() + '</div>' +
        '<div class="acts"><button type="button" class="btn btn-lg" data-action="m-skip">Skip <span class="kbd">S</span></button>' +
        '<button type="button" class="btn btn-primary btn-lg" id="m-place" data-action="m-place"' + (canPlace() ? '' : ' disabled') + '>Place bet <span class="kbd">&#8629;</span></button></div></div>';
    } else {
      var last = M.idx + 1 >= total || M.balance <= 0;
      var cls = rv.type === 'skip' ? 'skip' : rv.won ? 'win' : 'lose';
      var title, text;
      if (rv.type === 'skip') {
        title = 'Game skipped';
        text = esc(f.home + ' ' + f.homeGoals + '-' + f.awayGoals + ' ' + f.away) + '. Winning markets are ticked above.';
      } else if (rv.won) {
        title = 'Won ' + signed(rv.pl);
        text = 'Your ' + E.MARKETS[rv.market].label + ' at ' + odds(rv.odds) + ' returned ' + money(rv.stake * rv.odds) + '.';
      } else {
        title = 'Lost ' + signed(rv.pl);
        text = 'Your ' + E.MARKETS[rv.market].label + ' at ' + odds(rv.odds) + ' did not land.';
      }
      if (f.tie) text += ' ' + esc(tieText(f));
      if (M.balance <= 0) text += ' Your bankroll is empty.';
      h += '<div class="reveal ' + cls + '"><span class="icon" aria-hidden="true">' + (cls === 'win' ? ICON.check : cls === 'lose' ? ICON.x : '&raquo;') + '</span>' +
        '<div class="txt"><strong>' + title + '</strong><span>' + text + '</span></div>' +
        '<button type="button" class="btn btn-primary btn-lg" data-action="m-next">' + (last ? 'See results' : 'Next game') + ' <span class="kbd">&#8629;</span></button></div>';
    }
    h += '</div></div>';

    var diff = M.balance - M.bankroll;
    var won = M.bets.filter(function (b) { return b.won; }).length;
    var skipped = M.log.length - M.bets.length;
    h += '<div class="stack sticky"><div class="card wallet"><div class="label">Balance</div><div class="big">' + money(M.balance) + '</div>' +
      '<span class="delta">' + signed(diff) + ' since start</span><div class="spark">' + sparkline([M.bankroll].concat(M.bets.map(function (b) { return b.bal; }))) + '</div>' +
      '<div class="wallet-stats"><div><span>Bets</span><strong>' + M.bets.length + '</strong></div><div><span>Won</span><strong>' + won + '</strong></div><div><span>Skipped</span><strong>' + skipped + '</strong></div></div></div>';
    h += '<div class="card"><div class="card-head"><h3>Your slip</h3><span class="spacer"></span><button type="button" class="btn btn-sm" data-action="m-end">End simulation</button></div>';
    if (!M.log.length) h += '<p class="muted" style="font-size:13px">Your bets and skips will stack up here.</p>';
    else h += '<div class="slip-list">' + M.log.slice().reverse().map(slipHTML).join('') + '</div>';
    h += '</div></div></div>';
    return h;
  }

  function slipHTML(e) {
    var f = e.f;
    if (e.type === 'skip') {
      return '<div class="slip"><span class="bar"></span><div class="t"><strong>' + fixtureCell(f) + '</strong><span>Skipped, ended ' + f.homeGoals + '-' + f.awayGoals + '</span></div><div class="v muted">$0.00</div></div>';
    }
    return '<div class="slip ' + (e.won ? 'win' : 'lose') + '"><span class="bar"></span><div class="t"><strong>' + fixtureCell(f) + '</strong><span>' +
      E.MARKETS[e.market].label + ' at ' + odds(e.odds) + ', ' + money(e.stake) + ' staked, ' + (e.won ? 'won' : 'lost') + '</span></div><div class="v ' + plClass(e.pl) + '">' + signed(e.pl) + '</div></div>';
  }

  function stakeValue() {
    var v = parseFloat(S.manual.current);
    return isFinite(v) ? Math.round(v * 100) / 100 : 0;
  }
  function canPlace() {
    var M = S.manual, st = stakeValue();
    return !!M.pick && st > 0 && st <= M.balance + 1e-9;
  }
  function returnText() {
    var M = S.manual, st = stakeValue(), f = M.games[M.idx];
    if (st > M.balance + 1e-9) return '<span class="loss">That is more than your balance of ' + money(M.balance) + '.</span>';
    if (!M.pick) return 'Pick a market to see your potential return.';
    var o = E.MARKETS[M.pick].price(f);
    return 'Potential return<br><strong class="num">' + money(st * o) + '</strong> <span class="muted">(' + signed(st * (o - 1)) + ' profit)</span>';
  }
  function updateBetbar() {
    var r = $('m-return'), b = $('m-place');
    if (r) r.innerHTML = returnText();
    if (b) b.disabled = !canPlace();
    var quick = document.querySelectorAll('[data-action="m-now"]');
    for (var i = 0; i < quick.length; i++) quick[i].setAttribute('aria-pressed', String(Number(quick[i].getAttribute('data-id')) === stakeValue()));
  }

  function placeBet() {
    var M = S.manual;
    if (M.reveal || !canPlace()) return;
    var f = M.games[M.idx];
    var bet = E.settle(f, M.pick, stakeValue());
    bet.f = f; bet.ts = f.ts; bet.type = 'bet';
    M.balance = Math.round((M.balance + bet.pl) * 100) / 100;
    bet.bal = M.balance;
    M.bets.push(bet); M.log.push(bet);
    M.reveal = bet;
    render();
  }
  function skipGame() {
    var M = S.manual;
    if (M.reveal) return;
    var f = M.games[M.idx];
    var e = { type: 'skip', f: f, ts: f.ts, bal: M.balance };
    M.log.push(e);
    M.reveal = e;
    render();
  }
  function nextGame() {
    var M = S.manual;
    if (!M.reveal) return;
    if (M.idx + 1 >= M.games.length || M.balance <= 0) { M.phase = 'done'; M.endedEarly = M.idx + 1 < M.games.length; render(); return; }
    M.idx++; M.pick = null; M.reveal = null;
    if (M.current > M.balance) M.current = Math.floor(M.balance);
    render();
  }

  function manualDoneHTML() {
    var M = S.manual, r = E.summarise(M.bets, M.bankroll);
    var skipped = M.log.length - M.bets.length;
    var unplayed = M.games.length - M.log.length;
    var verdict = r.profit > 0 ? 'You finished ' + signed(r.profit) + ' up' : r.profit < 0 ? 'You finished ' + signed(r.profit) + ' down' : 'You broke even';
    var h = '<div class="intro"><div><div class="eyebrow">' + (M.endedEarly ? 'Simulation ended early' : 'Season complete') + '</div><h2>' + verdict + '</h2>' +
      '<p>' + esc(teamsSummary(scopeTeams(M.scope))) + ', ' + M.scope.season + '. You called ' + plural(M.log.length, 'game', 'games') + ' of ' + M.games.length +
      (unplayed ? ', leaving ' + unplayed + ' unplayed' : '') + '. All fixtures and prices are synthetic.</p></div><span class="spacer"></span>' +
      '<div class="row"><button type="button" class="btn" data-action="m-setup">Change setup</button><button type="button" class="btn btn-primary" data-action="m-start">' + ICON.play + 'Play again</button></div></div>';
    h += noticesHTML(r);
    if (M.balance <= 0) h += '<div class="notice"><span class="ic">!</span><div><strong>Bankroll empty.</strong> The run stopped when your balance reached zero.</div></div>';
    h += '<div class="card hero-result"><div class="headline"><span class="label">Profit or loss</span><div class="big ' + plClass(r.profit) + '">' + signed(r.profit) + '</div>' +
      '<div class="caption">From ' + money(M.bankroll) + ' to <b>' + money(r.final) + '</b></div></div>' + tilesHTML(r, { skipped: skipped }) + '</div>';
    if (r.n) {
      h += '<div class="card"><div class="card-head"><h3>Your balance, bet by bet</h3><span class="spacer"></span><a class="btn btn-ghost btn-sm" href="#m-ledger">Table view</a></div>' +
        chartSlot('m-chart', equityCfg(r, M.bankroll, function (b) { return b.f.home + ' v ' + b.f.away + ', ' + leagueName(b.f.league); }, function (b) { return E.MARKETS[b.market].label; })) + '</div>';
      h += '<div class="card"><div class="card-head"><h3>Where the money came from</h3><span class="spacer"></span><span class="muted" style="font-size:12.5px">by market you backed</span></div>' +
        barsHTML(E.groupBy(M.bets, function (b) { return b.market; }).sort(function (a, b) { return b.pl - a.pl; }), function (g) { return E.MARKETS[g.key].label + ', ' + E.MARKETS[g.key].name; }) + '</div>';
      h += compBarsHTML(M.bets);
    }
    h += '<div class="card" id="m-ledger"><div class="card-head"><h3>Every game</h3></div><div class="table-wrap"><table><thead><tr><th>#</th><th>Date</th><th>Fixture</th><th>Score</th><th>Your call</th><th class="r">Odds</th><th class="r">Stake</th><th>Result</th><th class="r">Profit</th><th class="r">Balance</th></tr></thead><tbody>' +
      M.log.map(function (e, i) {
        var f = e.f, bet = e.type === 'bet';
        return '<tr><td class="muted">' + (i + 1) + '</td><td>' + dateUTC(f.ts) + '</td><td>' + fixtureCell(f) + '</td><td class="num">' + f.homeGoals + '-' + f.awayGoals + '</td>' +
          '<td>' + (bet ? E.MARKETS[e.market].label + ' <span class="muted">' + esc(pickText(f, e.market)) + '</span>' : '<span class="muted">Skipped</span>') + '</td>' +
          '<td class="r">' + (bet ? odds(e.odds) : '') + '</td><td class="r">' + (bet ? money(e.stake) : '') + '</td>' +
          '<td>' + (bet ? '<span class="res ' + (e.won ? 'win' : 'lose') + '">' + (e.won ? 'Won' : 'Lost') + '</span>' : '<span class="res">Skipped</span>') + '</td>' +
          '<td class="r ' + (bet ? plClass(e.pl) : 'muted') + '">' + (bet ? signed(e.pl) : '$0.00') + '</td><td class="r">' + money(e.bal) + '</td></tr>';
      }).join('') + '</tbody></table></div></div>';
    return h;
  }

  function equityCfg(r, bankroll, fixtureOf, pickOf) {
    var n = r.eq.length;
    return {
      height: 250, base: bankroll, label: 'Balance after each bet',
      points: r.eq.map(function (p) { return { y: p.bal }; }),
      xLabels: n > 2 ? [0, Math.round((n - 1) / 2), n - 1] : [0, n - 1],
      xLabel: function (i) { return i === 0 ? 'Start' : 'Bet ' + i; },
      tip: function (i) {
        var p = r.eq[i];
        if (!p.bet) return '<strong>Start</strong><div class="r">Balance <b>' + money(p.bal) + '</b></div>';
        var b = p.bet;
        return '<strong>Bet ' + i + ', ' + dateUTC(b.ts) + '</strong><div class="muted" style="margin-bottom:4px">' + esc(fixtureOf(b)) + '</div>' +
          '<div class="r">Pick <b>' + esc(pickOf(b)) + ' at ' + odds(b.odds) + '</b></div>' +
          '<div class="r">Result <b class="' + plClass(b.pl) + '">' + (b.won ? 'Won ' : 'Lost ') + signed(b.pl) + '</b></div>' +
          '<div class="r">Balance <b>' + money(p.bal) + '</b></div>';
      }
    };
  }

  /* ============================================================ AUTO */

  function patternHTML(p, i) {
    var sc = S.auto.scope;
    var fires = E.runPatterns(sc, [Object.assign({}, p, { on: true })]).length;
    function sel(role, list, value) {
      return '<select class="select" data-role="' + role + '" data-pid="' + p.id + '" aria-label="' + role.slice(2) + '">' + list.map(function (o) {
        return '<option value="' + o.id + '"' + (o.id === value ? ' selected' : '') + '>' + esc(o.label) + '</option>';
      }).join('') + '</select>';
    }
    var bet = E.find(E.BETS, p.bet);
    var mapping = bet.market(true) === bet.market(false) ? 'Market ' + E.MARKETS[bet.market(true)].label + ' wherever the team plays.'
      : 'Places ' + E.MARKETS[bet.market(true)].label + ' when the team is at home and ' + E.MARKETS[bet.market(false)].label + ' when away.';
    return '<div class="pattern' + (p.on ? '' : ' off') + '"><div class="pattern-head">' +
      '<button type="button" class="switch" role="switch" aria-checked="' + p.on + '" data-action="p-toggle" data-pid="' + p.id + '" aria-label="Pattern ' + (i + 1) + ' on or off"></button>' +
      '<span class="pn">Pattern ' + (i + 1) + '</span><span class="spacer"></span>' +
      '<button type="button" class="icon-sm" data-action="p-copy" data-pid="' + p.id + '" title="Duplicate" aria-label="Duplicate pattern">' + ICON.copy + '</button>' +
      '<button type="button" class="icon-sm" data-action="p-del" data-pid="' + p.id + '" title="Delete" aria-label="Delete pattern">' + ICON.trash + '</button></div>' +
      '<div class="sentence"><span>After</span><input class="input n num" type="number" min="1" max="8" data-role="p-n" data-pid="' + p.id + '" value="' + p.n + '" aria-label="Number of games">' +
      '<span>' + (p.n === 1 ? 'game' : 'games in a row') + ' where the team</span>' + sel('p-trigger', E.TRIGGERS, p.trigger) +
      '<span>, when it next plays</span>' + sel('p-venue', E.VENUES, p.venue) +
      '<span>, bet</span><span class="money"><span>$</span><input class="input num" type="number" min="1" step="1" data-role="p-stake" data-pid="' + p.id + '" value="' + p.stake + '" aria-label="Stake per game"></span>' +
      '<span>on</span>' + sel('p-bet', E.BETS, p.bet) + '</div>' +
      '<div class="pattern-foot"><span class="hint">' + mapping + '</span><span class="fires">' + (fires ? 'Fires on ' + plural(fires, 'game', 'games') : 'Never fires in this scope') + '</span></div></div>';
  }

  function renderAuto() {
    var A = S.auto, sc = A.scope, teams = scopeTeams(sc);
    var active = A.patterns.filter(function (p) { return p.on; });
    var h = '<div class="intro"><div><div class="eyebrow">Auto patterns</div><h2>Describe a pattern, let it bet the season</h2>' +
      '<p>Each pattern reads like a sentence: after a run of results, bet on something for the next game. Patterns are relative to each team, so "the team to win" is a 1 at home and a 2 away. A run counts every game the team plays, in any competition, but bets only go on the competitions you pick.</p></div></div>';
    h += '<div class="split-wide"><div class="stack">';
    h += '<div class="card"><div class="card-head"><h3>Where to look</h3></div>' +
      step(1, sc.leagues.length, 'Competitions', 'bets go only on these', leaguesHTML('auto', sc)) +
      step(2, true, 'Season', '', seasonsHTML('auto', sc)) +
      step(3, teams.length, 'Teams', teams.length ? plural(teams.length, 'club', 'clubs') + ' picked' : 'pick one or more', teamsHTML('auto', sc)) +
      step(4, A.bankroll > 0, 'Starting bankroll', '', '<div class="money" style="max-width:200px"><span>$</span><input class="input num" type="number" min="10" step="10" data-role="a-bankroll" value="' + A.bankroll + '" aria-label="Starting bankroll"></div>') +
      '</div>';
    h += '<div class="card"><div class="card-head"><h3>Patterns</h3><span class="spacer"></span><button type="button" class="btn btn-sm" data-action="p-add">' + ICON.plus + 'Blank pattern</button></div>' +
      '<div class="field" style="margin-bottom:12px"><label for="a-name">Strategy name</label><input class="input" id="a-name" data-role="a-name" value="' + esc(A.name) + '" maxlength="60"></div>' +
      '<div class="patterns">' + (A.patterns.length ? A.patterns.map(patternHTML).join('') : '<p class="muted">No patterns yet. Start from a preset below or add a blank one.</p>') + '</div>' +
      '<div class="label" style="margin:16px 0 8px">Quick add a preset</div><div class="presets">' + E.PRESETS.map(function (pr, i) {
        return '<button type="button" class="preset" data-action="p-preset" data-id="' + i + '"><strong>' + esc(pr.name) + '</strong><span>' + esc(pr.hint) + '</span></button>';
      }).join('') + '</div>' +
      '<div class="start-bar" style="margin-top:16px"><div class="what"><strong>' + plural(active.length, 'pattern', 'patterns') + ' on</strong><span>' +
      plural(E.scopeFixtures(sc).length, 'game', 'games') + ' in scope, ' + sc.season + '</span></div>' +
      '<button type="button" class="btn btn-primary btn-lg" data-action="a-run"' + (active.length && teams.length ? '' : ' disabled') + '>' + ICON.bolt + 'Run simulation</button></div></div>';
    if (A.saved.length) {
      h += '<div class="card"><div class="card-head"><h3>Saved strategies</h3></div><div class="saved">' + A.saved.map(function (sv) {
        var live = liveFor(sv.id);
        return '<div class="saved-item"><div><strong>' + (live ? '<span class="live-dot' + (live.active ? '' : ' paused') + '"></span>' : '') + esc(sv.name) + '</strong>' +
          '<span>' + plural(sv.patterns.length, 'pattern', 'patterns') + ', ' + esc(teamsSummary(sv.scope.teams)) + ', <b class="' + plClass(sv.profit) + '">' + signed(sv.profit) + '</b> in ' + sv.scope.season + '</span></div>' +
          '<div class="acts"><button type="button" class="btn btn-sm" data-action="s-load" data-id="' + sv.id + '">Load</button>' +
          (live ? '<button type="button" class="btn btn-sm" data-action="tab" data-id="live">View live</button>' : '<button type="button" class="btn btn-sm btn-primary" data-action="s-live" data-id="' + sv.id + '">' + ICON.radio + 'Go live</button>') +
          '<button type="button" class="icon-sm" data-action="s-del" data-id="' + sv.id + '" aria-label="Delete saved strategy">' + ICON.trash + '</button></div></div>';
      }).join('') + '</div></div>';
    }
    h += '</div><div class="stack">' + autoResultHTML() + '</div></div>';
    patch($('panel-auto'), h);
  }

  function liveFor(savedId) {
    for (var i = 0; i < S.live.strategies.length; i++) if (S.live.strategies[i].savedId === savedId) return S.live.strategies[i];
    return null;
  }

  function autoResultHTML() {
    var A = S.auto, r = A.result;
    if (!r) {
      return '<div class="card"><div class="empty-state"><div class="ico">' + ICON.chart + '</div><strong>Results appear here</strong>' +
        '<span>Pick your teams, shape a pattern or two, then press Run simulation.</span></div></div>';
    }
    var run = A.ran;
    var h = '';
    if (A.dirty) h += '<div class="notice info"><span class="ic">i</span><div style="flex:1">Settings changed since this run. The results below are for the previous setup.</div><button type="button" class="btn btn-sm btn-primary" data-action="a-run">Run again</button></div>';
    h += noticesHTML(r);
    if (!r.n) {
      return h + '<div class="card"><div class="empty-state"><div class="ico">' + ICON.eye + '</div><strong>No bets placed</strong><span>None of the patterns fired for these teams in ' + run.scope.season + '. Try fewer games in a row, another trigger, or more teams.</span></div></div>';
    }
    h += '<div class="card hero-result"><div class="headline"><span class="label">' + esc(run.name) + '</span><div class="big ' + plClass(r.profit) + '">' + signed(r.profit) + '</div>' +
      '<div class="caption">From ' + money(r.bankroll) + ' to <b>' + money(r.final) + '</b> over ' + run.scope.season + '</div>' +
      '<div class="row" style="margin-top:12px"><button type="button" class="btn" data-action="a-save">Save strategy</button>' +
      '<button type="button" class="btn btn-primary" data-action="a-live">' + ICON.radio + 'Go live</button></div></div>' + tilesHTML(r) + '</div>';
    h += '<div class="card"><div class="card-head"><h3>Balance over the season</h3><span class="spacer"></span><a class="btn btn-ghost btn-sm" href="#a-ledger">Table view</a></div>' +
      chartSlot('a-chart', equityCfg(r, r.bankroll, function (b) { return b.f.home + ' v ' + b.f.away + ' (' + b.team + '), ' + leagueName(b.f.league); }, function (b) { return teamPick(b.team, run.patterns[b.pattern].bet); })) + '</div>';
    h += '<div class="card"><div class="card-head"><h3>By pattern</h3></div>' +
      barsHTML(E.groupBy(r.bets, function (b) { return b.pattern; }), function (g) { return 'Pattern ' + (g.key + 1) + ': ' + E.describePattern(run.patterns[g.key]); }) + '</div>';
    h += compBarsHTML(r.bets);
    h += '<div class="card"><div class="card-head"><h3>By team</h3></div>' +
      barsHTML(E.groupBy(r.bets, function (b) { return b.team; }).sort(function (a, b) { return b.pl - a.pl; }), function (g) { return g.key; }) + '</div>';
    h += ledgerHTML(r, run);
    return h;
  }

  function ledgerHTML(r, run) {
    var A = S.auto;
    var rows = A.filter === 'all' ? r.bets : r.bets.filter(function (b) { return String(b.pattern) === A.filter; });
    var pages = Math.max(1, Math.ceil(rows.length / PAGE));
    if (A.page >= pages) A.page = pages - 1;
    var slice = rows.slice(A.page * PAGE, A.page * PAGE + PAGE);
    return '<div class="card" id="a-ledger"><div class="card-head"><h3>Every bet</h3><span class="spacer"></span>' +
      '<select class="select" data-role="a-filter" aria-label="Filter by pattern"><option value="all">All patterns</option>' + run.patterns.map(function (p, i) {
        return '<option value="' + i + '"' + (A.filter === String(i) ? ' selected' : '') + '>Pattern ' + (i + 1) + '</option>';
      }).join('') + '</select></div>' +
      '<div class="table-wrap"><table><thead><tr><th>Date</th><th>Fixture</th><th>Score</th><th>Why</th><th>Pick</th><th class="r">Odds</th><th class="r">Stake</th><th>Result</th><th class="r">Profit</th><th class="r">Balance</th></tr></thead><tbody>' +
      slice.map(function (b) {
        var p = run.patterns[b.pattern];
        return '<tr><td>' + dateUTC(b.ts) + '</td><td>' + fixtureCell(b.f) + '</td><td class="num">' + b.f.homeGoals + '-' + b.f.awayGoals + '</td>' +
          '<td><span class="muted">P' + (b.pattern + 1) + '</span> ' + esc(triggerText(b.team, p)) + '</td>' +
          '<td>' + esc(teamPick(b.team, p.bet)) + ' <span class="muted">(' + E.MARKETS[b.market].label + ')</span></td>' +
          '<td class="r">' + odds(b.odds) + '</td><td class="r">' + money(b.stake) + '</td>' +
          '<td><span class="res ' + (b.won ? 'win' : 'lose') + '">' + (b.won ? 'Won' : 'Lost') + '</span></td>' +
          '<td class="r ' + plClass(b.pl) + '">' + signed(b.pl) + '</td><td class="r">' + money(b.bal) + '</td></tr>';
      }).join('') + '</tbody></table></div>' +
      '<div class="table-foot"><span>' + plural(rows.length, 'bet', 'bets') + (pages > 1 ? ', page ' + (A.page + 1) + ' of ' + pages : '') + '</span><span class="spacer"></span>' +
      (pages > 1 ? '<button type="button" class="btn btn-sm" data-action="a-page" data-id="-1"' + (A.page ? '' : ' disabled') + '>Previous</button>' +
        '<button type="button" class="btn btn-sm" data-action="a-page" data-id="1"' + (A.page < pages - 1 ? '' : ' disabled') + '>Next</button>' : '') + '</div></div>';
  }

  function runAuto() {
    var A = S.auto;
    var snapshot = { name: A.name || 'Untitled strategy', scope: copyScope(A.scope), patterns: clonePatterns(A.patterns), bankroll: A.bankroll };
    var bets = E.runPatterns(snapshot.scope, snapshot.patterns);
    A.result = E.summarise(bets, snapshot.bankroll);
    A.ran = snapshot;
    A.dirty = false; A.page = 0; A.filter = 'all';
    render();
  }
  function copyScope(sc) { return { leagues: sc.leagues.slice(), season: sc.season, teams: scopeTeams(sc) }; }
  function touchAuto() { if (S.auto.result) S.auto.dirty = true; }

  function saveStrategy() {
    var A = S.auto;
    if (!A.ran) return null;
    var sv = { id: nextId('s'), name: A.ran.name, scope: copyScope(A.ran.scope), patterns: clonePatterns(A.ran.patterns),
      bankroll: A.ran.bankroll, profit: A.result.profit, roi: A.result.roi, n: A.result.n };
    A.saved.unshift(sv);
    toast({ title: 'Strategy saved', body: '"' + sv.name + '" is in your saved list. Load it any time or take it live.' });
    return sv;
  }

  /* ============================================================ LIVE */

  function allSignals() {
    var out = [];
    S.live.strategies.forEach(function (st) {
      out = out.concat(E.liveSignals(st, S.live.season, S.live.clock, S.live.lead));
    });
    out.sort(function (a, b) { return a.g.kickoff - b.g.kickoff; });
    return out;
  }

  /* Raise an alert the first time each signal's window opens. A signal whose
     game already kicked off (the demo clock jumped past it) is still logged,
     marked as missed, so fast-forwarding never silently swallows one. */
  function tick() {
    var fresh = 0;
    allSignals().forEach(function (sig) {
      if (sig.notifyAt > S.live.clock || S.live.notified[sig.id]) return;
      S.live.notified[sig.id] = true;
      var missed = sig.state !== 'due';
      var st = stratById(sig.stratId);
      var title = (missed ? 'Missed alert: ' : 'Bet alert: ') + sig.g.home + ' v ' + sig.g.away;
      var body = teamPick(sig.team, sig.pattern.bet) + ' at ' + odds(sig.odds) + ', stake ' + money(sig.stake) + '. Kick-off ' + shortDay(sig.g.kickoff) + ' ' + timeLocal(sig.g.kickoff) + '.';
      S.live.notes.unshift({ id: nextId('n'), sigId: sig.id, title: title, body: body, sub: (st ? st.name + ', ' : '') + triggerText(sig.team, sig.pattern), ts: S.live.clock, read: false });
      if (!missed) {
        fresh++;
        toast({ title: title, body: body, sig: sig.id });
        desktopNotify(title, body);
      }
    });
    if (fresh) {
      var bc = $('bell-count');
      if (bc) { bc.classList.remove('pulse'); void bc.offsetWidth; bc.classList.add('pulse'); }
    }
    return fresh;
  }

  function stratById(id) {
    for (var i = 0; i < S.live.strategies.length; i++) if (S.live.strategies[i].id === id) return S.live.strategies[i];
    return null;
  }

  function desktopNotify(title, body) {
    if (!S.live.desktop || typeof Notification === 'undefined' || Notification.permission !== 'granted') return;
    try { new Notification(title, { body: body }); } catch (e) { /* some browsers only allow this from a service worker */ }
  }

  /* Leagues of different sizes reach different matchweeks on the same day,
     so the clock counts weeks of the season instead. */
  function seasonWeek() {
    var first = S.live.season.fixtures[0].kickoff;
    return Math.max(0, Math.floor((S.live.clock - first) / (7 * DAY)) + 1);
  }

  function scopedLiveTeams() {
    var seen = {}, out = [];
    S.live.strategies.forEach(function (st) {
      if (!st.active) return;
      E.liveTeams(st).forEach(function (t) { if (!seen[t]) { seen[t] = true; out.push(t); } });
    });
    return out;
  }

  /* Step the clock from event to event (an alert window opening, or a scoped
     game finishing and unlocking the next trigger) until a fresh alert fires. */
  function jumpToNextAlert() {
    var L = S.live, limit = L.clock + 28 * DAY, fired = 0;
    for (var guard = 0; guard < 500 && !fired; guard++) {
      var t = Infinity;
      allSignals().forEach(function (s) { if (s.state === 'upcoming' && s.notifyAt > L.clock && s.notifyAt < t) t = s.notifyAt; });
      scopedLiveTeams().forEach(function (team) {
        var games = L.season.byTeam[team] || [];
        for (var i = 0; i < games.length; i++) if (games[i].finish > L.clock) { if (games[i].finish < t) t = games[i].finish; break; }
      });
      if (!isFinite(t) || t > limit) break;
      L.clock = t;
      fired = tick();
    }
    if (!fired) toast({ title: 'No alerts ahead', body: 'None of your live patterns fire in the next four weeks for the teams you follow.' });
    render();
  }

  function goLive(draft) {
    var st = {
      id: nextId('live'), savedId: draft.savedId || null, name: draft.name || 'Live strategy',
      patterns: clonePatterns(draft.patterns), leagues: draft.leagues.slice(), teams: scopeTeams(draft),
      active: true, since: S.live.clock
    };
    S.live.strategies.unshift(st);
    toast({ title: '"' + st.name + '" is live', body: 'Watching ' + teamsSummary(st.teams) + '. You will be alerted ' + leadLabel(S.live.lead) + ' before any game a pattern picks.' });
    tick();
    return st;
  }

  function sampleLive() {
    goLive({
      name: 'Big six streaks',
      patterns: [makePattern(E.PRESETS[0].p), makePattern(E.PRESETS[2].p), makePattern(E.PRESETS[5].p)],
      leagues: ['EPL', 'UCL', 'UEL'], teams: ['Man City', 'Arsenal', 'Liverpool', 'Man United', 'Newcastle', 'Tottenham', 'Chelsea', 'Aston Villa'], season: E.LIVE_SOURCE
    });
  }

  var LEADS = [[1 * HOUR, '1 hour'], [3 * HOUR, '3 hours'], [12 * HOUR, '12 hours'], [24 * HOUR, '1 day'], [48 * HOUR, '2 days']];
  function leadLabel(ms) {
    for (var i = 0; i < LEADS.length; i++) if (LEADS[i][0] === ms) return LEADS[i][1];
    return Math.round(ms / HOUR) + ' hours';
  }

  function renderLive() {
    var L = S.live;
    var h = '<div class="intro"><div><div class="eyebrow">Live alerts</div><h2>Your patterns, watching the ' + L.season.label + ' season</h2>' +
      '<p>A live strategy checks every upcoming game for the teams it follows and alerts you before kick-off when a pattern fires. Runs count every competition, so a result in Europe can set up an alert for the weekend. The ' + L.season.label +
      ' fixture list here is synthetic. Move the demo clock forward to watch alerts arrive.</p></div></div>';
    var canDesk = typeof Notification !== 'undefined';
    h += '<div class="clock"><span class="ico">' + ICON.clock + '</span><div class="when"><strong>' + dayLocal(L.clock) + ', ' + timeLocal(L.clock) + '</strong>' +
      '<span>Demo clock, week ' + seasonWeek() + ' of the ' + L.season.label + ' season</span></div><span class="spacer"></span>' +
      '<label>Alert me<select class="select" data-role="l-lead">' + LEADS.map(function (o) {
        return '<option value="' + o[0] + '"' + (o[0] === L.lead ? ' selected' : '') + '>' + o[1] + ' before</option>';
      }).join('') + '</select></label>' +
      '<button type="button" class="btn" data-action="l-adv" data-id="' + HOUR + '">+1 hour</button>' +
      '<button type="button" class="btn" data-action="l-adv" data-id="' + DAY + '">+1 day</button>' +
      '<button type="button" class="btn btn-primary" data-action="l-next"' + (L.strategies.length ? '' : ' disabled') + '>' + ICON.bell + 'Skip to next alert</button>' +
      '<button type="button" class="btn" data-action="l-reset">Back to now</button>' +
      (canDesk ? '<button type="button" class="btn" data-action="l-desktop">' + (L.desktop ? 'Desktop alerts on' : 'Enable desktop alerts') + '</button>' : '') +
      '</div>';

    if (!L.strategies.length) {
      h += '<div class="card"><div class="empty-state"><div class="ico">' + ICON.radio + '</div><strong>No live strategies yet</strong>' +
        '<span>Build and run a pattern in Auto patterns, then choose Go live. You can change the leagues and teams it follows at that point.</span>' +
        '<div class="row" style="justify-content:center"><button type="button" class="btn" data-action="tab" data-id="auto">Go to Auto patterns</button>' +
        '<button type="button" class="btn btn-primary" data-action="l-sample">' + ICON.bolt + 'Try a sample strategy</button></div></div></div>';
      patch($('panel-live'), h);
      return;
    }

    var sigs = allSignals();
    var groups = { due: [], inplay: [], upcoming: [], settled: [] };
    sigs.forEach(function (s) { if (L.marks[s.id] !== 'dismissed' || s.state === 'settled') groups[s.state].push(s); });
    var settled = groups.settled.slice().reverse().slice(0, 12);

    h += '<div class="split"><div class="stack"><div class="card"><div class="card-head"><h3>Alerts</h3><span class="spacer"></span><span class="muted" style="font-size:12.5px">Kick-off times in your local time</span></div><div class="feed">';
    h += feedGroup('Bet now', 'due', groups.due, 'Nothing needs a bet right now.');
    if (groups.inplay.length) h += feedGroup('In play', '', groups.inplay, '');
    h += feedGroup('Coming up', '', groups.upcoming, 'No pattern has fired for an upcoming game yet. Check the team radar to see who is close.');
    if (settled.length) h += feedGroup('Settled', '', settled, '');
    h += '</div></div></div>';

    h += '<div class="stack sticky">' + L.strategies.map(function (st) { return stratCardHTML(st, sigs); }).join('') +
      '<button type="button" class="btn btn-block" data-action="tab" data-id="auto">' + ICON.plus + 'Build another strategy</button></div></div>';
    patch($('panel-live'), h);
    if (L.flash) {
      var el = $('sig-' + domId(L.flash));
      if (el) {
        el.classList.add('flash');
        if (el.scrollIntoView) el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
      L.flash = null;
    }
  }

  function domId(s) { return String(s).replace(/[^A-Za-z0-9]/g, '-'); }

  function feedGroup(title, cls, list, empty) {
    var h = '<div class="feed-title ' + cls + '">' + title + ' <span class="n">' + list.length + '</span></div>';
    if (!list.length) return h + (empty ? '<p class="muted" style="font-size:13px;padding:2px 2px 6px">' + empty + '</p>' : '');
    return h + list.map(signalHTML).join('');
  }

  function signalHTML(s) {
    var L = S.live, mark = L.marks[s.id], g = s.g;
    var st = stratById(s.stratId);
    var when;
    if (s.state === 'settled') when = '<b>FT</b><span>' + shortDay(g.kickoff) + '</span>';
    else if (s.state === 'inplay') when = '<b>Live</b><span>' + timeLocal(g.kickoff) + '</span>';
    else when = '<b>' + timeLocal(g.kickoff) + '</b><span>' + shortDay(g.kickoff) + '</span>';
    var fx = (s.home ? '<em>' + esc(g.home) + '</em> v ' + esc(g.away) : esc(g.home) + ' v <em>' + esc(g.away) + '</em>');
    if (s.state === 'settled') fx += ' <span class="num">' + g.homeGoals + '-' + g.awayGoals + '</span>';
    var rec = '<span class="pick-pill">' + esc(teamPick(s.team, s.pattern.bet)) + ' &middot; ' + E.MARKETS[s.market].label + ' @ ' + odds(s.odds) + '</span>' +
      '<span class="muted">Stake ' + money(s.stake) + ', returns ' + money(s.stake * s.odds) + '</span>';
    var acts = '';
    if (s.state === 'settled') {
      if (mark === 'placed') {
        rec += '<span class="state-pill placed">Placed</span>';
        acts = '<span class="' + plClass(s.pl) + '" style="font-weight:700">' + (s.won ? 'Won ' : 'Lost ') + signed(s.pl) + '</span>';
      } else acts = '<span class="muted" style="font-size:12.5px">Not placed, would have ' + (s.won ? 'won ' + signed(s.pl) : 'lost ' + money(s.stake)) + '</span>';
    } else if (mark === 'placed') {
      rec += '<span class="state-pill placed">' + ICON.check + 'Placed</span>';
      acts = '<button type="button" class="btn btn-sm btn-ghost" data-action="sig-undo" data-id="' + esc(s.id) + '">Undo</button>';
    } else if (s.state !== 'inplay') {
      if (s.state === 'upcoming') rec += '<span class="state-pill">' + ICON.bell + 'Alert ' + countdown(s.notifyAt - L.clock) + '</span>';
      else rec += '<span class="state-pill">Kick-off ' + countdown(g.kickoff - L.clock) + '</span>';
      acts = '<button type="button" class="btn btn-sm btn-ghost" data-action="sig-dismiss" data-id="' + esc(s.id) + '">Dismiss</button>' +
        '<button type="button" class="btn btn-sm btn-primary" data-action="sig-place" data-id="' + esc(s.id) + '">' + ICON.check + 'I placed it</button>';
    }
    return '<div class="signal ' + (s.state === 'due' && mark !== 'placed' ? 'due' : '') + '" id="sig-' + domId(s.id) + '"><div class="when-box">' + when + '</div>' +
      '<div class="sig-main"><div class="fx">' + fx + '</div><div class="why">' + esc((st ? st.name + ': ' : '') + triggerText(s.team, s.pattern)) + ', ' + esc(leagueName(g.league) + (g.stage === 'league' ? '' : ', ' + D.roundLabel(g))) + '</div>' +
      '<div class="rec">' + rec + '</div></div><div class="sig-acts">' + acts + '</div></div>';
  }

  function stratCardHTML(st, sigs) {
    var L = S.live;
    var mine = sigs.filter(function (s) { return s.stratId === st.id; });
    var alerts = mine.filter(function (s) { return s.notifyAt <= L.clock; }).length;
    var placed = mine.filter(function (s) { return L.marks[s.id] === 'placed'; });
    var pl = 0;
    placed.forEach(function (s) { if (s.state === 'settled') pl += s.pl; });
    var rows = E.radar(st, L.season, L.clock).map(function (r) {
      var status;
      if (!r.next) status = '<span class="status muted">Season over</span>';
      else if (r.waits) status = '<span class="status muted" title="The pattern reads this result first">Waits on ' + esc(D.compShort(r.waits.league)) + ' game, ' + shortDay(r.waits.kickoff) + '</span>';
      else if (r.fires.length) status = '<span class="status fire">' + ICON.bolt + ' Pattern fires</span>';
      else if (r.closest) {
        var t = E.find(E.TRIGGERS, r.closest.p.trigger), meter = '';
        for (var i = 0; i < r.closest.p.n; i++) meter += '<i class="' + (i < r.closest.p.n - r.closest.need ? 'on' : '') + '"></i>';
        status = '<span class="status muted"><span class="meter" aria-hidden="true">' + meter + '</span>needs ' + r.closest.need + ' more ' + (r.closest.need === 1 ? t.one : t.many) + '</span>';
      } else status = '<span class="status muted">No match</span>';
      var nx = r.next ? (r.next.home === r.team ? 'v ' + r.next.away + ' (H)' : 'v ' + r.next.home + ' (A)') + ', ' + D.compShort(r.next.league) + ', ' + shortDay(r.next.kickoff) : '';
      return '<div class="radar-row"><div style="min-width:0"><strong>' + esc(r.team) + '</strong><div class="nx">' + esc(nx) + '</div></div>' + status + '</div>';
    }).join('');
    return '<div class="card strat"><div class="strat-top"><span class="live-dot' + (st.active ? '' : ' paused') + '"></span><h3>' + esc(st.name) + '</h3>' +
      '<button type="button" class="switch" role="switch" aria-checked="' + st.active + '" data-action="l-toggle" data-id="' + st.id + '" aria-label="Live on or off"></button></div>' +
      '<div class="strat-rules">' + st.patterns.filter(function (p) { return p.on; }).map(function (p) {
        return '<div>' + esc(E.describePattern(p)) + ', ' + money(p.stake) + '</div>';
      }).join('') + '</div>' +
      '<div class="strat-stats"><div><span>Alerts</span><strong>' + alerts + '</strong></div><div><span>Placed</span><strong>' + placed.length + '</strong></div>' +
      '<div><span>Placed P/L</span><strong class="' + plClass(pl) + '">' + signed(pl) + '</strong></div></div>' +
      '<div><div class="label" style="margin-bottom:6px">Team radar</div><div class="radar">' + (rows || '<p class="muted">No teams in the chosen leagues.</p>') + '</div></div>' +
      '<div class="strat-acts"><button type="button" class="btn btn-sm" data-action="l-edit" data-id="' + st.id + '">Edit leagues and teams</button>' +
      '<button type="button" class="btn btn-sm btn-danger" data-action="l-remove" data-id="' + st.id + '">Stop and remove</button></div>' +
      (st.active ? '' : '<p class="muted" style="font-size:12.5px">Paused. No alerts until you switch it back on.</p>') + '</div>';
  }

  /* ============================================================ MODAL */

  function openGoLive(src) {
    S.modal = {
      kind: 'golive', query: '',
      draft: { name: src.name, leagues: src.scope.leagues.slice(), teams: src.scope.teams.slice(), season: E.LIVE_SOURCE,
        patterns: clonePatterns(src.patterns), savedId: src.savedId || null }
    };
    render();
  }
  function openEditLive(st) {
    S.modal = { kind: 'edit', stratId: st.id, query: '',
      draft: { name: st.name, leagues: st.leagues.slice(), teams: st.teams.slice(), season: E.LIVE_SOURCE, patterns: st.patterns } };
    render();
  }

  function renderModal() {
    var root = $('modal-root');
    if (!S.modal) { root.hidden = true; root.innerHTML = ''; return; }
    var md = S.modal, d = md.draft, teams = scopeTeams(d);
    var golive = md.kind === 'golive';
    var h = '<div class="modal" role="dialog" aria-modal="true" aria-labelledby="modal-title"><div class="modal-head"><div><h2 id="modal-title">' +
      (golive ? 'Take this strategy live' : 'Edit what this strategy follows') + '</h2><p>' +
      (golive ? 'Your patterns will watch upcoming games in the ' + S.live.season.label + ' season (synthetic). Keep the backtest teams or pick different ones to follow live. European entrants are the ones drawn for that season.'
        : 'Alerts already sent stay in your history. New alerts follow the leagues and teams below.') +
      '</p></div><button type="button" class="icon-sm" data-action="modal-close" aria-label="Close">' + ICON.x + '</button></div><div class="modal-body">' +
      '<div class="field" style="margin-bottom:6px"><label for="md-name">Name</label><input class="input" id="md-name" data-role="md-name" maxlength="60" value="' + esc(d.name) + '"></div>' +
      step(1, d.leagues.length, 'Competitions to follow', 'alerts only for games in these', leaguesHTML('modal', d)) +
      step(2, teams.length, 'Teams to follow', teams.length ? plural(teams.length, 'club', 'clubs') : 'pick one or more', teamsHTML('modal', d)) +
      step(3, true, 'Patterns', 'unchanged from the backtest', '<div class="strat-rules">' + d.patterns.filter(function (p) { return p.on; }).map(function (p) {
        return '<div>' + esc(E.describePattern(p)) + ', ' + money(p.stake) + '</div>';
      }).join('') + '</div>') +
      '</div><div class="modal-foot"><button type="button" class="btn" data-action="modal-close">Cancel</button>' +
      '<button type="button" class="btn btn-primary" data-action="modal-ok"' + (teams.length ? '' : ' disabled') + '>' + (golive ? ICON.radio + 'Go live' : 'Save changes') + '</button></div></div>';
    root.hidden = false;
    patch(root, h);
  }

  function confirmModal() {
    var md = S.modal, d = md.draft;
    if (!scopeTeams(d).length) return;
    if (md.kind === 'golive') {
      goLive(d);
      S.modal = null;
      S.tab = 'live';
    } else {
      var st = stratById(md.stratId);
      if (st) { st.name = d.name || st.name; st.leagues = d.leagues.slice(); st.teams = scopeTeams(d); }
      S.modal = null;
      tick();
      toast({ title: 'Live strategy updated', body: 'Now following ' + teamsSummary(st ? st.teams : []) + '.' });
    }
    render();
  }

  /* ============================================================ badges, notes, toasts */

  function renderBadges() {
    var unread = S.live.notes.filter(function (n) { return !n.read; }).length;
    var bc = $('bell-count');
    bc.hidden = !unread; bc.textContent = unread > 9 ? '9+' : String(unread);
    var due = allSignals().filter(function (s) { return s.state === 'due' && !S.live.marks[s.id]; }).length;
    var lc = $('live-count');
    lc.hidden = !due; lc.textContent = String(due);
    $('bell').setAttribute('aria-expanded', String(S.notifOpen));
    renderNotes();
  }

  function renderNotes() {
    var panel = $('notif-panel');
    panel.hidden = !S.notifOpen;
    if (!S.notifOpen) return;
    var notes = S.live.notes;
    panel.innerHTML = '<div class="np-head"><strong>Notifications</strong>' +
      (notes.length ? '<button type="button" class="btn btn-ghost btn-sm" data-action="n-read">Mark all read</button>' : '') +
      '<button type="button" class="icon-sm" data-action="n-close" aria-label="Close notifications">' + ICON.x + '</button></div>' +
      (notes.length ? notes.slice(0, 40).map(function (n) {
        return '<button type="button" class="np-item' + (n.read ? '' : ' unread') + '" data-action="n-open" data-id="' + n.id + '"><span class="dot"></span><div>' +
          '<strong>' + esc(n.title) + '</strong><span>' + esc(n.body) + '</span><small>' + esc(n.sub) + ', ' + ago(S.live.clock - n.ts) + '</small></div></button>';
      }).join('') : '<div class="empty-note">No alerts yet. Take a strategy live and they will show up here.</div>');
  }

  function toast(t) {
    var host = $('toasts');
    var node = document.createElement('div');
    node.className = 'toast';
    node.innerHTML = '<span class="ic">' + (t.sig ? ICON.bell : ICON.check) + '</span><div><strong>' + esc(t.title) + '</strong><span>' + esc(t.body) + '</span>' +
      (t.sig ? '<button type="button" class="go" data-action="goto-signal" data-id="' + esc(t.sig) + '">View alert</button>' : '') + '</div>' +
      '<button type="button" data-action="toast-close" aria-label="Dismiss">&times;</button>';
    host.appendChild(node);
    while (host.children.length > 4) host.removeChild(host.children[0]);
    setTimeout(function () { if (node.parentNode) node.parentNode.removeChild(node); }, t.sig ? 9000 : 5000);
  }

  function gotoSignal(id) {
    S.tab = 'live';
    S.notifOpen = false;
    S.live.flash = id;
    render();
  }

  /* ============================================================ events */

  function toggleIn(list, v) {
    var i = list.indexOf(v);
    if (i >= 0) list.splice(i, 1); else list.push(v);
  }

  function onScopeAction(action, mode, id) {
    var sc = scopeOf(mode);
    if (!sc) return;
    if (action === 'league') {
      toggleIn(sc.leagues, id);
      /* Dropping a competition drops the clubs that were only there for it. */
      if (sc.leagues.indexOf(id) < 0) sc.teams = sc.teams.filter(function (t) { return E.inScope(t, sc.leagues, sc.season); });
    } else if (action === 'season') sc.season = id;
    else if (action === 'team') toggleIn(sc.teams, id);
    else if (action === 'clear-teams') sc.teams = [];
    else if (action === 'league-all') {
      var list = D.participants(id, sc.season);
      var allOn = list.every(function (t) { return sc.teams.indexOf(t) >= 0; });
      sc.teams = sc.teams.filter(function (t) { return list.indexOf(t) < 0; });
      if (!allOn) sc.teams = sc.teams.concat(list);
    }
    if (mode === 'auto') touchAuto();
    render();
  }

  function findPattern(pid) {
    for (var i = 0; i < S.auto.patterns.length; i++) if (S.auto.patterns[i].id === pid) return i;
    return -1;
  }

  function onClick(ev) {
    var t = ev.target.closest ? ev.target.closest('[data-action]') : null;
    if (S.notifOpen && ev.target.closest && !ev.target.closest('#notif-panel') && !ev.target.closest('#bell')) {
      S.notifOpen = false;
      renderBadges();
    }
    if (S.userOpen && ev.target.closest && !ev.target.closest('.user-menu')) {
      S.userOpen = false;
      renderUser();
    }
    if (!t || t.disabled) return;
    var a = t.getAttribute('data-action'), id = t.getAttribute('data-id'), mode = t.getAttribute('data-mode'), pid = t.getAttribute('data-pid');
    var M = S.manual, A = S.auto, L = S.live, i;

    switch (a) {
      case 'tab': S.tab = id; S.modal = null; render(); window.scrollTo && window.scrollTo(0, 0); return;
      case 'league': case 'season': case 'team': case 'clear-teams': case 'league-all':
        onScopeAction(a, mode, id); return;

      case 'm-bankroll': M.bankroll = Number(id); render(); return;
      case 'm-stake': M.stake = Number(id); render(); return;
      case 'm-start': startManual(); return;
      case 'm-setup': M.phase = 'setup'; render(); return;
      case 'pick': if (!M.reveal) { M.pick = M.pick === id ? null : id; render(); } return;
      case 'm-now': M.current = Number(id); updateBetbar(); var inp = $('m-now'); if (inp) inp.value = id; return;
      case 'm-place': placeBet(); return;
      case 'm-skip': skipGame(); return;
      case 'm-next': nextGame(); return;
      case 'm-end': M.phase = 'done'; M.endedEarly = M.log.length < M.games.length; render(); return;

      case 'p-toggle': i = findPattern(pid); if (i >= 0) { A.patterns[i].on = !A.patterns[i].on; touchAuto(); render(); } return;
      case 'p-copy': i = findPattern(pid); if (i >= 0) { var c = makePattern(A.patterns[i]); c.stake = A.patterns[i].stake; A.patterns.splice(i + 1, 0, c); touchAuto(); render(); } return;
      case 'p-del': i = findPattern(pid); if (i >= 0) { A.patterns.splice(i, 1); touchAuto(); render(); } return;
      case 'p-add': A.patterns.push(makePattern({ n: 1, trigger: 'W', venue: 'any', bet: 'win' })); touchAuto(); render(); return;
      case 'p-preset': A.patterns.push(makePattern(E.PRESETS[Number(id)].p)); touchAuto(); render(); return;
      case 'a-run': runAuto(); return;
      case 'a-page': A.page += Number(id); render(); return;
      case 'a-save': saveStrategy(); render(); return;
      case 'a-live': openGoLive({ name: A.ran.name, scope: A.ran.scope, patterns: A.ran.patterns }); return;
      case 's-load':
        A.saved.forEach(function (sv) {
          if (sv.id !== id) return;
          A.name = sv.name; A.scope = copyScope(sv.scope); A.patterns = clonePatterns(sv.patterns); A.bankroll = sv.bankroll;
        });
        runAuto(); return;
      case 's-live':
        A.saved.forEach(function (sv) { if (sv.id === id) openGoLive({ name: sv.name, scope: sv.scope, patterns: sv.patterns, savedId: sv.id }); });
        return;
      case 's-del': A.saved = A.saved.filter(function (sv) { return sv.id !== id; }); render(); return;

      case 'l-adv': L.clock += Number(id); tick(); render(); return;
      case 'l-next': jumpToNextAlert(); return;
      case 'l-reset':
        if (Date.now() < L.clock) toast({ title: 'Clock reset', body: 'Games after now are back to not yet played. Alerts already sent stay in your history.' });
        L.clock = Date.now(); render(); return;
      case 'l-sample': sampleLive(); render(); return;
      case 'l-toggle': var st = stratById(id); if (st) { st.active = !st.active; if (st.active) tick(); render(); } return;
      case 'l-edit': var se = stratById(id); if (se) openEditLive(se); return;
      case 'l-remove': L.strategies = L.strategies.filter(function (s) { return s.id !== id; }); render(); return;
      case 'l-desktop':
        if (typeof Notification === 'undefined') return;
        if (L.desktop) { L.desktop = false; render(); return; }
        Notification.requestPermission().then(function (p) {
          L.desktop = p === 'granted';
          toast(L.desktop ? { title: 'Desktop alerts on', body: 'Alerts will also appear as system notifications.' }
            : { title: 'Desktop alerts blocked', body: 'Your browser declined. In-page alerts still work.' });
          render();
        });
        return;
      case 'sig-place': L.marks[id] = 'placed'; render(); return;
      case 'sig-dismiss': L.marks[id] = 'dismissed'; render(); return;
      case 'sig-undo': delete L.marks[id]; render(); return;
      case 'goto-signal': var tn = t.closest('.toast'); if (tn && tn.parentNode) tn.parentNode.removeChild(tn); gotoSignal(id); return;
      case 'toast-close': var tc = t.closest('.toast'); if (tc && tc.parentNode) tc.parentNode.removeChild(tc); return;

      case 'modal-close': S.modal = null; render(); return;
      case 'modal-ok': confirmModal(); return;

      case 'n-close': S.notifOpen = false; renderBadges(); return;
      case 'n-read': L.notes.forEach(function (n) { n.read = true; }); renderBadges(); return;
      case 'n-open':
        L.notes.forEach(function (n) { if (n.id === id) { n.read = true; gotoSignal(n.sigId); } });
        return;

      case 'sign-out':
        if (BOH.auth) BOH.auth.signOut();
        window.location.href = 'login.html';
        return;
    }
  }

  function onInput(ev) {
    var t = ev.target, role = t.getAttribute && t.getAttribute('data-role');
    if (!role) return;
    var M = S.manual, A = S.auto;
    if (role === 'team-query') {
      var mode = t.getAttribute('data-mode');
      setQuery(mode, t.value);
      var list = $('teams-' + mode);
      if (list) list.innerHTML = teamListHTML(mode, scopeOf(mode));
    } else if (role === 'm-now') { M.current = t.value; updateBetbar(); }
    else if (role === 'a-name') { A.name = t.value; }
    else if (role === 'md-name' && S.modal) { S.modal.draft.name = t.value; }
  }

  function onChange(ev) {
    var t = ev.target, role = t.getAttribute && t.getAttribute('data-role');
    if (!role) return;
    var M = S.manual, A = S.auto, v = t.value;
    var pid = t.getAttribute('data-pid'), i = pid ? findPattern(pid) : -1;
    if (role === 'm-bankroll') M.bankroll = Math.max(0, Math.round(Number(v) || 0));
    else if (role === 'm-stake') M.stake = Math.max(0, Math.round((Number(v) || 0) * 100) / 100);
    else if (role === 'a-bankroll') { A.bankroll = Math.max(0, Math.round(Number(v) || 0)); touchAuto(); }
    else if (role === 'a-name') { A.name = v; return; }
    else if (role === 'a-filter') { A.filter = v; A.page = 0; }
    else if (role === 'l-lead') { S.live.lead = Number(v); tick(); }
    else if (i >= 0) {
      var p = A.patterns[i];
      if (role === 'p-n') p.n = Math.max(1, Math.min(8, Math.round(Number(v) || 1)));
      else if (role === 'p-trigger') p.trigger = v;
      else if (role === 'p-venue') p.venue = v;
      else if (role === 'p-bet') p.bet = v;
      else if (role === 'p-stake') p.stake = Math.max(1, Math.round((Number(v) || 1) * 100) / 100);
      touchAuto();
    } else return;
    /* Deferred so a Tab that triggered this change lands first; patch() then
       puts focus back on the matching control in the fresh markup. */
    setTimeout(render, 0);
  }

  function onKey(ev) {
    if (ev.key === 'Escape') {
      if (S.userOpen) { S.userOpen = false; renderUser(); return; }
      if (S.modal) { S.modal = null; render(); return; }
      if (S.notifOpen) { S.notifOpen = false; renderBadges(); return; }
    }
    var M = S.manual;
    if (S.tab !== 'manual' || M.phase !== 'play' || S.modal || ev.metaKey || ev.ctrlKey || ev.altKey) return;
    var tag = ev.target && ev.target.tagName ? ev.target.tagName.toLowerCase() : '';
    var typing = tag === 'input' || tag === 'select' || tag === 'textarea';
    if (ev.key === 'Enter') {
      if (tag === 'button' && !typing && ev.target.getAttribute('data-action') !== 'm-place' && ev.target.getAttribute('data-action') !== 'm-next') return;
      ev.preventDefault();
      if (M.reveal) nextGame(); else placeBet();
      return;
    }
    if (typing || M.reveal) return;
    var k = ev.key.toLowerCase();
    var map = { '1': '1', 'x': 'X', '2': '2', 'o': 'O', 'u': 'U' };
    if (map[k]) { M.pick = map[k]; render(); }
    else if (k === 's') skipGame();
  }

  function toggleTheme() {
    var root = document.documentElement;
    var cur = root.getAttribute('data-theme');
    var dark = cur ? cur === 'dark' : (window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches);
    root.setAttribute('data-theme', dark ? 'light' : 'dark');
    try { localStorage.setItem('boh-sim-theme', dark ? 'light' : 'dark'); } catch (e) { /* storage may be blocked */ }
    redrawAll();
  }

  /* ============================================================ account */

  function renderUser() {
    var u = S.user, auth = BOH.auth;
    var name = u ? u.name : 'Guest';
    var words = name.trim().split(/\s+/);
    $('user-avatar').textContent = (words.length > 1 ? words[0][0] + words[words.length - 1][0] : name.slice(0, 2)).toUpperCase();
    $('user-name').textContent = u ? words[0] : 'Guest';
    $('user-btn').setAttribute('aria-expanded', String(S.userOpen));
    var panel = $('user-panel');
    panel.hidden = !S.userOpen;
    if (!S.userOpen) return;
    if (!u) {
      panel.innerHTML = '<div class="who"><strong>Browsing as a guest</strong><span>' +
        (auth && !auth.persistent ? 'This browser is blocking site storage, so sign-in is unavailable here.' : 'Sign in to keep your place.') + '</span></div>' +
        (auth && auth.persistent ? '<a class="btn btn-primary btn-block" href="login.html">Sign in</a>' : '');
      return;
    }
    panel.innerHTML = '<div class="who"><strong>' + esc(u.name) + '</strong><span>' + esc(u.email) + '</span></div>' +
      (u.favTeam || u.favLeague ? '<div class="fav">Opens on ' + esc(u.favTeam || leagueName(u.favLeague)) + (u.favTeam && u.favLeague ? ', ' + esc(leagueName(u.favLeague)) : '') + '</div>' : '') +
      (u.demo ? '<p class="note">You are using the shared demo account. Create your own to set a favourite club.</p>' : '') +
      '<button type="button" class="btn btn-block" data-action="sign-out">Sign out</button>';
  }

  /* Open both setups on the user's favourite club, so the first screen is
     already about them. */
  function personalise(u) {
    var league = D.LEAGUES.filter(function (l) { return l.id === u.favLeague; })[0];
    if (!league) return;
    var team = league.teams.indexOf(u.favTeam) >= 0 ? u.favTeam : league.teams[0];
    S.manual.scope = { leagues: [league.id], season: S.manual.scope.season, teams: [team] };
    var autoTeams = league.teams.slice(0, 5);
    if (autoTeams.indexOf(team) < 0) autoTeams[4] = team;
    S.auto.scope = { leagues: [league.id], season: S.auto.scope.season, teams: autoTeams };
  }

  function boot() {
    if (BOH.auth) {
      S.user = BOH.auth.current();
      if (S.user) personalise(S.user);
    }
    try {
      var saved = localStorage.getItem('boh-sim-theme');
      if (saved === 'dark' || saved === 'light') document.documentElement.setAttribute('data-theme', saved);
    } catch (e) { /* storage may be blocked */ }

    document.addEventListener('click', onClick);
    document.addEventListener('input', onInput);
    document.addEventListener('change', onChange);
    document.addEventListener('keydown', onKey);
    $('theme').addEventListener('click', toggleTheme);
    $('user-btn').addEventListener('click', function (ev) {
      ev.stopPropagation();
      S.userOpen = !S.userOpen;
      renderUser();
    });
    $('bell').addEventListener('click', function (ev) {
      ev.stopPropagation();
      S.notifOpen = !S.notifOpen;
      renderBadges();
    });
    ['manual', 'auto', 'live'].forEach(function (tab) {
      $('tab-' + tab).addEventListener('click', function () { S.tab = tab; render(); });
    });
    $('modal-root').addEventListener('click', function (ev) {
      if (ev.target === $('modal-root')) { S.modal = null; render(); }
    });

    var rt;
    window.addEventListener('resize', function () { clearTimeout(rt); rt = setTimeout(redrawAll, 120); });

    /* The demo clock also runs in real time, so a page left open keeps
       counting down to kick-off and raises alerts on its own. */
    var lastReal = Date.now();
    setInterval(function () {
      /* A session that expires while the page is open sends the user back to
         sign in rather than leaving a signed-out page usable. */
      if (S.user && BOH.auth && !BOH.auth.current()) {
        window.location.replace('login.html?next=simulator.html');
        return;
      }
      var now = Date.now();
      S.live.clock += now - lastReal;
      lastReal = now;
      if (!S.live.strategies.length) return;
      tick();
      if (S.tab === 'live' && !S.modal) renderLive();
      renderBadges();
    }, 30000);

    render();
    renderUser();
    var flash = BOH.auth && BOH.auth.takeFlash();
    if (flash) toast({ title: flash, body: S.user && S.user.favTeam ? 'Both setups start on ' + S.user.favTeam + '. Change the teams any time.' : 'Pick a mode above to get started.' });
    else if (BOH.auth && !BOH.auth.persistent) toast({ title: 'Browsing as a guest', body: 'Site storage is blocked in this browser, so sign-in is switched off.' });
  }

  BOH.simApp = { state: S, render: render, tick: tick };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})(window.BOH = window.BOH || {});
