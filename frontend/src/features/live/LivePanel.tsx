import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';
import { api } from '../../api/endpoints';
import type { LiveStrategy, Mark, RadarRow, Signal } from '../../api/types';
import { BellIcon, BoltIcon, CheckIcon, ClockIcon, PlusIcon, RadioIcon } from '../../components/Icons';
import { useReference } from '../../components/Reference';
import { EmptyState } from '../../components/Results';
import { useConfirm } from '../../components/Confirm';
import { useToast } from '../../components/Toasts';
import { countdown, dayLocal, money, odds, plClass, shortDay, signed, timeLocal } from '../../lib/format';
import { describePattern, findTrigger, LEADS, leadLabel, marketLabel, teamPick, triggerText } from '../../lib/text';
import { makePattern } from '../auto/AutoPanel';
import { useSim } from '../SimContext';
import { DAY } from './useLive';

const HOUR = 3600000;
export const domId = (s: string) => s.replace(/[^A-Za-z0-9]/g, '-');

export function LivePanel() {
  const { meta, catalogue } = useReference();
  const sim = useSim();
  const L = sim.live;
  const toast = useToast();
  const confirm = useConfirm();
  const qc = useQueryClient();
  const label = L.season?.label ?? catalogue.liveSeason.label;
  const synthetic = L.season ? L.season.synthetic : catalogue.dataset.synthetic;
  const board = L.board;
  const canDesk = typeof Notification !== 'undefined';

  const week = board ? board.seasonWeek
    : L.season ? Math.max(0, Math.floor((L.clock - Date.parse(L.season.firstKickoff)) / (7 * DAY)) + 1) : 0;

  const markMut = useMutation({
    mutationFn: ({ id, mark }: { id: string; mark: Mark | null }) => (mark ? api.mark(id, mark) : api.unmark(id)),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['board'] }),
    onError: (e) => toast({ title: 'Could not update the alert', body: (e as Error).message })
  });
  const patchMut = useMutation({
    mutationFn: ({ id, active }: { id: number; active: boolean }) => api.patchLive(id, { active }),
    onSuccess: L.refresh
  });
  const removeMut = useMutation({
    mutationFn: (id: number) => api.deleteLive(id),
    onSuccess: L.refresh,
    onError: (e) => toast({ title: 'Could not remove the strategy', body: (e as Error).message })
  });
  async function remove(st: LiveStrategy) {
    const ok = await confirm({
      title: 'Stop and remove "' + st.name + '"?',
      body: 'Its alerts stop straight away, and its alert history and placed marks are removed. This cannot be undone.' + (st.savedStrategyId != null ? ' The saved strategy it came from stays in your saved list.' : ''),
      action: 'Stop and remove'
    });
    if (ok) removeMut.mutate(st.id);
  }

  async function sample() {
    try {
      await api.createLive({
        name: 'Big six streaks',
        competitions: ['EPL', 'UCL', 'UEL'],
        teams: ['man-city', 'arsenal', 'liverpool', 'man-united', 'newcastle', 'tottenham', 'chelsea', 'aston-villa'],
        patterns: [0, 2, 5].filter((i) => meta.presets[i]).map((i) => makePattern(meta.presets[i].pattern)),
        clock: new Date(L.clock).toISOString()
      });
      toast({ title: '"Big six streaks" is live', body: 'Watching the big six and friends. You will be alerted ' + leadLabel(L.lead) + ' before any game a pattern picks.' });
      L.refresh();
    } catch (e) {
      toast({ title: 'Could not start the sample', body: (e as Error).message });
    }
  }

  async function nextAlert() {
    try {
      const res = await api.nextAlert(L.clock, L.lead);
      if (res.clock) L.setClock(Date.parse(res.clock));
      else toast({ title: 'No alerts ahead', body: 'None of your live patterns fire in the next four weeks for the teams you follow.' });
    } catch (e) {
      toast({ title: 'Could not look ahead', body: (e as Error).message });
    }
  }

  function backToNow() {
    if (Date.now() < L.clock) toast({ title: 'Clock reset', body: 'Games after now are back to not yet played. Alerts already sent stay in your history.' });
    L.setClock(Date.now());
  }

  async function toggleDesktop() {
    if (typeof Notification === 'undefined') return;
    if (L.desktop) { L.setDesktop(false); return; }
    const p = await Notification.requestPermission();
    L.setDesktop(p === 'granted');
    toast(p === 'granted' ? { title: 'Desktop alerts on', body: 'Alerts will also appear as system notifications.' }
      : { title: 'Desktop alerts blocked', body: 'Your browser declined. In-page alerts still work.' });
  }

  /* Scroll to and highlight the alert a toast or notification pointed at. */
  useEffect(() => {
    if (!L.flash || sim.tab !== 'live') return;
    const el = document.getElementById('sig-' + domId(L.flash));
    if (el) {
      el.classList.add('flash');
      el.scrollIntoView?.({ behavior: 'smooth', block: 'center' });
    }
    L.setFlash(null);
  }, [L, sim.tab, board]);

  const intro = (
    <div className="intro"><div>
      <div className="eyebrow">Live alerts</div><h2>{'Your patterns, watching the ' + label + ' season'}</h2>
      <p>{'A live strategy checks every upcoming game for the teams it follows and alerts you before kick-off when a pattern fires. Runs count every competition, so a result in Europe can set up an alert for the weekend.' +
        (synthetic ? ' The ' + label + ' fixture list here is synthetic.' : '') + (L.demoClock ? ' Move the demo clock forward to watch alerts arrive.' : '')}</p>
    </div></div>
  );

  const clockBar = (
    <div className="clock">
      <span className="ico"><ClockIcon /></span>
      <div className="when">
        <strong>{dayLocal(L.clock) + ', ' + timeLocal(L.clock)}</strong>
        <span>{(L.demoClock ? 'Demo clock, week ' : 'Week ') + week + ' of the ' + label + ' season'}</span>
      </div>
      <span className="spacer"></span>
      <label>Alert me
        <select className="select" value={L.lead} onChange={(e) => L.setLead(Number(e.target.value))}>
          {LEADS.map((o) => <option key={o[0]} value={o[0]}>{o[1] + ' before'}</option>)}
        </select>
      </label>
      {L.demoClock && (
        <>
          <button type="button" className="btn" onClick={() => L.setClock(L.clock + HOUR)}>+1 hour</button>
          <button type="button" className="btn" onClick={() => L.setClock(L.clock + DAY)}>+1 day</button>
          <button type="button" className="btn btn-primary" disabled={!L.hasStrategies} onClick={nextAlert}><BellIcon />Skip to next alert</button>
          <button type="button" className="btn" onClick={backToNow}>Back to now</button>
        </>
      )}
      {canDesk && <button type="button" className="btn" onClick={toggleDesktop}>{L.desktop ? 'Desktop alerts on' : 'Enable desktop alerts'}</button>}
    </div>
  );

  if (!L.hasStrategies) {
    return (
      <>
        {intro}{clockBar}
        <EmptyState icon={<RadioIcon />} title="No live strategies yet" text="Build and run a pattern in Auto patterns, then choose Go live. You can change the leagues and teams it follows at that point.">
          <div className="row" style={{ justifyContent: 'center' }}>
            <button type="button" className="btn" onClick={() => sim.setTab('auto')}>Go to Auto patterns</button>
            <button type="button" className="btn btn-primary" onClick={sample}><BoltIcon />Try a sample strategy</button>
          </div>
        </EmptyState>
      </>
    );
  }

  const sigs = board?.signals ?? [];
  const marks = board?.marks ?? {};
  const groups: Record<Signal['state'], Signal[]> = { due: [], inplay: [], upcoming: [], settled: [] };
  sigs.forEach((s) => { if (marks[s.id] !== 'DISMISSED' || s.state === 'settled') groups[s.state].push(s); });
  const settled = groups.settled.slice().reverse().slice(0, 12);
  const setMark = (id: string, mark: Mark | null) => markMut.mutate({ id, mark });

  const feed = (title: string, cls: string, list: Signal[], empty: string) => (
    <>
      <div className={'feed-title ' + cls}>{title} <span className="n">{list.length}</span></div>
      {!list.length ? (empty ? <p className="muted" style={{ fontSize: 13, padding: '2px 2px 6px' }}>{empty}</p> : null)
        : list.map((s) => <SignalRow key={s.id} s={s} mark={marks[s.id]} clock={L.clock} stratName={L.stratName(s.strategyId)} onMark={setMark} />)}
    </>
  );

  return (
    <>
      {intro}{clockBar}
      {!board && <p className="muted">Loading your alerts.</p>}
      <div className="split">
        <div className="stack">
          <div className="card">
            <div className="card-head"><h3>Alerts</h3><span className="spacer"></span><span className="muted" style={{ fontSize: 12.5 }}>Kick-off times in your local time</span></div>
            <div className="feed">
              {feed('Bet now', 'due', groups.due, 'Nothing needs a bet right now.')}
              {groups.inplay.length > 0 && feed('In play', '', groups.inplay, '')}
              {feed('Coming up', '', groups.upcoming, 'No pattern has fired for an upcoming game yet. Check the team radar to see who is close.')}
              {settled.length > 0 && feed('Settled', '', settled, '')}
            </div>
          </div>
        </div>
        <div className="stack sticky">
          {L.strategies.map((st) => (
            <StrategyCard key={st.id} st={st} sigs={sigs} marks={marks} clock={L.clock} rows={board?.radar[String(st.id)] ?? []}
              onToggle={() => patchMut.mutate({ id: st.id, active: !st.active })}
              onEdit={() => sim.openEditLive(st)} onRemove={() => remove(st)} />
          ))}
          <button type="button" className="btn btn-block" onClick={() => sim.setTab('auto')}><PlusIcon />Build another strategy</button>
        </div>
      </div>
    </>
  );
}

