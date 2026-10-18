import { Link } from 'react-router-dom';
import { useT } from '../i18n';

/* The part of the front page that search engines read: what the product is,
   the three modes, the honesty features and a few plain questions. It sits
   under the sign-in grid and is prerendered into index.html at build time,
   so it must render without a browser (no window or document during
   render). */
export function LandingAbout({ onRegister }: { onRegister: () => void }) {
  const t = useT();
  return (
    <section className="auth-about" aria-labelledby="about-what">
      <div className="auth-about-inner">
        <h2 id="about-what">{t.landing.whatTitle}</h2>
        <p>{t.landing.whatText}</p>

        <h2>{t.landing.waysTitle}</h2>
        <div className="auth-ways">
          <article><h3>{t.auth.featManual}</h3><p>{t.landing.manualText}</p></article>
          <article><h3>{t.auth.featAuto}</h3><p>{t.landing.autoText}</p></article>
          <article><h3>{t.auth.featLive}</h3><p>{t.landing.liveText}</p></article>
        </div>

        <h2>{t.landing.honestTitle}</h2>
        <p>{t.landing.honestText}</p>
        <ul className="auth-honest">
          {t.landing.honestPoints.map((p) => <li key={p}>{p}</li>)}
        </ul>

        <h2>{t.landing.faqTitle}</h2>
        <dl className="auth-faq">
          {t.landing.faq.map((f) => <div key={f.q}><dt>{f.q}</dt><dd>{f.a}</dd></div>)}
        </dl>

        {/* A real link for crawlers; in the app it switches the card above. */}
        <p className="auth-cta">
          <Link className="btn btn-primary btn-lg" to="/login#register" onClick={(e) => { e.preventDefault(); onRegister(); }}>{t.landing.cta}</Link>
        </p>
      </div>
    </section>
  );
}
