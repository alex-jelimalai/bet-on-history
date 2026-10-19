import { useState } from 'react';
import type { Competition, Entrants, Meeting, Scope } from '../api/types';
import { teamName } from '../api/teams';
import { fitSeason, inScope, meetingOf, participants, seasonsFor, toggleAll, toggleCompetition, toggleTeam } from '../lib/scope';
import { LockIcon, SearchIcon } from './Icons';
import { useReference } from './Reference';
import { useUpgradePrompt } from './Upgrade';
import { useT } from '../i18n';

interface Props {
  scope: Scope;
  entrants: Entrants | undefined;
  onChange: (s: Scope) => void;
}

/* Only competitions with games are offered. With `fixedSeason` (the live
   picker) only those covering that season are, and the season never moves;
   otherwise a toggle that leaves the season uncovered moves it to the latest
   season the chosen competitions do cover. A competition the plan does not
   cover is still shown, with a lock, and offers the plans page instead. */
export function CompetitionChips({ scope, entrants, onChange, fixedSeason }: Props & { fixedSeason?: string }) {
  const { catalogue, isLocked } = useReference();
  const upgrade = useUpgradePrompt();
  const t = useT();
  const offered = catalogue.competitions.filter((c) => !fixedSeason || c.seasons.includes(fixedSeason));
  const toggle = (code: string) => {
    const next = toggleCompetition(scope, code, entrants);
    onChange(fixedSeason ? next : fitSeason(next, catalogue));
  };
  const group = (label: string, list: Competition[]) => list.length > 0 && (
    <div>
      <div className="comp-label">{label}</div>
      <div className="chips">
        {list.map((c) => isLocked(c.code) ? (
          <button key={c.code} type="button" className="chip locked" aria-disabled="true" title={t.scope.locked(c.name)}
            onClick={() => upgrade(c.code)}>
            <span className="code">{c.countryCode}</span>{c.name}<LockIcon />
          </button>
        ) : (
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
      {group(t.scope.domestic, offered.filter((c) => c.kind === 'LEAGUE'))}
      {group(t.scope.europe, offered.filter((c) => c.kind === 'EUROPE'))}
    </div>
  );
}

export function SeasonSeg({ scope, onChange }: { scope: Scope; onChange: (s: Scope) => void }) {
  const { catalogue } = useReference();
  const t = useT();
  return (
    <div className="seg" role="group" aria-label={t.scope.season}>
      {seasonsFor(catalogue, scope.competitions).map((s) => (
        <button key={s} type="button" aria-pressed={scope.season === s} onClick={() => onChange({ ...scope, season: s })}>{s}</button>
      ))}
    </div>
  );
}

/* Which side the patterns follow when two chosen clubs meet. One game takes
   one bet, so the engine never backs both sides of the same match; callers
   show this only once two or more clubs are picked. */
export function MeetingPick({ scope, onChange }: { scope: Scope; onChange: (s: Scope) => void }) {
  const t = useT();
  return (
    <div className="meeting">
      <div className="sentence">
        <span>{t.scope.meeting}</span>
        <select className="select" aria-label={t.scope.meetingAria} value={meetingOf(scope)}
          onChange={(e) => onChange({ ...scope, meeting: e.target.value as Meeting })}>
          <option value="home">{t.scope.meetingHome}</option>
          <option value="away">{t.scope.meetingAway}</option>
        </select>
      </div>
      <p className="muted meeting-hint">{t.scope.meetingHint}</p>
    </div>
  );
}

/* One group per chosen competition. A club in both a league and Europe is
   listed under each, and ticking it in either picks the same club. */
export function TeamPicker({ scope, entrants, onChange, seasonLabel }: Props & { seasonLabel: string }) {
  const { catalogue, isEurope } = useReference();
  const [query, setQuery] = useState('');
  const t = useT();
  const q = query.trim().toLowerCase();
  const idle = scope.teams.filter((code) => !inScope(code, scope.competitions, entrants)).length;
  const countryOf = new Map<string, string>();
  catalogue.competitions.filter((c) => c.kind === 'LEAGUE').forEach((c) => {
    (entrants?.competitions[c.code] ?? []).forEach((tm) => countryOf.set(tm.code, tm.countryCode));
  });

  const groups = catalogue.competitions.filter((c) => scope.competitions.includes(c.code)).map((c) => {
    const all = entrants?.competitions[c.code] ?? [];
    const teams = all.filter((tm) => !q || tm.name.toLowerCase().includes(q));
    if (!teams.length) return null;
    const europe = isEurope(c.code);
    const n = participants(entrants, c.code).filter((code) => scope.teams.includes(code)).length;
    return (
      <div key={c.code}>
        <div className="team-group">
          {c.name + (europe ? ' ' + seasonLabel : '')}
          <span className="count">{t.scope.nOfM(n, all.length)}</span>
          <button type="button" onClick={() => onChange(toggleAll(scope, c.code, entrants))}>{n === all.length ? t.scope.clearAll : t.scope.selectAll}</button>
        </div>
        <div className="team-grid">
          {teams.map((tm) => (
            <button key={tm.code} type="button" className="team-opt" aria-pressed={scope.teams.includes(tm.code)}
              onClick={() => onChange(toggleTeam(scope, tm.code))}>
              <span className="box"></span><span className="tn">{tm.name}</span>
              {europe && <span className="cc">{tm.countryCode || countryOf.get(tm.code) || ''}</span>}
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
            {scope.teams.map((code) => {
              const on = inScope(code, scope.competitions, entrants);
              return (
                <span key={code} className={'tag' + (on ? '' : ' off')} title={on ? undefined : t.scope.notInScope(seasonLabel)}>
                  {teamName(code)}
                  <button type="button" aria-label={t.scope.remove(teamName(code))} onClick={() => onChange(toggleTeam(scope, code))}>&times;</button>
                </span>
              );
            })}
            {scope.teams.length > 1 && <button type="button" className="btn btn-ghost btn-sm" onClick={() => onChange({ ...scope, teams: [] })}>{t.scope.clearAll}</button>}
          </>
        ) : <span className="muted">{t.scope.noTeams}</span>}
        {idle > 0 && (
          <span className="muted idle-note">
            {t.scope.idle(idle, seasonLabel)}
          </span>
        )}
      </div>
      <div className="team-box">
        <label className="team-search">
          <span className="muted"><SearchIcon /></span>
          <input type="search" placeholder={t.scope.search} autoComplete="off" aria-label={t.scope.search} value={query} onChange={(e) => setQuery(e.target.value)} />
        </label>
        <div className="team-list">
          {!scope.competitions.length ? <div className="empty-note">{t.scope.pickCompetition}</div>
            : !entrants ? <div className="empty-note">{t.scope.loadingClubs}</div>
              : groups.length ? groups : <div className="empty-note">{t.scope.noMatch(q)}</div>}
        </div>
      </div>
    </>
  );
}