function SignalRow({ s, mark, clock, stratName, onMark }: { s: Signal; mark: Mark | undefined; clock: number; stratName: string; onMark: (id: string, m: Mark | null) => void }) {
  const g = s.game;
  const { compName, meta } = useReference();
  let when;
  if (s.state === 'settled') when = <><b>FT</b><span>{shortDay(g.kickoff)}</span></>;
  else if (s.state === 'inplay') when = <><b>Live</b><span>{timeLocal(g.kickoff)}</span></>;
  else when = <><b>{timeLocal(g.kickoff)}</b><span>{shortDay(g.kickoff)}</span></>;
  let acts = null, pill = null;
  if (s.state === 'settled') {
    if (mark === 'PLACED') {
      pill = <span className="state-pill placed">Placed</span>;
      acts = <span className={plClass(s.pl ?? 0)} style={{ fontWeight: 700 }}>{(s.won ? 'Won ' : 'Lost ') + signed(s.pl ?? 0)}</span>;
    } else {
      acts = <span className="muted" style={{ fontSize: 12.5 }}>{'Not placed, would have ' + (s.won ? 'won ' + signed(s.pl ?? 0) : 'lost ' + money(s.stake))}</span>;
    }
  } else if (mark === 'PLACED') {
    pill = <span className="state-pill placed"><CheckIcon />Placed</span>;
    acts = <button type="button" className="btn btn-sm btn-ghost" onClick={() => onMark(s.id, null)}>Undo</button>;
  } else if (s.state !== 'inplay') {
    pill = s.state === 'upcoming'
      ? <span className="state-pill"><BellIcon />{'Alert ' + countdown(Date.parse(s.notifyAt) - clock)}</span>
      : <span className="state-pill">{'Kick-off ' + countdown(Date.parse(g.kickoff) - clock)}</span>;
    acts = (
      <>
        <button type="button" className="btn btn-sm btn-ghost" onClick={() => onMark(s.id, 'DISMISSED')}>Dismiss</button>
        <button type="button" className="btn btn-sm btn-primary" onClick={() => onMark(s.id, 'PLACED')}><CheckIcon />I placed it</button>
      </>
    );
  }
  return (
    <div className={'signal ' + (s.state === 'due' && mark !== 'PLACED' ? 'due' : '')} id={'sig-' + domId(s.id)}>
      <div className="when-box">{when}</div>
      <div className="sig-main">
        <div className="fx">
          {s.home ? <><em>{g.home.name}</em>{' v ' + g.away.name}</> : <>{g.home.name + ' v '}<em>{g.away.name}</em></>}
          {s.state === 'settled' && g.homeGoals != null && <> <span className="num">{g.homeGoals + '-' + g.awayGoals}</span></>}
        </div>
        <div className="why">{(stratName ? stratName + ': ' : '') + triggerText(meta, s.team.name, s.pattern) + ', ' + compName(g.competition) + (g.stage === 'LEAGUE' ? '' : ', ' + g.roundLabel)}</div>
        <div className="rec">
          <span className="pick-pill">{teamPick(s.team.name, s.pattern.bet) + ' · ' + marketLabel(meta, s.market) + ' @ ' + odds(s.odds)}</span>
          <span className="muted">{'Stake ' + money(s.stake) + ', returns ' + money(s.stake * s.odds)}</span>
          {pill}
        </div>
      </div>
      <div className="sig-acts">{acts}</div>
    </div>
  );
}

