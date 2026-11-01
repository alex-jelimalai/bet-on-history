/* Types for the HTTP API. They follow docs/api.md field for field; change
   that document first and this file second. */

export type CompetitionKind = 'LEAGUE' | 'EUROPE';
export type Stage = 'LEAGUE' | 'GROUP' | 'R16' | 'QF' | 'SF' | 'FINAL';
export type MarketId = '1' | 'X' | '2' | '1X' | '12' | 'X2' | 'O' | 'U';
export type Result = 'W' | 'D' | 'L';
export type VenueId = 'any' | 'home' | 'away';

export interface ApiErrorBody {
  message: string;
  fieldErrors?: Record<string, string>;
  retryAfterSeconds?: number;
  planRequired?: true;
}

export interface Competition {
  code: string;
  name: string;
  kind: CompetitionKind;
  countryCode: string;
  shortName: string;
  /** Seasons this competition has games in, oldest first. */
  seasons: string[];
}
export interface TeamRef { code: string; name: string; countryCode: string }

/** The side followed when two chosen clubs meet. Absent means home. */
export type Meeting = 'home' | 'away';
export interface Scope { competitions: string[]; season: string; teams: string[]; meeting?: Meeting }

export interface FixtureCard {
  id: number;
  competition: string;
  stage: Stage;
  round: number;
  roundLabel: string;
  groupLabel: string | null;
  leg: 1 | 2 | null;
  neutral: boolean;
  kickoff: string;
  home: TeamRef;
  away: TeamRef;
}

export interface Pattern {
  id: string;
  on: boolean;
  n: number;
  trigger: string;
  venue: VenueId;
  bet: string;
  stake: number;
  exclude: string[];
}

export interface Summary {
  n: number;
  won: number;
  staked: number;
  returned: number;
  profit: number;
  roi: number;
  hit: number;
  avgOdds: number;
  maxDrawdown: number;
  worstRun: number;
  t: number;
  ruinAt: number;
  bankroll: number;
  final: number;
  equity: number[];
}

export interface Group { key: string; label: string; n: number; won: number; staked: number; pl: number; roi: number }

/* Both nullable fields are null until football data is loaded; the
   simulator then shows its no-data notice instead of its panels. */
export interface Catalogue {
  dataset: { code: string; name: string; synthetic: boolean } | null;
  competitions: Competition[];
  seasons: string[];
  liveSeason: { label: string; sourceSeason: string } | null;
}

export interface Entrants { season: string; competitions: Record<string, TeamRef[]> }

export interface MarketMeta { id: MarketId; label: string; name: string; key: string | null }
export interface TriggerMeta { id: string; label: string; one: string; many: string }
export interface BetMeta { id: string; label: string; short: string; homeMarket: MarketId; awayMarket: MarketId }
export interface VenueMeta { id: VenueId; label: string }
export interface PresetMeta {
  name: string;
  hint: string;
  pattern: { n: number; trigger: string; venue: VenueId; bet: string };
}
export interface Meta {
  markets: MarketMeta[];
  marketGroups: { title: string; ids: MarketId[] }[];
  triggers: TriggerMeta[];
  bets: BetMeta[];
  venues: VenueMeta[];
  presets: PresetMeta[];
}

export interface ScopeFixtures { teams: string[]; fixtures: FixtureCard[] }

export interface FormGame {
  fixtureId: number;
  kickoff: string;
  competition: string;
  stage: Stage;
  round: number;
  roundLabel: string;
  groupLabel: string | null;
  leg: 1 | 2 | null;
  home: boolean;
  neutral: boolean;
  opponent: string;
  goalsFor: number;
  goalsAgainst: number;
  result: Result;
}
export interface SidePreview {
  team: TeamRef;
  played: number;
  ppg: number;
  position: number | null;
  form: FormGame[];
}
export interface FirstLeg { home: string; away: string; homeGoals: number; awayGoals: number }
export interface FixturePreview {
  fixture: FixtureCard;
  home: SidePreview;
  away: SidePreview;
  firstLeg: FirstLeg | null;
  markets: { id: MarketId; price: number }[];
}

export interface Tie {
  winner: string;
  loser: string;
  winnerGoals: number;
  loserGoals: number;
  via: 'AGGREGATE' | 'PENALTIES' | 'RESULT';
  final: boolean;
}
export interface SettledBet { market: MarketId; odds: number; stake: number; won: boolean; pl: number }
export interface Reveal {
  homeGoals: number;
  awayGoals: number;
  winningMarkets: MarketId[];
  bet: SettledBet | null;
  tie: Tie | null;
}

