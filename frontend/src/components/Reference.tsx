import { createContext, useContext, type ReactNode } from 'react';
import type { Catalogue, Meta } from '../api/types';

/* Catalogue and meta are loaded before the simulator renders, so every
   component below can read them without handling a loading state. */
interface Reference {
  catalogue: Catalogue;
  meta: Meta;
  compName: (code: string) => string;
  compShort: (code: string) => string;
  isEurope: (code: string) => boolean;
}

const Ctx = createContext<Reference | null>(null);

export function ReferenceProvider({ catalogue, meta, children }: { catalogue: Catalogue; meta: Meta; children: ReactNode }) {
  const byCode = new Map(catalogue.competitions.map((c) => [c.code, c]));
  const value: Reference = {
    catalogue,
    meta,
    compName: (code) => byCode.get(code)?.name ?? code,
    compShort: (code) => byCode.get(code)?.shortName ?? code,
    isEurope: (code) => byCode.get(code)?.kind === 'EUROPE'
  };
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useReference(): Reference {
  const r = useContext(Ctx);
  if (!r) throw new Error('useReference outside ReferenceProvider');
  return r;
}

export function CompTag({ code }: { code: string }) {
  const { compName, compShort } = useReference();
  return <span className="ctag" title={compName(code)}>{compShort(code)}</span>;
}