function StrategyCard({ st, sigs, marks, clock, rows, onToggle, onEdit, onRemove }: {
  st: LiveStrategy; sigs: Signal[]; marks: Record<string, Mark>; clock: number; rows: RadarRow[];
  onToggle: () => void; onEdit: () => void; onRemove: () => void;
}) {
  const { meta, compShort } = useReference();
  const mine = sigs.filter((s) => s.strategyId === st.id);
  const alerts = mine.filter((s) => Date.parse(s.notifyAt) <= clock).length;
  const placed = mine.filter((s) => marks[s.id] === 'PLACED');
  let pl = 0;
  placed.forEach((s) => { if (s.state === 'settled') pl += s.pl ?? 0; });
  return (
    <div className="card strat">
      <div className="strat-top">
        <span className={'live-dot' + (st.active ? '' : ' paused')}></span><h3>{st.name}</h3>
        <button type="button" className="switch" role="switch" aria-checked={st.active} aria-label="Live on or off" onClick={onToggle}></button>
      </div>
      <div className="strat-rules">
        {st.patterns.filter((p) => p.on).map((p) => <div key={p.id}>{describePattern(meta, p) + ', ' + money(p.stake)}</div>)}
      </div>
      <div className="strat-stats">
        <div><span>Alerts</span><strong>{alerts}</strong></div>
        <div><span>Placed</span><strong>{placed.length}</strong></div>
        <div><span>Placed P/L</span><strong className={plClass(pl)}>{signed(pl)}</strong></div>
      </div>
      <div>
        <div className="label" style={{ marginBottom: 6 }}>Team radar</div>
        <div className="radar">
          {rows.length ? rows.map((r) => {
            let status;
            if (!r.next) status = <span className="status muted">Season over</span>;
            else if (r.waits) status = <span className="status muted" title="The pattern reads this result first">{'Waits on ' + compShort(r.waits.competition) + ' game, ' + shortDay(r.waits.kickoff)}</span>;
            else if (r.fires.length) status = <span className="status fire"><BoltIcon /> Pattern fires</span>;
            else if (r.closest) {
              const p = st.patterns[r.closest.pattern];
              const t = findTrigger(meta, p ? p.trigger : '');
              const need = r.closest.need, n = p ? p.n : need;
              status = (
                <span className="status muted">
                  <span className="meter" aria-hidden="true">{Array.from({ length: n }, (_, i) => <i key={i} className={i < n - need ? 'on' : ''}></i>)}</span>
                  {'needs ' + need + ' more ' + (need === 1 ? t.one : t.many)}
                </span>
              );
            } else status = <span className="status muted">No match</span>;
            const nx = r.next ? (r.next.home.code === r.team.code ? 'v ' + r.next.away.name + ' (H)' : 'v ' + r.next.home.name + ' (A)') + ', ' + compShort(r.next.competition) + ', ' + shortDay(r.next.kickoff) : '';
            return (
              <div className="radar-row" key={r.team.code}>
                <div style={{ minWidth: 0 }}><strong>{r.team.name}</strong><div className="nx">{nx}</div></div>{status}
              </div>
            );
          }) : <p className="muted">{st.teams.length ? 'No teams in the chosen competitions.' : 'No teams followed.'}</p>}
        </div>
      </div>
      <div className="strat-acts">
        <button type="button" className="btn btn-sm" onClick={onEdit}>Edit leagues and teams</button>
        <button type="button" className="btn btn-sm btn-danger" onClick={onRemove}>Stop and remove</button>
      </div>
      {!st.active && <p className="muted" style={{ fontSize: 12.5 }}>Paused. No alerts until you switch it back on.</p>}
    </div>
  );
}

