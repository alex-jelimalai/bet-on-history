import { teamName } from '../api/teams';
import type { BetMeta, FirstLeg, FixtureCard, Meta, Pattern, PresetMeta, Stage, Tie, TriggerMeta } from '../api/types';
import { msgs } from '../i18n';

/* Sentences built from API data. Kept apart from components so tests can
   check the wording directly. The API's labels are English; these read the
   active language's catalogue by the API's stable ids and fall back to the
   API's own label for an id the catalogue does not know. */

export function tieText(t: Tie | null): string {
  if (!t) return '';
  const T = msgs().football.tie;
  const score = t.winnerGoals + '-' + t.loserGoals;
  if (t.final) return t.via === 'PENALTIES' ? T.finalPens(t.winner) : T.final(t.winner);
  return t.via === 'PENALTIES' ? T.pens(score, t.winner) : T.agg(t.winner, score);
}

export function firstLegText(l: FirstLeg | null): string {
  return l ? msgs().football.tie.firstLeg(l.home + ' ' + l.homeGoals + '-' + l.awayGoals + ' ' + l.away) : '';
}

export function roundText(f: { stage: Stage; round: number; groupLabel: string | null; leg: 1 | 2 | null }): string {
  const R = msgs().football.round;
  switch (f.stage) {
    case 'LEAGUE': return R.league(f.round);
    case 'GROUP': return R.group(f.groupLabel ?? '', f.round);
    case 'FINAL': return R.final;
  }
  return f.leg === 1 ? R.firstLeg(R[f.stage]) : R.secondLeg(R[f.stage]);
}
export const fixtureRound = (f: FixtureCard) => roundText(f);

export function pickText(home: string, away: string, marketId: string): string {
  const P = msgs().football.pick;
  switch (marketId) {
    case '1': return home;
    case 'X': return P.draw;
    case '2': return away;
    case '1X': return P.homeOrDraw(home);
    case '12': return P.either;
    case 'X2': return P.drawOrAway(away);
    case 'O': return P.over;
    case 'U': return P.under;
  }
  return '';
}

type BetText = { label: string; pick: (team: string) => string };
type TriggerText = { label: string; after: (n: number) => string; run: (n: number) => string; need: (n: number) => string };
const betOf = (id: string) => (msgs().football.bet as Record<string, BetText | undefined>)[id];
const triggerOf = (id: string) => (msgs().football.trigger as Record<string, TriggerText | undefined>)[id];
const lookup = (table: Record<string, string>, id: string): string | undefined => table[id];

export function teamPick(team: string, betId: string): string {
  return betOf(betId)?.pick(team) ?? '';
}

export function findTrigger(meta: Meta, id: string): TriggerMeta {
  return meta.triggers.find((t) => t.id === id) || meta.triggers[0];
}
export function findBet(meta: Meta, id: string): BetMeta {
  return meta.bets.find((b) => b.id === id) || meta.bets[0];
}

export const triggerLabel = (t: TriggerMeta) => triggerOf(t.id)?.label ?? t.label;
export const betLabel = (b: BetMeta) => betOf(b.id)?.label ?? b.label;
export const venueLabel = (id: string, fallback: string) => lookup(msgs().football.venue, id) ?? fallback;
export function presetText(p: PresetMeta): { name: string; hint: string } {
  return msgs().football.presets[p.name] ?? { name: p.name, hint: p.hint };
}

/* "After 2 wins in a row" and its relatives, with the English API words as
   the fallback for an unknown trigger. */
function afterRun(meta: Meta, p: Pattern): string {
  const F = msgs().football;
  if (!p.n) return F.everyGame;
  const tr = triggerOf(p.trigger);
  if (tr) return tr.after(p.n);
  const t = findTrigger(meta, p.trigger);
  return p.n === 1 ? 'After a ' + t.one : 'After ' + p.n + ' ' + t.many + ' in a row';
}

export function triggerText(meta: Meta, team: string, p: Pattern): string {
  const F = msgs().football;
  if (!p.n) return F.teamEvery(team);
  const tr = triggerOf(p.trigger);
  if (tr) return F.teamRun(team, tr.run(p.n));
  const t = findTrigger(meta, p.trigger);
  return team + (p.n === 1 ? ': last game a ' + t.one : ': ' + p.n + ' ' + t.many + ' in a row');
}

export function needText(meta: Meta, triggerId: string, need: number): string {
  const tr = triggerOf(triggerId);
  if (tr) return tr.need(need);
  const t = findTrigger(meta, triggerId);
  return 'needs ' + need + ' more ' + (need === 1 ? t.one : t.many);
}

export function describePattern(meta: Meta, p: Pattern): string {
  const F = msgs().football;
  const parts = [afterRun(meta, p), F.betOn(betLabel(findBet(meta, p.bet)))];
  if (p.venue === 'home') parts.push(F.homeOnly);
  else if (p.venue === 'away') parts.push(F.awayOnly);
  const exclude = p.exclude ?? [];
  if (exclude.length) parts.push(F.notAgainst(andList(exclude.map(teamName))));
  return parts.join(', ');
}

export function andList(items: string[]): string {
  return items.length < 2 ? items.join('') : items.slice(0, -1).join(', ') + msgs().football.and + items[items.length - 1];
}

export function marketLabel(_meta: Meta, id: string): string {
  return lookup(msgs().football.marketLabel, id) ?? id;
}
export function marketName(meta: Meta, id: string): string {
  const name = lookup(msgs().football.marketName, id);
  if (name) return name;
  const m = meta.markets.find((x) => x.id === id);
  return m ? m.name : id;
}
export function marketGroupTitle(g: { title: string; ids: string[] }): string {
  const G = msgs().football.marketGroup;
  return g.ids.includes('1') ? G.result : g.ids.includes('1X') ? G.double : g.ids.includes('O') ? G.goals : g.title;
}

export function teamsSummary(names: string[]): string {
  const F = msgs().football;
  if (!names.length) return F.noTeams;
  if (names.length <= 3) return names.join(', ');
  return F.andMore(names.slice(0, 2).join(', '), names.length - 2);
}

const HOUR = 3600000;
export const LEADS: number[] = [1 * HOUR, 3 * HOUR, 12 * HOUR, 24 * HOUR, 48 * HOUR];
export function leadLabel(ms: number): string {
  const T = msgs().time;
  const h = Math.round(ms / HOUR);
  return h >= 24 && h % 24 === 0 ? T.leadDays(h / 24) : T.leadHours(h);
}
