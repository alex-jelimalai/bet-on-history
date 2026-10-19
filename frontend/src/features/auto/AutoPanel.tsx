import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { api } from '../../api/endpoints';
import { useEntrants } from '../../api/queries';
import { teamName } from '../../api/teams';
import type { BacktestResult, Pattern, SavedStrategy, Scope, StrategyInput } from '../../api/types';
import { BoltIcon, ChartIcon, CopyIcon, EyeIcon, LockIcon, PlusIcon, RadioIcon, TrashIcon } from '../../components/Icons';
import { BalanceChart } from '../../components/LineChart';
import { NumberField } from '../../components/NumberField';
import { FormInfo } from '../../components/FormInfo';
import { CompTag, useReference } from '../../components/Reference';
import { Bars, EmptyState, Notice, Notices, Step, Tiles } from '../../components/Results';
import { CompetitionChips, MeetingPick, SeasonSeg, TeamPicker } from '../../components/ScopePicker';
import { useConfirm } from '../../components/Confirm';
import { useToast } from '../../components/Toasts';
import { useUpgradePrompt } from '../../components/Upgrade';
import { dateUTC, money, odds, plClass, signed } from '../../lib/format';
import { sharedPath } from '../../lib/routes';
import { copyScope, scopeTeams } from '../../lib/scope';
import { betLabel, describePattern, findBet, marketLabel, presetText, teamPick, teamsSummary, triggerLabel, triggerText, venueLabel } from '../../lib/text';
import { msgs, useT } from '../../i18n';
import { useSim } from '../SimContext';

/* The ledger's form tooltip reuses the manual-play preview, which already
   holds both sides' last five from before kick-off. */
const ledgerForm = (id: number) => api.preview(id).then((p) => ({ home: p.home.form, away: p.away.form }));

const PAGE = 25;
let seq = 0;
export function makePattern(p: Omit<Pattern, 'id' | 'on' | 'stake' | 'exclude'> & { stake?: number; on?: boolean; exclude?: string[] }): Pattern {
  seq++;
  return { id: 'p' + seq, on: p.on ?? true, n: p.n, trigger: p.trigger, venue: p.venue || 'any', bet: p.bet, stake: p.stake || 10, exclude: (p.exclude ?? []).slice() };
}
export const clonePatterns = (list: Pattern[]) => list.map((p) => makePattern(p));

interface Snapshot { name: string; scope: Scope; patterns: Pattern[]; bankroll: number }

/* `shared` is the token of a strategy opened from someone's link: it is
   fetched, loaded into the form and run, as if the owner had pressed Load. */
