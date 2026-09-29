/* Exports the synthetic dataset from the mockup's generator into the CSV
   fixtures the backend's engine tests read: `node tools/export-mock-data.js`.
   They are test fixtures only and never loaded into a database.

   The mockup (mockup/js/data.js) stays the single source of the synthetic
   numbers, so the engine tests see exactly the fixtures and prices the mockup
   shows. Only raw facts are exported (competitions, seasons, clubs, entries,
   fixtures, results, prices). Form, tables and every other pre-match feature are
   recomputed by the backend, which is what lets real data replace this later.

   It also writes a reference file of features and backtest results computed by
   the mockup's engine, which the backend's tests compare against its port.

   Output is deterministic: rerunning without changing the generator produces
   byte-identical files. */
'use strict';

const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.join(__dirname, '..');
const OUT = path.join(ROOT, 'backend', 'src', 'test', 'resources', 'seed');
const REF = path.join(ROOT, 'backend', 'src', 'test', 'resources', 'mock-reference.json');
const DATASET_ID = 1;

const window = {};
const ctx = vm.createContext({ window, console, Date, Math });
for (const f of ['mockup/js/data.js', 'mockup/js/sim-engine.js']) {
  vm.runInContext(fs.readFileSync(path.join(ROOT, f), 'utf8'), ctx, { filename: f });
}
const D = window.BOH.data;
const E = window.BOH.sim;
const ALL = D.all();

function slug(name) {
  return name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
}
/* An unquoted NULL is a null; SeedBook reads it that way. */
function csvCell(v) {
  if (v === null || v === undefined || v === '') return 'NULL';
  const s = String(v);
  return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
}
function writeCsv(file, header, rows) {
  const body = [header.join(',')].concat(rows.map((r) => r.map(csvCell).join(','))).join('\n') + '\n';
  fs.writeFileSync(path.join(OUT, file), body);
  console.log('  ' + file + ': ' + rows.length + ' rows');
}

fs.mkdirSync(OUT, { recursive: true });
fs.mkdirSync(path.dirname(REF), { recursive: true });
console.log('Writing ' + path.relative(ROOT, OUT));

/* ------------------------------------------------------------ competitions */
const compId = {};
const competitions = D.COMPETITIONS.map((c, i) => {
  compId[c.id] = i + 1;
  const europe = D.isEurope(c.id);
  return [i + 1, DATASET_ID, c.id, c.name, europe ? 'EUROPE' : 'LEAGUE', europe ? '' : c.country, c.code, c.short, i + 1];
});
writeCsv('competition.csv', ['id', 'dataset_id', 'code', 'name', 'kind', 'country', 'country_code', 'short_name', 'sort_order'], competitions);

/* ----------------------------------------------------------------- seasons */
const seasonId = {};
const seasons = D.SEASONS.map((s, i) => {
  seasonId[s] = i + 1;
  const fx = ALL.filter((f) => f.season === s);
  return [i + 1, DATASET_ID, s, fx[0].date, fx[fx.length - 1].date];
});
writeCsv('season.csv', ['id', 'dataset_id', 'label', 'starts_on', 'ends_on'], seasons);

/* ------------------------------------------------------------------- teams */
const teamId = {};
const teams = [];
D.LEAGUES.forEach((l) => l.teams.forEach((t) => {
  teamId[t] = teams.length + 1;
  teams.push([teams.length + 1, DATASET_ID, slug(t), t, l.code]);
}));
if (new Set(teams.map((t) => t[2])).size !== teams.length) throw new Error('team codes are not unique');
writeCsv('team.csv', ['id', 'dataset_id', 'code', 'name', 'country_code'], teams);

/* ------------------------------------------------------ competition entries */
const entries = [];
D.SEASONS.forEach((s) => {
  D.COMPETITIONS.forEach((c) => {
    const groupOf = {};
    if (D.isEurope(c.id)) {
      D.groups(c.id, s).forEach((g, gi) => g.forEach((t) => { groupOf[t.team || t] = 'ABCDEFGH'[gi]; }));
    }
    D.participants(c.id, s).forEach((t) => {
      entries.push([entries.length + 1, DATASET_ID, compId[c.id], seasonId[s], teamId[t], groupOf[t] || '']);
    });
  });
});
writeCsv('competition_entry.csv', ['id', 'dataset_id', 'competition_id', 'season_id', 'team_id', 'group_label'], entries);

/* ---------------------------------------------------------------- fixtures */
/* The generator dates fixtures at UTC midnight; give each a plausible UTC
   kick-off so the database holds real timestamps. */
const LEAGUE_TIMES = [[11, 30], [14, 0], [16, 30], [19, 0]];
const EURO_TIMES = [[17, 45], [20, 0]];
const STAGE = { league: 'LEAGUE', group: 'GROUP', R16: 'R16', QF: 'QF', SF: 'SF', F: 'FINAL' };
const fixtureId = (f) => f.id + 1;
const legOne = {};
ALL.forEach((f) => { if (f.leg === 1) legOne[f.league + '|' + f.season + '|' + f.stage + '|' + f.home + '|' + f.away] = f; });

