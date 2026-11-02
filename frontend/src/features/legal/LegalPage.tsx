import { Link } from 'react-router-dom';
import { useCatalogue } from '../../api/queries';
import { Brand, SyntheticBadge } from '../../components/Header';
import { LanguagePicker } from '../../components/LanguagePicker';
import { useDocumentTitle } from '../../lib/title';
import { useT } from '../../i18n';

/* The Terms of Service and the Privacy Policy: public pages, one text per
   language in the catalogues under `legal`. */
export function LegalPage({ kind }: { kind: 'terms' | 'privacy' }) {
  const t = useT();
  const doc = t.legal[kind];
  const other = kind === 'terms' ? 'privacy' : 'terms';
  const catalogue = useCatalogue();
  useDocumentTitle(doc.title);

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
      <main className="main legal-page">
        <div><Link to="/" className="btn btn-sm">{t.legal.back}</Link></div>
        <article className="legal">
          <h1>{doc.title}</h1>
          <p className="legal-updated">{t.legal.updated(doc.updated)}</p>
          {doc.sections.map((s) => (
            <section key={s.heading}>
              <h2>{s.heading}</h2>
              {s.paragraphs.map((p) => <p key={p}>{p}</p>)}
            </section>
          ))}
          <p className="legal-foot"><Link to={'/' + other}>{t.legal[other].title}</Link></p>
        </article>
      </main>
    </>
  );
}

/* "By creating an account you accept the {terms} and the {privacy}." with
   the two names as links, in whatever order the language puts them. */
export function AgreeLine() {
  const t = useT();
  const parts = t.legal.agree.split(/(\{terms\}|\{privacy\})/);
  return (
    <p className="auth-agree">
      {parts.map((p, i) => p === '{terms}' ? <Link key={i} to="/terms" target="_blank" rel="noopener">{t.legal.terms.title}</Link>
        : p === '{privacy}' ? <Link key={i} to="/privacy" target="_blank" rel="noopener">{t.legal.privacy.title}</Link>
        : <span key={i}>{p}</span>)}
    </p>
  );
}

export function LegalLinks() {
  const t = useT();
  return (
    <p className="auth-legal">
      <Link to="/findings">{t.findings.title}</Link>
      <span aria-hidden="true"> · </span>
      <Link to="/terms">{t.legal.terms.title}</Link>
      <span aria-hidden="true"> · </span>
      <Link to="/privacy">{t.legal.privacy.title}</Link>
    </p>
  );
}
