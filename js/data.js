/* Synthetic historical fixture dataset.
   Everything here is generated from a fixed seed: same numbers on every load,
   no network, no real results or real prices. Club names are real only so the
   screens are readable.

   Model: each team gets a latent strength; goals are Poisson draws from a
   strength-and-home-advantage model; prices are the model's own probabilities
   with a bookmaker margin applied through a power function that deliberately
   shades longshots. That last part is what gives the mock a findable edge on
   short prices, so the insight screens have something real to show. */
(function (BOH) {
  'use strict';

  var SEASONS = ['2019/20', '2020/21', '2021/22', '2022/23', '2023/24'];

  /* Teams are listed roughly strongest first — index drives latent strength. */
  var LEAGUES = [
    {
      id: 'EPL', name: 'Premier League', country: 'England', goalBase: 0.30, margin: 1.025,
      teams: ['Man City', 'Arsenal', 'Liverpool', 'Man United', 'Newcastle', 'Tottenham',
        'Chelsea', 'Aston Villa', 'Brighton', 'West Ham', 'Brentford', 'Crystal Palace',
        'Wolves', 'Fulham', 'Bournemouth', 'Everton', "Nott'm Forest", 'Burnley',
        'Sheffield United', 'Luton Town']
    },
    {
      id: 'LIGA', name: 'La Liga', country: 'Spain', goalBase: 0.25, margin: 1.032,
      teams: ['Real Madrid', 'Barcelona', 'Atletico Madrid', 'Real Sociedad', 'Villarreal',
        'Real Betis', 'Athletic Club', 'Sevilla', 'Girona', 'Valencia', 'Osasuna',
        'Rayo Vallecano', 'Celta Vigo', 'Mallorca', 'Getafe', 'Alaves', 'Las Palmas',
        'Cadiz', 'Granada', 'Almeria']
    },
    {
      id: 'SERIEA', name: 'Serie A', country: 'Italy', goalBase: 0.26, margin: 1.038,
      teams: ['Inter', 'Napoli', 'Milan', 'Juventus', 'Roma', 'Lazio', 'Atalanta',
        'Fiorentina', 'Torino', 'Bologna', 'Monza', 'Udinese', 'Sassuolo', 'Empoli',
        'Lecce', 'Genoa', 'Hellas Verona', 'Cagliari', 'Salernitana', 'Frosinone']
    },
    {
      id: 'BUNDES', name: 'Bundesliga', country: 'Germany', goalBase: 0.38, margin: 1.030,
      teams: ['Bayern Munchen', 'Borussia Dortmund', 'RB Leipzig', 'Bayer Leverkusen',
        'Union Berlin', 'Freiburg', 'Eintracht Frankfurt', 'Wolfsburg', 'Mainz',
        "M'gladbach", 'Koln', 'Hoffenheim', 'Werder Bremen', 'Augsburg', 'Stuttgart',
        'Bochum', 'Heidenheim', 'Darmstadt']
    },
    {
      id: 'LIGUE1', name: 'Ligue 1', country: 'France', goalBase: 0.24, margin: 1.044,
      teams: ['Paris SG', 'Marseille', 'Monaco', 'Lille', 'Lyon', 'Rennes', 'Nice',
        'Lens', 'Reims', 'Montpellier', 'Nantes', 'Strasbourg', 'Toulouse', 'Brest',
        'Lorient', 'Metz', 'Clermont', 'Le Havre']
    },
    {
      id: 'ERE', name: 'Eredivisie', country: 'Netherlands', goalBase: 0.42, margin: 1.055,
      teams: ['Ajax', 'PSV', 'Feyenoord', 'AZ Alkmaar', 'Twente', 'Utrecht', 'Vitesse',
        'Sparta Rotterdam', 'Go Ahead Eagles', 'NEC', 'Heerenveen', 'Fortuna Sittard',
        'RKC Waalwijk', 'Heracles', 'PEC Zwolle', 'Almere City', 'Excelsior', 'Volendam']
    }
  ];

  var HOME_ADV = 0.21;
  /* Below 1 this inflates the book's implied probability on longshots, which
     leaves short prices as the relatively better value. The market gets a
     little sharper as a season progresses, so the exploitable gap is widest
     early — that is what makes the stage-of-season breakdown interesting. */
  var SHADE_EARLY = 0.875;
  var SHADE_LATE = 0.925;

  function mulberry32(seed) {
    var a = seed >>> 0;
    return function () {
      a = (a + 0x6D2B79F5) >>> 0;
      var t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function hashString(s) {
    var h = 2166136261;
    for (var i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return h >>> 0;
  }

  function poisson(rand, lambda) {
    /* Knuth; lambda here is always small (< 5). */
    var l = Math.exp(-lambda), k = 0, p = 1;
    do { k++; p *= rand(); } while (p > l && k < 40);
    return k - 1;
  }

  function poissonPmf(lambda, k) {
    var logp = -lambda + k * Math.log(lambda);
    for (var i = 2; i <= k; i++) logp -= Math.log(i);
    return Math.exp(logp);
  }

  /* Independent-Poisson score grid -> the market probabilities we need. */
  function scoreProbabilities(lh, la) {
    var MAX = 9, ph = [], pa = [], i, j;
    for (i = 0; i <= MAX; i++) { ph.push(poissonPmf(lh, i)); pa.push(poissonPmf(la, i)); }
    var out = { home: 0, draw: 0, away: 0, over25: 0, under25: 0, bttsYes: 0, bttsNo: 0 };
    for (i = 0; i <= MAX; i++) {
      for (j = 0; j <= MAX; j++) {
        var p = ph[i] * pa[j];
        if (i > j) out.home += p; else if (i === j) out.draw += p; else out.away += p;
        if (i + j > 2.5) out.over25 += p; else out.under25 += p;
        if (i > 0 && j > 0) out.bttsYes += p; else out.bttsNo += p;
      }
    }
    return out;
  }

  /* Fair probabilities -> quoted odds.

     Two distortions are baked in, because a market with none of them leaves
     patterns nothing real to find. The power transform creates the favourite/longshot
     skew, so shorter prices come out relatively better value — that is the whole
     story in a three-way market, where probabilities sit far apart. It does
     almost nothing to a two-way market split near 50/50, so those get `tilt`
     instead: a straight thumb on one side, standing in for the well-known public
     lean towards goals. Overs and both-to-score are shaded the wrong way, which
     leaves their opposites as the value side. */
  function priceMarket(probs, margin, shade, jitter, tilt) {
    var keys = Object.keys(probs), i, sum = 0, q = {};
    for (i = 0; i < keys.length; i++) {
      q[keys[i]] = Math.pow(probs[keys[i]], shade) * ((tilt && tilt[keys[i]]) || 1);
      sum += q[keys[i]];
    }
    var odds = {};
    for (i = 0; i < keys.length; i++) {
      var implied = (q[keys[i]] / sum) * margin * (1 + jitter[i % jitter.length]);
      odds[keys[i]] = Math.max(1.01, Math.round((1 / implied) * 100) / 100);
    }
    return odds;
  }

  var GOALS_TILT = { over25: 1.040, under25: 0.960 };
  var BTTS_TILT = { bttsYes: 1.038, bttsNo: 0.962 };

  /* Circle-method double round robin. Returns rounds of [homeIdx, awayIdx].

     Venue follows Berger's rule: the fixed team alternates by round, every
     other pair by its slot. Each rotation moves a team one slot along, so its
     venue flips every round. (Keying venue on round + slot instead keeps the
     parity constant and hands a team 19 straight away games.) The mirrored
     second half starts one round in, which keeps the seam between halves from
     adding a third game in a row at the same venue. */
  function roundRobin(n) {
    var ids = [], i, r;
    for (i = 0; i < n; i++) ids.push(i);
    var rounds = [];
    for (r = 0; r < n - 1; r++) {
      var round = [];
      for (i = 0; i < n / 2; i++) {
        var a = ids[i], b = ids[n - 1 - i];
        var aHome = i === 0 ? r % 2 === 0 : i % 2 === 0;
        if (aHome) round.push([a, b]); else round.push([b, a]);
      }
      rounds.push(round);
      ids.splice(1, 0, ids.pop());
    }
    var second = rounds.map(function (round) {
      return round.map(function (m) { return [m[1], m[0]]; });
    });
    return rounds.concat(second.slice(1), second.slice(0, 1));
  }

  var MONTHS = ['January', 'February', 'March', 'April', 'May', 'June',
    'July', 'August', 'September', 'October', 'November', 'December'];
  var WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  /* Seasons run August to May, so these are the only months a fixture can fall
     in — and this is the order they should be offered and charted in. */
  var SEASON_MONTHS = ['August', 'September', 'October', 'November', 'December',
    'January', 'February', 'March', 'April', 'May'];

  function buildSeason(league, season, seasonIdx) {
    var rand = mulberry32(hashString(league.id + season) ^ 0x9e3779b9);
    var n = league.teams.length;
    var span = 0.62;

    var strength = league.teams.map(function (name, idx) {
      var base = span * (0.5 - idx / (n - 1));
      var drift = (rand() - 0.5) * 0.20 + (rand() - 0.5) * 0.06 * seasonIdx;
      return base + drift;
    });

    var rounds = roundRobin(n);
    /* Season opens mid-August, one round a week, winter slows down a little. */
    var year = parseInt(season.slice(0, 4), 10);
    var start = new Date(Date.UTC(year, 7, 9));
    var fixtures = [];

    rounds.forEach(function (round, ri) {
      var dayOffset = ri * 7 + (ri > 18 ? 14 : 0);
      round.forEach(function (pair, mi) {
        var d = new Date(start.getTime());
        d.setUTCDate(d.getUTCDate() + dayOffset + (mi % 3 === 0 ? 0 : mi % 3 === 1 ? 1 : -1));
        var h = pair[0], a = pair[1];
        var lh = Math.exp(league.goalBase + HOME_ADV + 0.78 * strength[h] - 0.62 * strength[a]);
        var la = Math.exp(league.goalBase + 0.78 * strength[a] - 0.62 * strength[h]);
        var hg = poisson(rand, lh), ag = poisson(rand, la);
        var probs = scoreProbabilities(lh, la);
        /* Per-match price noise, so no single rule is a clean switch and only
           aggregates carry signal. */
        var jitter = [(rand() - 0.5) * 0.045, (rand() - 0.5) * 0.045, (rand() - 0.5) * 0.045];
        var shade = SHADE_EARLY + (SHADE_LATE - SHADE_EARLY) * (ri / (rounds.length - 1));
        var oneX2 = priceMarket({ home: probs.home, draw: probs.draw, away: probs.away },
          league.margin, shade, jitter);
        var ou = priceMarket({ over25: probs.over25, under25: probs.under25 },
          league.margin - 0.008, 1, jitter, GOALS_TILT);
        var btts = priceMarket({ bttsYes: probs.bttsYes, bttsNo: probs.bttsNo },
          league.margin - 0.006, 1, jitter, BTTS_TILT);

        fixtures.push({
          league: league.id,
          season: season,
          matchweek: ri + 1,
          date: d.toISOString().slice(0, 10),
          ts: d.getTime(),
          home: league.teams[h],
          away: league.teams[a],
          homeGoals: hg,
          awayGoals: ag,
          odds: {
            home: oneX2.home, draw: oneX2.draw, away: oneX2.away,
            over25: ou.over25, under25: ou.under25,
            bttsYes: btts.bttsYes, bttsNo: btts.bttsNo
          }
        });
      });
    });

    fixtures.sort(function (x, y) { return x.ts - y.ts; });
    addPreMatchFeatures(fixtures, league.teams);
    return fixtures;
  }

  /* Rolling pre-match features. Computed strictly from earlier fixtures in the
     same season so a strategy can never read the result it is betting on. */
  function addPreMatchFeatures(fixtures, teams) {
    var state = {};
    teams.forEach(function (t) {
      state[t] = { played: 0, pts: 0, gf: 0, ga: 0, last: [], lastTs: null, met: {} };
    });

    function snapshot(team) {
      var s = state[team];
      var recent = s.last.slice(-5);
      var pts = 0, gf = 0, ga = 0;
      recent.forEach(function (m) { pts += m.pts; gf += m.gf; ga += m.ga; });
      var k = Math.max(1, recent.length);
      return {
        played: s.played,
        ppg: s.played ? s.pts / s.played : 0,
        formPts: pts,
        gfAvg: gf / k,
        gaAvg: ga / k,
        pts_: s.pts,
        gd_: s.gf - s.ga,
        lastTs: s.lastTs,
        /* The last ten results, oldest first, so streak and last-N fields can
           be read from a team's point of view without a second pass. */
        last: s.last.slice()
      };
    }

    function table() {
      return teams.slice().sort(function (a, b) {
        var sa = state[a], sb = state[b];
        return (sb.pts - sa.pts) || ((sb.gf - sb.ga) - (sa.gf - sa.ga)) || a.localeCompare(b);
      });
    }

    fixtures.forEach(function (f) {
      var order = table();
      var hs = snapshot(f.home), as = snapshot(f.away);
      var d = new Date(f.ts);
      f.pre = {
        homePlayed: hs.played, awayPlayed: as.played,
        homePpg: round2(hs.ppg), awayPpg: round2(as.ppg),
        homeFormPts: hs.formPts, awayFormPts: as.formPts,
        homeGfAvg: round2(hs.gfAvg), awayGfAvg: round2(as.gfAvg),
        homeGaAvg: round2(hs.gaAvg), awayGaAvg: round2(as.gaAvg),
        homePos: order.indexOf(f.home) + 1, awayPos: order.indexOf(f.away) + 1,
        homeRest: hs.lastTs ? Math.min(21, Math.round((f.ts - hs.lastTs) / 86400000)) : 7,
        awayRest: as.lastTs ? Math.min(21, Math.round((f.ts - as.lastTs) / 86400000)) : 7,
        month: MONTHS[d.getUTCMonth()],
        weekday: WEEKDAYS[d.getUTCDay()],
        homeLast: hs.last, awayLast: as.last,
        /* How the first meeting this season went, from the home side's view,
           or 'none' when this is that first meeting. */
        homeFirstMeeting: state[f.home].met[f.away] || 'none'
      };

      var hg = f.homeGoals, ag = f.awayGoals;
      var hp = hg > ag ? 3 : hg === ag ? 1 : 0;
      pushResult(state[f.home], hp, hg, ag, f.ts);
      pushResult(state[f.away], hp === 3 ? 0 : hp === 1 ? 1 : 3, ag, hg, f.ts);
      if (!state[f.home].met[f.away]) {
        state[f.home].met[f.away] = hp === 3 ? 'won' : hp === 1 ? 'drew' : 'lost';
        state[f.away].met[f.home] = hp === 3 ? 'lost' : hp === 1 ? 'drew' : 'won';
      }
    });
  }

  function pushResult(s, pts, gf, ga, ts) {
    s.played++; s.pts += pts; s.gf += gf; s.ga += ga;
    s.last.push({ pts: pts, gf: gf, ga: ga });
    if (s.last.length > 10) s.last.shift();
    s.lastTs = ts;
  }

  function round2(x) { return Math.round(x * 100) / 100; }

  var cache = null;

  function all() {
    if (cache) return cache;
    var out = [];
    LEAGUES.forEach(function (league) {
      SEASONS.forEach(function (season, si) {
        out = out.concat(buildSeason(league, season, si));
      });
    });
    out.sort(function (a, b) { return a.ts - b.ts; });
    out.forEach(function (f, i) { f.id = i; });
    cache = out;
    return out;
  }

  BOH.data = {
    LEAGUES: LEAGUES,
    SEASONS: SEASONS,
    MONTHS: MONTHS,
    SEASON_MONTHS: SEASON_MONTHS,
    WEEKDAYS: WEEKDAYS,
    leagueName: function (id) {
      for (var i = 0; i < LEAGUES.length; i++) if (LEAGUES[i].id === id) return LEAGUES[i].name;
      return id;
    },
    teamLeague: function (team) {
      for (var i = 0; i < LEAGUES.length; i++) {
        if (LEAGUES[i].teams.indexOf(team) !== -1) return LEAGUES[i].id;
      }
      return null;
    },
    teams: function (leagueIds) {
      var out = [];
      LEAGUES.forEach(function (l) {
        if (!leagueIds || leagueIds.indexOf(l.id) !== -1) out = out.concat(l.teams);
      });
      return out.sort(function (a, b) { return a.localeCompare(b); });
    },
    all: all
  };
})(window.BOH = window.BOH || {});
