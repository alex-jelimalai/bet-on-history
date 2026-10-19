import type { BacktestResult, Catalogue, Entrants, FixtureCard, FixturePreview, LiveBoard, LiveSeason, LiveStrategy, Meta, Plan, Plans, Reveal, SavedStrategy, Summary, TeamRef } from '../api/types';

/* Small, hand-made API responses for render tests. Shapes follow
   docs/api.md; the numbers are made up and only need to be consistent. */

export const T = (code: string, name: string, countryCode = 'ENG'): TeamRef => ({ code, name, countryCode });
export const ARS = T('arsenal', 'Arsenal');
export const LIV = T('liverpool', 'Liverpool');
export const BAY = T('bayern-munchen', 'Bayern Munchen', 'GER');

export const catalogue: Catalogue = {
  dataset: { code: 'synthetic', name: 'Synthetic seasons', synthetic: true },
  competitions: [
    { code: 'EPL', name: 'Premier League', kind: 'LEAGUE', countryCode: 'ENG', shortName: 'EPL', seasons: ['2022/23', '2023/24'] },
    { code: 'UCL', name: 'Champions League', kind: 'EUROPE', countryCode: 'EUR', shortName: 'UCL', seasons: ['2023/24'] }
  ],
  seasons: ['2022/23', '2023/24'],
  liveSeason: { label: '2026/27', sourceSeason: '2023/24' }
};

export const entrants: Entrants = {
  season: '2023/24',
  competitions: { EPL: [ARS, LIV, T('man-city', 'Man City'), T('newcastle', 'Newcastle'), T('tottenham', 'Tottenham')], UCL: [ARS, BAY] }
};

export const meta: Meta = {
  markets: [
    { id: '1', label: '1', name: 'Home win', key: '1' }, { id: 'X', label: 'X', name: 'Draw', key: 'x' },
    { id: '2', label: '2', name: 'Away win', key: '2' }, { id: '1X', label: '1X', name: 'Home or draw', key: null },
    { id: '12', label: '12', name: 'Home or away', key: null }, { id: 'X2', label: 'X2', name: 'Draw or away', key: null },
    { id: 'O', label: 'Over 2.5', name: 'Over 2.5 goals', key: 'o' }, { id: 'U', label: 'Under 2.5', name: 'Under 2.5 goals', key: 'u' }
  ],
  marketGroups: [
    { title: 'Match result', ids: ['1', 'X', '2'] },
    { title: 'Double chance', ids: ['1X', '12', 'X2'] },
    { title: 'Goals', ids: ['O', 'U'] }
  ],
  triggers: [
    { id: 'W', label: 'won', one: 'win', many: 'wins' },
    { id: 'L', label: 'lost', one: 'loss', many: 'losses' },
    { id: 'S', label: 'saw 0 to 2 goals', one: 'game with 0 to 2 goals', many: 'games with 0 to 2 goals' }
  ],
  bets: [
    { id: 'win', label: 'the team to win', short: 'Team wins', homeMarket: '1', awayMarket: '2' },
    { id: 'under', label: 'under 2.5 goals', short: 'Under 2.5', homeMarket: 'U', awayMarket: 'U' }
  ],
  venues: [{ id: 'any', label: 'home or away' }, { id: 'home', label: 'at home' }, { id: 'away', label: 'away' }],
  presets: [
    { name: 'Ride the streak', hint: 'Back a team after 2 straight wins', pattern: { n: 2, trigger: 'W', venue: 'any', bet: 'win' } },
    { name: 'Fade the winner', hint: 'Bet against a team after a win', pattern: { n: 1, trigger: 'W', venue: 'any', bet: 'win' } },
    { name: 'Bounce back', hint: 'Back a team after 2 straight losses', pattern: { n: 2, trigger: 'L', venue: 'any', bet: 'win' } },
    { name: 'Home fortress', hint: 'x', pattern: { n: 3, trigger: 'W', venue: 'home', bet: 'win' } },
    { name: 'Draw magnet', hint: 'x', pattern: { n: 2, trigger: 'W', venue: 'any', bet: 'win' } },
    { name: 'Tight games', hint: 'Under 2.5 after 3 low-scoring games', pattern: { n: 3, trigger: 'S', venue: 'any', bet: 'under' } }
  ]
};

