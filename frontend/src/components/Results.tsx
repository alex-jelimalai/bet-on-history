import type { ReactNode } from 'react';
import type { Group, Summary } from '../api/types';
import { money, num, odds, pct, pct0, plClass, signed } from '../lib/format';
import { useT } from '../i18n';
import { CheckIcon } from './Icons';

export const LOW_SAMPLE = 25;

/* Signed bars are HTML so every value stays selectable text: the chart is its
   own table view. */
export function Bars({ groups, label }: { groups: Group[]; label: (g: Group) => string }) {
  const t = useT();
  if (!groups.length) return <p className="muted">{t.results.nothing}</p>;
  let max = 0;
  groups.forEach((g) => { if (Math.abs(g.pl) > max) max = Math.abs(g.pl); });
  max = max || 1;
  return (
    <div className="bars">
      {groups.map((g) => (
        <div className="bar-row" key={g.key}>
          <div className="k" title={label(g)}>
            {label(g)}
            {g.n < LOW_SAMPLE && <span className="lowflag" title={t.results.lowSampleTitle(LOW_SAMPLE)}>{t.results.lowSample}</span>}
            <small>{t.results.betsWon(g.n, pct0(g.won / g.n))}</small>
          </div>
          <div className="bar-track" aria-hidden="true">
            <span className={'bar-fill ' + (g.pl >= 0 ? 'pos' : 'neg')} style={{ width: (Math.abs(g.pl) / max * 50).toFixed(1) + '%' }}></span>
          </div>
          <div className={'v ' + plClass(g.pl)}>{signed(g.pl)}<small>{t.results.roi(pct(g.roi))}</small></div>
        </div>
      ))}
    </div>
  );
}

export function Tiles({ r, skipped }: { r: Summary; skipped?: number }) {
  const t = useT();
  const R = t.results;
  const tiles: [string, string, string][] = [
    [R.betsPlaced, num(r.n, 0), skipped != null ? R.gamesSkipped(skipped) : R.winners(r.won)],
    [R.winRate, r.n ? pct0(r.hit) : t.common.na, r.n ? R.atAvgOdds(odds(r.avgOdds)) : ''],
    [R.totalStaked, money(r.staked), R.returned(money(r.returned))],
    [R.returnOnStake, r.n ? pct(r.roi) : t.common.na, R.profitOverStakes],
    [R.worstDrawdown, money(-r.maxDrawdown), R.peakToTrough],
    [R.losingRun, R.bets(r.worstRun), R.inARow]
  ];
  const luck = Math.abs(r.t) < 2;
  return (
    <div className="tiles">
      {tiles.map((x) => (
        <div className="tile" key={x[0]}><span>{x[0]}</span><strong className="num">{x[1]}</strong><small>{x[2]}</small></div>
      ))}
      {r.n >= 2 && (
        <div className={'tile' + (luck ? ' flag' : '')} title={R.tTitle}>
          <span>{R.skillOrLuck}</span><strong className="num">{'t = ' + num(r.t, 2)}</strong>
          <small>{luck ? R.couldBeChance : R.unlikelyChance}</small>
        </div>
      )}
    </div>
  );
}

export function Notice({ info, children, action }: { info?: boolean; children: ReactNode; action?: ReactNode }) {
  return (
    <div className={'notice' + (info ? ' info' : '')}>
      <span className="ic">{info ? 'i' : '!'}</span>
      <div style={action ? { flex: 1 } : undefined}>{children}</div>
      {action}
    </div>
  );
}

export function Notices({ r }: { r: Summary }) {
  const t = useT();
  return (
    <>
      {r.n > 0 && r.n < LOW_SAMPLE && (
        <Notice><strong>{t.results.thinSample}</strong> {t.results.thinSampleText(r.n)}</Notice>
      )}
      {r.ruinAt > 0 && (
        <Notice><strong>{t.results.ranOut(r.ruinAt)}</strong> {t.results.ranOutText}</Notice>
      )}
    </>
  );
}

export function Step({ n, done, title, hint, children }: { n: number; done: boolean; title: string; hint?: string; children: ReactNode }) {
  return (
    <div className="step">
      <div className={'step-n' + (done ? ' done' : '')}>{done ? <CheckIcon /> : n}</div>
      <div>
        <div className="step-title">{title}{hint && <small>{hint}</small>}</div>
        {children}
      </div>
    </div>
  );
}

export function Howto({ icon, title, text }: { icon: ReactNode; title: string; text: string }) {
  return (
    <div className="howto-item"><div className="ico">{icon}</div><div><strong>{title}</strong><span>{text}</span></div></div>
  );
}

export function EmptyState({ icon, title, text, children }: { icon: ReactNode; title: string; text: string; children?: ReactNode }) {
  return (
    <div className="card"><div className="empty-state"><div className="ico">{icon}</div><strong>{title}</strong><span>{text}</span>{children}</div></div>
  );
}
