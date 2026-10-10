import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { api } from '../../api/endpoints';
import { useEntrants } from '../../api/queries';
import { teamName } from '../../api/teams';
import type { BacktestResult, Pattern, SavedStrategy, Scope } from '../../api/types';
import { BoltIcon, ChartIcon, CopyIcon, EyeIcon, PlusIcon, RadioIcon, TrashIcon } from '../../components/Icons';
import { BalanceChart } from '../../components/LineChart';
import { NumberField } from '../../components/NumberField';
import { CompTag, useReference } from '../../components/Reference';
import { Bars, EmptyState, Notice, Notices, Step, Tiles } from '../../components/Results';
import { CompetitionChips, SeasonSeg, TeamPicker } from '../../components/ScopePicker';
import { useConfirm } from '../../components/Confirm';
import { useToast } from '../../components/Toasts';
import { dateUTC, money, odds, plClass, plural, signed } from '../../lib/format';
import { copyScope, scopeTeams } from '../../lib/scope';
import { describePattern, findBet, marketLabel, teamPick, teamsSummary, triggerText } from '../../lib/text';
import { useSim } from '../SimContext';

const PAGE = 25;
let seq = 0;
export function makePattern(p: Omit<Pattern, 'id' | 'on' | 'stake' | 'exclude'> & { stake?: number; on?: boolean; exclude?: string[] }): Pattern {
  seq++;
  return { id: 'p' + seq, on: p.on ?? true, n: p.n, trigger: p.trigger, venue: p.venue || 'any', bet: p.bet, stake: p.stake || 10, exclude: (p.exclude ?? []).slice() };
}
export const clonePatterns = (list: Pattern[]) => list.map((p) => makePattern(p));

interface Snapshot { name: string; scope: Scope; patterns: Pattern[]; bankroll: number }

