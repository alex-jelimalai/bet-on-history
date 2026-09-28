import type { Group } from '../api/types';

/* Client-side grouping for manual play, where the bets live in the page.
   Same shape as the backtest's server-side groups. */
export function groupBy<T extends { stake: number; pl: number; won: boolean }>(
  items: T[], key: (x: T) => string, label: (k: string) => string
): Group[] {
  const map = new Map<string, Group>();
  items.forEach((b) => {
    const k = key(b);
    let g = map.get(k);
    if (!g) { g = { key: k, label: label(k), n: 0, won: 0, staked: 0, pl: 0, roi: 0 }; map.set(k, g); }
    g.n++; g.staked += b.stake; g.pl = Math.round((g.pl + b.pl) * 100) / 100; if (b.won) g.won++;
  });
  return Array.from(map.values()).map((g) => ({ ...g, roi: g.staked ? g.pl / g.staked : 0 }));
}
