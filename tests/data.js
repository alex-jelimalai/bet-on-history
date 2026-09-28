/* Headless checks over the synthetic data layer that the simulator runs on.
   No DOM, no dependencies: run with `node tests/data.js`.

   These guard the things that are easy to break silently: a fixture calendar
   that stops being a real double round robin, a pre-match feature that reads
   the result it precedes, or a pricing change that erases the deliberate
   distortions. Exits non-zero on failure so it works as a pre-commit gate. */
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

check('fixtures generated', all.length > 10000, all.length + ' fixtures');
check('generation under 3s', genMs < 3000, genMs + 'ms');
check('second call is cached', BOH.data.all() === all);

const expectedCount = BOH.data.LEAGUES.reduce((sum, l) => {
  const n = l.teams.length;
  return sum + n * (n - 1) * BOH.data.SEASONS.length;
}, 0);
check('fixture count matches a full double round robin per league-season',
  all.length === expectedCount, all.length + ' vs ' + expectedCount);

check('fixtures are in date order',
  all.every((f, i) => i === 0 || all[i - 1].ts <= f.ts));

const dupes = new Set();
let dupeCount = 0;
all.forEach((f) => {
  const k = [f.league, f.season, f.home, f.away].join('|');
  if (dupes.has(k)) dupeCount++;
  dupes.add(k);
});
check('no repeated ordered pairing within a league-season', dupeCount === 0, dupeCount + ' repeats');

check('no team ever plays itself', all.every((f) => f.home !== f.away));

/* Venues alternate like a real calendar: no team plays more than two in a row
   at home or away, and everyone gets the same number of home games. */
const venueRuns = new Map();
all.forEach((f) => {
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
  all.every((f) => {
    const size = BOH.data.LEAGUES.filter((l) => l.id === f.league)[0].teams.length;
    return f.pre.homePos >= 1 && f.pre.homePos <= size &&
      f.pre.awayPos >= 1 && f.pre.awayPos <= size;
  }));

check('home and away are never given the same table position',
  all.every((f) => f.pre.homePos !== f.pre.awayPos));

check('form points never exceed 5 matches worth',
  all.every((f) => f.pre.homeFormPts <= 15 && f.pre.awayFormPts <= 15 &&
    f.pre.homeFormPts >= 0 && f.pre.awayFormPts >= 0));

check('every fixture falls in an August-to-May month',
  all.every((f) => BOH.data.SEASON_MONTHS.indexOf(f.pre.month) !== -1));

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

const shortHome = all.filter((f) => f.odds.home < 1.75 && f.matchweek >= 6);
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
