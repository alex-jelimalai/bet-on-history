import { vi } from 'vitest';
import * as F from './fixtures';

type Handler = (url: URL, init: RequestInit | undefined) => unknown;
export interface Call { method: string; path: string; body: unknown; headers: Record<string, string> }

/* A fetch stand-in keyed by "METHOD /path". Every call is recorded so tests
   can assert on what the UI sent. Unknown routes fail loudly. */
export function mockApi(overrides: Record<string, Handler | unknown> = {}) {
  const calls: Call[] = [];
  const routes: Record<string, Handler | unknown> = {
    'GET /api/auth/csrf': null,
    'GET /api/auth/me': { user: { id: 1, name: 'Demo Punter', email: 'demo@example.com', favCompetition: null, favTeam: null, demo: true, plan: F.freePlan }, demoEnabled: true },
    'GET /api/billing/plans': F.plans,
    'GET /api/catalogue': F.catalogue,
    'GET /api/meta': F.meta,
    'GET /api/entrants': F.entrants,
    'POST /api/backtest/preview': { gamesInScope: 52, teams: ['arsenal'], fires: [9, 4, 3] },
    'POST /api/scope/fixtures': { teams: ['arsenal'], fixtures: [F.leg2, F.league1] },
    'GET /api/fixtures/501/preview': F.preview,
    'GET /api/fixtures/401/preview': { ...F.preview, fixture: F.league1, firstLeg: null },
    'POST /api/fixtures/501/reveal': F.reveal,
    'POST /api/summary': F.summary(),
    'POST /api/backtest': F.backtest,
    'GET /api/strategies': [],
    'GET /api/live/season': F.liveSeason,
    'GET /api/live/strategies': [],
    'GET /api/live/board': (url: URL) => F.board(Date.parse(url.searchParams.get('clock') as string)),
    ...overrides
  };
  const fn = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(typeof input === 'string' ? input : input.toString(), 'http://localhost');
    const method = (init?.method || 'GET').toUpperCase();
    const headers = (init?.headers || {}) as Record<string, string>;
    const body = init?.body ? JSON.parse(String(init.body)) : undefined;
    calls.push({ method, path: url.pathname, body, headers });
    const key = method + ' ' + url.pathname;
    if (!(key in routes)) return new Response(JSON.stringify({ message: 'No mock for ' + key }), { status: 404 });
    const r = routes[key];
    const data = typeof r === 'function' ? (r as Handler)(url, init) : r;
    if (data instanceof Response) return data;
    return data === null || data === undefined ? new Response(null, { status: 204 }) : new Response(JSON.stringify(data), { status: 200 });
  });
  vi.stubGlobal('fetch', fn);
  return { calls, fn };
}
