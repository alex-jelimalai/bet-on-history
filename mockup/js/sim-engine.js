/* Simulator engine: the headless half of simulator.html.

   Reads the synthetic fixtures from BOH.data and adds three
   things the simulator needs: team-relative views of results, a small pattern
   language ("after 2 wins in a row, back the team"), and a synthetic "current
   season" for the live alerts. Nothing here touches the DOM, so tests can load
   it in plain Node next to js/data.js.

   A scope names the competitions to bet on. A team's history is never cut
   down to those: form, streaks and triggers read every game it played, in any
   competition, and only the placing of bets is limited to the scope. */
(function (BOH) {
  'use strict';

  var D = BOH.data;
  var ALL = D.all();
  var HOUR = 3600000, DAY = 24 * HOUR;

  var TEAM_LEAGUE = {};
  D.LEAGUES.forEach(function (l) {
    l.teams.forEach(function (t) { TEAM_LEAGUE[t] = l.id; });
  });

  /* team -> every fixture it played in any competition, oldest first. ALL is
     already sorted by date, so pushing in order keeps each list sorted. */
  var BY_TEAM = indexByTeam(ALL);

  /* 'comp|season' -> its fixtures in date order, so a scope reads only the
     competitions it names rather than filtering the whole dataset. */
  var BY_COMP = {};
  ALL.forEach(function (f) {
    (BY_COMP[f.league + '|' + f.season] = BY_COMP[f.league + '|' + f.season] || []).push(f);
  });

  /* 'comp|season' -> { team: true } for everyone taking part. */
  var ENTRY = {};
  function entry(comp, season) {
    var k = comp + '|' + season;
    if (!ENTRY[k]) {
      ENTRY[k] = {};
      D.participants(comp, season).forEach(function (t) { ENTRY[k][t] = true; });
    }
    return ENTRY[k];
  }

  function indexByTeam(list) {
    var out = {};
    list.forEach(function (f) {
      (out[f.home] = out[f.home] || []).push(f);
      (out[f.away] = out[f.away] || []).push(f);
    });
    return out;
  }

  function round2(x) { return Math.round(x * 100) / 100; }

  /* ---------------------------------------------------------------- markets */

  /* The data only prices 1X2 and the goals line. Double chance is derived by
     combining the two legs, which keeps the book's margin in the price rather
     than inventing a fresh one. */
  function dc(a, b) { return Math.max(1.01, round2(1 / (1 / a + 1 / b))); }

  var MARKETS = {
    '1': { id: '1', label: '1', name: 'Home win', key: '1',
      price: function (f) { return f.odds.home; },
      won: function (f) { return f.homeGoals > f.awayGoals; } },
    'X': { id: 'X', label: 'X', name: 'Draw', key: 'x',
      price: function (f) { return f.odds.draw; },
      won: function (f) { return f.homeGoals === f.awayGoals; } },
    '2': { id: '2', label: '2', name: 'Away win', key: '2',
      price: function (f) { return f.odds.away; },
      won: function (f) { return f.homeGoals < f.awayGoals; } },
    '1X': { id: '1X', label: '1X', name: 'Home or draw',
      price: function (f) { return dc(f.odds.home, f.odds.draw); },
      won: function (f) { return f.homeGoals >= f.awayGoals; } },
    '12': { id: '12', label: '12', name: 'Home or away',
      price: function (f) { return dc(f.odds.home, f.odds.away); },
      won: function (f) { return f.homeGoals !== f.awayGoals; } },
    'X2': { id: 'X2', label: 'X2', name: 'Draw or away',
      price: function (f) { return dc(f.odds.draw, f.odds.away); },
      won: function (f) { return f.homeGoals <= f.awayGoals; } },
    'O': { id: 'O', label: 'Over 2.5', name: 'Over 2.5 goals', key: 'o',
      price: function (f) { return f.odds.over25; },
      won: function (f) { return f.homeGoals + f.awayGoals > 2; } },
    'U': { id: 'U', label: 'Under 2.5', name: 'Under 2.5 goals', key: 'u',
      price: function (f) { return f.odds.under25; },
      won: function (f) { return f.homeGoals + f.awayGoals < 3; } }
  };

  var MARKET_GROUPS = [
    { title: 'Match result', ids: ['1', 'X', '2'] },
    { title: 'Double chance', ids: ['1X', '12', 'X2'] },
    { title: 'Goals', ids: ['O', 'U'] }
  ];

  function settle(f, marketId, stake) {
    var m = MARKETS[marketId];
    var odds = m.price(f), won = m.won(f);
    return { market: marketId, odds: odds, stake: stake, won: won,
      pl: won ? round2(stake * (odds - 1)) : -stake };
  }

  /* ------------------------------------------------------------ team views */

  function outcome(f, team) {
    var home = f.home === team;
    var gf = home ? f.homeGoals : f.awayGoals, ga = home ? f.awayGoals : f.homeGoals;
    return { f: f, home: home, opp: home ? f.away : f.home, gf: gf, ga: ga,
      res: gf > ga ? 'W' : gf === ga ? 'D' : 'L', goals: gf + ga };
  }

  /* Most recent first, across every competition. Crosses season boundaries on
     purpose: club lists are constant across seasons, so a matchweek 1 fixture
     still has a form guide. */
  function lastN(team, beforeTs, n, index) {
    var list = (index || BY_TEAM)[team] || [], out = [];
    for (var i = list.length - 1; i >= 0 && out.length < n; i--) {
      if (list[i].ts < beforeTs) out.push(outcome(list[i], team));
    }
    return out;
  }

  function formSummary(games) {
    var s = { w: 0, d: 0, l: 0, gf: 0, ga: 0, pts: 0 };
    games.forEach(function (o) {
      if (o.res === 'W') { s.w++; s.pts += 3; } else if (o.res === 'D') { s.d++; s.pts++; } else s.l++;
      s.gf += o.gf; s.ga += o.ga;
    });
    return s;
  }

  /* Does the team play in any of these competitions that season? */
  function inScope(team, leagues, season) {
    for (var i = 0; i < leagues.length; i++) if (entry(leagues[i], season)[team]) return true;
    return false;
  }
  function scopeTeams(scope) {
    return scope.teams.filter(function (t) { return inScope(t, scope.leagues, scope.season); });
  }

  /* Every game in the chosen competitions that involves a chosen team, in date
     order. A meeting of two chosen teams appears once. */
  function scopeFixtures(scope) {
    var teams = {}, out = [];
    scope.teams.forEach(function (t) { teams[t] = true; });
    scope.leagues.forEach(function (c) {
      (BY_COMP[c + '|' + scope.season] || []).forEach(function (f) {
        if (teams[f.home] || teams[f.away]) out.push(f);
      });
    });
    return out.sort(function (a, b) { return a.id - b.id; });
  }

  /* -------------------------------------------------------------- patterns */

  /* A pattern is: after N consecutive games where the team <trigger>, if the
     next game is at <venue>, stake <stake> on <bet>. Bets are team-relative so
     one pattern reads the same whether the team is at home (1) or away (2). */
  var TRIGGERS = [
    { id: 'W', label: 'won', one: 'win', many: 'wins', test: function (o) { return o.res === 'W'; } },
    { id: 'D', label: 'drew', one: 'draw', many: 'draws', test: function (o) { return o.res === 'D'; } },
    { id: 'L', label: 'lost', one: 'loss', many: 'losses', test: function (o) { return o.res === 'L'; } },
    { id: 'U', label: 'did not lose', one: 'unbeaten game', many: 'unbeaten games', test: function (o) { return o.res !== 'L'; } },
    { id: 'N', label: 'did not win', one: 'winless game', many: 'winless games', test: function (o) { return o.res !== 'W'; } },
    { id: 'O', label: 'saw 3+ goals', one: 'game with 3+ goals', many: 'games with 3+ goals', test: function (o) { return o.goals > 2; } },
    { id: 'S', label: 'saw 0 to 2 goals', one: 'game with 0 to 2 goals', many: 'games with 0 to 2 goals', test: function (o) { return o.goals < 3; } }
  ];

  var BETS = [
    { id: 'win', label: 'the team to win', short: 'Team wins', market: function (h) { return h ? '1' : '2'; } },
    { id: 'draw', label: 'a draw', short: 'Draw', market: function () { return 'X'; } },
    { id: 'lose', label: 'the team to lose', short: 'Team loses', market: function (h) { return h ? '2' : '1'; } },
    { id: 'windraw', label: 'the team to win or draw', short: 'Team wins or draws', market: function (h) { return h ? '1X' : 'X2'; } },
    { id: 'losedraw', label: 'the team to lose or draw', short: 'Team loses or draws', market: function (h) { return h ? 'X2' : '1X'; } },
    { id: 'nodraw', label: 'either team to win', short: 'No draw', market: function () { return '12'; } },
    { id: 'over', label: 'over 2.5 goals', short: 'Over 2.5', market: function () { return 'O'; } },
    { id: 'under', label: 'under 2.5 goals', short: 'Under 2.5', market: function () { return 'U'; } }
  ];

  var VENUES = [
    { id: 'any', label: 'home or away' },
    { id: 'home', label: 'at home' },
    { id: 'away', label: 'away' }
  ];

  var PRESETS = [
    { name: 'Ride the streak', hint: 'Back a team after 2 straight wins', p: { n: 2, trigger: 'W', venue: 'any', bet: 'win' } },
    { name: 'Fade the winner', hint: 'Bet against a team after a win', p: { n: 1, trigger: 'W', venue: 'any', bet: 'lose' } },
    { name: 'Bounce back', hint: 'Back a team after 2 straight losses', p: { n: 2, trigger: 'L', venue: 'any', bet: 'win' } },
    { name: 'Home fortress', hint: 'Win or draw at home after 3 unbeaten', p: { n: 3, trigger: 'U', venue: 'home', bet: 'windraw' } },
    { name: 'Draw magnet', hint: 'Back the draw after 2 draws', p: { n: 2, trigger: 'D', venue: 'any', bet: 'draw' } },
    { name: 'Tight games', hint: 'Under 2.5 after 3 low-scoring games', p: { n: 3, trigger: 'S', venue: 'any', bet: 'under' } }
  ];

  function find(list, id) {
    for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i];
    return list[0];
  }

  /* `hist` is oldest first and holds only games already finished. A final is
     at a neutral ground, so only a pattern for either venue can pick it. */
  function patternFires(p, hist, home, neutral) {
    if (neutral && p.venue !== 'any') return false;
    if (p.venue === 'home' && !home) return false;
    if (p.venue === 'away' && home) return false;
    if (hist.length < p.n) return false;
    var t = find(TRIGGERS, p.trigger);
    for (var i = hist.length - p.n; i < hist.length; i++) if (!t.test(hist[i])) return false;
    return true;
  }

  /* How many trailing games already satisfy the trigger, for "1 more win
     needed" hints on the live radar. */
  function streak(p, hist) {
    var t = find(TRIGGERS, p.trigger), k = 0;
    for (var i = hist.length - 1; i >= 0 && t.test(hist[i]); i--) k++;
    return k;
  }

  function describePattern(p) {
    var t = find(TRIGGERS, p.trigger), b = find(BETS, p.bet);
    var after = p.n === 1 ? 'After a ' + t.one : 'After ' + p.n + ' ' + t.many + ' in a row';
    var venue = p.venue === 'home' ? ', home games only' : p.venue === 'away' ? ', away games only' : '';
    return after + ', bet on ' + b.label + venue;
  }

  /* ------------------------------------------------------------- backtest */

  /* The history a trigger reads is every game the team played this season in
     any competition; a bet is only placed when the next game is in scope.
     When two chosen teams meet, only the side scope.meeting names ('home'
     unless set to 'away') is bet on; the game still counts in both runs. */
  function followsSide(meeting, home, opponentChosen) {
    return !opponentChosen || home === (meeting !== 'away');
  }
  function runPatterns(scope, patterns) {
    var bets = [], betOn = {}, chosen = {};
    scope.leagues.forEach(function (c) { betOn[c] = true; });
    var teams = scopeTeams(scope);
    teams.forEach(function (t) { chosen[t] = true; });
    teams.forEach(function (team) {
      var hist = [];
      (BY_TEAM[team] || []).forEach(function (f) {
        if (f.season !== scope.season) return;
        var home = f.home === team;
        var opponent = home ? f.away : f.home;
        if (betOn[f.league] && followsSide(scope.meeting, home, chosen[opponent])) patterns.forEach(function (p, pi) {
          if (!p.on || !patternFires(p, hist, home, f.neutral)) return;
          var bet = settle(f, find(BETS, p.bet).market(home), p.stake);
          bet.f = f; bet.ts = f.ts; bet.team = team; bet.home = home;
          bet.pattern = pi; bet.patternId = p.id;
          bets.push(bet);
        });
        hist.push(outcome(f, team));
      });
    });
    bets.sort(function (a, b) { return (a.ts - b.ts) || a.team.localeCompare(b.team) || (a.pattern - b.pattern); });
    return bets;
  }

  /* Level stakes throughout: a falling bankroll never shrinks the stake, so
     the balance can pass below zero. The UI says so when it happens. */
  function summarise(bets, bankroll) {
    var bal = bankroll, peak = bankroll, maxDD = 0, staked = 0, returned = 0;
    var won = 0, run = 0, worstRun = 0, oddsSum = 0, ruinAt = -1, rs = [];
    var eq = [{ i: 0, bal: bankroll, bet: null }];
    bets.forEach(function (b, i) {
      staked += b.stake;
      bal = round2(bal + b.pl);
      b.bal = bal;
      if (b.won) { won++; returned += b.stake * b.odds; run = 0; } else { run++; if (run > worstRun) worstRun = run; }
      if (bal > peak) peak = bal;
      if (peak - bal > maxDD) maxDD = peak - bal;
      if (bal <= 0 && ruinAt < 0) ruinAt = i + 1;
      rs.push(b.pl / b.stake);
      oddsSum += b.odds;
      eq.push({ i: i + 1, bal: bal, bet: b });
    });
    var n = bets.length, mean = 0, sd = 0;
    rs.forEach(function (r) { mean += r; });
    mean = n ? mean / n : 0;
    rs.forEach(function (r) { sd += (r - mean) * (r - mean); });
    sd = n > 1 ? Math.sqrt(sd / (n - 1)) : 0;
    var profit = round2(bal - bankroll);
    return {
      bets: bets, eq: eq, n: n, won: won, staked: round2(staked), returned: round2(returned),
      profit: profit, roi: staked ? profit / staked : 0, hit: n ? won / n : 0,
      avgOdds: n ? oddsSum / n : 0, maxDD: round2(maxDD), worstRun: worstRun,
      t: sd > 0 ? mean / (sd / Math.sqrt(n)) : 0, ruinAt: ruinAt,
      bankroll: bankroll, final: bal
    };
  }

  function groupBy(bets, keyFn) {
    var map = {}, order = [];
    bets.forEach(function (b) {
      var k = keyFn(b);
      if (!map[k]) { map[k] = { key: k, n: 0, won: 0, staked: 0, pl: 0 }; order.push(k); }
      var g = map[k];
      g.n++; g.staked += b.stake; g.pl = round2(g.pl + b.pl); if (b.won) g.won++;
    });
    return order.map(function (k) {
      var g = map[k]; g.roi = g.staked ? g.pl / g.staked : 0; return g;
    });
  }

  /* ------------------------------------------------------- live season */

  /* There is no real upcoming fixture list, so the live view borrows the last
     synthetic season and slides it forward in whole weeks until "today" sits a
     few matchweeks in. Whole weeks keep every weekday intact. The results of
     games after the clock exist in the data but are never shown before
     full time. */
  var LIVE_SOURCE = D.SEASONS[D.SEASONS.length - 1];
  var KICKOFFS = [[12, 30], [15, 0], [17, 30], [20, 0], [15, 0], [19, 45]];
  var EURO_KICKOFFS = [[18, 45], [21, 0]];
  var MATCH_LENGTH = 2 * HOUR;

  function buildLiveSeason(now) {
    var src = ALL.filter(function (f) { return f.season === LIVE_SOURCE; });
    var start = src[0].ts;
    var today = new Date(now); today.setHours(0, 0, 0, 0);
    var target = today.getTime() - 45 * DAY;
    var shift = Math.round((target - start) / (7 * DAY)) * 7 * DAY;
    var fixtures = src.map(function (f) {
      var d = new Date(f.ts + shift);
      var times = f.stage === 'league' ? KICKOFFS : EURO_KICKOFFS;
      var ko = times[f.id % times.length];
      var kickoff = new Date(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), ko[0], ko[1]).getTime();
      return {
        id: 'L' + f.id, src: f, league: f.league, stage: f.stage, matchweek: f.matchweek,
        group: f.group, leg: f.leg, neutral: f.neutral, firstLeg: f.firstLeg, tie: f.tie,
        home: f.home, away: f.away, homeGoals: f.homeGoals, awayGoals: f.awayGoals,
        odds: f.odds, ts: kickoff, kickoff: kickoff, finish: kickoff + MATCH_LENGTH
      };
    });
    fixtures.sort(function (a, b) { return a.ts - b.ts; });
    var y = new Date(fixtures[0].ts).getFullYear();
    return {
      label: y + '/' + String(y + 1).slice(2),
      fixtures: fixtures,
      byTeam: indexByTeam(fixtures)
    };
  }

  /* Every signal a live strategy has produced up to `clock`, plus the next one
     per team once its previous game has finished. A signal for a game is only
     knowable when all of that team's earlier games are over, in every
     competition, which is the live-mode version of the no-lookahead rule. */
  function liveSignals(strat, season, clock, lead) {
    var out = [], chosen = {};
    if (!strat.active) return out;
    var teams = liveTeams(strat);
    teams.forEach(function (t) { chosen[t] = true; });
    teams.forEach(function (team) {
      var hist = [];
      var games = season.byTeam[team] || [];
      for (var i = 0; i < games.length; i++) {
        var g = games[i], home = g.home === team, opponent = home ? g.away : g.home;
        if (g.kickoff > strat.since && strat.leagues.indexOf(g.league) >= 0 && followsSide(strat.meeting, home, chosen[opponent])) {
          strat.patterns.forEach(function (p) {
            if (!p.on || !patternFires(p, hist, home, g.neutral)) return;
            var mk = find(BETS, p.bet).market(home);
            var state = clock >= g.finish ? 'settled' : clock >= g.kickoff ? 'inplay'
              : clock >= g.kickoff - lead ? 'due' : 'upcoming';
            var sig = {
              id: strat.id + '|' + g.id + '|' + team + '|' + p.id,
              stratId: strat.id, pattern: p, team: team, home: home, g: g,
              market: mk, odds: MARKETS[mk].price(g), stake: p.stake,
              notifyAt: g.kickoff - lead, state: state
            };
            if (state === 'settled') {
              var s = settle(g, mk, p.stake);
              sig.won = s.won; sig.pl = s.pl;
            }
            out.push(sig);
          });
        }
        if (clock < g.finish) break;
        hist.push(outcome(g, team));
      }
    });
    out.sort(function (a, b) { return a.g.kickoff - b.g.kickoff; });
    return out;
  }

  /* The live season is the shifted LIVE_SOURCE, so its entrants decide who a
     strategy can follow. */
  function liveTeams(strat) {
    return strat.teams.filter(function (t) { return inScope(t, strat.leagues, LIVE_SOURCE); });
  }

  /* Per team: the next game in the strategy's competitions and how close each
     pattern is to firing. When a game in another competition comes first, the
     trigger cannot be read until it finishes, so the row names it as `waits`. */
  function radar(strat, season, clock) {
    return liveTeams(strat).map(function (team) {
      var games = season.byTeam[team] || [], hist = [], next = null, waits = null;
      for (var i = 0; i < games.length; i++) {
        if (clock < games[i].finish) {
          if (strat.leagues.indexOf(games[i].league) >= 0) { next = games[i]; break; }
          if (!waits) waits = games[i];
        } else if (!waits) hist.push(outcome(games[i], team));
      }
      var row = { team: team, next: next, waits: next && waits, fires: [], closest: null, form: hist.slice(-5).reverse() };
      if (!next || row.waits) return row;
      var home = next.home === team;
      strat.patterns.forEach(function (p) {
        if (!p.on) return;
        if (patternFires(p, hist, home, next.neutral)) { row.fires.push(p); return; }
        if (next.neutral || (p.venue === 'home' && !home) || (p.venue === 'away' && home)) return;
        var need = p.n - Math.min(p.n, streak(p, hist));
        if (!row.closest || need < row.closest.need) row.closest = { p: p, need: need };
      });
      return row;
    });
  }

  BOH.sim = {
    HOUR: HOUR, DAY: DAY,
    ALL: ALL, BY_TEAM: BY_TEAM, BY_COMP: BY_COMP, TEAM_LEAGUE: TEAM_LEAGUE, LIVE_SOURCE: LIVE_SOURCE,
    MARKETS: MARKETS, MARKET_GROUPS: MARKET_GROUPS,
    TRIGGERS: TRIGGERS, BETS: BETS, VENUES: VENUES, PRESETS: PRESETS,
    find: find, settle: settle, outcome: outcome, lastN: lastN, formSummary: formSummary,
    inScope: inScope, scopeTeams: scopeTeams, scopeFixtures: scopeFixtures, liveTeams: liveTeams,
    patternFires: patternFires, streak: streak,
    describePattern: describePattern, runPatterns: runPatterns, summarise: summarise,
    groupBy: groupBy, buildLiveSeason: buildLiveSeason, liveSignals: liveSignals, radar: radar
  };
})(window.BOH = window.BOH || {});
