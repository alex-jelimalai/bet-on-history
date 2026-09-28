import type { SidePreview } from '../../api/types';
import { CompTag, useReference } from '../../components/Reference';
import { dayUTC } from '../../lib/format';

export function FormColumn({ side, following }: { side: SidePreview; following: boolean }) {
  const { compName } = useReference();
  const games = side.form;
  let pts = 0, gf = 0, ga = 0;
  games.forEach((o) => { pts += o.result === 'W' ? 3 : o.result === 'D' ? 1 : 0; gf += o.goalsFor; ga += o.goalsAgainst; });
  const pills = [];
  for (let i = 0; i < 5; i++) {
    const o = games[i];
    pills.push(o
      ? <span key={i} className={'fp ' + o.result} title={o.result + ' ' + o.goalsFor + '-' + o.goalsAgainst + ' v ' + o.opponent + ', ' + compName(o.competition)}>{o.result}</span>
      : <span key={i} className="fp none" title="No earlier game"></span>);
  }
  return (
    <div className="form-col">
      <div className="form-head">
        <strong>{side.team.name}</strong>
        {following && <span className="yours tag" style={{ height: 20, fontSize: 11, padding: '0 8px' }}>Following</span>}
        <span className="spacer"></span>
        <span className="pills" aria-label="Last five, most recent first">{pills}</span>
      </div>
      <div className="form-list">
        {games.length ? games.map((o) => (
          <div className="fl" key={o.fixtureId} title={dayUTC(o.kickoff) + ', ' + compName(o.competition) + ', ' + o.roundLabel}>
            <span className={'fp ' + o.result}>{o.result}</span>
            <span className="ha">{o.neutral ? 'NEUT' : o.home ? 'HOME' : 'AWAY'}</span>
            <CompTag code={o.competition} />
            <span className="opp">{'v ' + o.opponent}</span>
            <span className="sc">{o.goalsFor + '-' + o.goalsAgainst}</span>
          </div>
        )) : <div className="muted" style={{ fontSize: 12.5 }}>No earlier games on record.</div>}
      </div>
      {games.length > 0 && (
        <div className="form-sum">
          <span><b>{pts}</b>{' pts from ' + games.length}</span><span>Scored <b>{gf}</b></span><span>Conceded <b>{ga}</b></span>
        </div>
      )}
    </div>
  );
}
