/* Checks over the simulator engine: `node tests/simulator.js`.

   Loads js/data.js and js/sim-engine.js into a bare vm context, then checks
   settlement, the pattern language, competition scoping (history from every
   competition, bets only in the chosen ones), the no-lookahead rule in both
   the backtest and the live season, and that the page markup carries every id
   the UI script asks for. */
'use strict';

const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.join(__dirname, '..');
let failures = 0;
let checks = 0;

function check(name, condition, detail) {
  checks++;
  if (condition) console.log('  pass  ' + name);
  else { failures++; console.log('  FAIL  ' + name + (detail ? '  - ' + detail : '')); }
}
function section(t) { console.log('\n' + t); }

const window = {};
const ctx = vm.createContext({ window, console, Date, Math });
for (const f of ['js/data.js', 'js/sim-engine.js']) {
  vm.runInContext(fs.readFileSync(path.join(ROOT, f), 'utf8'), ctx, { filename: f });
}
const E = window.BOH.sim;
const D = window.BOH.data;
const HOUR = E.HOUR, DAY = E.DAY;

section('markets');
{
  const sample = E.ALL.filter((f, i) => i % 7 === 0);
  let oneWinner = true, dcLogic = true, goals = true, dcShorter = true;
  for (const f of sample) {
    const w = ['1', 'X', '2'].filter((m) => E.MARKETS[m].won(f)).length;
    if (w !== 1) oneWinner = false;
    const one = E.MARKETS['1'].won(f), x = E.MARKETS.X.won(f), two = E.MARKETS['2'].won(f);
    if (E.MARKETS['1X'].won(f) !== (one || x) || E.MARKETS['12'].won(f) !== (one || two) || E.MARKETS.X2.won(f) !== (x || two)) dcLogic = false;
    if (E.MARKETS.O.won(f) === E.MARKETS.U.won(f)) goals = false;
    const p1x = E.MARKETS['1X'].price(f);
    if (!(p1x <= E.MARKETS['1'].price(f) && p1x <= E.MARKETS.X.price(f) && p1x >= 1.01)) dcShorter = false;
  }
  check('exactly one of 1, X, 2 wins every fixture', oneWinner);
  check('double chance settles as the union of its legs', dcLogic);
  check('over and under 2.5 are complementary', goals);
  check('double chance is priced shorter than either leg', dcShorter);
  const f = E.ALL[100];
  const s = E.settle(f, '1', 10);
  check('settle pays stake times odds less stake on a win, loses the stake otherwise',
    s.won ? Math.abs(s.pl - 10 * (s.odds - 1)) < 0.01 : s.pl === -10);
}

section('team views');
{
  const f = E.ALL[5000];
  const form = E.lastN(f.home, f.ts, 5);
  check('lastN returns at most five games', form.length <= 5 && form.length > 0);
  check('lastN only reads games before the fixture', form.every((o) => o.f.ts < f.ts));
  check('lastN is most recent first', form.every((o, i) => i === 0 || o.f.ts <= form[i - 1].f.ts));
  check('outcome points and letters agree', form.every((o) => (o.res === 'W') === (o.gf > o.ga) && (o.res === 'D') === (o.gf === o.ga)));
  const scope = { leagues: ['EPL'], season: '2023/24', teams: ['Arsenal'] };
  check('a single team plays a double round robin', E.scopeFixtures(scope).length === 38);
  const outOfScope = { leagues: ['LIGA'], season: '2023/24', teams: ['Arsenal'] };
  check('teams outside the chosen leagues are ignored', E.scopeFixtures(outOfScope).length === 0);
}