export function AutoPanel({ initialScope, shared = null }: { initialScope: Scope; shared?: string | null }) {
  const { meta, catalogue, isLocked } = useReference();
  const upgrade = useUpgradePrompt();
  const P = useT().plans;
  const sim = useSim();
  const toast = useToast();
  const confirm = useConfirm();
  const qc = useQueryClient();
  const t = useT();
  const A = t.auto;
  const [scope, setScopeState] = useState<Scope>(initialScope);
  const [bankroll, setBankroll] = useState(1000);
  const [name, setName] = useState(() => msgs().auto.defaultName);
  const [patterns, setPatterns] = useState<Pattern[]>(() => meta.presets.slice(0, 1).map((p) => makePattern(p.pattern)));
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

  const sharedQ = useQuery({ queryKey: ['shared', shared], queryFn: () => api.sharedStrategy(shared as string), enabled: !!shared, retry: false });
  const [sharedName, setSharedName] = useState<string | null>(null);
  const opened = useRef<string | null>(null);
  useEffect(() => {
    if (!shared || !sharedQ.data || opened.current === shared) return;
    opened.current = shared;
    setSharedName(sharedQ.data.name);
    load(sharedQ.data);
  });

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
  const runNow = () => run({ name: name || A.untitled, scope: copyScope(scope, entrants.data), patterns: clonePatterns(patterns), bankroll });

  const save = useMutation({
    mutationFn: (snap: Snapshot) => api.saveStrategy(snap),
    onSuccess: (sv) => {
      qc.invalidateQueries({ queryKey: ['strategies'] });
      toast({ title: msgs().auto.saved, body: msgs().auto.savedText(sv.name) });
    },
    onError: (e) => toast({ title: msgs().auto.saveFailed, body: (e as Error).message })
  });
  const remove = useMutation({
    mutationFn: (id: number) => api.deleteStrategy(id),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['strategies'] }),
    onError: (e) => toast({ title: msgs().auto.deleteFailed, body: (e as Error).message })
  });
  async function deleteSaved(sv: SavedStrategy) {
    const live = liveFor(sv.id);
    const ok = await confirm({
      title: A.deleteTitle(sv.name),
      body: A.deleteText + (live ? A.deleteLiveNote : ''),
      action: A.deleteAction
    });
    if (ok) remove.mutate(sv.id);
  }
  async function deletePattern(p: Pattern, i: number) {
    const ok = await confirm({ title: A.deletePatternTitle(i + 1), body: A.deletePatternText(describePattern(meta, p)), action: A.deletePatternAction });
    if (ok) updatePatterns(patterns.filter((x) => x.id !== p.id));
  }

  function load(sv: StrategyInput) {
    const snap = { name: sv.name, scope: { ...sv.scope }, patterns: clonePatterns(sv.patterns), bankroll: sv.bankroll };
    setName(snap.name); setScopeState(snap.scope); setPatterns(snap.patterns); setBankroll(snap.bankroll);
    run(snap);
  }
  const liveFor = (savedId: number) => sim.live.strategies.find((s) => s.savedStrategyId === savedId) || null;

  /* The link is minted by the server once per strategy, so copying it again
     gives the same address. The clipboard can be refused (an insecure page,
     a denied permission), in which case the link is shown instead. */
  async function copyLink(sv: SavedStrategy) {
    let url: string;
    try {
      const share = await api.shareStrategy(sv.id);
      url = window.location.origin + sharedPath(share.token);
    } catch (e) {
      toast({ title: msgs().auto.copyFailed, body: (e as Error).message });
      return;
    }
    try {
      await navigator.clipboard.writeText(url);
      toast({ title: msgs().auto.linkCopied, body: msgs().auto.linkCopiedText(sv.name) });
    } catch {
      toast({ title: msgs().auto.copyFailed, body: msgs().auto.copyHere(url) });
    }
  }

  function patternRow(p: Pattern, i: number) {
    const fires = preview.data?.fires[i] ?? 0;
    const bet = findBet(meta, p.bet);
    const mapping = bet.homeMarket === bet.awayMarket ? A.sameMarket(marketLabel(meta, bet.homeMarket))
      : A.splitMarket(marketLabel(meta, bet.homeMarket), marketLabel(meta, bet.awayMarket));
    const set = (patch: Partial<Pattern>) => updatePatterns(patterns.map((x) => (x.id === p.id ? { ...x, ...patch } : x)));
    return (
      <div className={'pattern' + (p.on ? '' : ' off')} key={p.id}>
        <div className="pattern-head">
          <button type="button" className="switch" role="switch" aria-checked={p.on} aria-label={A.patternOnOff(i + 1)} onClick={() => set({ on: !p.on })}></button>
          <span className="pn">{A.patternN(i + 1)}</span><span className="spacer"></span>
          <button type="button" className="icon-sm" title={A.duplicate} aria-label={A.duplicatePattern}
            onClick={() => { const c = makePattern(p); const next = patterns.slice(); next.splice(i + 1, 0, c); updatePatterns(next); }}><CopyIcon /></button>
          <button type="button" className="icon-sm" title={A.delete} aria-label={A.deletePattern} onClick={() => deletePattern(p, i)}><TrashIcon /></button>
        </div>
        <div className="sentence">
          {/* A run of 0 is an empty run, which every game satisfies, so the engine bets every game. */}
          <select className="select" aria-label={A.whenToBet} value={p.n ? 'run' : 'every'} onChange={(e) => set({ n: e.target.value === 'every' ? 0 : 1 })}>
            <option value="run">{A.after}</option>
            <option value="every">{A.onEveryGame}</option>
          </select>
          {p.n ? (
            <>
              <NumberField className="input n num" min={1} max={8} aria-label={A.numberOfGames} value={p.n}
                clean={(v) => Math.max(1, Math.min(8, Math.round(Number(v) || 1)))} onCommit={(n) => set({ n })} />
              <span>{A.gamesWhere(p.n)}</span>
              <select className="select" aria-label={A.triggerAria} value={p.trigger} onChange={(e) => set({ trigger: e.target.value })}>
                {meta.triggers.map((tr) => <option key={tr.id} value={tr.id}>{triggerLabel(tr)}</option>)}
              </select>
              <span>{A.whenNext}</span>
            </>
          ) : <span>{A.itPlays}</span>}
          <select className="select" aria-label={A.venueAria} value={p.venue} onChange={(e) => set({ venue: e.target.value as Pattern['venue'] })}>
            {meta.venues.map((v) => <option key={v.id} value={v.id}>{venueLabel(v.id, v.label)}</option>)}
          </select>
          <span>{A.betWord}</span>
          <span className="money"><span>$</span>
            <NumberField className="input num" min={1} step={1} aria-label={A.stakeAria} value={p.stake}
              clean={(v) => Math.max(1, Math.round((Number(v) || 1) * 100) / 100)} onCommit={(stake) => set({ stake })} />
          </span>
          <span>{A.onWord}</span>
          <select className="select" aria-label={A.betAria} value={p.bet} onChange={(e) => set({ bet: e.target.value })}>
            {meta.bets.map((b) => <option key={b.id} value={b.id}>{betLabel(b)}</option>)}
          </select>
        </div>
        {/* Only the bet is skipped: games against an excluded club still count towards the run. */}
        <div className="sentence exclude">
          <span>{A.butNot}</span>
          {p.exclude.map((code) => (
            <span key={code} className={'tag' + (listed.has(code) ? '' : ' off')} title={listed.has(code) ? undefined : t.scope.notInScope(scope.season)}>
              {teamName(code)}
              <button type="button" aria-label={A.betAgainstAgain(teamName(code))} onClick={() => set({ exclude: p.exclude.filter((x) => x !== code) })}>&times;</button>
            </span>
          ))}
          <select className="select" aria-label={A.excludeAria} value=""
            onChange={(e) => { if (e.target.value) set({ exclude: p.exclude.concat(e.target.value) }); }}>
            <option value="">{p.exclude.length ? A.addAnother : A.pickToSkip}</option>
            {opponents.map((g) => (
              <optgroup key={g.comp} label={g.comp}>
                {g.teams.filter((tm) => !p.exclude.includes(tm.code)).map((tm) => <option key={tm.code} value={tm.code}>{tm.name}</option>)}
              </optgroup>
            ))}
          </select>
        </div>
        <div className="pattern-foot">
          <span className="hint">{mapping}</span>
          <span className="fires">{!teams.length ? A.pickTeamsToCount : fires ? A.firesOn(fires) : A.neverFires}</span>
        </div>
      </div>
    );
  }

  const games = teams.length ? preview.data?.gamesInScope ?? 0 : 0;

  return (
    <>
      <div className="intro"><div>
        <div className="eyebrow">{A.eyebrow}</div><h2>{A.title}</h2>
        <p>{A.intro}</p>
      </div></div>
      {shared && sharedName && <Notice info><strong>{A.sharedTitle}</strong> {A.sharedText(sharedName)}</Notice>}
      {shared && sharedQ.isError && <Notice><strong>{A.sharedFailed}</strong> {(sharedQ.error as Error).message}</Notice>}
      <div className="split-wide">
        <div className="stack">
          <div className="card">
            <div className="card-head"><h3>{A.whereToLook}</h3></div>
            <Step n={1} done={scope.competitions.length > 0} title={t.scope.competitions} hint={A.compHint}>
              <CompetitionChips scope={scope} entrants={entrants.data} onChange={setScope} />
            </Step>
            <Step n={2} done title={t.scope.season}><SeasonSeg scope={scope} onChange={setScope} /></Step>
            <Step n={3} done={teams.length > 0} title={t.scope.teams} hint={teams.length ? t.scope.clubsPicked(teams.length) : t.scope.pickOneOrMore}>
              <TeamPicker scope={scope} entrants={entrants.data} onChange={setScope} seasonLabel={scope.season} />
              {teams.length > 1 && <MeetingPick scope={scope} onChange={setScope} />}
            </Step>
            <Step n={4} done={bankroll > 0} title={A.startingBankroll}>
              <div className="money" style={{ maxWidth: 200 }}><span>$</span>
                <NumberField className="input num" min={10} step={10} aria-label={A.startingBankroll} value={bankroll}
                  clean={(v) => Math.max(0, Math.round(Number(v) || 0))} onCommit={(v) => { setBankroll(v); touch(); }} />
              </div>
            </Step>
          </div>
          <div className="card">
            <div className="card-head"><h3>{A.patterns}</h3><span className="spacer"></span>
              <button type="button" className="btn btn-sm" onClick={() => updatePatterns(patterns.concat(makePattern({ n: 1, trigger: 'W', venue: 'any', bet: 'win' })))}><PlusIcon />{A.blank}</button>
            </div>
            <div className="field" style={{ marginBottom: 12 }}>
              <label htmlFor="a-name">{A.strategyName}</label>
              <input className="input" id="a-name" value={name} maxLength={60} onChange={(e) => setName(e.target.value)} />
            </div>
            <div className="patterns">
              {patterns.length ? patterns.map(patternRow) : <p className="muted">{A.noPatterns}</p>}
            </div>
            <div className="label" style={{ margin: '16px 0 8px' }}>{A.quickAdd}</div>
            <div className="presets">
              {meta.presets.map((pr, i) => (
                <button key={i} type="button" className="preset" onClick={() => updatePatterns(patterns.concat(makePattern(pr.pattern)))}>
                  <strong>{presetText(pr).name}</strong><span>{presetText(pr).hint}</span>
                </button>
              ))}
            </div>
            <div className="start-bar" style={{ marginTop: 16 }}>
              <div className="what">
                <strong>{A.patternsOn(active.length)}</strong>
                <span>{A.gamesInScope(games, scope.season)}</span>
              </div>
              <button type="button" className="btn btn-primary btn-lg" disabled={!active.length || !teams.length || running} onClick={runNow}><BoltIcon />{A.run}</button>
            </div>
          </div>
          {(saved.data?.length ?? 0) > 0 && (
            <div className="card">
              <div className="card-head"><h3>{A.savedStrategies}</h3></div>
              <div className="saved">
                {(saved.data as SavedStrategy[]).map((sv) => {
                  const live = liveFor(sv.id);
                  /* Kept after a downgrade, but it can only be looked at until the plan covers it again. */
                  const lockedBy = sv.locked ? sv.scope.competitions.find(isLocked) ?? sv.scope.competitions[0] : null;
                  return (
                    <div className={'saved-item' + (lockedBy ? ' locked' : '')} key={sv.id}>
                      <div>
                        <strong>{live && <span className={'live-dot' + (live.active && !live.locked ? '' : ' paused')}></span>}{sv.name}</strong>
                        <span>{A.savedLine(sv.patterns.length, teamsSummary(sv.scope.teams.map(teamName)))}<b className={plClass(sv.profit)}>{signed(sv.profit)}</b>{A.inSeason(sv.scope.season)}</span>
                        {lockedBy && <span className="lock-note"><LockIcon />{P.lockedStrategy}</span>}
                      </div>
                      <div className="acts">
                        {lockedBy ? <button type="button" className="btn btn-sm btn-primary" onClick={() => upgrade(lockedBy)}>{P.seePlans}</button>
                          : <button type="button" className="btn btn-sm" onClick={() => load(sv)}>{A.load}</button>}
                        {live ? <button type="button" className="btn btn-sm" onClick={() => sim.setTab('live')}>{A.viewLive}</button>
                          : !lockedBy && <button type="button" className="btn btn-sm btn-primary" onClick={() => sim.openGoLive({ name: sv.name, scope: sv.scope, patterns: sv.patterns, savedId: sv.id })}><RadioIcon />{A.goLive}</button>}
                        <button type="button" className="btn btn-sm" onClick={() => copyLink(sv)}>{A.copyLink}</button>
                        <button type="button" className="icon-sm" aria-label={A.deleteSaved} onClick={() => deleteSaved(sv)}><TrashIcon /></button>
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
  const t = useT();
  const A = t.auto, R = t.results;
  const { result, ran } = props;
  if (!result || !ran) {
    return <EmptyState icon={<ChartIcon />} title={A.emptyTitle} text={A.emptyText} />;
  }
  const r = result.summary;
  const run = ran;
  return (
    <>
      {props.dirty && (
        <Notice info action={<button type="button" className="btn btn-sm btn-primary" disabled={props.running} onClick={props.onRun}>{A.runAgain}</button>}>
          {A.changed}
        </Notice>
      )}
      <Notices r={r} />
      {!r.n ? (
        <EmptyState icon={<EyeIcon />} title={A.noBets} text={A.noBetsText(run.scope.season)} />
      ) : (
        <>
          <div className="card hero-result">
            <div className="headline">
              <span className="label">{run.name}</span>
              <div className={'big ' + plClass(r.profit)}>{signed(r.profit)}</div>
              <div className="caption">{R.fromTo(money(r.bankroll))}<b>{money(r.final)}</b>{R.over(run.scope.season)}</div>
              <div className="row" style={{ marginTop: 12 }}>
                <button type="button" className="btn" onClick={props.onSave}>{A.save}</button>
                <button type="button" className="btn btn-primary" onClick={props.onLive}><RadioIcon />{A.goLive}</button>
              </div>
            </div>
            <Tiles r={r} />
          </div>
          <div className="card">
            <div className="card-head"><h3>{A.balanceSeason}</h3><span className="spacer"></span><a className="btn btn-ghost btn-sm" href="#a-ledger">{R.tableView}</a></div>
            <BalanceChart height={250} base={r.bankroll} label={R.balanceAfterBet} points={r.equity}
              xLabels={r.equity.length > 2 ? [0, Math.round((r.equity.length - 1) / 2), r.equity.length - 1] : [0, r.equity.length - 1]}
              xLabel={(i) => (i === 0 ? R.start : R.betN(i))}
              tip={(i) => {
                if (i === 0) return <><strong>{R.start}</strong><div className="r">{R.balance} <b>{money(r.equity[0])}</b></div></>;
                const b = result.bets[i - 1];
                return (
                  <>
                    <strong>{R.betOn(i, dateUTC(b.fixture.kickoff))}</strong>
                    <div className="muted" style={{ marginBottom: 4 }}>{A.tipFixture(R.vs(b.fixture.home.name, b.fixture.away.name), b.team.name, compName(b.fixture.competition))}</div>
                    <div className="r">{R.pick} <b>{R.at(teamPick(b.team.name, run.patterns[b.pattern].bet), odds(b.odds))}</b></div>
                    <div className="r">{R.result} <b className={plClass(b.pl)}>{b.won ? R.wonAmount(signed(b.pl)) : R.lostAmount(signed(b.pl))}</b></div>
                    <div className="r">{R.balance} <b>{money(r.equity[i])}</b></div>
                  </>
                );
              }} />
          </div>
          <div className="card">
            <div className="card-head"><h3>{A.byPattern}</h3></div>
            <Bars groups={result.byPattern} label={(g) => A.patternLabel(Number(g.key) + 1, describePattern(meta, run.patterns[Number(g.key)]))} />
          </div>
          {result.byCompetition.length > 1 && (
            <div className="card"><div className="card-head"><h3>{R.byCompetition}</h3></div><Bars groups={result.byCompetition} label={(g) => g.label || compName(g.key)} /></div>
          )}
          <div className="card">
            <div className="card-head"><h3>{A.byTeam}</h3></div>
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
  const t = useT();
  const A = t.auto, R = t.results;
  if (!result || !ran) return null;
  const rows = filter === 'all' ? result.bets : result.bets.filter((b) => String(b.pattern) === filter);
  const pages = Math.max(1, Math.ceil(rows.length / PAGE));
  const pg = Math.min(page, pages - 1);
  const slice = rows.slice(pg * PAGE, pg * PAGE + PAGE);
  return (
    <div className="card" id="a-ledger">
      <div className="card-head"><h3>{A.everyBet}</h3><span className="spacer"></span>
        <select className="select" aria-label={A.filter} value={filter} onChange={(e) => setFilter(e.target.value)}>
          <option value="all">{A.allPatterns}</option>
          {ran.patterns.map((_, i) => <option key={i} value={String(i)}>{A.patternN(i + 1)}</option>)}
        </select>
      </div>
      <div className="table-wrap">
        <table>
          <thead><tr><th>{R.date}</th><th>{R.fixture}</th><th>{R.score}</th><th>{A.pick}</th><th className="r">{R.odds}</th><th className="r">{R.stake}</th><th>{R.result}</th><th className="r">{R.profit}</th><th className="r">{R.balance}</th></tr></thead>
          <tbody>
            {slice.map((b, i) => {
              const p = ran.patterns[b.pattern];
              return (
                <tr key={pg * PAGE + i} className={b.won ? 'won' : 'lost'}>
                  <td>{dateUTC(b.fixture.kickoff)}</td>
                  {/* The club the bet was placed for is marked, since a meeting of two chosen clubs reads the same either way. */}
                  <td><span className="fx">{b.home
                    ? <><em title={A.backed(b.team.name)}>{b.fixture.home.name}</em>{R.vs('', b.fixture.away.name)}</>
                    : <>{R.vs(b.fixture.home.name, '')}<em title={A.backed(b.team.name)}>{b.fixture.away.name}</em></>}</span>{' '}
                    <CompTag code={b.fixture.competition} />{' '}
                    <FormInfo home={b.fixture.home.name} away={b.fixture.away.name} date={dateUTC}
                      queryKey={['ledger-form', b.fixture.id]} load={() => ledgerForm(b.fixture.id)} /></td>
                  <td className="num">{b.homeGoals + '-' + b.awayGoals}</td>
                  {/* The reason sits under the pick: one cell reads as "what, and why". */}
                  <td className="wrap">
                    <div>{teamPick(b.team.name, p.bet) + ' '}<span className="muted">{'(' + marketLabel(meta, b.market) + ')'}</span></div>
                    <div className="sub">{A.whyLine(b.pattern + 1, triggerText(meta, b.team.name, p))}</div>
                  </td>
                  <td className="r">{odds(b.odds)}</td><td className="r">{money(b.stake)}</td>
                  <td><span className={'res ' + (b.won ? 'win' : 'lose')}>{b.won ? R.won : R.lost}</span></td>
                  <td className={'r ' + plClass(b.pl)}>{signed(b.pl)}</td><td className="r">{money(b.balance)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <div className="table-foot">
        <span>{A.pageOf(rows.length, pg + 1, pages)}</span>
        <span className="spacer"></span>
        {pages > 1 && (
          <>
            <button type="button" className="btn btn-sm" disabled={!pg} onClick={() => setPage(pg - 1)}>{A.previous}</button>
            <button type="button" className="btn btn-sm" disabled={pg >= pages - 1} onClick={() => setPage(pg + 1)}>{A.next}</button>
          </>
        )}
      </div>
    </div>
  );
}
