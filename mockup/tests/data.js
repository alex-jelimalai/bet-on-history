/* Headless checks over the synthetic data layer that the simulator runs on.
   No DOM, no dependencies: run with `node tests/data.js`.

   These guard the things that are easy to break silently: a fixture calendar
   that stops being a real double round robin, a European draw that breaks its
   own rules, a pre-match feature that reads the result it precedes or forgets
   a competition, or a pricing change that erases the deliberate distortions.
   Exits non-zero on failure so it works as a pre-commit gate. */
'use strict';

const fs = require('fs');
const path = require('path');
const vm = require('vm');

const sandbox = { window: {}, console };
sandbox.globalThis = sandbox;
vm.createContext(sandbox);
const DATA = path.join(__dirname, '..', 'js', 'data.js');
vm.runInContext(fs.readFileSync(DATA, 'utf8'), sandbox, { filename: 'data.js' });
const BOH = sandbox.window.BOH;

let failures = 0;
let checks = 0;

function check(name, condition, detail) {
  checks++;
  if (condition) {
    console.log('  pass  ' + name);
  } else {
    failures++;
    console.log('  FAIL  ' + name + (detail ? '  — ' + detail : ''));
  }
}

function section(title) {
  console.log('\n' + title);
}

/* ------------------------------------------------------------------ dataset */
section('Dataset');

const t0 = Date.now();
const all = BOH.data.all();
const genMs = Date.now() - t0;

const D = BOH.data;
const domestic = all.filter((f) => f.stage === 'league');
const europe = all.filter((f) => f.stage !== 'league');

check('fixtures generated', all.length > 10000, all.length + ' fixtures');
check('generation under 3s', genMs < 3000, genMs + 'ms');
check('second call is cached', D.all() === all);

const expectedCount = D.LEAGUES.reduce((sum, l) => {
  const n = l.teams.length;
  return sum + n * (n - 1) * D.SEASONS.length;
}, 0);
check('league fixture count matches a full double round robin per league-season',
  domestic.length === expectedCount, domestic.length + ' vs ' + expectedCount);
/* 32 clubs: 96 group games, then 8 + 4 + 2 two-legged ties and a final. */
const expectedEurope = D.EUROPE.length * D.SEASONS.length * (96 + 16 + 8 + 4 + 1);
check('each European competition has a group stage, knockouts and a final',
  europe.length === expectedEurope, europe.length + ' vs ' + expectedEurope);
check('club names are unique across leagues',
  new Set(D.LEAGUES.flatMap((l) => l.teams)).size === D.LEAGUES.reduce((s, l) => s + l.teams.length, 0));
check('every league has an even number of clubs, so rounds pair up',
  D.LEAGUES.every((l) => l.teams.length % 2 === 0));
check('European places add up to 32 in each competition',
  D.EUROPE.every((c) => D.LEAGUES.reduce((s, l) => s + l[c.slots], 0) === 32));

check('fixtures are in date order',
  all.every((f, i) => i === 0 || all[i - 1].ts <= f.ts));

const dupes = new Set();
let dupeCount = 0;
domestic.forEach((f) => {
  const k = [f.league, f.season, f.home, f.away].join('|');
  if (dupes.has(k)) dupeCount++;
  dupes.add(k);
});
check('no repeated ordered pairing within a league-season', dupeCount === 0, dupeCount + ' repeats');

check('no team ever plays itself', all.every((f) => f.home !== f.away));

/* Venues alternate like a real calendar: no team plays more than two in a row
   at home or away, and everyone gets the same number of home games. */
const venueRuns = new Map();
domestic.forEach((f) => {
  [[f.home, 'H'], [f.away, 'A']].forEach(([team, v]) => {
    const k = f.league + '|' + f.season + '|' + team;
    if (!venueRuns.has(k)) venueRuns.set(k, []);
    venueRuns.get(k).push(v);
  });
});
let longestRun = 0;
let unevenHomes = 0;
venueRuns.forEach((seq) => {
  let run = 1;
  for (let i = 1; i < seq.length; i++) {
    run = seq[i] === seq[i - 1] ? run + 1 : 1;
    if (run > longestRun) longestRun = run;
  }
  if (seq.filter((v) => v === 'H').length * 2 !== seq.length) unevenHomes++;
});
check('no team plays more than two in a row at the same venue', longestRun <= 2,
  'longest run ' + longestRun);
