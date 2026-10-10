import type { SidePreview } from '../../api/types';
import { CompTag, useReference } from '../../components/Reference';
import { dayUTC } from '../../lib/format';
import { roundText } from '../../lib/text';
import { useT } from '../../i18n';

export function FormColumn({ side, following }: { side: SidePreview; following: boolean }) {
  const { compName } = useReference();
  const t = useT();
  const R = t.form.result;
  const games = side.form;
  let pts = 0, gf = 0, ga = 0;
  games.forEach((o) => { pts += o.result === 'W' ? 3 : o.result === 'D' ? 1 : 0; gf += o.goalsFor; ga += o.goalsAgainst; });
  const pills = [];
  for (let i = 0; i < 5; i++) {
    const o = games[i];
    pills.push(o
      ? <span key={i} className={'fp ' + o.result} title={R[o.result] + ' ' + o.goalsFor + '-' + o.goalsAgainst + ' ' + t.form.vs(o.opponent) + ', ' + compName(o.competition)}>{R[o.result]}</span>
      : <span key={i} className="fp none" title={t.form.noEarlier}></span>);
  }
  return (
    <div className="form-col">
      <div className="form-head">
        <strong>{side.team.name}</strong>
        {following && <span className="yours tag" style={{ height: 20, fontSize: 11, padding: '0 8px' }}>{t.manual.following}</span>}
        <span className="spacer"></span>
        <span className="pills" aria-label={t.form.lastFive}>{pills}</span>
      </div>
      <div className="form-list">
        {games.length ? games.map((o) => (
          <div className="fl" key={o.fixtureId} title={dayUTC(o.kickoff) + ', ' + compName(o.competition) + ', ' + roundText(o)}>
            <span className={'fp ' + o.result}>{R[o.result]}</span>
            <span className="ha">{o.neutral ? t.form.neutral : o.home ? t.form.home : t.form.away}</span>
            <CompTag code={o.competition} />
            <span className="opp">{t.form.vs(o.opponent)}</span>
            <span className="sc">{o.goalsFor + '-' + o.goalsAgainst}</span>
          </div>
        )) : <div className="muted" style={{ fontSize: 12.5 }}>{t.form.noGames}</div>}
      </div>
      {games.length > 0 && (
        <div className="form-sum">
          <span><b>{pts}</b>{t.form.ptsFrom(games.length)}</span><span>{t.form.scored} <b>{gf}</b></span><span>{t.form.conceded} <b>{ga}</b></span>
        </div>
      )}
    </div>
  );
}
