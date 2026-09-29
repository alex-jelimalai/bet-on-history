import { useQuery } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { api } from '../../api/endpoints';
import { useEntrants } from '../../api/queries';
import { teamName } from '../../api/teams';
import type { FixturePreview, MarketId, Scope } from '../../api/types';
import { CheckIcon, ChartIcon, CoinIcon, FormIcon, PlayIcon, XIcon } from '../../components/Icons';
import { BalanceChart, Sparkline } from '../../components/LineChart';
import { CompTag, useReference } from '../../components/Reference';
import { Bars, Howto, Notice, Notices, Step, Tiles } from '../../components/Results';
import { CompetitionChips, SeasonSeg, TeamPicker } from '../../components/ScopePicker';
import { dateUTC, dayUTC, initials, money, money0, num, odds, ordinal, plClass, plural, signed } from '../../lib/format';
import { groupBy } from '../../lib/group';
import { scopeTeams } from '../../lib/scope';
import { firstLegText, marketLabel, marketName, pickText, teamsSummary, tieText } from '../../lib/text';
import { useSim } from '../SimContext';
import { FormColumn } from './FormColumn';
import type { LogEntry, ManualState } from './types';

const KEYS: Record<string, MarketId> = { '1': '1', x: 'X', '2': '2', o: 'O', u: 'U' };

export function ManualPanel({ initialScope }: { initialScope: Scope }) {
  const [M, setM] = useState<ManualState>(() => ({
    scope: initialScope, bankroll: 1000, stake: 10, phase: 'setup', games: [], idx: 0, pick: null,
    current: '10', reveal: null, log: [], balance: 1000, endedEarly: false
  }));
  const [error, setError] = useState<string | null>(null);

  async function start() {
    setError(null);
    try {
      const res = await api.scopeFixtures(M.scope);
      if (!res.fixtures.length) return;
      setM((m) => ({ ...m, phase: 'play', games: res.fixtures, idx: 0, pick: null, reveal: null, log: [], balance: m.bankroll, endedEarly: false, current: String(m.stake) }));
      window.scrollTo?.(0, 0);
    } catch (e) {
      setError((e as Error).message);
    }
  }

  return (
    <>
      {error && <Notice>{error}</Notice>}
      {M.phase === 'setup' && <ManualSetup M={M} setM={setM} onStart={start} />}
      {M.phase === 'play' && <ManualPlay M={M} setM={setM} />}
      {M.phase === 'done' && <ManualDone M={M} setM={setM} onStart={start} />}
    </>
  );
}

type Props = { M: ManualState; setM: React.Dispatch<React.SetStateAction<ManualState>> };

