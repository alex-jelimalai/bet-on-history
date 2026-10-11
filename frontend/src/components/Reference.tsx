import { createContext, useContext, type ReactNode } from 'react';
import type { Catalogue, Meta } from '../api/types';

/* Catalogue and meta are loaded before the simulator renders, so every
   component below can read them without handling a loading state. `allowed`
   is what the user's plan covers (null for every competition); the server
   enforces it, this only lets the screens show it. */
interface Reference {
  catalogue: Catalogue;
  meta: Meta;
  allowed: string[] | null;
  compName: (code: string) => string;
  compShort: (code: string) => string;
  isEurope: (code: string) => boolean;
  isLocked: (code: string) => boolean;
}

const Ctx = createContext<Reference | null>(null);

export function ReferenceProvider({ catalogue, meta, allowed = null, children }: {
  catalogue: Catalogue; meta: Meta; allowed?: string[] | null; children: ReactNode;
}) {
  const byCode = new Map(catalogue.competitions.map((c) => [c.code, c]));
  const value: Reference = {
    catalogue,
    meta,
    allowed,
    isLocked: (code) => allowed !== null && !allowed.includes(code),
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
