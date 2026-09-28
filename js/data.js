/* Synthetic historical fixture dataset.
   Everything here is generated from a fixed seed: same numbers on every load,
   no network, no real results or real prices. Club names are real only so the
   screens are readable.

   Model: each team gets a latent strength; goals are Poisson draws from a
   strength-and-home-advantage model; prices are the model's own probabilities
   with a bookmaker margin applied through a power function that deliberately
   shades longshots. That last part is what gives the mock a findable edge on
   short prices, so the insight screens have something real to show.

   Each season also carries two European competitions drawn from the domestic
   leagues: a group stage, two-legged knockouts and a neutral final. Clubs play
   domestic games at weekends and European ones midweek, and every pre-match
   form feature counts all of a club's games that season, whichever competition
   they were in. */
(function (BOH) {
  'use strict';

  var SEASONS = ['2019/20', '2020/21', '2021/22', '2022/23', '2023/24'];

  /* Teams are listed roughly strongest first — index drives latent strength.
     `level` shifts a club's strength when it meets clubs from other leagues in
     Europe, since a mid-table side in one league is not a mid-table side in
     another. `ucl` and `uel` are how many places each league sends, by final
     position in the previous season. */
  var LEAGUES = [
    {
      id: 'EPL', name: 'Premier League', country: 'England', code: 'ENG', short: 'EPL',
      goalBase: 0.30, margin: 1.025, level: 0.10, ucl: 4, uel: 3,
      teams: ['Man City', 'Arsenal', 'Liverpool', 'Man United', 'Newcastle', 'Tottenham',
        'Chelsea', 'Aston Villa', 'Brighton', 'West Ham', 'Brentford', 'Crystal Palace',
        'Wolves', 'Fulham', 'Bournemouth', 'Everton', "Nott'm Forest", 'Burnley',
        'Sheffield United', 'Luton Town']
    },
    {
      id: 'LIGA', name: 'La Liga', country: 'Spain', code: 'ESP', short: 'LIGA',
      goalBase: 0.25, margin: 1.032, level: 0.08, ucl: 4, uel: 3,
      teams: ['Real Madrid', 'Barcelona', 'Atletico Madrid', 'Real Sociedad', 'Villarreal',
        'Real Betis', 'Athletic Club', 'Sevilla', 'Girona', 'Valencia', 'Osasuna',
        'Rayo Vallecano', 'Celta Vigo', 'Mallorca', 'Getafe', 'Alaves', 'Las Palmas',
        'Cadiz', 'Granada', 'Almeria']
    },
    {
      id: 'SERIEA', name: 'Serie A', country: 'Italy', code: 'ITA', short: 'SA',
      goalBase: 0.26, margin: 1.038, level: 0.05, ucl: 4, uel: 3,
      teams: ['Inter', 'Napoli', 'Milan', 'Juventus', 'Roma', 'Lazio', 'Atalanta',
        'Fiorentina', 'Torino', 'Bologna', 'Monza', 'Udinese', 'Sassuolo', 'Empoli',
        'Lecce', 'Genoa', 'Hellas Verona', 'Cagliari', 'Salernitana', 'Frosinone']
    },
    {
      id: 'BUNDES', name: 'Bundesliga', country: 'Germany', code: 'GER', short: 'BUN',
      goalBase: 0.38, margin: 1.030, level: 0.05, ucl: 4, uel: 3,
      teams: ['Bayern Munchen', 'Borussia Dortmund', 'RB Leipzig', 'Bayer Leverkusen',
        'Union Berlin', 'Freiburg', 'Eintracht Frankfurt', 'Wolfsburg', 'Mainz',
        "M'gladbach", 'Koln', 'Hoffenheim', 'Werder Bremen', 'Augsburg', 'Stuttgart',
        'Bochum', 'Heidenheim', 'Darmstadt']
    },
    {
      id: 'LIGUE1', name: 'Ligue 1', country: 'France', code: 'FRA', short: 'L1',
      goalBase: 0.24, margin: 1.044, level: 0.00, ucl: 3, uel: 4,
      teams: ['Paris SG', 'Marseille', 'Monaco', 'Lille', 'Lyon', 'Rennes', 'Nice',
        'Lens', 'Reims', 'Montpellier', 'Nantes', 'Strasbourg', 'Toulouse', 'Brest',
        'Lorient', 'Metz', 'Clermont', 'Le Havre']
    },
    {
      id: 'ERE', name: 'Eredivisie', country: 'Netherlands', code: 'NED', short: 'ERE',
      goalBase: 0.42, margin: 1.055, level: -0.05, ucl: 3, uel: 3,
      teams: ['Ajax', 'PSV', 'Feyenoord', 'AZ Alkmaar', 'Twente', 'Utrecht', 'Vitesse',
        'Sparta Rotterdam', 'Go Ahead Eagles', 'NEC', 'Heerenveen', 'Fortuna Sittard',
        'RKC Waalwijk', 'Heracles', 'PEC Zwolle', 'Almere City', 'Excelsior', 'Volendam']
    },
    {
      id: 'POR', name: 'Primeira Liga', country: 'Portugal', code: 'POR', short: 'PRI',
      goalBase: 0.26, margin: 1.050, level: -0.04, ucl: 3, uel: 3,
      teams: ['Benfica', 'Porto', 'Sporting CP', 'Braga', 'Vitoria Guimaraes', 'Moreirense',
        'Arouca', 'Famalicao', 'Casa Pia', 'Farense', 'Rio Ave', 'Gil Vicente', 'Estoril',
        'Boavista', 'Estrela Amadora', 'Portimonense', 'Vizela', 'Chaves']
    },
    {
      id: 'BEL', name: 'Pro League', country: 'Belgium', code: 'BEL', short: 'JPL',
      goalBase: 0.34, margin: 1.055, level: -0.08, ucl: 3, uel: 3,
      teams: ['Club Brugge', 'Union SG', 'Anderlecht', 'Genk', 'Antwerp', 'Gent',
        'Cercle Brugge', 'Standard Liege', 'Mechelen', 'Westerlo', 'OH Leuven', 'Charleroi',
        'Sint-Truiden', 'Kortrijk', 'Eupen', 'RWD Molenbeek']
    },
    {
      id: 'TUR', name: 'Super Lig', country: 'Turkey', code: 'TUR', short: 'TSL',
      goalBase: 0.36, margin: 1.060, level: -0.09, ucl: 2, uel: 4,
      teams: ['Galatasaray', 'Fenerbahce', 'Besiktas', 'Trabzonspor', 'Basaksehir',
        'Kasimpasa', 'Sivasspor', 'Alanyaspor', 'Rizespor', 'Antalyaspor', 'Kayserispor',
        'Samsunspor', 'Konyaspor', 'Hatayspor', 'Gaziantep', 'Adana Demirspor',
        'Ankaragucu', 'Karagumruk', 'Pendikspor', 'Istanbulspor']
    },
    {
      id: 'SCO', name: 'Premiership', country: 'Scotland', code: 'SCO', short: 'SPL',
      goalBase: 0.30, margin: 1.060, level: -0.12, ucl: 2, uel: 3,
      teams: ['Celtic', 'Rangers', 'Hearts', 'Aberdeen', 'Hibernian', 'Kilmarnock',
        'St Mirren', 'Dundee', 'Motherwell', 'St Johnstone', 'Ross County', 'Livingston']
    }
  ];

  /* European competitions. Places come from each league's `ucl` and `uel`
     counts, so adding a league means giving it those two numbers. `days` are
     offsets from a matchweek's Saturday: 3 is Tuesday, 5 is Thursday. */
  var EUROPE = [
    { id: 'UCL', name: 'Champions League', code: 'EUR', short: 'UCL', slots: 'ucl',
      margin: 1.035, groupDays: [3, 4], finalWeek: 41, finalDay: 0 },
    { id: 'UEL', name: 'Europa League', code: 'EUR', short: 'UEL', slots: 'uel',
      margin: 1.045, groupDays: [5, 5], finalWeek: 40, finalDay: 4 }
  ];
  var EURO_GOAL_BASE = 0.28;
  var STAGES = { group: 'Group stage', R16: 'Round of 16', QF: 'Quarter-final', SF: 'Semi-final', F: 'Final' };

  /* Season calendar in weeks from the opening Saturday. Domestic rounds use
     weeks 0 to 39 less a two-week winter break, spread evenly so a 12-club
     league still runs August to May. Europe plays in the midweeks. */
  var LEAGUE_SLOTS = [];
  (function () { for (var w = 0; w < 40; w++) if (w !== 19 && w !== 20) LEAGUE_SLOTS.push(w); })();
  var GROUP_WEEKS = [5, 7, 10, 12, 15, 17];
  var KO_WEEKS = { R16: [27, 30], QF: [33, 34], SF: [36, 37] };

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


  var DAY_MS = 86400000;

  /* The first Saturday on or after 9 August. Every date in a season is a whole
     number of days from here, so weekends and midweeks never collide. */
  function seasonAnchor(season) {
    var d = new Date(Date.UTC(parseInt(season.slice(0, 4), 10), 7, 9));
    d.setUTCDate(d.getUTCDate() + (6 - d.getUTCDay() + 7) % 7);
    return d.getTime();
  }

  /* One match: a scoreline drawn from the goal rates, then the three priced
     markets. The draw order of `rand` is fixed, which is what keeps every
     season identical from load to load. */
  function playMatch(rand, lh, la, margin, shade) {
    var hg = poisson(rand, lh), ag = poisson(rand, la);
    var probs = scoreProbabilities(lh, la);
    /* Per-match price noise, so no single rule is a clean switch and only
       aggregates carry signal. */
    var jitter = [(rand() - 0.5) * 0.045, (rand() - 0.5) * 0.045, (rand() - 0.5) * 0.045];
    var oneX2 = priceMarket({ home: probs.home, draw: probs.draw, away: probs.away }, margin, shade, jitter);
    var ou = priceMarket({ over25: probs.over25, under25: probs.under25 }, margin - 0.008, 1, jitter, GOALS_TILT);
    var btts = priceMarket({ bttsYes: probs.bttsYes, bttsNo: probs.bttsNo }, margin - 0.006, 1, jitter, BTTS_TILT);
    return {
      homeGoals: hg, awayGoals: ag,
      odds: {
        home: oneX2.home, draw: oneX2.draw, away: oneX2.away,
        over25: ou.over25, under25: ou.under25,
        bttsYes: btts.bttsYes, bttsNo: btts.bttsNo
      }
    };
  }

  function fixtureAt(comp, season, stage, matchweek, ts, home, away, m) {
    return {
      league: comp, season: season, stage: stage, matchweek: matchweek,
      date: new Date(ts).toISOString().slice(0, 10), ts: ts,
      home: home, away: away, homeGoals: m.homeGoals, awayGoals: m.awayGoals, odds: m.odds
    };
  }

  function buildSeason(league, season, seasonIdx) {
    var rand = mulberry32(hashString(league.id + season) ^ 0x9e3779b9);
    var n = league.teams.length;
    var span = 0.62;
    var strength = {};

    league.teams.forEach(function (name, idx) {
      var base = span * (0.5 - idx / (n - 1));
      var drift = (rand() - 0.5) * 0.20 + (rand() - 0.5) * 0.06 * seasonIdx;
      strength[name] = base + drift;
    });

    var rounds = roundRobin(n);
    var anchor = seasonAnchor(season);
    var fixtures = [];

    rounds.forEach(function (round, ri) {
      var week = LEAGUE_SLOTS[Math.round(ri * (LEAGUE_SLOTS.length - 1) / (rounds.length - 1))];
      /* The market sharpens as the season goes on. */
      var shade = SHADE_EARLY + (SHADE_LATE - SHADE_EARLY) * (ri / (rounds.length - 1));
      round.forEach(function (pair, mi) {
        var h = league.teams[pair[0]], a = league.teams[pair[1]];
        var lh = Math.exp(league.goalBase + HOME_ADV + 0.78 * strength[h] - 0.62 * strength[a]);
        var la = Math.exp(league.goalBase + 0.78 * strength[a] - 0.62 * strength[h]);
        var m = playMatch(rand, lh, la, league.margin, shade);
        /* Saturday or Sunday, so a club in Europe always gets two clear days
           either side of its midweek game. */
        var ts = anchor + (week * 7 + mi % 2) * DAY_MS;
        fixtures.push(fixtureAt(league.id, season, 'league', ri + 1, ts, h, a, m));
      });
    });

    return { fixtures: fixtures, strength: strength };
  }

  function rankTable(teams, fixtures) {
    var rec = {};
    teams.forEach(function (t) { rec[t] = { pts: 0, gf: 0, ga: 0 }; });
    fixtures.forEach(function (f) {
      if (!rec[f.home] || !rec[f.away]) return;
      var h = rec[f.home], a = rec[f.away];
      h.gf += f.homeGoals; h.ga += f.awayGoals; a.gf += f.awayGoals; a.ga += f.homeGoals;
      if (f.homeGoals > f.awayGoals) h.pts += 3;
      else if (f.homeGoals < f.awayGoals) a.pts += 3;
      else { h.pts++; a.pts++; }
    });
    return teams.slice().sort(function (x, y) {
      var a = rec[x], b = rec[y];
      return (b.pts - a.pts) || ((b.gf - b.ga) - (a.gf - a.ga)) || (b.gf - a.gf) || x.localeCompare(y);
    });
  }

  function shuffle(list, rand) {
    var a = list.slice();
    for (var i = a.length - 1; i > 0; i--) {
      var j = Math.floor(rand() * (i + 1)), t = a[i];
      a[i] = a[j]; a[j] = t;
    }
    return a;
  }

  /* Four seeded pots of eight into eight groups, with no two clubs from the
     same league in a group. A greedy draw can paint itself into a corner, so
     it redraws; the constraint is only dropped if every redraw fails. */
  function drawGroups(seeded, rand) {
    for (var attempt = 0; attempt < 200; attempt++) {
      var strict = attempt < 199, groups = [[], [], [], [], [], [], [], []], ok = true;
      for (var p = 0; p < 4 && ok; p++) {
        var pot = shuffle(seeded.slice(p * 8, p * 8 + 8), rand);
        for (var k = 0; k < pot.length && ok; k++) {
          var e = pot[k], placed = false;
          for (var g = 0; g < 8 && !placed; g++) {
            if (groups[g].length !== p) continue;
            if (strict && groups[g].some(function (o) { return o.league === e.league; })) continue;
            groups[g].push(e);
            placed = true;
          }
          if (!placed) ok = false;
        }
      }
      if (ok) return groups;
    }
    return null;
  }

  /* Group winners meet runners-up, never from their own group or league, and
     the runner-up hosts the first leg. */
  function drawRoundOf16(winners, runners, rand) {
    for (var attempt = 0; attempt < 200; attempt++) {
      var strict = attempt < 199, pool = shuffle(winners, rand), ties = [], ok = true;
      shuffle(runners, rand).forEach(function (r) {
        if (!ok) return;
        for (var i = 0; i < pool.length; i++) {
          var w = pool[i];
          if (strict && (w.group === r.group || w.league === r.league)) continue;
          ties.push([r.team, w.team]);
          pool.splice(i, 1);
          return;
        }
        ok = false;
      });
      if (ok) return ties;
    }
    return null;
  }

  /* Home, away pairs for each of the six group matchdays. Every pairing
     appears once each way and no club is at the same venue three times in a
     row. */
  var GROUP_MATCHDAYS = [
    [[0, 1], [2, 3]], [[3, 0], [1, 2]], [[0, 2], [3, 1]],
    [[2, 0], [1, 3]], [[1, 0], [3, 2]], [[0, 3], [2, 1]]
  ];
  var GROUP_LETTERS = 'ABCDEFGH';

  function buildEurope(comp, season, entrants) {
    var rand = mulberry32(hashString(comp.id + season) ^ 0x85ebca6b);
    var anchor = seasonAnchor(season);
    var rating = {}, leagueOf = {};
    entrants.forEach(function (e) { rating[e.team] = e.rating; leagueOf[e.team] = e.league; });
    var seeded = entrants.slice().sort(function (a, b) { return (b.rating - a.rating) || a.team.localeCompare(b.team); });
    var fixtures = [];

    function play(stage, matchweek, week, day, home, away) {
      var neutral = stage === 'F';
      var sh = rating[home], sa = rating[away];
      var lh = Math.exp(EURO_GOAL_BASE + (neutral ? 0 : HOME_ADV) + 0.78 * sh - 0.62 * sa);
      var la = Math.exp(EURO_GOAL_BASE + 0.78 * sa - 0.62 * sh);
      var shade = SHADE_EARLY + (SHADE_LATE - SHADE_EARLY) * Math.min(1, week / 39);
      var f = fixtureAt(comp.id, season, stage, matchweek, anchor + (week * 7 + day) * DAY_MS, home, away,
        playMatch(rand, lh, la, comp.margin, shade));
      f.neutral = neutral;
      fixtures.push(f);
      return f;
    }

    /* A level tie goes to penalties, weighted slightly to the stronger side.
       Extra time is not modelled: every market here settles on 90 minutes. */
    function decide(a, b, goalsA, goalsB) {
      if (goalsA !== goalsB) return { winner: goalsA > goalsB ? a : b, via: 'aggregate' };
      var p = Math.max(0.3, Math.min(0.7, 0.5 + 0.8 * (rating[a] - rating[b])));
      return { winner: rand() < p ? a : b, via: 'penalties' };
    }

    var groups = drawGroups(seeded, rand);
    GROUP_WEEKS.forEach(function (week, md) {
      groups.forEach(function (g, gi) {
        /* Half the groups play each night, swapping over every matchday. */
        var day = comp.groupDays[(gi < 4) === (md % 2 === 0) ? 0 : 1];
        GROUP_MATCHDAYS[md].forEach(function (pair) {
          play('group', md + 1, week, day, g[pair[0]].team, g[pair[1]].team).group = GROUP_LETTERS[gi];
        });
      });
    });

    var winners = [], runners = [];
    groups.forEach(function (g, gi) {
      var order = rankTable(g.map(function (e) { return e.team; }),
        fixtures.filter(function (f) { return f.group === GROUP_LETTERS[gi]; }));
      winners.push({ team: order[0], group: gi, league: leagueOf[order[0]] });
      runners.push({ team: order[1], group: gi, league: leagueOf[order[1]] });
    });

    var ties = drawRoundOf16(winners, runners, rand), matchweek = 7;
    ['R16', 'QF', 'SF'].forEach(function (stage) {
      var through = [];
      ties.forEach(function (tie, ti) {
        var a = tie[0], b = tie[1];
        var day = comp.groupDays[ti < ties.length / 2 ? 0 : 1];
        var first = play(stage, matchweek, KO_WEEKS[stage][0], day, a, b);
        first.leg = 1;
        var second = play(stage, matchweek + 1, KO_WEEKS[stage][1], day, b, a);
        second.leg = 2;
        second.firstLeg = { home: a, away: b, homeGoals: first.homeGoals, awayGoals: first.awayGoals };
        var aggA = first.homeGoals + second.awayGoals, aggB = first.awayGoals + second.homeGoals;
        var d = decide(a, b, aggA, aggB);
        second.tie = { winner: d.winner, via: d.via, agg: [aggA, aggB], teams: [a, b] };
        through.push(d.winner);
      });
      matchweek += 2;
      if (stage === 'SF') { ties = [through]; return; }
      /* From the quarter-finals the draw is open. */
      var drawn = shuffle(through, rand);
      ties = [];
      for (var i = 0; i + 1 < drawn.length; i += 2) ties.push([drawn[i], drawn[i + 1]]);
    });

    var fin = play('F', matchweek, comp.finalWeek, comp.finalDay, ties[0][0], ties[0][1]);
    var d = decide(fin.home, fin.away, fin.homeGoals, fin.awayGoals);
    fin.tie = { winner: d.winner, via: d.via === 'aggregate' ? 'result' : 'penalties',
      agg: [fin.homeGoals, fin.awayGoals], teams: [fin.home, fin.away] };

    return { fixtures: fixtures, groups: groups.map(function (g) { return g.map(function (e) { return e.team; }); }) };
  }

  /* Which table a fixture counts towards: its league, its European group, or
     none for a knockout tie. */
  function tableKey(f) {
    if (f.stage === 'league') return f.league;
    if (f.stage === 'group') return f.league + '|' + f.group;
    return null;
  }

  /* Rolling pre-match features over one season, fixtures in date order.
     Computed strictly from earlier fixtures so a strategy can never read the
     result it is betting on.

     Form (the last-results list, form points, scoring rates, rest days, first
     meeting) counts every competition, because that is the team that turns up.
     Games played, points per game and table position are for the fixture's own
     competition, and a knockout tie has no table position. */
  function addPreMatchFeatures(fixtures) {
    var form = {}, rec = {}, tables = {};
    fixtures.forEach(function (f) {
      [f.home, f.away].forEach(function (t) {
        if (!form[t]) form[t] = { last: [], lastTs: null, met: {} };
        rec[f.league] = rec[f.league] || {};
        if (!rec[f.league][t]) rec[f.league][t] = { played: 0, pts: 0, gf: 0, ga: 0 };
      });
      var key = tableKey(f);
      if (key) {
        tables[key] = tables[key] || [];
        if (tables[key].indexOf(f.home) < 0) tables[key].push(f.home);
        if (tables[key].indexOf(f.away) < 0) tables[key].push(f.away);
      }
    });

    function position(f, team) {
      var key = tableKey(f);
      if (!key) return null;
      var r = rec[f.league];
      var order = tables[key].slice().sort(function (a, b) {
        var sa = r[a], sb = r[b];
        return (sb.pts - sa.pts) || ((sb.gf - sb.ga) - (sa.gf - sa.ga)) || a.localeCompare(b);
      });
      return order.indexOf(team) + 1;
    }

    function snapshot(f, team) {
      var s = form[team], c = rec[f.league][team];
      var recent = s.last.slice(-5);
      var pts = 0, gf = 0, ga = 0;
      recent.forEach(function (m) { pts += m.pts; gf += m.gf; ga += m.ga; });
      var k = Math.max(1, recent.length);
      return {
        played: c.played,
        ppg: c.played ? c.pts / c.played : 0,
        formPts: pts, gfAvg: gf / k, gaAvg: ga / k,
        rest: s.lastTs ? Math.min(21, Math.round((f.ts - s.lastTs) / DAY_MS)) : 7,
        /* The last ten results, oldest first, so streak and last-N fields can
           be read from a team's point of view without a second pass. */
        last: s.last.slice()
      };
    }

    fixtures.forEach(function (f) {
      var hs = snapshot(f, f.home), as = snapshot(f, f.away);
      var d = new Date(f.ts);
      f.pre = {
        homePlayed: hs.played, awayPlayed: as.played,
        homePpg: round2(hs.ppg), awayPpg: round2(as.ppg),
        homeFormPts: hs.formPts, awayFormPts: as.formPts,
        homeGfAvg: round2(hs.gfAvg), awayGfAvg: round2(as.gfAvg),
        homeGaAvg: round2(hs.gaAvg), awayGaAvg: round2(as.gaAvg),
        homePos: position(f, f.home), awayPos: position(f, f.away),
        homeRest: hs.rest, awayRest: as.rest,
        month: MONTHS[d.getUTCMonth()],
        weekday: WEEKDAYS[d.getUTCDay()],
        homeLast: hs.last, awayLast: as.last,
        /* How the first meeting this season went, from the home side's view,
           or 'none' when this is that first meeting. */
        homeFirstMeeting: form[f.home].met[f.away] || 'none'
      };

      var hg = f.homeGoals, ag = f.awayGoals;
      var hp = hg > ag ? 3 : hg === ag ? 1 : 0, ap = hp === 3 ? 0 : hp === 1 ? 1 : 3;
      pushResult(form[f.home], rec[f.league][f.home], hp, hg, ag, f);
      pushResult(form[f.away], rec[f.league][f.away], ap, ag, hg, f);
      if (!form[f.home].met[f.away]) {
        form[f.home].met[f.away] = hp === 3 ? 'won' : hp === 1 ? 'drew' : 'lost';
        form[f.away].met[f.home] = hp === 3 ? 'lost' : hp === 1 ? 'drew' : 'won';
      }
    });
  }

  function pushResult(s, c, pts, gf, ga, f) {
    c.played++; c.pts += pts; c.gf += gf; c.ga += ga;
    s.last.push({ pts: pts, gf: gf, ga: ga, comp: f.league });
    if (s.last.length > 10) s.last.shift();
    s.lastTs = f.ts;
  }

  function round2(x) { return Math.round(x * 100) / 100; }

  var cache = null;
  /* comp id -> season -> clubs taking part, and for Europe the group draw. */
  var ENTRANTS = {}, GROUPS = {};

  /* Seasons are built in order because each one's European places come from
     the previous season's final tables. The first season has no previous
     table, so it falls back to each league's listed order. */
  function all() {
    if (cache) return cache;
    var out = [], prevTables = null;
    SEASONS.forEach(function (season, si) {
      var seasonFx = [], strength = {}, tables = {};
      LEAGUES.forEach(function (league) {
        var b = buildSeason(league, season, si);
        seasonFx = seasonFx.concat(b.fixtures);
        Object.keys(b.strength).forEach(function (t) { strength[t] = b.strength[t]; });
        tables[league.id] = rankTable(league.teams, b.fixtures);
      });
      EUROPE.forEach(function (comp) {
        var entrants = [];
        LEAGUES.forEach(function (l) {
          var order = prevTables ? prevTables[l.id] : l.teams;
          var from = comp.slots === 'ucl' ? 0 : l.ucl;
          order.slice(from, from + l[comp.slots]).forEach(function (t) {
            entrants.push({ team: t, league: l.id, rating: strength[t] + l.level });
          });
        });
        var eu = buildEurope(comp, season, entrants);
        (ENTRANTS[comp.id] = ENTRANTS[comp.id] || {})[season] =
          entrants.map(function (e) { return e.team; }).sort(function (a, b) { return a.localeCompare(b); });
        (GROUPS[comp.id] = GROUPS[comp.id] || {})[season] = eu.groups;
        seasonFx = seasonFx.concat(eu.fixtures);
      });
      seasonFx.sort(function (a, b) { return a.ts - b.ts; });
      addPreMatchFeatures(seasonFx);
      out = out.concat(seasonFx);
      prevTables = tables;
    });
    out.sort(function (a, b) { return a.ts - b.ts; });
    out.forEach(function (f, i) { f.id = i; });
    cache = out;
    return out;
  }

  var COMPETITIONS = LEAGUES.concat(EUROPE);

  function competition(id) {
    for (var i = 0; i < COMPETITIONS.length; i++) if (COMPETITIONS[i].id === id) return COMPETITIONS[i];
    return null;
  }
  function isEurope(id) {
    for (var i = 0; i < EUROPE.length; i++) if (EUROPE[i].id === id) return true;
    return false;
  }

  /* Clubs taking part in a competition in a season. A league keeps its listed
     order, which is roughly its table; European entrants change every season
     and come back alphabetical. */
  function participants(id, season) {
    if (isEurope(id)) {
      all();
      return ((ENTRANTS[id] || {})[season] || []).slice();
    }
    var l = competition(id);
    return l ? l.teams.slice() : [];
  }

  function roundLabel(f) {
    if (f.stage === 'league') return 'Matchweek ' + f.matchweek;
    if (f.stage === 'group') return 'Group ' + f.group + ', matchday ' + f.matchweek;
    if (f.stage === 'F') return 'Final';
    return STAGES[f.stage] + (f.leg === 1 ? ', first leg' : ', second leg');
  }

  BOH.data = {
    LEAGUES: LEAGUES,
    EUROPE: EUROPE,
    COMPETITIONS: COMPETITIONS,
    STAGES: STAGES,
    SEASONS: SEASONS,
    MONTHS: MONTHS,
    SEASON_MONTHS: SEASON_MONTHS,
    WEEKDAYS: WEEKDAYS,
    competition: competition,
    isEurope: isEurope,
    participants: participants,
    groups: function (id, season) { all(); return ((GROUPS[id] || {})[season] || []).slice(); },
    roundLabel: roundLabel,
    leagueName: function (id) {
      var c = competition(id);
      return c ? c.name : id;
    },
    compShort: function (id) {
      var c = competition(id);
      return c ? c.short : id;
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