check('every team gets half its games at home', unevenHomes === 0, unevenHomes + ' uneven');

/* Every league spans the season, however few rounds it has. */
const lastMonth = new Map();
domestic.forEach((f) => lastMonth.set(f.league + '|' + f.season, f.pre.month));
check('every league season finishes in April or May',
  [...lastMonth.values()].every((m) => m === 'April' || m === 'May'),
  [...lastMonth.entries()].filter(([, m]) => m !== 'April' && m !== 'May').map(([k]) => k).join(', '));

check('league games are played at weekends',
  domestic.every((f) => [0, 6].includes(new Date(f.ts).getUTCDay())));
check('European games are midweek, bar a Saturday final',
  europe.every((f) => [2, 3, 4].includes(new Date(f.ts).getUTCDay()) ||
    (f.stage === 'F' && new Date(f.ts).getUTCDay() === 6)));

/* The reason for the weekend and midweek split: a club in two competitions
   is never asked to play twice in two days. */
const byTeam = new Map();
all.forEach((f) => [f.home, f.away].forEach((t) => {
  if (!byTeam.has(t)) byTeam.set(t, []);
  byTeam.get(t).push(f);
}));
let shortest = Infinity;
byTeam.forEach((list) => {
  for (let i = 1; i < list.length; i++) shortest = Math.min(shortest, (list[i].ts - list[i - 1].ts) / 86400000);
});
check('no club plays twice within two days across competitions', shortest >= 2, 'shortest gap ' + shortest + ' days');

check('every fixture carries a whole-number scoreline',
  all.every((f) => Number.isInteger(f.homeGoals) && Number.isInteger(f.awayGoals) &&
    f.homeGoals >= 0 && f.awayGoals >= 0));

check('every quoted price is above evens-against',
  all.every((f) => Object.keys(f.odds).every((k) => f.odds[k] > 1)));

/* The book has to be a book: implied probabilities sum above 1. */
const overrounds = all.map((f) => 1 / f.odds.home + 1 / f.odds.draw + 1 / f.odds.away);
check('every 1X2 book has positive overround', overrounds.every((o) => o > 1.0),
  'min ' + Math.min.apply(null, overrounds).toFixed(4));
check('1X2 overround stays plausible', Math.max.apply(null, overrounds) < 1.20,
  'max ' + Math.max.apply(null, overrounds).toFixed(4));

const goalsPerGame = all.reduce((s, f) => s + f.homeGoals + f.awayGoals, 0) / all.length;
check('goals per game is realistic', goalsPerGame > 2.4 && goalsPerGame < 3.8,
  goalsPerGame.toFixed(2));

const homeWinRate = all.filter((f) => f.homeGoals > f.awayGoals).length / all.length;
check('home advantage shows up in results', homeWinRate > 0.40 && homeWinRate < 0.52,
  (homeWinRate * 100).toFixed(1) + '%');

/* -------------------------------------------------------- no future leakage */
section('Pre-match features');

const mw1 = all.filter((f) => f.matchweek === 1);
check('matchweek 1 has no games played on record', mw1.length > 0 &&
  mw1.every((f) => f.pre.homePlayed === 0 && f.pre.awayPlayed === 0));

check('table positions stay inside the league',
  domestic.every((f) => {
    const size = D.competition(f.league).teams.length;
    return f.pre.homePos >= 1 && f.pre.homePos <= size &&
      f.pre.awayPos >= 1 && f.pre.awayPos <= size;
  }));
check('group games carry a group position, knockout ties none',
  europe.every((f) => f.stage === 'group'
    ? f.pre.homePos >= 1 && f.pre.homePos <= 4 && f.pre.awayPos >= 1 && f.pre.awayPos <= 4
    : f.pre.homePos === null && f.pre.awayPos === null));

check('home and away are never given the same table position',
  all.every((f) => f.pre.homePos === null || f.pre.homePos !== f.pre.awayPos));

check('form points never exceed 5 matches worth',
  all.every((f) => f.pre.homeFormPts <= 15 && f.pre.awayFormPts <= 15 &&
    f.pre.homeFormPts >= 0 && f.pre.awayFormPts >= 0));

check('every fixture falls in an August-to-May month',
  all.every((f) => D.SEASON_MONTHS.indexOf(f.pre.month) !== -1));

/* Form reads every competition. Rebuild each side's last ten from the raw
   fixtures (same season, strictly earlier, any competition) and compare. */