export function AutoPanel({ initialScope }: { initialScope: Scope }) {
  const { meta, catalogue } = useReference();
  const sim = useSim();
  const toast = useToast();
  const confirm = useConfirm();
  const qc = useQueryClient();
  const [scope, setScopeState] = useState<Scope>(initialScope);
  const [bankroll, setBankroll] = useState(1000);
  const [name, setName] = useState('Streaks and bounces');
  const [patterns, setPatterns] = useState<Pattern[]>(() => [0, 2].filter((i) => meta.presets[i]).map((i) => makePattern(meta.presets[i].pattern)));
  const [result, setResult] = useState<BacktestResult | null>(null);
  const [ran, setRan] = useState<Snapshot | null>(null);
  const [dirty, setDirty] = useState(false);
  const [filter, setFilter] = useState('all');
  const [page, setPage] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [running, setRunning] = useState(false);

  const entrants = useEntrants(scope.season);
  const teams = scopeTeams(scope, entrants.data);
  const active = patterns.filter((p) => p.on);
  /* Clubs a bet could be against: every entrant of the chosen competitions, once
     each, under the first competition that lists it. */
  const opponents: { comp: string; teams: { code: string; name: string }[] }[] = [];
  const listed = new Set<string>();
  catalogue.competitions.filter((c) => scope.competitions.includes(c.code)).forEach((c) => {
    const fresh = (entrants.data?.competitions[c.code] ?? []).filter((t) => !listed.has(t.code));
    fresh.forEach((t) => listed.add(t.code));
    if (fresh.length) opponents.push({ comp: c.name, teams: fresh.slice().sort((a, b) => a.name.localeCompare(b.name)) });
  });
  const touch = () => { if (result) setDirty(true); };
  const setScope = (s: Scope) => { setScopeState(s); touch(); };
  const updatePatterns = (next: Pattern[]) => { setPatterns(next); touch(); };

  /* Each pattern counted as if switched on, for the "Fires on n games" hints. */
  const asOn = patterns.map((p) => ({ ...p, on: true }));
  const preview = useQuery({
    queryKey: ['bt-preview', scope, asOn],
    queryFn: () => api.backtestPreview(scope, asOn),
    enabled: teams.length > 0,
    placeholderData: (prev) => prev
  });
  const saved = useQuery({ queryKey: ['strategies'], queryFn: api.strategies });

  async function run(snap: Snapshot) {
    setRunning(true); setError(null);
    try {
      const r = await api.backtest(snap.scope, snap.patterns, snap.bankroll);
      setResult(r); setRan(snap); setDirty(false); setPage(0); setFilter('all');
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setRunning(false);
    }
  }
  const runNow = () => run({ name: name || 'Untitled strategy', scope: copyScope(scope, entrants.data), patterns: clonePatterns(patterns), bankroll });

  const save = useMutation({
    mutationFn: (snap: Snapshot) => api.saveStrategy(snap),
    onSuccess: (sv) => {
      qc.invalidateQueries({ queryKey: ['strategies'] });
      toast({ title: 'Strategy saved', body: '"' + sv.name + '" is in your saved list. Load it any time or take it live.' });
    },
    onError: (e) => toast({ title: 'Could not save', body: (e as Error).message })
  });
  const remove = useMutation({
    mutationFn: (id: number) => api.deleteStrategy(id),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['strategies'] }),
    onError: (e) => toast({ title: 'Could not delete', body: (e as Error).message })
  });
  async function deleteSaved(sv: SavedStrategy) {
    const live = liveFor(sv.id);
    const ok = await confirm({
      title: 'Delete "' + sv.name + '"?',
      body: 'This removes it from your saved strategies and cannot be undone.' + (live ? ' Its live version keeps running until you remove it on the Live alerts tab.' : ''),
      action: 'Delete strategy'
    });
    if (ok) remove.mutate(sv.id);
  }
  async function deletePattern(p: Pattern, i: number) {
    const ok = await confirm({ title: 'Delete pattern ' + (i + 1) + '?', body: describePattern(meta, p) + '. You will need to rebuild it to get it back.', action: 'Delete pattern' });
    if (ok) updatePatterns(patterns.filter((x) => x.id !== p.id));
  }

  function load(sv: SavedStrategy) {
    const snap = { name: sv.name, scope: { ...sv.scope }, patterns: clonePatterns(sv.patterns), bankroll: sv.bankroll };
    setName(snap.name); setScopeState(snap.scope); setPatterns(snap.patterns); setBankroll(snap.bankroll);
    run(snap);
  }
  const liveFor = (savedId: number) => sim.live.strategies.find((s) => s.savedStrategyId === savedId) || null;

  function patternRow(p: Pattern, i: number) {
    const fires = preview.data?.fires[i] ?? 0;
    const bet = findBet(meta, p.bet);
    const mapping = bet.homeMarket === bet.awayMarket ? 'Market ' + marketLabel(meta, bet.homeMarket) + ' wherever the team plays.'
      : 'Places ' + marketLabel(meta, bet.homeMarket) + ' when the team is at home and ' + marketLabel(meta, bet.awayMarket) + ' when away.';
    const set = (patch: Partial<Pattern>) => updatePatterns(patterns.map((x) => (x.id === p.id ? { ...x, ...patch } : x)));
    return (
      <div className={'pattern' + (p.on ? '' : ' off')} key={p.id}>
        <div className="pattern-head">
          <button type="button" className="switch" role="switch" aria-checked={p.on} aria-label={'Pattern ' + (i + 1) + ' on or off'} onClick={() => set({ on: !p.on })}></button>
          <span className="pn">{'Pattern ' + (i + 1)}</span><span className="spacer"></span>
          <button type="button" className="icon-sm" title="Duplicate" aria-label="Duplicate pattern"
            onClick={() => { const c = makePattern(p); const next = patterns.slice(); next.splice(i + 1, 0, c); updatePatterns(next); }}><CopyIcon /></button>
          <button type="button" className="icon-sm" title="Delete" aria-label="Delete pattern" onClick={() => deletePattern(p, i)}><TrashIcon /></button>
        </div>
        <div className="sentence">
          {/* A run of 0 is an empty run, which every game satisfies, so the engine bets every game. */}
          <select className="select" aria-label="When to bet" value={p.n ? 'run' : 'every'} onChange={(e) => set({ n: e.target.value === 'every' ? 0 : 1 })}>
            <option value="run">After</option>
            <option value="every">On every game</option>
          </select>
          {p.n ? (
            <>
              <NumberField className="input n num" min={1} max={8} aria-label="Number of games" value={p.n}
                clean={(v) => Math.max(1, Math.min(8, Math.round(Number(v) || 1)))} onCommit={(n) => set({ n })} />
              <span>{p.n === 1 ? 'game' : 'games in a row'} where the team</span>
              <select className="select" aria-label="trigger" value={p.trigger} onChange={(e) => set({ trigger: e.target.value })}>
                {meta.triggers.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}
              </select>
              <span>, when it next plays</span>
            </>
          ) : <span>it plays</span>}
          <select className="select" aria-label="venue" value={p.venue} onChange={(e) => set({ venue: e.target.value as Pattern['venue'] })}>
            {meta.venues.map((v) => <option key={v.id} value={v.id}>{v.label}</option>)}
          </select>
          <span>, bet</span>
          <span className="money"><span>$</span>
            <NumberField className="input num" min={1} step={1} aria-label="Stake per game" value={p.stake}
              clean={(v) => Math.max(1, Math.round((Number(v) || 1) * 100) / 100)} onCommit={(stake) => set({ stake })} />
          </span>
          <span>on</span>
          <select className="select" aria-label="bet" value={p.bet} onChange={(e) => set({ bet: e.target.value })}>
            {meta.bets.map((b) => <option key={b.id} value={b.id}>{b.label}</option>)}
          </select>
        </div>
        {/* Only the bet is skipped: games against an excluded club still count towards the run. */}
        <div className="sentence exclude">
          <span>but not against</span>
          {p.exclude.map((code) => (
            <span key={code} className={'tag' + (listed.has(code) ? '' : ' off')} title={listed.has(code) ? undefined : 'Not in the chosen competitions in ' + scope.season}>
              {teamName(code)}
              <button type="button" aria-label={'Bet against ' + teamName(code) + ' again'} onClick={() => set({ exclude: p.exclude.filter((x) => x !== code) })}>&times;</button>
            </span>
          ))}
          <select className="select" aria-label="Exclude an opponent" value=""
            onChange={(e) => { if (e.target.value) set({ exclude: p.exclude.concat(e.target.value) }); }}>
            <option value="">{p.exclude.length ? 'add another club' : 'pick a club to skip'}</option>
            {opponents.map((g) => (
              <optgroup key={g.comp} label={g.comp}>
                {g.teams.filter((t) => !p.exclude.includes(t.code)).map((t) => <option key={t.code} value={t.code}>{t.name}</option>)}
              </optgroup>
            ))}
          </select>
        </div>
        <div className="pattern-foot">
          <span className="hint">{mapping}</span>
          <span className="fires">{!teams.length ? 'Pick teams to count games' : fires ? 'Fires on ' + plural(fires, 'game', 'games') : 'Never fires in this scope'}</span>
        </div>
      </div>
    );
  }

  const games = teams.length ? preview.data?.gamesInScope ?? 0 : 0;

  return (
    <>
      <div className="intro"><div>
        <div className="eyebrow">Auto patterns</div><h2>Describe a pattern, let it bet the season</h2>
        <p>Each pattern reads like a sentence: after a run of results, bet on something for the next game, or bet on every game whatever came before. Patterns are relative to each team, so "the team to win" is a 1 at home and a 2 away. A run counts every game the team plays, in any competition, but bets only go on the competitions you pick.</p>
      </div></div>
      <div className="split-wide">
        <div className="stack">
          <div className="card">
            <div className="card-head"><h3>Where to look</h3></div>
            <Step n={1} done={scope.competitions.length > 0} title="Competitions" hint="bets go only on these">
              <CompetitionChips scope={scope} entrants={entrants.data} onChange={setScope} />
            </Step>
            <Step n={2} done title="Season"><SeasonSeg scope={scope} onChange={setScope} /></Step>
            <Step n={3} done={teams.length > 0} title="Teams" hint={teams.length ? plural(teams.length, 'club', 'clubs') + ' picked' : 'pick one or more'}>
              <TeamPicker scope={scope} entrants={entrants.data} onChange={setScope} seasonLabel={scope.season} />
            </Step>
            <Step n={4} done={bankroll > 0} title="Starting bankroll">
              <div className="money" style={{ maxWidth: 200 }}><span>$</span>
                <NumberField className="input num" min={10} step={10} aria-label="Starting bankroll" value={bankroll}
                  clean={(v) => Math.max(0, Math.round(Number(v) || 0))} onCommit={(v) => { setBankroll(v); touch(); }} />
              </div>
            </Step>
          </div>
          <div className="card">
            <div className="card-head"><h3>Patterns</h3><span className="spacer"></span>
              <button type="button" className="btn btn-sm" onClick={() => updatePatterns(patterns.concat(makePattern({ n: 1, trigger: 'W', venue: 'any', bet: 'win' })))}><PlusIcon />Blank pattern</button>
            </div>
            <div className="field" style={{ marginBottom: 12 }}>
              <label htmlFor="a-name">Strategy name</label>
              <input className="input" id="a-name" value={name} maxLength={60} onChange={(e) => setName(e.target.value)} />
            </div>
            <div className="patterns">
              {patterns.length ? patterns.map(patternRow) : <p className="muted">No patterns yet. Start from a preset below or add a blank one.</p>}
            </div>
            <div className="label" style={{ margin: '16px 0 8px' }}>Quick add a preset</div>
            <div className="presets">
              {meta.presets.map((pr, i) => (
                <button key={i} type="button" className="preset" onClick={() => updatePatterns(patterns.concat(makePattern(pr.pattern)))}>
                  <strong>{pr.name}</strong><span>{pr.hint}</span>
                </button>
              ))}
            </div>
            <div className="start-bar" style={{ marginTop: 16 }}>
              <div className="what">
                <strong>{plural(active.length, 'pattern', 'patterns') + ' on'}</strong>
                <span>{plural(games, 'game', 'games') + ' in scope, ' + scope.season}</span>
              </div>
              <button type="button" className="btn btn-primary btn-lg" disabled={!active.length || !teams.length || running} onClick={runNow}><BoltIcon />Run simulation</button>
            </div>
          </div>
          {(saved.data?.length ?? 0) > 0 && (
            <div className="card">
              <div className="card-head"><h3>Saved strategies</h3></div>
              <div className="saved">
                {(saved.data as SavedStrategy[]).map((sv) => {
                  const live = liveFor(sv.id);
                  return (
                    <div className="saved-item" key={sv.id}>
                      <div>
                        <strong>{live && <span className={'live-dot' + (live.active ? '' : ' paused')}></span>}{sv.name}</strong>
                        <span>{plural(sv.patterns.length, 'pattern', 'patterns') + ', ' + teamsSummary(sv.scope.teams.map(teamName)) + ', '}<b className={plClass(sv.profit)}>{signed(sv.profit)}</b>{' in ' + sv.scope.season}</span>
                      </div>
                      <div className="acts">
                        <button type="button" className="btn btn-sm" onClick={() => load(sv)}>Load</button>
                        {live ? <button type="button" className="btn btn-sm" onClick={() => sim.setTab('live')}>View live</button>
                          : <button type="button" className="btn btn-sm btn-primary" onClick={() => sim.openGoLive({ name: sv.name, scope: sv.scope, patterns: sv.patterns, savedId: sv.id })}><RadioIcon />Go live</button>}
                        <button type="button" className="icon-sm" aria-label="Delete saved strategy" onClick={() => deleteSaved(sv)}><TrashIcon /></button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
        <div className="stack">
          {error && <Notice>{error}</Notice>}
          <AutoResults result={result} ran={ran} dirty={dirty} running={running} onRun={runNow}
            filter={filter} setFilter={(f) => { setFilter(f); setPage(0); }} page={page} setPage={setPage}
            onSave={() => ran && save.mutate(ran)}
            onLive={() => ran && sim.openGoLive({ name: ran.name, scope: ran.scope, patterns: ran.patterns })} />
        </div>
      </div>
    </>
  );
}

interface ResultsProps {
  result: BacktestResult | null; ran: Snapshot | null; dirty: boolean; running: boolean; onRun: () => void;
  filter: string; setFilter: (f: string) => void; page: number; setPage: (p: number) => void;
  onSave: () => void; onLive: () => void;
}

export function AutoResults(props: ResultsProps) {
  const { meta, compName } = useReference();
  const { result, ran } = props;
  if (!result || !ran) {
    return <EmptyState icon={<ChartIcon />} title="Results appear here" text="Pick your teams, shape a pattern or two, then press Run simulation." />;
  }
  const r = result.summary;
  const run = ran;
  return (
    <>
      {props.dirty && (
        <Notice info action={<button type="button" className="btn btn-sm btn-primary" disabled={props.running} onClick={props.onRun}>Run again</button>}>
          Settings changed since this run. The results below are for the previous setup.
        </Notice>
      )}
      <Notices r={r} />
      {!r.n ? (
        <EmptyState icon={<EyeIcon />} title="No bets placed" text={'None of the patterns fired for these teams in ' + run.scope.season + '. Try fewer games in a row, another trigger, or more teams.'} />
      ) : (
        <>
          <div className="card hero-result">
            <div className="headline">
              <span className="label">{run.name}</span>
              <div className={'big ' + plClass(r.profit)}>{signed(r.profit)}</div>
              <div className="caption">{'From ' + money(r.bankroll) + ' to '}<b>{money(r.final)}</b>{' over ' + run.scope.season}</div>
              <div className="row" style={{ marginTop: 12 }}>
                <button type="button" className="btn" onClick={props.onSave}>Save strategy</button>
                <button type="button" className="btn btn-primary" onClick={props.onLive}><RadioIcon />Go live</button>
              </div>
            </div>
            <Tiles r={r} />
          </div>
          <div className="card">
            <div className="card-head"><h3>Balance over the season</h3><span className="spacer"></span><a className="btn btn-ghost btn-sm" href="#a-ledger">Table view</a></div>
            <BalanceChart height={250} base={r.bankroll} label="Balance after each bet" points={r.equity}
              xLabels={r.equity.length > 2 ? [0, Math.round((r.equity.length - 1) / 2), r.equity.length - 1] : [0, r.equity.length - 1]}
              xLabel={(i) => (i === 0 ? 'Start' : 'Bet ' + i)}
              tip={(i) => {
                if (i === 0) return <><strong>Start</strong><div className="r">Balance <b>{money(r.equity[0])}</b></div></>;
                const b = result.bets[i - 1];
                return (
                  <>
                    <strong>{'Bet ' + i + ', ' + dateUTC(b.fixture.kickoff)}</strong>
                    <div className="muted" style={{ marginBottom: 4 }}>{b.fixture.home.name + ' v ' + b.fixture.away.name + ' (' + b.team.name + '), ' + compName(b.fixture.competition)}</div>
                    <div className="r">Pick <b>{teamPick(b.team.name, run.patterns[b.pattern].bet) + ' at ' + odds(b.odds)}</b></div>
                    <div className="r">Result <b className={plClass(b.pl)}>{(b.won ? 'Won ' : 'Lost ') + signed(b.pl)}</b></div>
                    <div className="r">Balance <b>{money(r.equity[i])}</b></div>
                  </>
                );
              }} />
          </div>
          <div className="card">
            <div className="card-head"><h3>By pattern</h3></div>
            <Bars groups={result.byPattern} label={(g) => 'Pattern ' + (Number(g.key) + 1) + ': ' + describePattern(meta, run.patterns[Number(g.key)])} />
          </div>
          {result.byCompetition.length > 1 && (
            <div className="card"><div className="card-head"><h3>By competition</h3></div><Bars groups={result.byCompetition} label={(g) => g.label || compName(g.key)} /></div>
          )}
          <div className="card">
            <div className="card-head"><h3>By team</h3></div>
            <Bars groups={result.byTeam} label={(g) => g.label || teamName(g.key)} />
          </div>
          <Ledger {...props} />
        </>
      )}
    </>
  );
}

function Ledger({ result, ran, filter, setFilter, page, setPage }: ResultsProps) {
  const { meta } = useReference();
  if (!result || !ran) return null;
  const rows = filter === 'all' ? result.bets : result.bets.filter((b) => String(b.pattern) === filter);
  const pages = Math.max(1, Math.ceil(rows.length / PAGE));
  const pg = Math.min(page, pages - 1);
  const slice = rows.slice(pg * PAGE, pg * PAGE + PAGE);
  return (
    <div className="card" id="a-ledger">
      <div className="card-head"><h3>Every bet</h3><span className="spacer"></span>
        <select className="select" aria-label="Filter by pattern" value={filter} onChange={(e) => setFilter(e.target.value)}>
          <option value="all">All patterns</option>
          {ran.patterns.map((_, i) => <option key={i} value={String(i)}>{'Pattern ' + (i + 1)}</option>)}
        </select>
      </div>
      <div className="table-wrap">
        <table>
          <thead><tr><th>Date</th><th>Fixture</th><th>Score</th><th>Why</th><th>Pick</th><th className="r">Odds</th><th className="r">Stake</th><th>Result</th><th className="r">Profit</th><th className="r">Balance</th></tr></thead>
          <tbody>
            {slice.map((b, i) => {
              const p = ran.patterns[b.pattern];
              return (
                <tr key={pg * PAGE + i} className={b.won ? 'won' : 'lost'}>
                  <td>{dateUTC(b.fixture.kickoff)}</td>
                  <td>{b.fixture.home.name + ' v ' + b.fixture.away.name} <CompTag code={b.fixture.competition} /></td>
                  <td className="num">{b.homeGoals + '-' + b.awayGoals}</td>
                  <td><span className="muted">{'P' + (b.pattern + 1)}</span> {triggerText(meta, b.team.name, p)}</td>
                  <td>{teamPick(b.team.name, p.bet) + ' '}<span className="muted">{'(' + marketLabel(meta, b.market) + ')'}</span></td>
                  <td className="r">{odds(b.odds)}</td><td className="r">{money(b.stake)}</td>
                  <td><span className={'res ' + (b.won ? 'win' : 'lose')}>{b.won ? 'Won' : 'Lost'}</span></td>
                  <td className={'r ' + plClass(b.pl)}>{signed(b.pl)}</td><td className="r">{money(b.balance)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <div className="table-foot">
        <span>{plural(rows.length, 'bet', 'bets') + (pages > 1 ? ', page ' + (pg + 1) + ' of ' + pages : '')}</span>
        <span className="spacer"></span>
        {pages > 1 && (
          <>
            <button type="button" className="btn btn-sm" disabled={!pg} onClick={() => setPage(pg - 1)}>Previous</button>
            <button type="button" className="btn btn-sm" disabled={pg >= pages - 1} onClick={() => setPage(pg + 1)}>Next</button>
          </>
        )}
      </div>
    </div>
  );
}
