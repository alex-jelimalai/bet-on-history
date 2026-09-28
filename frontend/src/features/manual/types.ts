import type { FixtureCard, MarketId, Reveal, Scope, SettledBet } from '../../api/types';

export interface LogEntry {
  type: 'bet' | 'skip';
  f: FixtureCard;
  reveal: Reveal;
  bet: SettledBet | null;
  bal: number;
}

export interface ManualState {
  scope: Scope;
  bankroll: number;
  stake: number;
  phase: 'setup' | 'play' | 'done';
  games: FixtureCard[];
  idx: number;
  pick: MarketId | null;
  current: string;
  reveal: LogEntry | null;
  log: LogEntry[];
  balance: number;
  endedEarly: boolean;
}
