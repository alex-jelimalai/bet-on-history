import { Link } from 'react-router-dom';
import { useCatalogue } from '../../api/queries';
import { Brand, SyntheticBadge } from '../../components/Header';
import { LanguagePicker } from '../../components/LanguagePicker';
import { FINDINGS, GENERATED_ON, findingPath } from '../../findings/findings';
import { num, pct, plClass, signed } from '../../lib/format';
import { useDocumentTitle } from '../../lib/title';
import { lang, useT } from '../../i18n';

/* The findings index: every question with its headline numbers. Public and
   prerendered, so nothing here waits on a query or touches the window. */
export function FindingsPage() {
  const t = useT();
  const F = t.findings;
  useDocumentTitle(F.title);
  const catalogue = useCatalogue();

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
        <div><Link to="/" className="btn btn-sm">{F.back}</Link></div>
        <div className="findings-intro">
          <h1>{F.title}</h1>
          <p>{F.intro}</p>
          {lang() !== 'en' && <p className="findings-note">{F.englishOnly}</p>}
        </div>
        <ul className="findings-list">
          {FINDINGS.map((f) => (
            <li key={f.slug}>
              <Link to={findingPath(f.slug)} className="card finding-card">
                <h2>{f.title}</h2>
                <p>{f.summary}</p>
                <div className="finding-stats">
                  <span>{F.bets} <strong className="num">{num(f.result.n, 0)}</strong></span>
                  <span>{F.profit} <strong className={'num ' + plClass(f.result.profit)}>{signed(f.result.profit)}</strong></span>
                  <span>{F.roi} <strong className={'num ' + plClass(f.result.roi)}>{pct(f.result.roi)}</strong></span>
                  <span>{t.results.skillOrLuck} <strong className="num">t {f.result.t.toFixed(2)}</strong></span>
                </div>
              </Link>
            </li>
          ))}
        </ul>
        <p className="findings-note">{F.generated(generatedDate())}</p>
      </main>
    </>
  );
}

/* results.json keeps the ISO date; readers see DD/MM/YYYY like every other date. */
export function generatedDate(): string {
  const [y, m, d] = GENERATED_ON.split('-');
  return d + '/' + m + '/' + y;
}