function ManualSetup({ M, setM, onStart }: Props & { onStart: () => void }) {
  const sc = M.scope;
  const entrants = useEntrants(sc.season);
  const teams = scopeTeams(sc, entrants.data);
  const preview = useQuery({
    queryKey: ['bt-preview', sc, []],
    queryFn: () => api.backtestPreview(sc, []),
    enabled: teams.length > 0
  });
  const games = teams.length ? preview.data?.gamesInScope ?? 0 : 0;
  const ok = games > 0 && M.bankroll > 0 && M.stake > 0;
  const setScope = (s: Scope) => setM((m) => ({ ...m, scope: s }));
  const [bankrollText, setBankrollText] = useState(String(M.bankroll));
  const [stakeText, setStakeText] = useState(String(M.stake));
  useEffect(() => setBankrollText(String(M.bankroll)), [M.bankroll]);
  useEffect(() => setStakeText(String(M.stake)), [M.stake]);

  return (
    <>
      <div className="intro"><div>
        <div className="eyebrow">Manual play</div><h2>Bet a season, one game at a time</h2>
        <p>Pick the competitions and clubs to follow. Each of their games appears in date order with both sides' recent form and the prices on offer. Form counts every competition a club plays in, so a midweek European game shows up before the weekend league game. Choose a market and a stake, or skip the game. The result shows once you commit.</p>
      </div></div>
      <div className="setup-wrap">
        <div className="card">
          <Step n={1} done={sc.competitions.length > 0} title="Competitions" hint="pick one or more to bet on">
            <CompetitionChips scope={sc} entrants={entrants.data} onChange={setScope} />
          </Step>
          <Step n={2} done title="Season"><SeasonSeg scope={sc} onChange={setScope} /></Step>
          <Step n={3} done={teams.length > 0} title="Teams" hint={teams.length ? plural(teams.length, 'club', 'clubs') + ' picked' : 'pick one or more'}>
            <TeamPicker scope={sc} entrants={entrants.data} onChange={setScope} seasonLabel={sc.season} />
          </Step>
          <Step n={4} done={ok} title="Money" hint="your starting bankroll and usual stake">
            <div className="grid-2">
              <div className="field">
                <label htmlFor="m-bankroll">Starting bankroll</label>
                <div className="money"><span>$</span>
                  <input className="input num" id="m-bankroll" type="number" min="10" step="10" value={bankrollText}
                    onChange={(e) => setBankrollText(e.target.value)}
                    onBlur={() => setM((m) => ({ ...m, bankroll: Math.max(0, Math.round(Number(bankrollText) || 0)) }))} />
                </div>
                <div className="quick">
                  {[500, 1000, 5000].map((v) => (
                    <button key={v} type="button" aria-pressed={M.bankroll === v} onClick={() => setM((m) => ({ ...m, bankroll: v }))}>{money0(v)}</button>
                  ))}
                </div>
              </div>
              <div className="field">
                <label htmlFor="m-stake">Default stake per game</label>
                <div className="money"><span>$</span>
                  <input className="input num" id="m-stake" type="number" min="1" step="1" value={stakeText}
                    onChange={(e) => setStakeText(e.target.value)}
                    onBlur={() => setM((m) => ({ ...m, stake: Math.max(0, Math.round((Number(stakeText) || 0) * 100) / 100) }))} />
                </div>
                <div className="quick">
                  {[5, 10, 25, 50].map((v) => (
                    <button key={v} type="button" aria-pressed={M.stake === v} onClick={() => setM((m) => ({ ...m, stake: v }))}>{money0(v)}</button>
                  ))}
                </div>
              </div>
            </div>
            <p className="muted" style={{ marginTop: 8, fontSize: 12.5 }}>You can change the stake on every game as you go.</p>
          </Step>
          <div className="start-bar">
            <div className="what">
              <strong>{games ? plural(games, 'game', 'games') + ' to call' : 'Nothing to play yet'}</strong>
              <span>{teams.length ? teamsSummary(teams.map(teamName)) + ', ' + sc.season : 'Pick at least one team to build a fixture list'}</span>
            </div>
            <button type="button" className="btn btn-primary btn-lg" disabled={!ok} onClick={onStart}><PlayIcon />Start simulation</button>
          </div>
        </div>
        <div className="card">
          <h3 style={{ marginBottom: 14 }}>How it works</h3>
          <div className="howto">
            <Howto icon={<FormIcon />} title="Read the form" text="The last five results for both sides in every competition, with scores, venue and table position." />
            <Howto icon={<CoinIcon />} title="Pick a market" text="1, X or 2 for the result, 1X, 12 or X2 for double chance, or over and under 2.5 goals." />
            <Howto icon={<CheckIcon />} title="Stake or skip" text="Set any stake up to your balance, or skip games you have no view on." />
            <Howto icon={<ChartIcon />} title="See where you ended" text="A season summary with your balance curve and every call you made." />
          </div>
          <div className="notice info" style={{ marginTop: 16 }}>
            <span className="ic">i</span>
            <div>Keyboard: <b>1</b>, <b>X</b>, <b>2</b>, <b>O</b>, <b>U</b> pick a market, <b>S</b> skips, <b>Enter</b> places the bet or moves on.</div>
          </div>
        </div>
      </div>
    </>
  );
}