section('competitions');
{
  const season = '2023/24';
  const ucl = D.participants('UCL', season);
  const club = ucl.find((t) => D.teamLeague(t) === 'EPL');
  const league = D.teamLeague(club);
  const size = D.competition(league).teams.length;
  const inUcl = E.ALL.filter((f) => f.league === 'UCL' && f.season === season && (f.home === club || f.away === club)).length;
  check('a European entrant is in scope for Europe and its league', E.inScope(club, ['UCL'], season) && E.inScope(club, [league], season));
  const inEurope = D.participants('UCL', season).concat(D.participants('UEL', season));
  const stayAtHome = D.competition(league).teams.find((t) => !inEurope.includes(t));
  check('a club outside Europe is not in scope for it', !E.inScope(stayAtHome, ['UCL', 'UEL'], season) &&
    E.scopeFixtures({ leagues: ['UCL', 'UEL'], season, teams: [stayAtHome] }).length === 0);
  check('a Europe-only scope returns only European games', E.scopeFixtures({ leagues: ['UCL'], season, teams: [club] }).every((f) => f.league === 'UCL'));
  const both = E.scopeFixtures({ leagues: [league, 'UCL'], season, teams: [club] });
  check('league plus Europe gives both, in date order', both.length === 2 * (size - 1) + inUcl && both.every((f, i) => !i || both[i - 1].ts <= f.ts),
    both.length + ' vs ' + (2 * (size - 1) + inUcl));
  check('group-stage entrants play at least six European games', inUcl >= 6, String(inUcl));

  /* The form guide is cross-competition: some league game of this club is
     preceded by a European one in its last five. */
  const leagueGames = E.BY_TEAM[club].filter((f) => f.season === season && f.league === league);
  check('lastN mixes competitions', leagueGames.some((f) => E.lastN(club, f.ts, 5).some((o) => D.isEurope(o.f.league))));

  const scope = { leagues: [league], season, teams: ucl.filter((t) => D.teamLeague(t) === league) };
  const patterns = E.PRESETS.map((pr, i) => Object.assign({ id: 'p' + i, on: true, stake: 10 }, pr.p));
  const bets = E.runPatterns(scope, patterns);
  check('league-only scope places league bets only', bets.length > 0 && bets.every((b) => b.f.league === league));
  check('a league bet can be triggered by a European result', bets.some((b) => {
    const prev = E.BY_TEAM[b.team].filter((f) => f.season === season && f.ts < b.ts);
    return prev.length && D.isEurope(prev[prev.length - 1].league);
  }));

  const finals = E.ALL.filter((f) => f.stage === 'F');
  const finalists = [...new Set(finals.flatMap((f) => [f.home, f.away]))];
  const venueOnly = patterns.map((p) => Object.assign({}, p, { venue: 'home' }));
  const finalBets = D.SEASONS.flatMap((se) => E.runPatterns({ leagues: ['UCL', 'UEL'], season: se, teams: finalists }, venueOnly));
  check('a home-only pattern never bets a neutral final', finalBets.every((b) => !b.f.neutral));
}

section('patterns');
{
  const scope = { leagues: ['EPL', 'LIGA'], season: '2022/23', teams: ['Arsenal', 'Chelsea', 'Real Madrid', 'Getafe'] };
  const patterns = E.PRESETS.map((pr, i) => Object.assign({ id: 'p' + i, on: true, stake: 10 }, pr.p));
  const bets = E.runPatterns(scope, patterns);
  check('presets fire in a realistic scope', bets.length > 20, bets.length + ' bets');

  let noLookahead = true, mapping = true;
  for (const b of bets) {
    const p = patterns[b.pattern];
    const hist = (E.BY_TEAM[b.team] || []).filter((f) => f.season === scope.season && f.ts < b.ts).map((f) => E.outcome(f, b.team));
    if (!E.patternFires(p, hist, b.home, b.f.neutral)) noLookahead = false;
    if (E.find(E.BETS, p.bet).market(b.home) !== b.market) mapping = false;
  }
  check('every bet is justified by games strictly before it', noLookahead);
  check('team-relative bets map to the right market for home and away', mapping);
  check('"team to win" is 1 at home and 2 away', E.find(E.BETS, 'win').market(true) === '1' && E.find(E.BETS, 'win').market(false) === '2');
  check('"team to lose or draw" is X2 at home and 1X away', E.find(E.BETS, 'losedraw').market(true) === 'X2' && E.find(E.BETS, 'losedraw').market(false) === '1X');

  const homeOnly = patterns.map((p) => Object.assign({}, p, { venue: 'home' }));
  check('a home-only pattern never bets away games', E.runPatterns(scope, homeOnly).every((b) => b.home));
  const off = patterns.map((p) => Object.assign({}, p, { on: false }));
  check('switched-off patterns place nothing', E.runPatterns(scope, off).length === 0);
  check('describePattern reads as a sentence',
    E.describePattern({ n: 2, trigger: 'W', venue: 'home', bet: 'win' }) === 'After 2 wins in a row, bet on the team to win, home games only');

  const r = E.summarise(bets, 1000);
  const sum = Math.round(bets.reduce((a, b) => a + b.pl, 0) * 100) / 100;
  check('profit equals the sum of bet results', Math.abs(r.profit - sum) < 0.02, r.profit + ' vs ' + sum);
  check('equity has one point per bet plus the start', r.eq.length === bets.length + 1 && r.eq[0].bal === 1000);
  check('drawdown is never negative', r.maxDD >= 0);
  const groups = E.groupBy(bets, (b) => b.pattern);
  check('per-pattern groups add back to the total', groups.reduce((a, g) => a + g.n, 0) === bets.length);
}

