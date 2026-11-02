import type { Meta, Pattern, VenueId } from '../api/types';
import defs from './findings.json';
import data from './results.json';

/* The findings pages: common betting ideas run through the simulator over
   every league and season the site holds. The questions and their prose are
   in findings.json; the numbers in results.json are written by
   tools/export-findings.mjs from the running app and are never computed
   here, so a page can only show what the engine produced. */

export interface FindingDef {
  slug: string;
  title: string;
  summary: string;
  belief: string;
  pattern: { n: number; trigger: string; venue: VenueId; bet: string };
  meeting: 'home' | 'away';
  preset?: string;
}

export interface GroupRow { key: string; n: number; profit: number; roi: number }

export interface FindingResult {
  n: number; won: number; staked: number; returned: number; profit: number; roi: number; hit: number; avgOdds: number;
  maxDrawdown: number; worstRun: number; t: number; ruinAt: number; bankroll: number; final: number;
  equity: number[];
  bySeason: GroupRow[];
  byCompetition: GroupRow[];
}

export interface Finding extends FindingDef { result: FindingResult }

export const STAKE: number = defs.stake;
export const BANKROLL: number = defs.bankroll;
export const SEASONS: string[] = data.seasons;
export const COMPETITIONS: { code: string; name: string }[] = data.competitions;
export const GENERATED_ON: string = data.generatedOn;

const results = data.results as Record<string, FindingResult>;

/* Only questions with numbers are pages: a new entry in findings.json
   appears once the exporter has run. */
export const FINDINGS: Finding[] = (defs.findings as FindingDef[])
  .filter((f) => results[f.slug])
  .map((f) => ({ ...f, result: results[f.slug] }));

export const findingBySlug = (slug: string): Finding | undefined => FINDINGS.find((f) => f.slug === slug);

export const findingPath = (slug: string): string => '/findings/' + slug;

export function asPattern(f: FindingDef): Pattern {
  return { id: 'p1', on: true, n: f.pattern.n, trigger: f.pattern.trigger, venue: f.pattern.venue, bet: f.pattern.bet, stake: STAKE, exclude: [] };
}

/* Below about 2 in size, a t-statistic cannot be told apart from chance at
   that sample size; the simulator's "Skill or luck?" tile uses the same line. */
export const T_LINE = 2;
export type Verdict = 'chance' | 'loses' | 'gains';
export function verdict(r: FindingResult): Verdict {
  if (Math.abs(r.t) < T_LINE) return 'chance';
  return r.profit < 0 ? 'loses' : 'gains';
}

export const seasonsInProfit = (r: FindingResult): number => r.bySeason.filter((s) => s.profit > 0).length;

/* The pattern words the pages need, with the engine's English as the
   fallback that describePattern expects; the translations come from the
   catalogues. The pages are public and prerendered, so they cannot wait for
   /api/meta. */
export const FINDINGS_META: Meta = {
  markets: [],
  marketGroups: [],
  triggers: [
    { id: 'W', label: 'won', one: 'win', many: 'wins' },
    { id: 'D', label: 'drew', one: 'draw', many: 'draws' },
    { id: 'L', label: 'lost', one: 'loss', many: 'losses' },
    { id: 'U', label: 'did not lose', one: 'unbeaten game', many: 'unbeaten games' },
    { id: 'N', label: 'did not win', one: 'winless game', many: 'winless games' },
    { id: 'O', label: 'saw 3+ goals', one: 'game with 3+ goals', many: 'games with 3+ goals' },
    { id: 'S', label: 'saw 0 to 2 goals', one: 'game with 0 to 2 goals', many: 'games with 0 to 2 goals' }
  ],
  bets: [
    { id: 'win', label: 'the team to win', short: 'Team wins', homeMarket: '1', awayMarket: '2' },
    { id: 'draw', label: 'a draw', short: 'Draw', homeMarket: 'X', awayMarket: 'X' },
    { id: 'lose', label: 'the team to lose', short: 'Team loses', homeMarket: '2', awayMarket: '1' },
    { id: 'windraw', label: 'the team to win or draw', short: 'Team wins or draws', homeMarket: '1X', awayMarket: 'X2' },
    { id: 'over', label: 'over 2.5 goals', short: 'Over 2.5', homeMarket: 'O', awayMarket: 'O' },
    { id: 'under', label: 'under 2.5 goals', short: 'Under 2.5', homeMarket: 'U', awayMarket: 'U' }
  ],
  venues: [{ id: 'any', label: 'home or away' }, { id: 'home', label: 'at home' }, { id: 'away', label: 'away' }],
  presets: []
};
