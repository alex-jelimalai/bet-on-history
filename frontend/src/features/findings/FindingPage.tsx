import { useContext } from 'react';
import { Link, Navigate, useParams } from 'react-router-dom';
import { useCatalogue } from '../../api/queries';
import { Brand, SyntheticBadge } from '../../components/Header';
import { LanguagePicker } from '../../components/LanguagePicker';
import { BalanceChart } from '../../components/LineChart';
import { BANKROLL, COMPETITIONS, FINDINGS_META, SEASONS, STAKE, asPattern, findingBySlug, seasonsInProfit, verdict, type Finding, type GroupRow } from '../../findings/findings';
import { money, money0, num, odds, pct, pct0, plClass, signed } from '../../lib/format';
import { describePattern } from '../../lib/text';
import { useDocumentTitle } from '../../lib/title';
import { lang, useT } from '../../i18n';
import { Prerendering } from '../../prerender/static';
import { EquityStatic } from './EquityStatic';
import { generatedDate } from './FindingsPage';

/* One finding: the belief, the rule, the numbers as the engine produced
   them, the verdict the numbers allow, and the way to run it yourself. The
   page is public and prerendered, so the chart has a static form for the
   build and the interactive one in the browser, which has a width to give it. */
export function FindingPage() {
  const { slug } = useParams();
  const f = slug ? findingBySlug(slug) : undefined;
  if (!f) return <Navigate to="/findings" replace />;
  return <Body f={f} />;
}

const THIN = 30;

function Body({ f }: { f: Finding }) {
  const t = useT();
  const F = t.findings;
  const R = t.results;
  useDocumentTitle(f.title);
  const catalogue = useCatalogue();
  const r = f.result;
  const v = verdict(r);
  const tText = r.t.toFixed(2);
  const presetName = f.preset ? (t.football.presets[f.preset]?.name ?? f.preset) : null;
  const leagueName = (code: string) => COMPETITIONS.find((c) => c.code === code)?.name ?? code;
  /* The exporter keeps a thinned curve; label its end with the true bet count. */
  const xEnd = R.bets(r.n);
  const betAt = (i: number) => Math.round(i * r.n / Math.max(1, r.equity.length - 1));
  const live = !useContext(Prerendering);

  return (
    <>
      <header className="hero">
        <div className="hero-row">
          <Brand />
          {catalogue.data?.dataset?.synthetic && <SyntheticBadge />}
          <div className="hero-actions">
            <LanguagePicker />
          </div>
        </div>
      </header>
      <main className="main findings-page">
        <div><Link to="/findings" className="btn btn-sm">{F.all}</Link></div>
        <article className="finding">
          <h1>{f.title}</h1>
          <p className="finding-lead">{f.summary}</p>
          {lang() !== 'en' && <p className="findings-note">{F.englishOnly}</p>}
          <p>{f.belief}</p>

          <section>
            <h2>{F.rule}</h2>
            <p className="finding-rule">{describePattern(FINDINGS_META, asPattern(f))}.</p>
            <p>{f.meeting === 'away' ? F.sideAway : F.sideHome} {F.stakes(money0(STAKE), money0(BANKROLL))} {F.scope(COMPETITIONS.length, SEASONS[0], SEASONS[SEASONS.length - 1])}</p>
          </section>

          <section className="finding-tiles" aria-label={F.title}>
            <Tile label={F.bets} value={num(r.n, 0)} />
            <Tile label={F.profit} value={signed(r.profit)} tone={plClass(r.profit)} />
            <Tile label={F.roi} value={pct(r.roi)} tone={plClass(r.roi)} />
            <Tile label={F.hit} value={pct0(r.hit)} sub={R.atAvgOdds(odds(r.avgOdds))} />
            <Tile label={R.skillOrLuck} value={'t ' + tText} sub={v === 'chance' ? R.couldBeChance : R.unlikelyChance} title={R.tTitle} />
            <Tile label={F.worstDrawdown} value={money(r.maxDrawdown)} sub={R.peakToTrough} />
          </section>

          <section className="card finding-chart">
            {live
              ? <BalanceChart points={r.equity} base={BANKROLL} xLabel={(i) => i === 0 ? R.start : R.bets(betAt(i))} tip={(i) => <><strong className="num">{money(r.equity[i])}</strong><div>{R.bets(betAt(i))}</div></>} />
              : <EquityStatic points={r.equity} base={BANKROLL} xEnd={xEnd} />}
          </section>

          {r.n < THIN && <Notice title={R.thinSample} body={R.thinSampleText(r.n)} />}
          {r.ruinAt > 0 && <Notice title={R.ranOut(r.ruinAt)} body={R.ranOutText} />}

          <p className="finding-verdict">
            {v === 'chance' ? F.verdictChance(tText) : v === 'loses' ? F.verdictLoses(tText) : F.verdictGains(tText)}
            {' '}{F.seasonsInProfit(seasonsInProfit(r), r.bySeason.length)}
          </p>

          <section>
            <h2>{F.bySeason}</h2>
            <Breakdown first={F.season} rows={r.bySeason} name={(k) => k} F={F} />
          </section>
          <section>
            <h2>{F.byLeague}</h2>
            <Breakdown first={F.league} rows={r.byCompetition} name={leagueName} F={F} />
          </section>

          <section>
            <h2>{F.tryTitle}</h2>
            <p>{presetName ? F.tryPreset(presetName) : F.tryBuild}</p>
            <p><Link to="/auto" className="btn btn-primary">{F.open}</Link></p>
          </section>

          <section>
            <h2>{F.methodTitle}</h2>
            <p>{F.methodText}</p>
            <p>{F.honest}</p>
            <p className="findings-note">{F.generated(generatedDate())}</p>
          </section>
        </article>
      </main>
    </>
  );
}

function Tile({ label, value, sub, tone, title }: { label: string; value: string; sub?: string; tone?: string; title?: string }) {
  return (
    <div className="tile" title={title}>
      <div className="tile-label">{label}</div>
      <div className={'tile-value num ' + (tone ?? '')}>{value}</div>
      {sub && <div className="tile-sub">{sub}</div>}
    </div>
  );
}

function Notice({ title, body }: { title: string; body: string }) {
  return <div className="notice"><span className="ic">!</span><div><strong>{title}</strong> {body}</div></div>;
}

function Breakdown({ first, rows, name, F }: { first: string; rows: GroupRow[]; name: (k: string) => string; F: { colBets: string; colPl: string; colRoi: string } }) {
  return (
    <table className="finding-table">
      <thead><tr><th>{first}</th><th className="num">{F.colBets}</th><th className="num">{F.colPl}</th><th className="num">{F.colRoi}</th></tr></thead>
      <tbody>
        {rows.map((g) => (
          <tr key={g.key}>
            <td>{name(g.key)}</td>
            <td className="num">{num(g.n, 0)}</td>
            <td className={'num ' + plClass(g.profit)}>{signed(g.profit)}</td>
            <td className={'num ' + plClass(g.roi)}>{pct(g.roi)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
