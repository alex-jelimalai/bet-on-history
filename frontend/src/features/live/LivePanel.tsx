import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../../api/endpoints';
import type { LiveStrategy, Mark, RadarRow, Signal } from '../../api/types';
import { BellIcon, BoltIcon, CheckIcon, ClockIcon, PlusIcon, RadioIcon } from '../../components/Icons';
import { useReference } from '../../components/Reference';
import { EmptyState } from '../../components/Results';
import { FormInfo } from '../../components/FormInfo';
import { useConfirm } from '../../components/Confirm';
import { useToast } from '../../components/Toasts';
import { countdown, dayLocal, money, odds, plClass, shortDay, signed, timeLocal } from '../../lib/format';
import { describePattern, LEADS, leadLabel, marketLabel, needText, roundText, teamPick, triggerText } from '../../lib/text';
import { msgs, useT } from '../../i18n';
import { makePattern } from '../auto/AutoPanel';
import { useSim } from '../SimContext';
import { DAY } from './useLive';

const HOUR = 3600000;
export const domId = (s: string) => s.replace(/[^A-Za-z0-9]/g, '-');

export function LivePanel() {
  const { meta, catalogue, isLocked } = useReference();
  const sim = useSim();
  const L = sim.live;
  const toast = useToast();
  const confirm = useConfirm();
  const qc = useQueryClient();
  const t = useT();
  const T = t.live;
  const label = L.season?.label ?? catalogue.liveSeason?.label ?? '';
  const synthetic = L.season ? L.season.synthetic : catalogue.dataset?.synthetic ?? false;
  const board = L.board;
  const canDesk = typeof Notification !== 'undefined';

  const week = board ? board.seasonWeek
    : L.season ? Math.max(0, Math.floor((L.clock - Date.parse(L.season.firstKickoff)) / (7 * DAY)) + 1) : 0;

  const markMut = useMutation({
    mutationFn: ({ id, mark }: { id: string; mark: Mark | null }) => (mark ? api.mark(id, mark) : api.unmark(id)),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['board'] }),
    onError: (e) => toast({ title: msgs().live.updateFailed, body: (e as Error).message })
  });
  const patchMut = useMutation({
    mutationFn: ({ id, active }: { id: number; active: boolean }) => api.patchLive(id, { active }),
    onSuccess: L.refresh
  });
  const removeMut = useMutation({
    mutationFn: (id: number) => api.deleteLive(id),
    onSuccess: L.refresh,
    onError: (e) => toast({ title: msgs().live.removeFailed, body: (e as Error).message })
  });
  async function remove(st: LiveStrategy) {
    const ok = await confirm({
      title: T.removeTitle(st.name),
      body: T.removeText + (st.savedStrategyId != null ? T.removeSavedNote : ''),
      action: T.removeAction
    });
    if (ok) removeMut.mutate(st.id);
  }

  async function sample() {
    try {
      const name = T.sampleName;
      await api.createLive({
        name,
        competitions: ['EPL', 'UCL', 'UEL'].filter((c) => !isLocked(c)),
        teams: ['man-city', 'arsenal', 'liverpool', 'man-united', 'newcastle', 'tottenham', 'chelsea', 'aston-villa'],
        patterns: [0, 2, 5].filter((i) => meta.presets[i]).map((i) => makePattern(meta.presets[i].pattern)),
        clock: new Date(L.clock).toISOString()
      });
      toast({ title: T.sampleLive(name), body: T.sampleText(leadLabel(L.lead)) });
      L.refresh();
    } catch (e) {
      toast({ title: T.sampleFailed, body: (e as Error).message });
    }
  }

  async function nextAlert() {
    try {
      const res = await api.nextAlert(L.clock, L.lead);
      if (res.clock) L.setClock(Date.parse(res.clock));
      else toast({ title: T.noAhead, body: T.noAheadText });
    } catch (e) {
      toast({ title: T.lookFailed, body: (e as Error).message });
    }
  }

  function backToNow() {
    if (Date.now() < L.clock) toast({ title: T.clockReset, body: T.clockResetText });
    L.setClock(Date.now());
  }

  async function toggleDesktop() {
    if (typeof Notification === 'undefined') return;
    if (L.desktop) { L.setDesktop(false); return; }
    const p = await Notification.requestPermission();
    L.setDesktop(p === 'granted');
    toast(p === 'granted' ? { title: T.desktopOn, body: T.desktopOnText }
      : { title: T.desktopBlocked, body: T.desktopBlockedText });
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
      <div className="eyebrow">{T.eyebrow}</div><h2>{T.title(label)}</h2>
      <p>{T.intro + (synthetic ? T.introSynthetic(label) : '') + (L.demoClock ? T.introDemo : '')}</p>
    </div></div>
  );

  const clockBar = (
    <div className="clock">
      <span className="ico"><ClockIcon /></span>
      <div className="when">
        <strong>{dayLocal(L.clock) + ', ' + timeLocal(L.clock)}</strong>
        <span>{L.demoClock ? T.demoWeek(week, label) : T.week(week, label)}</span>
      </div>
      <span className="spacer"></span>
      <label>{T.alertMe}
        <select className="select" value={L.lead} onChange={(e) => L.setLead(Number(e.target.value))}>
          {LEADS.map((ms) => <option key={ms} value={ms}>{T.before(leadLabel(ms))}</option>)}
        </select>
      </label>
      {L.demoClock && (
        <>
          <button type="button" className="btn" onClick={() => L.setClock(L.clock + HOUR)}>{T.plusHour}</button>
          <button type="button" className="btn" onClick={() => L.setClock(L.clock + DAY)}>{T.plusDay}</button>
          <button type="button" className="btn btn-primary" disabled={!L.hasStrategies} onClick={nextAlert}><BellIcon />{T.skipNext}</button>
          <button type="button" className="btn" onClick={backToNow}>{T.backToNow}</button>
        </>
      )}
      {canDesk && <button type="button" className="btn" onClick={toggleDesktop}>{L.desktop ? T.desktopOn : T.enableDesktop}</button>}
    </div>
  );

  if (!L.hasStrategies) {
    return (
      <>
        {intro}{clockBar}
        <EmptyState icon={<RadioIcon />} title={T.noStrategies} text={T.noStrategiesText}>
          <div className="row" style={{ justifyContent: 'center' }}>
            <button type="button" className="btn" onClick={() => sim.setTab('auto')}>{T.gotoAuto}</button>
            <button type="button" className="btn btn-primary" onClick={sample}><BoltIcon />{T.trySample}</button>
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
      {!board && <p className="muted">{T.loadingAlerts}</p>}
      <div className="split">
        <div className="stack">
          <div className="card">
            <div className="card-head"><h3>{T.alerts}</h3><span className="spacer"></span><span className="muted" style={{ fontSize: 12.5 }}>{T.localTime}</span></div>
            <div className="feed">
              {feed(T.betNow, 'due', groups.due, T.betNowEmpty)}
              {groups.inplay.length > 0 && feed(T.inPlay, '', groups.inplay, '')}
              {feed(T.comingUp, '', groups.upcoming, T.comingUpEmpty)}
              {settled.length > 0 && feed(T.settled, '', settled, '')}
            </div>
          </div>
        </div>
        <div className="stack sticky">
          {L.strategies.map((st) => (
            <StrategyCard key={st.id} st={st} sigs={sigs} marks={marks} clock={L.clock} rows={board?.radar[String(st.id)] ?? []}
              onToggle={() => patchMut.mutate({ id: st.id, active: !st.active })}
              onEdit={() => sim.openEditLive(st)} onRemove={() => remove(st)} />
          ))}
          <button type="button" className="btn btn-block" onClick={() => sim.setTab('auto')}><PlusIcon />{T.buildAnother}</button>
        </div>
      </div>
    </>
  );
}