section('live season');
{
  const now = new Date(2026, 8, 24, 9, 0).getTime();
  const season = E.buildLiveSeason(now);
  const first = season.fixtures[0].kickoff, last = season.fixtures[season.fixtures.length - 1].kickoff;
  check('today falls inside the synthetic current season', first < now && now < last);
  check('season opens a few weeks before today', now - first > 21 * DAY && now - first < 70 * DAY);
  check('shifting keeps every weekday', season.fixtures.every((g) => new Date(g.kickoff).getDay() === new Date(g.src.ts).getUTCDay()));
  check('season label is derived from the shifted year', season.label === '2026/27', season.label);

  const strat = {
    id: 's', active: true, since: now - 1, leagues: ['EPL'],
    teams: ['Man City', 'Arsenal', 'Liverpool', 'Chelsea', 'Everton', 'Burnley'],
    patterns: E.PRESETS.map((pr, i) => Object.assign({ id: 'p' + i, on: true, stake: 10 }, pr.p))
  };
  let ok = true, statesOk = true, seen = 0;
  for (let clock = now; clock < now + 60 * DAY; clock += 13 * HOUR) {
    for (const s of E.liveSignals(strat, season, clock, 3 * HOUR)) {
      seen++;
      const earlier = season.byTeam[s.team].filter((g) => g.kickoff < s.g.kickoff);
      if (earlier.some((g) => g.finish > clock)) ok = false;
      const want = clock >= s.g.finish ? 'settled' : clock >= s.g.kickoff ? 'inplay' : clock >= s.g.kickoff - 3 * HOUR ? 'due' : 'upcoming';
      if (s.state !== want) statesOk = false;
      if (s.g.kickoff <= strat.since) ok = false;
    }
  }
  check('live strategies produce signals over two months', seen > 0, seen + ' signal sightings');
  check('a live signal never depends on a game that has not finished', ok);
  check('signal state follows the clock', statesOk);
  check('a paused strategy is silent', E.liveSignals(Object.assign({}, strat, { active: false }), season, now + 30 * DAY, 3 * HOUR).length === 0);
  const rows = E.radar(strat, season, now);
  check('radar has a row per followed team', rows.length === strat.teams.length);
  check('radar next games are all in the future of the clock', rows.every((r) => !r.next || r.next.finish > now));

  /* A league-only strategy on European clubs: alerts stay in the league,
     and the radar says when a European game has to finish first. */
  const euro = D.participants('UCL', E.LIVE_SOURCE).concat(D.participants('UEL', E.LIVE_SOURCE)).filter((t) => D.teamLeague(t) === 'EPL');
  const leagueOnly = Object.assign({}, strat, { teams: euro });
  let inLeague = true, waited = false, waitsOk = true;
  for (let clock = now; clock < now + 60 * DAY; clock += 13 * HOUR) {
    for (const s of E.liveSignals(leagueOnly, season, clock, 3 * HOUR)) if (s.g.league !== 'EPL') inLeague = false;
    for (const r of E.radar(leagueOnly, season, clock)) {
      if (!r.waits) continue;
      waited = true;
      if (r.waits.league === 'EPL' || r.waits.kickoff >= r.next.kickoff || r.fires.length) waitsOk = false;
    }
  }
  check('live alerts only come from the followed competitions', inLeague);
  check('the radar waits on a game in another competition', waited && waitsOk);
  const withEurope = Object.assign({}, leagueOnly, { leagues: ['EPL', 'UCL', 'UEL'] });
  let euroSignal = false;
  for (let clock = now; clock < now + 90 * DAY && !euroSignal; clock += DAY) {
    euroSignal = E.liveSignals(withEurope, season, clock, 3 * HOUR).some((s) => D.isEurope(s.g.league));
  }
  check('following Europe raises European alerts', euroSignal);
}

section('page wiring');
{
  const html = fs.readFileSync(path.join(ROOT, 'simulator.html'), 'utf8');
  const app = fs.readFileSync(path.join(ROOT, 'js', 'sim-app.js'), 'utf8');
  const scripts = (html.match(/<script src="([^"]+)"><\/script>/g) || []).map((s) => /src="([^"]+)"/.exec(s)[1]);
  check('scripts load data, engine, then UI', JSON.stringify(scripts) === JSON.stringify(['js/data.js', 'js/sim-engine.js', 'js/sim-app.js']), scripts.join(', '));
  const dynamic = ['tab-', 'panel-', 'teams-', 'sig-', 'm-', 'a-', 'md-'];
  const wanted = [...new Set([...app.matchAll(/\$\('([^']+)'/g)].map((m) => m[1]))];
  const missing = wanted.filter((id) => !html.includes('id="' + id + '"') && !dynamic.some((d) => id.startsWith(d)));
  check('every static id the UI asks for exists in the markup', missing.length === 0, missing.join(', '));
  check('synthetic-data badge is in the header', /class="badge"[^>]*>[\s\S]*Synthetic data/.test(html));
  const copy = html + [...app.matchAll(/'([^'\\]|\\.)*'/g)].map((m) => m[0]).join('\n');
  check('no en or em dashes in user-facing copy', !/[–—]/.test(copy));
  const root = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  check('the site root forwards to the simulator and nowhere else',
    /url=simulator\.html"/.test(root) && /location\.replace\('simulator\.html'\)/.test(root) &&
    (root.match(/href="([^"]+)"/g) || []).every((h) => h === 'href="simulator.html"'));
}

console.log('\n' + (checks - failures) + ' of ' + checks + ' checks passed');
if (failures) process.exit(1);