export const leg2: FixtureCard = {
  id: 501, competition: 'UCL', stage: 'R16', round: 8, roundLabel: 'Round of 16, second leg', groupLabel: null, leg: 2,
  neutral: false, kickoff: '2024-03-13T20:00:00Z', home: ARS, away: BAY
};
export const league1: FixtureCard = {
  id: 401, competition: 'EPL', stage: 'LEAGUE', round: 27, roundLabel: 'Matchweek 27', groupLabel: null, leg: null,
  neutral: false, kickoff: '2024-03-09T15:00:00Z', home: LIV, away: ARS
};

export const preview: FixturePreview = {
  fixture: leg2,
  home: {
    team: ARS, played: 7, ppg: 2.14, position: null,
    form: [
      { fixtureId: 401, kickoff: '2024-03-09T15:00:00Z', competition: 'EPL', stage: 'LEAGUE', round: 27, roundLabel: 'Matchweek 27', groupLabel: null, leg: null, home: false, neutral: false, opponent: 'Liverpool', goalsFor: 2, goalsAgainst: 1, result: 'W' },
      { fixtureId: 480, kickoff: '2024-02-20T20:00:00Z', competition: 'UCL', stage: 'R16', round: 7, roundLabel: 'Round of 16, first leg', groupLabel: null, leg: 1, home: false, neutral: false, opponent: 'Bayern Munchen', goalsFor: 1, goalsAgainst: 1, result: 'D' }
    ]
  },
  away: { team: BAY, played: 7, ppg: 1.86, position: null, form: [] },
  firstLeg: { home: 'Bayern Munchen', away: 'Arsenal', homeGoals: 1, awayGoals: 1 },
  markets: [
    { id: '1', price: 2.4 }, { id: 'X', price: 3.5 }, { id: '2', price: 2.9 }, { id: '1X', price: 1.43 },
    { id: '12', price: 1.31 }, { id: 'X2', price: 1.6 }, { id: 'O', price: 1.8 }, { id: 'U', price: 2.05 }
  ]
};

export const reveal: Reveal = {
  homeGoals: 2, awayGoals: 0, winningMarkets: ['1', '1X', '12', 'U'],
  bet: { market: '1', odds: 2.4, stake: 10, won: true, pl: 14 },
  tie: { winner: 'Arsenal', loser: 'Bayern Munchen', winnerGoals: 3, loserGoals: 1, via: 'AGGREGATE', final: false }
};

export function summary(over: Partial<Summary> = {}): Summary {
  return {
    n: 40, won: 22, staked: 400, returned: 432, profit: 32, roi: 0.08, hit: 0.55, avgOdds: 1.9, maxDrawdown: 44,
    worstRun: 4, t: 0.84, ruinAt: -1, bankroll: 1000, final: 1032, equity: [1000, 1014, 1004], ...over
  };
}

export const backtest: BacktestResult = {
  teams: ['arsenal', 'liverpool'],
  summary: summary({ n: 2, won: 1, staked: 20, returned: 24, profit: 4, roi: 0.2, equity: [1000, 1014, 1004], final: 1004 }),
  bets: [
    { fixture: league1, homeGoals: 1, awayGoals: 2, team: ARS, home: false, pattern: 0, market: '2', odds: 2.4, stake: 10, won: true, pl: 14, balance: 1014 },
    { fixture: leg2, homeGoals: 1, awayGoals: 1, team: ARS, home: true, pattern: 1, market: '1', odds: 2.2, stake: 10, won: false, pl: -10, balance: 1004 }
  ],
  byPattern: [{ key: '0', label: 'Pattern 1', n: 1, won: 1, staked: 10, pl: 14, roi: 1.4 }, { key: '1', label: 'Pattern 2', n: 1, won: 0, staked: 10, pl: -10, roi: -1 }],
  byTeam: [{ key: 'arsenal', label: 'Arsenal', n: 2, won: 1, staked: 20, pl: 4, roi: 0.2 }],
  byCompetition: [
    { key: 'EPL', label: 'Premier League', n: 1, won: 1, staked: 10, pl: 14, roi: 1.4 },
    { key: 'UCL', label: 'Champions League', n: 1, won: 0, staked: 10, pl: -10, roi: -1 }
  ]
};