function SignalRow({ s, mark, clock, stratName, onMark }: { s: Signal; mark: Mark | undefined; clock: number; stratName: string; onMark: (id: string, m: Mark | null) => void }) {
  const g = s.game;
  const { compName, meta } = useReference();
  const t = useT();
  const T = t.live, R = t.results;
  let when;
  if (s.state === 'settled') when = <><b>{T.ft}</b><span>{shortDay(g.kickoff)}</span></>;
  else if (s.state === 'inplay') when = <><b>{T.liveNow}</b><span>{timeLocal(g.kickoff)}</span></>;
  else when = <><b>{timeLocal(g.kickoff)}</b><span>{shortDay(g.kickoff)}</span></>;
  let acts = null, pill = null;
  if (s.state === 'settled') {
    if (mark === 'PLACED') {
      pill = <span className="state-pill placed">{T.placed}</span>;
      acts = <span className={plClass(s.pl ?? 0)} style={{ fontWeight: 700 }}>{s.won ? R.wonAmount(signed(s.pl ?? 0)) : R.lostAmount(signed(s.pl ?? 0))}</span>;
    } else {
      acts = <span className="muted" style={{ fontSize: 12.5 }}>{s.won ? T.notPlacedWon(signed(s.pl ?? 0)) : T.notPlacedLost(money(s.stake))}</span>;
    }
  } else if (mark === 'PLACED') {
    pill = <span className="state-pill placed"><CheckIcon />{T.placed}</span>;
    acts = <button type="button" className="btn btn-sm btn-ghost" onClick={() => onMark(s.id, null)}>{T.undo}</button>;
  } else if (s.state !== 'inplay') {
    pill = s.state === 'upcoming'
      ? <span className="state-pill"><BellIcon />{T.alertIn(countdown(Date.parse(s.notifyAt) - clock))}</span>
      : <span className="state-pill">{T.kickoffIn(countdown(Date.parse(g.kickoff) - clock))}</span>;
    acts = (
      <>
        <button type="button" className="btn btn-sm btn-ghost" onClick={() => onMark(s.id, 'DISMISSED')}>{t.common.dismiss}</button>
        <button type="button" className="btn btn-sm btn-primary" onClick={() => onMark(s.id, 'PLACED')}><CheckIcon />{T.iPlaced}</button>
      </>
    );
  }
  return (
    <div className={'signal ' + (s.state === 'due' && mark !== 'PLACED' ? 'due' : '')} id={'sig-' + domId(s.id)}>
      <div className="when-box">{when}</div>
      <div className="sig-main">
        <div className="fx-line">
          <div className="fx">
            {s.home ? <><em>{g.home.name}</em>{R.vs('', g.away.name)}</> : <>{R.vs(g.home.name, '')}<em>{g.away.name}</em></>}
            {s.state === 'settled' && g.homeGoals != null && <> <span className="num">{g.homeGoals + '-' + g.awayGoals}</span></>}
          </div>
          <FormInfo home={g.home.name} away={g.away.name} date={shortDay}
            queryKey={['live-form', g.id, clock]} load={() => api.liveForm(g.id, clock)} />
        </div>
        <div className="why">{(stratName ? stratName + ': ' : '') + triggerText(meta, s.team.name, s.pattern) + ', ' + compName(g.competition) + (g.stage === 'LEAGUE' ? '' : ', ' + roundText(g))}</div>
        <div className="rec">
          <span className="pick-pill">{teamPick(s.team.name, s.pattern.bet) + ' · ' + marketLabel(meta, s.market) + ' @ ' + odds(s.odds)}</span>
          <span className="muted">{T.stakeReturns(money(s.stake), money(s.stake * s.odds))}</span>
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
  const T = useT().live;
  const P = useT().plans;
  const navigate = useNavigate();
  const mine = sigs.filter((s) => s.strategyId === st.id);
  const alerts = mine.filter((s) => Date.parse(s.notifyAt) <= clock).length;
  const placed = mine.filter((s) => marks[s.id] === 'PLACED');
  let pl = 0;
  placed.forEach((s) => { if (s.state === 'settled') pl += s.pl ?? 0; });
  return (
    <div className="card strat">
      <div className="strat-top">
        <span className={'live-dot' + (st.active && !st.locked ? '' : ' paused')}></span><h3>{st.name}</h3>
        <button type="button" className="switch" role="switch" aria-checked={st.active} aria-label={T.onOff} onClick={onToggle}></button>
      </div>
      {st.locked && (
        <div className="notice">
          <span className="ic">!</span>
          <div>{P.lockedLive} <button type="button" className="btn btn-sm btn-primary" onClick={() => navigate('/plans')}>{P.seePlans}</button></div>
        </div>
      )}
      <div className="strat-rules">
        {st.patterns.filter((p) => p.on).map((p) => <div key={p.id}>{describePattern(meta, p) + ', ' + money(p.stake)}</div>)}
      </div>
      <div className="strat-stats">
        <div><span>{T.statAlerts}</span><strong>{alerts}</strong></div>
        <div><span>{T.statPlaced}</span><strong>{placed.length}</strong></div>
        <div><span>{T.statPl}</span><strong className={plClass(pl)}>{signed(pl)}</strong></div>
      </div>
      <div>
        <div className="label" style={{ marginBottom: 6 }}>{T.radar}</div>
        <div className="radar">
          {rows.length ? rows.map((r) => {
            let status;
            if (!r.next) status = <span className="status muted">{T.seasonOver}</span>;
            else if (r.waits) status = <span className="status muted" title={T.waitsTitle}>{T.waitsOn(compShort(r.waits.competition), shortDay(r.waits.kickoff))}</span>;
            else if (r.otherSide) status = <span className="status muted" title={T.otherSideTitle}>{T.otherSide}</span>;
            else if (r.fires.length) status = <span className="status fire"><BoltIcon /> {T.fires}</span>;
            else if (r.closest) {
              const p = st.patterns[r.closest.pattern];
              const need = r.closest.need, n = p ? p.n : need;
              status = (
                <span className="status muted">
                  <span className="meter" aria-hidden="true">{Array.from({ length: n }, (_, i) => <i key={i} className={i < n - need ? 'on' : ''}></i>)}</span>
                  {needText(meta, p ? p.trigger : '', need)}
                </span>
              );
            } else status = <span className="status muted">{T.noMatch}</span>;
            const nx = r.next ? (r.next.home.code === r.team.code ? T.nextHome(r.next.away.name) : T.nextAway(r.next.home.name)) + ', ' + compShort(r.next.competition) + ', ' + shortDay(r.next.kickoff) : '';
            return (
              <div className="radar-row" key={r.team.code}>
                <div style={{ minWidth: 0 }}><strong>{r.team.name}</strong><div className="nx">{nx}</div></div>{status}
              </div>
            );
          }) : <p className="muted">{st.teams.length ? T.noTeamsInComps : T.noTeams}</p>}
        </div>
      </div>
      <div className="strat-acts">
        <button type="button" className="btn btn-sm" onClick={onEdit}>{T.editScope}</button>
        <button type="button" className="btn btn-sm btn-danger" onClick={onRemove}>{T.removeAction}</button>
      </div>
      {!st.active && <p className="muted" style={{ fontSize: 12.5 }}>{T.paused}</p>}
    </div>
  );
}

