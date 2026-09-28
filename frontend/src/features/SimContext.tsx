import { createContext, useContext } from 'react';
import type { LiveStrategy, Pattern, Scope } from '../api/types';
import type { LiveController } from './live/useLive';

export type Tab = 'manual' | 'auto' | 'live';

export interface GoLiveSource { name: string; scope: Scope; patterns: Pattern[]; savedId?: number | null }

export interface Sim {
  tab: Tab;
  setTab: (t: Tab) => void;
  live: LiveController;
  openGoLive: (src: GoLiveSource) => void;
  openEditLive: (st: LiveStrategy) => void;
  gotoSignal: (id: string) => void;
  modalOpen: boolean;
}

export const SimCtx = createContext<Sim | null>(null);

export function useSim(): Sim {
  const s = useContext(SimCtx);
  if (!s) throw new Error('useSim outside the simulator');
  return s;
}