const pts = (gf, ga) => (gf > ga ? 3 : gf === ga ? 1 : 0);
function lastTen(team, f) {
  return byTeam.get(team).filter((g) => g.season === f.season && g.ts < f.ts).slice(-10).map((g) => {
    const home = g.home === team;
    const gf = home ? g.homeGoals : g.awayGoals, ga = home ? g.awayGoals : g.homeGoals;
    return { pts: pts(gf, ga), gf, ga, comp: g.league };
  });
}
const sample = all.filter((f, i) => i % 11 === 0);
check('the last-ten list is every earlier game this season, in any competition',
  sample.every((f) => JSON.stringify(f.pre.homeLast) === JSON.stringify(lastTen(f.home, f)) &&
    JSON.stringify(f.pre.awayLast) === JSON.stringify(lastTen(f.away, f))));
check('form points match the last five of that list',
  sample.every((f) => f.pre.homeFormPts === lastTen(f.home, f).slice(-5).reduce((s, m) => s + m.pts, 0)));
check('league form really does include European games',
  domestic.some((f) => f.pre.homeLast.some((m) => D.isEurope(m.comp))));
check('rest days count a midweek European game',
  domestic.some((f) => f.pre.homeRest <= 4 && f.pre.homeLast.length &&
    D.isEurope(f.pre.homeLast[f.pre.homeLast.length - 1].comp)));
check('games played and points per game stay within the competition',
  sample.every((f) => f.pre.homePlayed === byTeam.get(f.home)
    .filter((g) => g.season === f.season && g.league === f.league && g.ts < f.ts).length));

/* ------------------------------------------------------------------ Europe */
section('European competitions');

let entrantsOk = true, disjoint = true, groupsOk = true, bracketOk = true, finalsOk = true;
D.SEASONS.forEach((season, si) => {
  const seen = new Set();
  D.EUROPE.forEach((c) => {
    const clubs = D.participants(c.id, season);
    if (clubs.length !== 32 || new Set(clubs).size !== 32) entrantsOk = false;
    clubs.forEach((t) => { if (seen.has(t)) disjoint = false; seen.add(t); });

    D.groups(c.id, season).forEach((g) => {
      if (g.length !== 4 || new Set(g.map((t) => D.teamLeague(t))).size !== 4) groupsOk = false;
    });
    const fx = europe.filter((f) => f.league === c.id && f.season === season);
    clubs.forEach((t) => {
      const mine = fx.filter((f) => f.stage === 'group' && (f.home === t || f.away === t));
      if (mine.length !== 6 || mine.filter((f) => f.home === t).length !== 3) groupsOk = false;
    });

    /* Each round is played by exactly the clubs that won the round before. */
    const winners = (stage) => fx.filter((f) => f.stage === stage && f.leg === 2).map((f) => f.tie.winner).sort();
    const entrants = (stage) => [...new Set(fx.filter((f) => f.stage === stage).flatMap((f) => [f.home, f.away]))].sort();
    if (JSON.stringify(winners('R16')) !== JSON.stringify(entrants('QF'))) bracketOk = false;
    if (JSON.stringify(winners('QF')) !== JSON.stringify(entrants('SF'))) bracketOk = false;
    if (JSON.stringify(winners('SF')) !== JSON.stringify(entrants('F'))) bracketOk = false;
    fx.filter((f) => f.leg === 2).forEach((f) => {
      const [a, b] = f.tie.teams, [ga, gb] = f.tie.agg;
      if (f.tie.via === 'aggregate' && f.tie.winner !== (ga > gb ? a : b)) bracketOk = false;
      if (f.tie.via === 'penalties' && ga !== gb) bracketOk = false;
      if (f.firstLeg.home !== f.away || f.firstLeg.away !== f.home) bracketOk = false;
    });

    const fin = fx.filter((f) => f.stage === 'F');
    if (fin.length !== 1 || !fin[0].neutral || fin[0].pre.month !== 'May') finalsOk = false;
    if (fx.some((f) => f.stage !== 'F' && f.neutral)) finalsOk = false;

    /* From the second season on, places follow last season's table. */
    if (si > 0) {
      const prev = D.SEASONS[si - 1];
      D.LEAGUES.forEach((l) => {
        const from = c.slots === 'ucl' ? 0 : l.ucl;
        const table = [...l.teams].sort((x, y) => {
          const rec = (t) => domestic.filter((f) => f.league === l.id && f.season === prev && (f.home === t || f.away === t))
            .reduce((r, f) => {
              const home = f.home === t, gf = home ? f.homeGoals : f.awayGoals, ga = home ? f.awayGoals : f.homeGoals;
              return { p: r.p + pts(gf, ga), gd: r.gd + gf - ga, gf: r.gf + gf };
            }, { p: 0, gd: 0, gf: 0 });
          const a = rec(x), b = rec(y);
          return (b.p - a.p) || (b.gd - a.gd) || (b.gf - a.gf) || x.localeCompare(y);
        });
        table.slice(from, from + l[c.slots]).forEach((t) => { if (!clubs.includes(t)) entrantsOk = false; });
      });
    }
  });
});
check('each competition has 32 different clubs, placed by last season\'s table', entrantsOk);
check('no club is in both competitions in the same season', disjoint);
check('groups of four, one club per league, three home games each', groupsOk);
check('knockout winners advance, and ties settle on aggregate or penalties', bracketOk);
check('one neutral-venue final per competition, in May', finalsOk);
check('round labels read naturally',
  D.roundLabel(europe.find((f) => f.stage === 'group')).startsWith('Group ') &&
  D.roundLabel(europe.find((f) => f.stage === 'QF' && f.leg === 2)) === 'Quarter-final, second leg' &&
  D.roundLabel(domestic[0]) === 'Matchweek 1');