export const NOW = Date.parse('2026-09-28T09:00:00Z');

export const liveSeason: LiveSeason = {
  label: '2026/27', firstKickoff: '2026-08-15T11:30:00Z', lastKickoff: '2027-05-29T19:00:00Z',
  synthetic: true, demoClock: true, serverNow: '2026-09-28T09:00:00Z'
};

export const savedStrategy: SavedStrategy = {
  id: 3, name: 'Arsenal bounces', scope: { competitions: ['EPL'], season: '2023/24', teams: ['arsenal'] },
  patterns: [{ id: 'p1', on: true, n: 2, trigger: 'W', venue: 'any', bet: 'win', stake: 10, exclude: [] }],
  bankroll: 1000, profit: 42.5, roi: 0.08, bets: 12, createdAt: '2026-09-01T00:00:00Z', locked: false
};

export const liveStrategy: LiveStrategy = {
  id: 7, savedStrategyId: null, name: 'Big six streaks', competitions: ['EPL', 'UCL'], teams: ['arsenal', 'liverpool'], meeting: 'home',
  patterns: [{ id: 'p1', on: true, n: 2, trigger: 'W', venue: 'any', bet: 'win', stake: 10, exclude: [] }],
  active: true, since: '2026-09-01T00:00:00Z', locked: false
};

export const freePlan: Plan = { id: 'FREE', status: null, renewsAt: null, endsAt: null, competitions: ['EPL'] };
export const monthlyPlan: Plan = {
  id: 'MONTHLY', status: 'active', renewsAt: '2026-11-11T09:00:00Z', endsAt: null, competitions: null
};
export const plans: Plans = {
  available: true, currency: 'USD', freeCompetitions: ['EPL'],
  plans: [{ id: 'MONTHLY', price: 10, interval: 'month' }, { id: 'YEARLY', price: 70, interval: 'year' }]
};

export function board(clock: number): LiveBoard {
  const kickoff = new Date(clock + 2 * 3600000).toISOString();
  return {
    clock: new Date(clock).toISOString(), seasonWeek: 7,
    signals: [{
      id: '7|L401|arsenal|p1', strategyId: 7, patternIndex: 0, pattern: liveStrategy.patterns[0], team: ARS, home: true,
      game: { id: 'L401', competition: 'EPL', stage: 'LEAGUE', round: 7, roundLabel: 'Matchweek 7', groupLabel: null, leg: null, kickoff, finish: new Date(clock + 4 * 3600000).toISOString(), neutral: false, home: ARS, away: LIV, homeGoals: null, awayGoals: null },
      market: '1', odds: 1.95, stake: 10, notifyAt: new Date(clock - 3600000).toISOString(), state: 'due', won: null, pl: null
    }],
    radar: {
      '7': [
        { team: ARS, next: { id: 'L401', competition: 'EPL', stage: 'LEAGUE', round: 7, roundLabel: 'Matchweek 7', groupLabel: null, leg: null, kickoff, finish: kickoff, neutral: false, home: ARS, away: LIV, homeGoals: null, awayGoals: null }, waits: null, fires: [0], closest: null, otherSide: false },
        {
          team: LIV,
          next: { id: 'L402', competition: 'EPL', stage: 'LEAGUE', round: 8, roundLabel: 'Matchweek 8', groupLabel: null, leg: null, kickoff, finish: kickoff, neutral: false, home: LIV, away: ARS, homeGoals: null, awayGoals: null },
          waits: { id: 'L399', competition: 'UCL', stage: 'GROUP', round: 2, roundLabel: 'Group A, matchday 2', groupLabel: 'A', leg: null, kickoff, finish: kickoff, neutral: false, home: LIV, away: BAY, homeGoals: null, awayGoals: null },
          fires: [], closest: null, otherSide: false
        }
      ]
    },
    marks: {}
  };
}
