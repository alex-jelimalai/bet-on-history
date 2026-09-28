import { useQuery } from '@tanstack/react-query';
import { api } from './endpoints';

/* Reference data changes only when the dataset does, so it is fetched once
   per page load. */
const STATIC = { staleTime: Infinity, gcTime: Infinity, retry: 1 } as const;

export const useCatalogue = () => useQuery({ queryKey: ['catalogue'], queryFn: api.catalogue, ...STATIC });
export const useMeta = () => useQuery({ queryKey: ['meta'], queryFn: api.meta, ...STATIC });
export const useEntrants = (season: string | undefined) =>
  useQuery({ queryKey: ['entrants', season], queryFn: () => api.entrants(season as string), enabled: !!season, ...STATIC });
export const useMe = () => useQuery({ queryKey: ['me'], queryFn: api.me, staleTime: 60000, retry: 0 });
export const useLiveSeason = () => useQuery({ queryKey: ['live-season'], queryFn: api.liveSeason, ...STATIC });
