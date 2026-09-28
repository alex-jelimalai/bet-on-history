import type { TeamRef } from './types';

/* Scopes hold club codes; the screens need names. Every entrants response
   registers its clubs here, so a picked club keeps its name even when a
   season change leaves it out of the loaded lists. */
const names = new Map<string, TeamRef>();

export function registerTeams(refs: TeamRef[]): void {
  refs.forEach((t) => names.set(t.code, t));
}

export function teamName(code: string): string {
  const t = names.get(code);
  if (t) return t.name;
  return code.split('-').map((w) => (w ? w[0].toUpperCase() + w.slice(1) : w)).join(' ');
}
