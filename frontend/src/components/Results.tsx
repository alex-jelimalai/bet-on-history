import type { ReactNode } from 'react';
import type { Group, Summary } from '../api/types';
import { money, num, odds, pct, pct0, plClass, plural, signed } from '../lib/format';
import { CheckIcon } from './Icons';

export const LOW_SAMPLE = 25;

/* Signed bars are HTML so every value stays selectable text: the chart is its
   own table view. */
export function Bars({ groups, label }: { groups: Group[]; label: (g: Group) => string }) {
  if (!groups.length) return <p className="muted">Nothing to break down yet.</p>;
  let max = 0;
  groups.forEach((g) => { if (Math.abs(g.pl) > max) max = Math.abs(g.pl); });
  max = max || 1;
  return (
    <div className="bars">
      {groups.map((g) => (
        <div className="bar-row" key={g.key}>
          <div className="k" title={label(g)}>
            {label(g)}
            {g.n < LOW_SAMPLE && <span className="lowflag" title={'Fewer than ' + LOW_SAMPLE + ' bets, treat as noise'}>Low sample</span>}
            <small>{plural(g.n, 'bet', 'bets') + ', ' + pct0(g.won / g.n) + ' won'}</small>
          </div>
          <div className="bar-track" aria-hidden="true">
            <span className={'bar-fill ' + (g.pl >= 0 ? 'pos' : 'neg')} style={{ width: (Math.abs(g.pl) / max * 50).toFixed(1) + '%' }}></span>
          </div>
          <div className={'v ' + plClass(g.pl)}>{signed(g.pl)}<small>{pct(g.roi) + ' ROI'}</small></div>
        </div>
      ))}
    </div>
  );
}

export function Tiles({ r, skipped }: { r: Summary; skipped?: number }) {
  const tiles: [string, string, string][] = [
    ['Bets placed', num(r.n, 0), skipped != null ? plural(skipped, 'game skipped', 'games skipped') : plural(r.won, 'winner', 'winners')],
    ['Win rate', r.n ? pct0(r.hit) : 'n/a', r.n ? 'at average odds ' + odds(r.avgOdds) : ''],
    ['Total staked', money(r.staked), 'returned ' + money(r.returned)],
    ['Return on stake', r.n ? pct(r.roi) : 'n/a', 'profit divided by stakes'],
    ['Worst drawdown', money(-r.maxDrawdown), 'peak to trough'],
    ['Longest losing run', plural(r.worstRun, 'bet', 'bets'), 'in a row']
  ];
  const luck = Math.abs(r.t) < 2;
  return (
    <div className="tiles">
      {tiles.map((t) => (
        <div className="tile" key={t[0]}><span>{t[0]}</span><strong className="num">{t[1]}</strong><small>{t[2]}</small></div>
      ))}
      {r.n >= 2 && (
        <div className={'tile' + (luck ? ' flag' : '')} title="t-statistic of the return per bet. Below about 2, the result cannot be told apart from chance at this sample size.">
          <span>Skill or luck?</span><strong className="num">{'t = ' + num(r.t, 2)}</strong>
          <small>{luck ? 'Could easily be chance' : 'Unlikely to be pure chance'}</small>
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
  return (
    <>
      {r.n > 0 && r.n < LOW_SAMPLE && (
        <Notice><strong>Thin sample.</strong> {plural(r.n, 'bet is', 'bets are')} not enough to tell a pattern from luck. Widen the teams or leagues before trusting this.</Notice>
      )}
      {r.ruinAt > 0 && (
        <Notice><strong>{'Bankroll ran out at bet ' + r.ruinAt + '.'}</strong> Stakes stay level, so the balance kept going below zero after that. In real life you would have stopped there.</Notice>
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