const fixtures = ALL.map((f) => {
  const times = f.stage === 'league' ? LEAGUE_TIMES : EURO_TIMES;
  const t = times[f.id % times.length];
  const kickoff = new Date(f.ts + (t[0] * 60 + t[1]) * 60000).toISOString().replace('.000Z', 'Z');
  let first = '';
  if (f.leg === 2) first = fixtureId(legOne[f.league + '|' + f.season + '|' + f.stage + '|' + f.away + '|' + f.home]);
  let decidedBy = '';
  if (f.tie) decidedBy = f.tie.via === 'penalties' ? 'PENALTIES' : f.stage === 'F' ? 'RESULT' : 'AGGREGATE';
  return [fixtureId(f), DATASET_ID, compId[f.league], seasonId[f.season], STAGE[f.stage], f.matchweek,
    f.group || '', f.leg || '', f.neutral ? 'true' : 'false', kickoff, teamId[f.home], teamId[f.away],
    f.homeGoals, f.awayGoals, first, f.tie ? teamId[f.tie.winner] : '', decidedBy];
});
writeCsv('fixture.csv', ['id', 'dataset_id', 'competition_id', 'season_id', 'stage', 'round', 'group_label', 'leg',
  'neutral', 'kickoff', 'home_team_id', 'away_team_id', 'home_goals', 'away_goals', 'first_leg_fixture_id',
  'tie_winner_team_id', 'decided_by'], fixtures);

const odds = ALL.map((f) => [fixtureId(f), 'synthetic', f.odds.home, f.odds.draw, f.odds.away,
  f.odds.over25, f.odds.under25, f.odds.bttsYes, f.odds.bttsNo]);
writeCsv('fixture_odds.csv', ['fixture_id', 'source', 'home', 'draw', 'away', 'over25', 'under25', 'btts_yes', 'btts_no'], odds);

/* --------------------------------------------------------------- reference */
/* A spread of fixtures across every competition and stage, with the features
   the mockup computed for them, plus a few backtests.

   The mockup dates every game at midnight and lets a game see earlier results
   from the same day in generation order; the backend only lets a game see
   games that kicked off before it, using the kick-off times given above. Table
   position therefore only matches where both see the same games: no other game
   in that table on that day comes before it in either order.
   `positionComparable` marks those. */
const tableKey = (f) => (f.stage === 'league' ? f.league : f.stage === 'group' ? f.league + '|' + f.group : null);
const kickoffOf = new Map(fixtures.map((row) => [row[0], row[9]]));
const byTableDay = new Map();
ALL.forEach((f) => {
  const k = tableKey(f) + '|' + f.date;
  if (!byTableDay.has(k)) byTableDay.set(k, []);
  byTableDay.get(k).push(f);
});
const comparable = new Set();
byTableDay.forEach((list) => list.forEach((f) => {
  const ko = kickoffOf.get(fixtureId(f));
  if (list.every((g) => g === f || (g.id > f.id && kickoffOf.get(fixtureId(g)) >= ko))) comparable.add(f.id);
}));
const sample = ALL.filter((f, i) => i % 97 === 0 || (f.stage !== 'league' && i % 13 === 0));
const features = sample.map((f) => ({
  fixtureId: fixtureId(f),
  positionComparable: comparable.has(f.id),
  homePlayed: f.pre.homePlayed, awayPlayed: f.pre.awayPlayed,
  homePpg: f.pre.homePpg, awayPpg: f.pre.awayPpg,
  homeFormPts: f.pre.homeFormPts, awayFormPts: f.pre.awayFormPts,
  homePos: f.pre.homePos, awayPos: f.pre.awayPos,
  homeRest: f.pre.homeRest, awayRest: f.pre.awayRest,
  homeFirstMeeting: f.pre.homeFirstMeeting,
  homeLastFive: E.lastN(f.home, f.ts, 5).map((o) => fixtureId(o.f)),
  awayLastFive: E.lastN(f.away, f.ts, 5).map((o) => fixtureId(o.f))
}));

const patterns = E.PRESETS.map((pr, i) => Object.assign({ id: 'p' + i, on: true, stake: 10 }, pr.p));
const scopes = [
  { leagues: ['EPL'], season: '2023/24', teams: ['Arsenal', 'Liverpool', 'Man City', 'Newcastle', 'Tottenham'] },
  { leagues: ['EPL', 'LIGA'], season: '2022/23', teams: ['Arsenal', 'Chelsea', 'Real Madrid', 'Getafe'] },
  { leagues: ['EPL', 'UCL', 'UEL'], season: '2021/22', teams: D.participants('UCL', '2021/22').slice(0, 12) },
  { leagues: ['UCL'], season: '2023/24', teams: D.participants('UCL', '2023/24') }
];
const backtests = scopes.map((sc) => {
  const bets = E.runPatterns(sc, patterns);
  const r = E.summarise(bets, 1000);
  return {
    competitions: sc.leagues, season: sc.season, teams: sc.teams.map(slug),
    /* Order-free numbers only: bets on the same day can sort differently once
       they have real kick-off times, which moves drawdown but not these. */
    n: r.n, won: r.won, profit: r.profit, staked: r.staked, t: Math.round(r.t * 10000) / 10000,
    bets: bets.map((b) => [fixtureId(b.f), slug(b.team), b.pattern, b.market, b.odds, b.pl])
  };
});
const presets = E.PRESETS.map((p) => ({ name: p.name, n: p.p.n, trigger: p.p.trigger, venue: p.p.venue, bet: p.p.bet }));

fs.writeFileSync(REF, JSON.stringify({ note: 'Generated by tools/export-mock-data.js from the mockup engine. Do not edit.', presets, features, backtests }, null, 1) + '\n');
console.log('Wrote ' + path.relative(ROOT, REF) + ': ' + features.length + ' feature rows, ' + backtests.length + ' backtests');