export interface BacktestPreview { gamesInScope: number; teams: string[]; fires: number[] }

export interface Bet {
  fixture: FixtureCard;
  homeGoals: number;
  awayGoals: number;
  team: TeamRef;
  home: boolean;
  pattern: number;
  market: MarketId;
  odds: number;
  stake: number;
  won: boolean;
  pl: number;
  balance: number;
}
export interface BacktestResult {
  teams: string[];
  summary: Summary;
  bets: Bet[];
  byPattern: Group[];
  byTeam: Group[];
  byCompetition: Group[];
}

export interface StrategyInput { name: string; scope: Scope; patterns: Pattern[]; bankroll: number }
export interface Share { token: string }
export type SharedStrategy = StrategyInput;
export interface SavedStrategy extends StrategyInput {
  id: number;
  profit: number;
  roi: number;
  bets: number;
  createdAt: string;
  locked: boolean;
}

export interface LiveSeason {
  label: string;
  firstKickoff: string;
  lastKickoff: string;
  synthetic: boolean;
  demoClock: boolean;
  serverNow: string;
}

export interface LiveStrategy {
  id: number;
  savedStrategyId: number | null;
  name: string;
  competitions: string[];
  teams: string[];
  meeting: Meeting;
  patterns: Pattern[];
  active: boolean;
  since: string;
  locked: boolean;
}
export interface LiveStrategyInput {
  savedStrategyId?: number | null;
  name: string;
  competitions: string[];
  teams: string[];
  meeting?: Meeting;
  patterns: Pattern[];
  clock?: string;
}
export interface LiveStrategyPatch { name?: string; competitions?: string[]; teams?: string[]; meeting?: Meeting; active?: boolean }

export type SignalState = 'upcoming' | 'due' | 'inplay' | 'settled';
export interface LiveGame {
  id: string;
  competition: string;
  stage: Stage;
  round: number;
  roundLabel: string;
  groupLabel: string | null;
  leg: 1 | 2 | null;
  kickoff: string;
  finish: string;
  neutral: boolean;
  home: TeamRef;
  away: TeamRef;
  homeGoals: number | null;
  awayGoals: number | null;
}
export interface Signal {
  id: string;
  strategyId: number;
  patternIndex: number;
  pattern: Pattern;
  team: TeamRef;
  home: boolean;
  game: LiveGame;
  market: MarketId;
  odds: number;
  stake: number;
  notifyAt: string;
  state: SignalState;
  won: boolean | null;
  pl: number | null;
}
export interface RadarRow {
  team: TeamRef;
  next: LiveGame | null;
  waits: LiveGame | null;
  fires: number[];
  closest: { pattern: number; need: number } | null;
  /** The next game is against another followed club, followed from that club's side. */
  otherSide: boolean;
}
export interface LiveForm { home: FormGame[]; away: FormGame[] }
export type Mark = 'PLACED' | 'DISMISSED';
export interface LiveBoard {
  clock: string;
  seasonWeek: number;
  signals: Signal[];
  radar: Record<string, RadarRow[]>;
  marks: Record<string, Mark>;
}

export interface User {
  id: number;
  name: string;
  email: string;
  favCompetition: string | null;
  favTeam: string | null;
  demo: boolean;
  plan: Plan;
}
export interface Me { user: User | null; demoEnabled: boolean }

export type PlanId = 'FREE' | 'MONTHLY' | 'YEARLY';
export interface Plan {
  id: PlanId;
  status: string | null;
  renewsAt: string | null;
  endsAt: string | null;
  competitions: string[] | null;
}
export interface PlanOffer { id: 'MONTHLY' | 'YEARLY'; price: number; interval: 'month' | 'year' }
export interface Plans {
  available: boolean;
  currency: string;
  freeCompetitions: string[] | null;   // null: the free plan covers every competition
  plans: PlanOffer[];
}

export interface RegisterInput {
  name: string;
  email: string;
  password: string;
  adult: boolean;
  terms: boolean;
  favCompetition?: string;
  favTeam?: string;
  /* The channel tag the visitor's link carried (?ref=hn), for the admin pages' sign-up counts. */
  ref?: string;
}
