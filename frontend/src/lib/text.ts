import { teamName } from '../api/teams';
import type { BetMeta, FirstLeg, Meta, Pattern, Tie, TriggerMeta } from '../api/types';

/* Sentences built from API data. Kept apart from components so tests can
   check the wording directly. */

export function tieText(t: Tie | null): string {
  if (!t) return '';
  const score = t.winnerGoals + '-' + t.loserGoals;
  if (t.final) {
    return t.via === 'PENALTIES' ? 'Level at full time, ' + t.winner + ' win the final on penalties.' : t.winner + ' win the final.';
  }
  return t.via === 'PENALTIES' ? 'Level ' + score + ' on aggregate, ' + t.winner + ' go through on penalties.'
    : t.winner + ' go through ' + score + ' on aggregate.';
}

export function firstLegText(l: FirstLeg | null): string {
  return l ? 'First leg: ' + l.home + ' ' + l.homeGoals + '-' + l.awayGoals + ' ' + l.away : '';
}

export function pickText(home: string, away: string, marketId: string): string {
  switch (marketId) {
    case '1': return home;
    case 'X': return 'Draw';
    case '2': return away;
    case '1X': return home + ' or draw';
    case '12': return 'Either team wins';
    case 'X2': return 'Draw or ' + away;
    case 'O': return '3 or more goals';
    case 'U': return '0 to 2 goals';
  }
  return '';
}

export function teamPick(team: string, betId: string): string {
  switch (betId) {
    case 'win': return team + ' to win';
    case 'lose': return team + ' to lose';
    case 'windraw': return team + ' to win or draw';
    case 'losedraw': return team + ' to lose or draw';
    case 'draw': return 'Draw';
    case 'nodraw': return 'No draw';
    case 'over': return 'Over 2.5 goals';
    case 'under': return 'Under 2.5 goals';
  }
  return '';
}

export function findTrigger(meta: Meta, id: string): TriggerMeta {
  return meta.triggers.find((t) => t.id === id) || meta.triggers[0];
}
export function findBet(meta: Meta, id: string): BetMeta {
  return meta.bets.find((b) => b.id === id) || meta.bets[0];
}

export function triggerText(meta: Meta, team: string, p: Pattern): string {
  if (!p.n) return team + ': every game';
  const t = findTrigger(meta, p.trigger);
  return team + (p.n === 1 ? ': last game a ' + t.one : ': ' + p.n + ' ' + t.many + ' in a row');
}

export function describePattern(meta: Meta, p: Pattern): string {
  const t = findTrigger(meta, p.trigger), b = findBet(meta, p.bet);
  const after = !p.n ? 'Every game' : p.n === 1 ? 'After a ' + t.one : 'After ' + p.n + ' ' + t.many + ' in a row';
  const venue = p.venue === 'home' ? ', home games only' : p.venue === 'away' ? ', away games only' : '';
  const exclude = p.exclude ?? [];
  const notAgainst = exclude.length ? ', not against ' + andList(exclude.map(teamName)) : '';
  return after + ', bet on ' + b.label + venue + notAgainst;
}

export function andList(items: string[]): string {
  return items.length < 2 ? items.join('') : items.slice(0, -1).join(', ') + ' and ' + items[items.length - 1];
}

export function marketLabel(meta: Meta, id: string): string {
  const m = meta.markets.find((x) => x.id === id);
  return m ? m.label : id;
}
export function marketName(meta: Meta, id: string): string {
  const m = meta.markets.find((x) => x.id === id);
  return m ? m.name : id;
}

export function teamsSummary(names: string[]): string {
  if (!names.length) return 'no teams';
  if (names.length <= 3) return names.join(', ');
  return names.slice(0, 2).join(', ') + ' and ' + (names.length - 2) + ' more';
}

const HOUR = 3600000;
export const LEADS: [number, string][] = [[1 * HOUR, '1 hour'], [3 * HOUR, '3 hours'], [12 * HOUR, '12 hours'], [24 * HOUR, '1 day'], [48 * HOUR, '2 days']];
export function leadLabel(ms: number): string {
  const l = LEADS.find((x) => x[0] === ms);
  return l ? l[1] : Math.round(ms / HOUR) + ' hours';
}
