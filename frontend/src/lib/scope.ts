import type { Entrants, Scope } from '../api/types';

/* Scope edits as pure functions, mirroring the mockup's onScopeAction. The
   entrants passed in are those of the scope's season. */

export function participants(entrants: Entrants | undefined, comp: string): string[] {
  return (entrants?.competitions[comp] ?? []).map((t) => t.code);
}

export function inScope(team: string, competitions: string[], entrants: Entrants | undefined): boolean {
  return competitions.some((c) => participants(entrants, c).includes(team));
}

export function scopeTeams(scope: Scope, entrants: Entrants | undefined): string[] {
  return scope.teams.filter((t) => inScope(t, scope.competitions, entrants));
}

export function toggleCompetition(scope: Scope, comp: string, entrants: Entrants | undefined): Scope {
  const on = scope.competitions.includes(comp);
  const competitions = on ? scope.competitions.filter((c) => c !== comp) : scope.competitions.concat(comp);
  /* Dropping a competition drops the clubs that were only there for it. */
  const teams = on ? scope.teams.filter((t) => inScope(t, competitions, entrants)) : scope.teams;
  return { ...scope, competitions, teams };
}

export function toggleTeam(scope: Scope, team: string): Scope {
  const teams = scope.teams.includes(team) ? scope.teams.filter((t) => t !== team) : scope.teams.concat(team);
  return { ...scope, teams };
}

export function toggleAll(scope: Scope, comp: string, entrants: Entrants | undefined): Scope {
  const list = participants(entrants, comp);
  const allOn = list.every((t) => scope.teams.includes(t));
  const rest = scope.teams.filter((t) => !list.includes(t));
  return { ...scope, teams: allOn ? rest : rest.concat(list) };
}

export function copyScope(scope: Scope, entrants: Entrants | undefined): Scope {
  return { competitions: scope.competitions.slice(), season: scope.season, teams: scopeTeams(scope, entrants) };
}