function stakeValue(current: string): number {
  const v = parseFloat(current);
  return isFinite(v) ? Math.round(v * 100) / 100 : 0;
}

/* Table position and points per game belong to this fixture's competition:
   the league table, the European group, or none once a tie is a knockout. */
function Side({ p, which, following }: { p: FixturePreview; which: 'home' | 'away'; following: boolean }) {
  const f = p.fixture, side = p[which], home = which === 'home';
  let meta: string;
  if (f.stage === 'LEAGUE') meta = side.played ? ordinal(side.position ?? 0) + ' in table, ' + num(side.ppg, 2) + ' pts per game' : 'First game of the season';
  else if (f.stage === 'GROUP') meta = side.played ? ordinal(side.position ?? 0) + ' in Group ' + f.groupLabel + ', ' + num(side.ppg, 2) + ' pts per game' : 'First group game';
  else meta = num(side.ppg, 2) + ' pts per game in this competition';
  const venue = f.neutral ? 'Neutral venue' : home ? 'Home' : 'Away';
  return (
    <div className={'side ' + which}>
      <div className="crest" aria-hidden="true">{initials(side.team.name)}</div>
      <div className="name">{side.team.name}</div>
      <div className="meta">{venue + ', ' + meta}</div>
      {following && <span className="yours">Following</span>}
    </div>
  );
}

