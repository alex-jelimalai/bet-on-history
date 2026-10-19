import { del, get, patch, post, put } from './client';
import { registerTeams } from './teams';
import type {
  BacktestPreview, BacktestResult, Catalogue, Entrants, FixturePreview, LiveBoard, LiveForm, LiveSeason,
  LiveStrategy, LiveStrategyInput, LiveStrategyPatch, MarketId, Mark, Me, Meta, Pattern, Plan, PlanOffer, Plans, RegisterInput,
  Reveal, SavedStrategy, Scope, ScopeFixtures, Share, SharedStrategy, StrategyInput, Summary, User
} from './types';

export const api = {
  catalogue: () => get<Catalogue>('/api/catalogue'),
  entrants: async (season: string) => {
    const e = await get<Entrants>('/api/entrants?season=' + encodeURIComponent(season));
    Object.values(e.competitions).forEach(registerTeams);
    return e;
  },
  meta: () => get<Meta>('/api/meta'),

  scopeFixtures: (scope: Scope) => post<ScopeFixtures>('/api/scope/fixtures', scope),
  preview: (id: number) => get<FixturePreview>('/api/fixtures/' + id + '/preview'),
  reveal: (id: number, market: MarketId | null, stake: number | null) =>
    post<Reveal>('/api/fixtures/' + id + '/reveal', { market, stake }),
  summary: (bankroll: number, bets: { stake: number; odds: number; won: boolean; pl: number }[]) =>
    post<Summary>('/api/summary', { bankroll, bets }),

  backtestPreview: (scope: Scope, patterns: Pattern[]) =>
    post<BacktestPreview>('/api/backtest/preview', { scope, patterns }),
  backtest: (scope: Scope, patterns: Pattern[], bankroll: number) =>
    post<BacktestResult>('/api/backtest', { scope, patterns, bankroll }),
  strategies: () => get<SavedStrategy[]>('/api/strategies'),
  saveStrategy: (input: StrategyInput) => post<SavedStrategy>('/api/strategies', input),
  deleteStrategy: (id: number) => del<void>('/api/strategies/' + id),
  shareStrategy: (id: number) => post<Share>('/api/strategies/' + id + '/share'),
  sharedStrategy: (token: string) => get<SharedStrategy>('/api/strategies/shared/' + encodeURIComponent(token)),

  liveSeason: () => get<LiveSeason>('/api/live/season'),
  liveStrategies: () => get<LiveStrategy[]>('/api/live/strategies'),
  createLive: (input: LiveStrategyInput) => post<LiveStrategy>('/api/live/strategies', input),
  patchLive: (id: number, p: LiveStrategyPatch) => patch<LiveStrategy>('/api/live/strategies/' + id, p),
  deleteLive: (id: number) => del<void>('/api/live/strategies/' + id),
  board: (clock: number, lead: number) =>
    get<LiveBoard>('/api/live/board?clock=' + encodeURIComponent(new Date(clock).toISOString()) + '&lead=' + lead),
  liveForm: (gameId: string, clock: number) =>
    get<LiveForm>('/api/live/games/' + encodeURIComponent(gameId) + '/form?clock=' + encodeURIComponent(new Date(clock).toISOString())),
  mark: (signalId: string, mark: Mark) => put<void>('/api/live/marks/' + encodeURIComponent(signalId), { mark }),
  unmark: (signalId: string) => del<void>('/api/live/marks/' + encodeURIComponent(signalId)),
  nextAlert: (clock: number, lead: number) =>
    post<{ clock: string | null }>('/api/live/next-alert', { clock: new Date(clock).toISOString(), lead }),

  csrf: () => get<void>('/api/auth/csrf'),
  me: () => get<Me>('/api/auth/me'),
  login: (email: string, password: string, remember: boolean) => post<User>('/api/auth/login', { email, password, remember }),
  register: (input: RegisterInput) => post<User>('/api/auth/register', input),
  reset: (email: string) => post<{ message: string }>('/api/auth/reset', { email }),
  resetConfirm: (token: string, password: string) => post<void>('/api/auth/reset/confirm', { token, password }),
  demo: () => post<User>('/api/auth/demo'),
  logout: () => post<void>('/api/auth/logout'),

  plans: () => get<Plans>('/api/billing/plans'),
  checkout: (plan: PlanOffer['id']) => post<{ url: string }>('/api/billing/checkout', { plan }),
  portal: () => post<{ url: string }>('/api/billing/portal'),
  syncBilling: () => post<Plan>('/api/billing/sync')
};
