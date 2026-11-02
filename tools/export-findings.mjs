/* Runs the findings (frontend/src/findings/findings.json) through a running
   web app and writes their numbers to frontend/src/findings/results.json:

     node tools/export-findings.mjs [--base http://localhost:8080]

   The app must run the `local` profile (the demo account signs in) over the
   real dataset. Every number comes from POST /api/backtest, one call per
   finding and season, exactly as a member would get it; the seasons are then
   joined into one run of bets in date order and summarised here with the same
   arithmetic as the engine's Summary, which this script checks against the
   API's own summary of each season before it writes anything. The pages never
   compute a result: they show this file. */

import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const DEFS = join(root, 'frontend/src/findings/findings.json');
const OUT = join(root, 'frontend/src/findings/results.json');
const EQUITY_POINTS = 241;

const args = process.argv.slice(2);
const base = (args.includes('--base') ? args[args.indexOf('--base') + 1] : 'http://localhost:8080').replace(/\/$/, '');

/* A minimal cookie jar: the session and the CSRF token are both cookies. */
const jar = new Map();
async function call(method, path, body) {
  const headers = { Accept: 'application/json', Cookie: [...jar].map(([k, v]) => k + '=' + v).join('; ') };
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (method !== 'GET' && jar.has('XSRF-TOKEN')) headers['X-XSRF-TOKEN'] = jar.get('XSRF-TOKEN');
  const res = await fetch(base + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  for (const line of res.headers.getSetCookie()) {
    const [pair] = line.split(';');
    const i = pair.indexOf('=');
    jar.set(pair.slice(0, i).trim(), pair.slice(i + 1).trim());
  }
  if (!res.ok) throw new Error(method + ' ' + path + ' failed: ' + res.status + ' ' + (await res.text()).slice(0, 300));
  return res.status === 204 ? null : res.json();
}

/* Money.round2 and Summary.of, as the engine has them. */
const round2 = (x) => Math.floor(x * 100 + 0.5) / 100;

function summarise(bets, bankroll) {
  let bal = bankroll, peak = bankroll, maxDD = 0, staked = 0, returned = 0, oddsSum = 0;
  let won = 0, run = 0, worstRun = 0, ruinAt = -1;
  const rs = [];
  const equity = [bankroll];
  bets.forEach((b, i) => {
    staked += b.stake;
    bal = round2(bal + b.pl);
    if (b.won) { won++; returned += b.stake * b.odds; run = 0; } else if (++run > worstRun) worstRun = run;
    if (bal > peak) peak = bal;
    if (peak - bal > maxDD) maxDD = peak - bal;
    if (bal <= 0 && ruinAt < 0) ruinAt = i + 1;
    rs.push(b.pl / b.stake);
    oddsSum += b.odds;
    equity.push(bal);
  });
  const n = bets.length;
  let mean = 0, sd = 0;
  for (const r of rs) mean += r;
  mean = n > 0 ? mean / n : 0;
  for (const r of rs) sd += (r - mean) * (r - mean);
  sd = n > 1 ? Math.sqrt(sd / (n - 1)) : 0;
  const profit = round2(bal - bankroll);
  return {
    n, won, staked: round2(staked), returned: round2(returned), profit,
    roi: staked > 0 ? profit / staked : 0, hit: n > 0 ? won / n : 0, avgOdds: n > 0 ? oddsSum / n : 0,
    maxDrawdown: round2(maxDD), worstRun, t: sd > 0 ? mean / (sd / Math.sqrt(n)) : 0, ruinAt, bankroll, final: bal, equity
  };
}

function near(a, b, what) {
  if (Math.abs(a - b) > 1e-6) throw new Error('summary mismatch on ' + what + ': ' + a + ' vs ' + b);
}

/* Keep the curve's shape at a fraction of the points: evenly spaced indices, first and last always. */
function thin(equity) {
  if (equity.length <= EQUITY_POINTS) return equity;
  const out = [];
  for (let k = 0; k < EQUITY_POINTS; k++) out.push(equity[Math.round(k * (equity.length - 1) / (EQUITY_POINTS - 1))]);
  return out;
}

function group(bets, key) {
  const m = new Map();
  for (const b of bets) {
    const g = m.get(key(b)) || { n: 0, staked: 0, profit: 0 };
    g.n++; g.staked += b.stake; g.profit = round2(g.profit + b.pl);
    m.set(key(b), g);
  }
  return [...m].map(([k, g]) => ({ key: k, n: g.n, profit: g.profit, roi: g.staked > 0 ? g.profit / g.staked : 0 }));
}

const defs = JSON.parse(readFileSync(DEFS, 'utf8'));

await call('GET', '/api/auth/csrf');
await call('POST', '/api/auth/demo', {});
const catalogue = await call('GET', '/api/catalogue');
if (!catalogue.dataset || catalogue.dataset.synthetic) throw new Error('the app is not serving the real dataset');
for (const c of defs.competitions) if (!catalogue.competitions.some((x) => x.code === c)) throw new Error('unknown competition ' + c);
const seasons = defs.seasons.filter((s) => catalogue.seasons.includes(s));
if (seasons.length !== defs.seasons.length) console.warn('seasons not loaded here: ' + defs.seasons.filter((s) => !seasons.includes(s)).join(', '));

/* Every club in the chosen leagues that season. */
const entrants = new Map();
for (const s of seasons) {
  const e = await call('GET', '/api/entrants?season=' + encodeURIComponent(s));
  entrants.set(s, [...new Set(defs.competitions.flatMap((c) => (e.competitions[c] || []).map((t) => t.code)))]);
}

const results = {};
for (const f of defs.findings) {
  const pattern = { id: 'p1', on: true, n: f.pattern.n, trigger: f.pattern.trigger, venue: f.pattern.venue, bet: f.pattern.bet, stake: defs.stake, exclude: [] };
  const all = [];
  for (const s of seasons) {
    const teams = entrants.get(s);
    if (teams.length === 0) continue;
    const scope = { competitions: defs.competitions, season: s, teams, meeting: f.meeting };
    const r = await call('POST', '/api/backtest', { scope, patterns: [pattern], bankroll: defs.bankroll });
    const bets = r.bets.map((b) => ({ season: s, competition: b.fixture.competition, kickoff: b.fixture.kickoff, stake: b.stake, odds: b.odds, won: b.won, pl: b.pl }));
    const mine = summarise(bets, defs.bankroll);
    for (const k of ['n', 'won', 'staked', 'profit', 'maxDrawdown', 'worstRun', 't', 'ruinAt', 'final']) near(mine[k], r.summary[k], f.slug + ' ' + s + ' ' + k);
    all.push(...bets);
  }
  all.sort((a, b) => a.kickoff < b.kickoff ? -1 : a.kickoff > b.kickoff ? 1 : 0);
  const s = summarise(all, defs.bankroll);
  const { equity, ...headline } = s;
  results[f.slug] = {
    ...headline,
    equity: thin(equity),
    bySeason: group(all, (b) => b.season).sort((a, b) => a.key.localeCompare(b.key)),
    byCompetition: group(all, (b) => b.competition).sort((a, b) => b.profit - a.profit)
  };
  console.log(f.slug + ': ' + s.n + ' bets, profit ' + s.profit + ', t ' + s.t.toFixed(2) + (s.ruinAt > 0 ? ', ruin at ' + s.ruinAt : ''));
}

writeFileSync(OUT, JSON.stringify({
  generatedOn: new Date().toISOString().slice(0, 10),
  seasons,
  competitions: defs.competitions.map((c) => ({ code: c, name: catalogue.competitions.find((x) => x.code === c).name })),
  results
}, null, 1) + '\n');
console.log('wrote ' + OUT);