/* ------------------------------------------------------ pricing distortions */
section('The deliberate market distortions are findable');

/* Flat-stake return on investment of backing one outcome on every fixture given. */
function roi(fixtures, price, won) {
  if (!fixtures.length) return NaN;
  const net = fixtures.reduce((s, f) => s + (won(f) ? price(f) - 1 : -1), 0);
  return net / fixtures.length;
}
const pct = (x) => (x * 100).toFixed(2) + '%';

const homePrice = (f) => f.odds.home;
const homeWon = (f) => f.homeGoals > f.awayGoals;

const shortBand = roi(all.filter((f) => f.odds.home < 1.5), homePrice, homeWon);
const longBand = roi(all.filter((f) => f.odds.home >= 3 && f.odds.home < 5), homePrice, homeWon);
check('short prices beat long prices', shortBand > longBand,
  pct(shortBand) + ' vs ' + pct(longBand));

/* Matchweek means season stage only in a league; a European matchday does not. */
const shortHome = domestic.filter((f) => f.odds.home < 1.75 && f.matchweek >= 6);
const early = roi(shortHome.filter((f) => f.matchweek <= 12), homePrice, homeWon);
const late = roi(shortHome.filter((f) => f.matchweek >= 27), homePrice, homeWon);
check('the early-season edge beats the late-season one', early > late,
  'early ' + pct(early) + ', late ' + pct(late));

const totalGoals = (f) => f.homeGoals + f.awayGoals;
const unders = roi(all, (f) => f.odds.under25, (f) => totalGoals(f) < 2.5);
const overs = roi(all, (f) => f.odds.over25, (f) => totalGoals(f) > 2.5);
check('unders are the value side of the goals market', unders > 0 && overs < 0,
  'under ' + pct(unders) + ', over ' + pct(overs));

const bttsYes = roi(all, (f) => f.odds.bttsYes, (f) => f.homeGoals > 0 && f.awayGoals > 0);
const bttsNo = roi(all, (f) => f.odds.bttsNo, (f) => f.homeGoals === 0 || f.awayGoals === 0);
check('both-to-score carries the same thumb', bttsNo > 0 && bttsYes < 0,
  'no ' + pct(bttsNo) + ', yes ' + pct(bttsYes));

/* Backing everything blind must still lose: the margin has to bite somewhere. */
const blindHome = roi(all, homePrice, homeWon);
const blindDraw = roi(all, (f) => f.odds.draw, (f) => f.homeGoals === f.awayGoals);
check('blind betting loses on the three-way market', blindHome < 0 && blindDraw < 0,
  'home ' + pct(blindHome) + ', draw ' + pct(blindDraw));

/* --------------------------------------------------------------------- done */
console.log('\n' + (failures ? failures + ' of ' + checks + ' checks FAILED'
  : 'all ' + checks + ' checks passed') + '\n');
process.exit(failures ? 1 : 0);
