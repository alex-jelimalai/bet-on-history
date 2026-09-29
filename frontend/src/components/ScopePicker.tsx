import { useState } from 'react';
import type { Competition, Entrants, Scope } from '../api/types';
import { teamName } from '../api/teams';
import { fitSeason, inScope, participants, seasonsFor, toggleAll, toggleCompetition, toggleTeam } from '../lib/scope';
import { SearchIcon } from './Icons';
import { useReference } from './Reference';

interface Props {
  scope: Scope;
  entrants: Entrants | undefined;
  onChange: (s: Scope) => void;
}

/* Only competitions with games are offered. With `fixedSeason` (the live
   picker) only those covering that season are, and the season never moves;
   otherwise a toggle that leaves the season uncovered moves it to the latest
   season the chosen competitions do cover. */
export function CompetitionChips({ scope, entrants, onChange, fixedSeason }: Props & { fixedSeason?: string }) {
  const { catalogue } = useReference();
  const offered = catalogue.competitions.filter((c) => !fixedSeason || c.seasons.includes(fixedSeason));
  const toggle = (code: string) => {
    const next = toggleCompetition(scope, code, entrants);
    onChange(fixedSeason ? next : fitSeason(next, catalogue));
  };
  const group = (label: string, list: Competition[]) => list.length > 0 && (
    <div>
      <div className="comp-label">{label}</div>
      <div className="chips">
        {list.map((c) => (
          <button key={c.code} type="button" className="chip" aria-pressed={scope.competitions.includes(c.code)}
            onClick={() => toggle(c.code)}>
            <span className="code">{c.countryCode}</span>{c.name}
          </button>
        ))}
      </div>
    </div>
  );
  return (
    <div className="comp-groups">
      {group('Domestic leagues', offered.filter((c) => c.kind === 'LEAGUE'))}
      {group('European competitions', offered.filter((c) => c.kind === 'EUROPE'))}
    </div>
  );
}

export function SeasonSeg({ scope, onChange }: { scope: Scope; onChange: (s: Scope) => void }) {
  const { catalogue } = useReference();
  return (
    <div className="seg" role="group" aria-label="Season">
      {seasonsFor(catalogue, scope.competitions).map((s) => (
        <button key={s} type="button" aria-pressed={scope.season === s} onClick={() => onChange({ ...scope, season: s })}>{s}</button>
      ))}
    </div>
  );
}

/* One group per chosen competition. A club in both a league and Europe is
   listed under each, and ticking it in either picks the same club. */
export function TeamPicker({ scope, entrants, onChange, seasonLabel }: Props & { seasonLabel: string }) {
  const { catalogue, isEurope } = useReference();
  const [query, setQuery] = useState('');
  const q = query.trim().toLowerCase();
  const idle = scope.teams.filter((t) => !inScope(t, scope.competitions, entrants)).length;
  const countryOf = new Map<string, string>();
  catalogue.competitions.filter((c) => c.kind === 'LEAGUE').forEach((c) => {
    (entrants?.competitions[c.code] ?? []).forEach((t) => countryOf.set(t.code, t.countryCode));
  });

  const groups = catalogue.competitions.filter((c) => scope.competitions.includes(c.code)).map((c) => {
    const all = entrants?.competitions[c.code] ?? [];
    const teams = all.filter((t) => !q || t.name.toLowerCase().includes(q));
    if (!teams.length) return null;
    const europe = isEurope(c.code);
    const n = participants(entrants, c.code).filter((t) => scope.teams.includes(t)).length;
    return (
      <div key={c.code}>
        <div className="team-group">
          {c.name + (europe ? ' ' + seasonLabel : '')}
          <span className="count">{n + ' of ' + all.length}</span>
          <button type="button" onClick={() => onChange(toggleAll(scope, c.code, entrants))}>{n === all.length ? 'Clear all' : 'Select all'}</button>
        </div>
        <div className="team-grid">
          {teams.map((t) => (
            <button key={t.code} type="button" className="team-opt" aria-pressed={scope.teams.includes(t.code)}
              onClick={() => onChange(toggleTeam(scope, t.code))}>
              <span className="box"></span><span className="tn">{t.name}</span>
              {europe && <span className="cc">{t.countryCode || countryOf.get(t.code) || ''}</span>}
            </button>
          ))}
        </div>
      </div>
    );
  }).filter(Boolean);

  return (
    <>
      <div className="team-picked">
        {scope.teams.length ? (
          <>
            {scope.teams.map((t) => {
              const on = inScope(t, scope.competitions, entrants);
              return (
                <span key={t} className={'tag' + (on ? '' : ' off')} title={on ? undefined : 'Not in the chosen competitions in ' + seasonLabel}>
                  {teamName(t)}
                  <button type="button" aria-label={'Remove ' + teamName(t)} onClick={() => onChange(toggleTeam(scope, t))}>&times;</button>
                </span>
              );
            })}
            {scope.teams.length > 1 && <button type="button" className="btn btn-ghost btn-sm" onClick={() => onChange({ ...scope, teams: [] })}>Clear all</button>}
          </>
        ) : <span className="muted">No teams picked yet. Tick one or more below.</span>}
        {idle > 0 && (
          <span className="muted idle-note">
            {(idle === 1 ? 'The greyed club is' : 'Greyed clubs are') + ' not in these competitions in ' + seasonLabel + ', so ' + (idle === 1 ? 'it is' : 'they are') + ' left out.'}
          </span>
        )}
      </div>
      <div className="team-box">
        <label className="team-search">
          <span className="muted"><SearchIcon /></span>
          <input type="search" placeholder="Search clubs" autoComplete="off" aria-label="Search clubs" value={query} onChange={(e) => setQuery(e.target.value)} />
        </label>
        <div className="team-list">
          {!scope.competitions.length ? <div className="empty-note">Pick at least one competition to see its clubs.</div>
            : !entrants ? <div className="empty-note">Loading clubs.</div>
              : groups.length ? groups : <div className="empty-note">{'No clubs match "' + q + '".'}</div>}
        </div>
      </div>
    </>
  );
}