function ManualPlay({ M, setM }: Props) {
  const { meta, compName } = useReference();
  const sim = useSim();
  const f = M.games[M.idx];
  const total = M.games.length;
  const preview = useQuery({ queryKey: ['preview', f.id], queryFn: () => api.preview(f.id), staleTime: Infinity });
  const next = M.games[M.idx + 1];
  useQuery({ queryKey: ['preview', next?.id], queryFn: () => api.preview(next.id), enabled: !!next, staleTime: Infinity });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const rv = M.reveal;
  const st = stakeValue(M.current);
  const canPlace = !!M.pick && st > 0 && st <= M.balance + 1e-9 && !busy && !!preview.data;

  const priceOf = (id: MarketId) => preview.data?.markets.find((x) => x.id === id)?.price ?? 0;

  async function commit(bet: boolean) {
    if (M.reveal || busy || (bet && !canPlace)) return;
    setBusy(true); setError(null);
    try {
      const res = await api.reveal(f.id, bet ? M.pick : null, bet ? st : null);
      setM((m) => {
        const balance = res.bet ? Math.round((m.balance + res.bet.pl) * 100) / 100 : m.balance;
        const e: LogEntry = { type: res.bet ? 'bet' : 'skip', f, reveal: res, bet: res.bet, bal: balance };
        return { ...m, balance, log: m.log.concat(e), reveal: e };
      });
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  function nextGame() {
    setM((m) => {
      if (!m.reveal) return m;
      if (m.idx + 1 >= m.games.length || m.balance <= 0) return { ...m, phase: 'done', endedEarly: m.idx + 1 < m.games.length };
      const current = Number(m.current) > m.balance ? String(Math.floor(m.balance)) : m.current;
      return { ...m, idx: m.idx + 1, pick: null, reveal: null, current };
    });
  }

  /* The latest handlers, read by a listener that is only bound once. */
  const handlers = useRef({ commit, nextGame });
  handlers.current = { commit, nextGame };
  useEffect(() => {
    function onKey(ev: KeyboardEvent) {
      if (sim.tab !== 'manual' || sim.modalOpen || ev.metaKey || ev.ctrlKey || ev.altKey) return;
      const target = ev.target as HTMLElement | null;
      const tag = target && target.tagName ? target.tagName.toLowerCase() : '';
      const typing = tag === 'input' || tag === 'select' || tag === 'textarea';
      if (ev.key === 'Enter') {
        const action = target?.getAttribute?.('data-action');
        if (tag === 'button' && action !== 'm-place' && action !== 'm-next') return;
        ev.preventDefault();
        if (M.reveal) handlers.current.nextGame(); else handlers.current.commit(true);
        return;
      }
      if (typing || M.reveal) return;
      const k = ev.key.toLowerCase();
      if (KEYS[k]) setM((m) => ({ ...m, pick: KEYS[k] }));
      else if (k === 's') handlers.current.commit(false);
    }
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [sim.tab, sim.modalOpen, M.reveal, setM]);

  const p = preview.data;
  const winning = rv ? rv.reveal.winningMarkets : [];
  const diff = M.balance - M.bankroll;
  const bets = M.log.filter((e) => e.type === 'bet');
  const won = bets.filter((e) => e.bet?.won).length;
  const skipped = M.log.length - bets.length;
  const last = M.idx + 1 >= total || M.balance <= 0;
  const following = (code: string) => M.scope.teams.includes(code);

  let revealBox = null;
  if (rv) {
    const cls = rv.type === 'skip' ? 'skip' : rv.bet?.won ? 'win' : 'lose';
    let title: string, text: string;
    if (rv.type === 'skip' || !rv.bet) {
      title = 'Game skipped';
      text = f.home.name + ' ' + rv.reveal.homeGoals + '-' + rv.reveal.awayGoals + ' ' + f.away.name + '. Winning markets are ticked above.';
    } else if (rv.bet.won) {
      title = 'Won ' + signed(rv.bet.pl);
      text = 'Your ' + marketLabel(meta, rv.bet.market) + ' at ' + odds(rv.bet.odds) + ' returned ' + money(rv.bet.stake * rv.bet.odds) + '.';
    } else {
      title = 'Lost ' + signed(rv.bet.pl);
      text = 'Your ' + marketLabel(meta, rv.bet.market) + ' at ' + odds(rv.bet.odds) + ' did not land.';
    }
    if (rv.reveal.tie) text += ' ' + tieText(rv.reveal.tie);
    if (M.balance <= 0) text += ' Your bankroll is empty.';
    revealBox = (
      <div className={'reveal ' + cls}>
        <span className="icon" aria-hidden="true">{cls === 'win' ? <CheckIcon /> : cls === 'lose' ? <XIcon /> : '»'}</span>
        <div className="txt"><strong>{title}</strong><span>{text}</span></div>
        <button type="button" className="btn btn-primary btn-lg" data-action="m-next" onClick={nextGame}>{last ? 'See results' : 'Next game'} <span className="kbd">&#8629;</span></button>
      </div>
    );
  }

  return (
    <div className="split">
      <div className="stack">
        <div className="card match">
          <div className="match-top">
            <span className="pill">{compName(f.competition)}</span><span>{f.roundLabel}</span><span>{dayUTC(f.kickoff)}</span>
            {p?.firstLeg && <span>{firstLegText(p.firstLeg)}</span>}
            <span className="spacer"></span><span className="num"><b>{'Game ' + (M.idx + 1)}</b>{' of ' + total}</span>
          </div>
          <div className="progress"><span style={{ width: ((M.idx + (rv ? 1 : 0)) / total * 100).toFixed(1) + '%' }}></span></div>
          {!p ? <div className="empty-note" style={{ padding: 24 }}>{preview.isError ? 'This game could not be loaded.' : 'Loading the game.'}</div> : (
            <>
              <div className="fixture">
                <Side p={p} which="home" following={following(f.home.code)} />
                <div className="vs">
                  {rv ? <><div className="score">{rv.reveal.homeGoals + ' : ' + rv.reveal.awayGoals}</div><div className="ft">FULL TIME</div></> : <div className="v">VS</div>}
                </div>
                <Side p={p} which="away" following={following(f.away.code)} />
              </div>
              <div className="form-grid">
                <div className="form-note">Last five games in any competition, most recent first</div>
                <FormColumn side={p.home} following={following(f.home.code)} />
                <FormColumn side={p.away} following={following(f.away.code)} />
              </div>
              <div className="markets">
                {meta.marketGroups.map((g) => (
                  <div key={g.title}>
                    <div className="mgroup-title">{g.title}</div>
                    <div className={'mgrid' + (g.ids.length === 2 ? ' two' : '')}>
                      {g.ids.map((id) => {
                        const mk = meta.markets.find((x) => x.id === id);
                        const picked = rv ? rv.bet?.market === id : M.pick === id;
                        let cls = 'mkt';
                        if (rv) cls += winning.includes(id) ? ' hit' : ' miss';
                        if (rv && picked) cls += ' picked';
                        return (
                          <button key={id} type="button" className={cls} aria-pressed={!rv && picked} disabled={!!rv}
                            onClick={() => setM((m) => (m.reveal ? m : { ...m, pick: m.pick === id ? null : id }))}>
                            <span className="lbl">{mk?.label ?? id}</span>
                            <span className="desc">{pickText(f.home.name, f.away.name, id)}</span>
                            <span className="odds">{odds(priceOf(id))}</span>
                            {mk?.key && <span className="key">{mk.key.toUpperCase()}</span>}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            </>
          )}
          {error && <div style={{ padding: '0 18px 12px' }}><Notice>{error}</Notice></div>}
          {!rv ? (
            <div className="betbar">
              <div className="field">
                <label htmlFor="m-now">Stake on this game</label>
                <div className="money"><span>$</span>
                  <input className="input num" id="m-now" type="number" min="1" step="1" value={M.current}
                    onChange={(e) => { const v = e.target.value; setM((m) => ({ ...m, current: v })); }} />
                </div>
                <div className="quick">
                  {[5, 10, 25, 50, 100].map((v) => (
                    <button key={v} type="button" aria-pressed={st === v} onClick={() => setM((m) => ({ ...m, current: String(v) }))}>{money0(v)}</button>
                  ))}
                </div>
              </div>
              <div className="ret">
                {st > M.balance + 1e-9 ? <span className="loss">{'That is more than your balance of ' + money(M.balance) + '.'}</span>
                  : !M.pick ? 'Pick a market to see your potential return.'
                    : <>Potential return<br /><strong className="num">{money(st * priceOf(M.pick))}</strong> <span className="muted">{'(' + signed(st * (priceOf(M.pick) - 1)) + ' profit)'}</span></>}
              </div>
              <div className="acts">
                <button type="button" className="btn btn-lg" disabled={busy} onClick={() => commit(false)}>Skip <span className="kbd">S</span></button>
                <button type="button" className="btn btn-primary btn-lg" data-action="m-place" disabled={!canPlace} onClick={() => commit(true)}>Place bet <span className="kbd">&#8629;</span></button>
              </div>
            </div>
          ) : revealBox}
        </div>
      </div>
      <div className="stack sticky">
        <div className="card wallet">
          <div className="label">Balance</div><div className="big">{money(M.balance)}</div>
          <span className="delta">{signed(diff) + ' since start'}</span>
          <div className="spark"><Sparkline values={[M.bankroll].concat(bets.map((b) => b.bal))} /></div>
          <div className="wallet-stats">
            <div><span>Bets</span><strong>{bets.length}</strong></div>
            <div><span>Won</span><strong>{won}</strong></div>
            <div><span>Skipped</span><strong>{skipped}</strong></div>
          </div>
        </div>
        <div className="card">
          <div className="card-head"><h3>Your slip</h3><span className="spacer"></span>
            <button type="button" className="btn btn-sm" onClick={() => setM((m) => ({ ...m, phase: 'done', endedEarly: m.log.length < m.games.length }))}>End simulation</button>
          </div>
          {!M.log.length ? <p className="muted" style={{ fontSize: 13 }}>Your bets and skips will stack up here.</p> : (
            <div className="slip-list">{M.log.slice().reverse().map((e, i) => <Slip key={M.log.length - i} e={e} />)}</div>
          )}
        </div>
      </div>
    </div>
  );
}

function Slip({ e }: { e: LogEntry }) {
  const { meta } = useReference();
  const f = e.f, r = e.reveal;
  const fixture = <>{f.home.name + ' v ' + f.away.name} <CompTag code={f.competition} /></>;
  if (!e.bet) {
    return (
      <div className="slip"><span className="bar"></span>
        <div className="t"><strong>{fixture}</strong><span>{'Skipped, ended ' + r.homeGoals + '-' + r.awayGoals}</span></div>
        <div className="v muted">$0.00</div>
      </div>
    );
  }
  const b = e.bet;
  return (
    <div className={'slip ' + (b.won ? 'win' : 'lose')}><span className="bar"></span>
      <div className="t"><strong>{fixture}</strong>
        <span>{marketLabel(meta, b.market) + ' at ' + odds(b.odds) + ', ' + money(b.stake) + ' staked, ' + (b.won ? 'won' : 'lost')}</span>
      </div>
      <div className={'v ' + plClass(b.pl)}>{signed(b.pl)}</div>
    </div>
  );
}

function ManualDone({ M, setM, onStart }: Props & { onStart: () => void }) {
  const { meta, compName, catalogue } = useReference();
  const entrants = useEntrants(M.scope.season);
  const bets = M.log.filter((e) => e.bet) as (LogEntry & { bet: NonNullable<LogEntry['bet']> })[];
  const summary = useQuery({
    queryKey: ['summary', M.bankroll, bets.map((b) => b.f.id + ':' + b.bet.market + ':' + b.bet.stake)],
    queryFn: () => api.summary(M.bankroll, bets.map((b) => ({ stake: b.bet.stake, odds: b.bet.odds, won: b.bet.won, pl: b.bet.pl })))
  });
  const r = summary.data;
  const skipped = M.log.length - bets.length;
  const unplayed = M.games.length - M.log.length;
  const profit = r ? r.profit : Math.round((M.balance - M.bankroll) * 100) / 100;
  const verdict = profit > 0 ? 'You finished ' + signed(profit) + ' up' : profit < 0 ? 'You finished ' + signed(profit) + ' down' : 'You broke even';
  const flat = bets.map((b) => ({ ...b.bet, comp: b.f.competition }));
  const byComp = groupBy(flat, (b) => b.comp, compName).sort((a, b) => b.pl - a.pl);

  return (
    <>
      <div className="intro">
        <div>
          <div className="eyebrow">{M.endedEarly ? 'Simulation ended early' : 'Season complete'}</div><h2>{verdict}</h2>
          <p>{teamsSummary(scopeTeams(M.scope, entrants.data).map(teamName)) + ', ' + M.scope.season + '. You called ' + plural(M.log.length, 'game', 'games') + ' of ' + M.games.length +
            (unplayed ? ', leaving ' + unplayed + ' unplayed' : '') + '.' + (catalogue.dataset.synthetic ? ' All fixtures and prices are synthetic.' : '')}</p>
        </div>
        <span className="spacer"></span>
        <div className="row">
          <button type="button" className="btn" onClick={() => setM((m) => ({ ...m, phase: 'setup' }))}>Change setup</button>
          <button type="button" className="btn btn-primary" onClick={onStart}><PlayIcon />Play again</button>
        </div>
      </div>
      {r && <Notices r={r} />}
      {M.balance <= 0 && <Notice><strong>Bankroll empty.</strong> The run stopped when your balance reached zero.</Notice>}
      {r ? (
        <div className="card hero-result">
          <div className="headline">
            <span className="label">Profit or loss</span>
            <div className={'big ' + plClass(r.profit)}>{signed(r.profit)}</div>
            <div className="caption">{'From ' + money(M.bankroll) + ' to '}<b>{money(r.final)}</b></div>
          </div>
          <Tiles r={r} skipped={skipped} />
        </div>
      ) : <div className="card"><p className="muted">{summary.isError ? 'The summary could not be loaded.' : 'Adding it up.'}</p></div>}
      {r && r.n > 0 && (
        <>
          <div className="card">
            <div className="card-head"><h3>Your balance, bet by bet</h3><span className="spacer"></span><a className="btn btn-ghost btn-sm" href="#m-ledger">Table view</a></div>
            <BalanceChart height={250} base={M.bankroll} label="Balance after each bet" points={r.equity}
              xLabels={r.equity.length > 2 ? [0, Math.round((r.equity.length - 1) / 2), r.equity.length - 1] : [0, r.equity.length - 1]}
              xLabel={(i) => (i === 0 ? 'Start' : 'Bet ' + i)}
              tip={(i) => {
                if (i === 0) return <><strong>Start</strong><div className="r">Balance <b>{money(r.equity[0])}</b></div></>;
                const b = bets[i - 1];
                return (
                  <>
                    <strong>{'Bet ' + i + ', ' + dateUTC(b.f.kickoff)}</strong>
                    <div className="muted" style={{ marginBottom: 4 }}>{b.f.home.name + ' v ' + b.f.away.name + ', ' + compName(b.f.competition)}</div>
                    <div className="r">Pick <b>{marketLabel(meta, b.bet.market) + ' at ' + odds(b.bet.odds)}</b></div>
                    <div className="r">Result <b className={plClass(b.bet.pl)}>{(b.bet.won ? 'Won ' : 'Lost ') + signed(b.bet.pl)}</b></div>
                    <div className="r">Balance <b>{money(r.equity[i])}</b></div>
                  </>
                );
              }} />
          </div>
          <div className="card">
            <div className="card-head"><h3>Where the money came from</h3><span className="spacer"></span><span className="muted" style={{ fontSize: 12.5 }}>by market you backed</span></div>
            <Bars groups={groupBy(flat, (b) => b.market, (k) => k).sort((a, b) => b.pl - a.pl)} label={(g) => marketLabel(meta, g.key) + ', ' + marketName(meta, g.key)} />
          </div>
          {byComp.length > 1 && (
            <div className="card"><div className="card-head"><h3>By competition</h3></div><Bars groups={byComp} label={(g) => g.label} /></div>
          )}
        </>
      )}
      <div className="card" id="m-ledger">
        <div className="card-head"><h3>Every game</h3></div>
        <div className="table-wrap">
          <table>
            <thead><tr><th>#</th><th>Date</th><th>Fixture</th><th>Score</th><th>Your call</th><th className="r">Odds</th><th className="r">Stake</th><th>Result</th><th className="r">Profit</th><th className="r">Balance</th></tr></thead>
            <tbody>
              {M.log.map((e, i) => {
                const f = e.f, b = e.bet;
                return (
                  <tr key={i} className={b ? (b.won ? 'won' : 'lost') : undefined}>
                    <td className="muted">{i + 1}</td><td>{dateUTC(f.kickoff)}</td>
                    <td>{f.home.name + ' v ' + f.away.name} <CompTag code={f.competition} /></td>
                    <td className="num">{e.reveal.homeGoals + '-' + e.reveal.awayGoals}</td>
                    <td>{b ? <>{marketLabel(meta, b.market) + ' '}<span className="muted">{pickText(f.home.name, f.away.name, b.market)}</span></> : <span className="muted">Skipped</span>}</td>
                    <td className="r">{b ? odds(b.odds) : ''}</td><td className="r">{b ? money(b.stake) : ''}</td>
                    <td>{b ? <span className={'res ' + (b.won ? 'win' : 'lose')}>{b.won ? 'Won' : 'Lost'}</span> : <span className="res">Skipped</span>}</td>
                    <td className={'r ' + (b ? plClass(b.pl) : 'muted')}>{b ? signed(b.pl) : '$0.00'}</td>
                    <td className="r">{money(e.bal)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </>
  );
}

