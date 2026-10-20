import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useT } from '../i18n';

/* PLACEHOLDER: invented names, zipped by index with landing.testimonials in
   the catalogues. Swap in real, consented ones before the page goes public,
   or empty landing.testimonials to hide the section. Names stay out of the
   catalogues because they read the same in every language. */
const PEOPLE = [
  { name: 'Daniel K.', initials: 'DK' },
  { name: 'Priya S.', initials: 'PS' },
  { name: 'Marco B.', initials: 'MB' },
  { name: 'Sofia R.', initials: 'SR' },
  { name: 'Tomasz W.', initials: 'TW' },
  { name: 'Ana P.', initials: 'AP' }
];

/* A strip of quote cards that scrolls sideways, by swipe or by the two
   buttons. The buttons grey out at either end; that state is read from the
   DOM in an effect, so the server render (no document) shows both enabled. */
function Testimonials() {
  const t = useT();
  const strip = useRef<HTMLDivElement>(null);
  const [ends, setEnds] = useState({ start: false, end: false });

  useEffect(() => {
    const el = strip.current;
    if (!el) return;
    const read = () => setEnds({ start: el.scrollLeft <= 1, end: el.scrollLeft + el.clientWidth >= el.scrollWidth - 1 });
    read();
    el.addEventListener('scroll', read, { passive: true });
    window.addEventListener('resize', read);
    return () => { el.removeEventListener('scroll', read); window.removeEventListener('resize', read); };
  }, []);

  const step = (dir: 1 | -1) => {
    const el = strip.current;
    if (!el) return;
    const card = el.firstElementChild as HTMLElement | null;
    const gap = 12;
    el.scrollBy({ left: dir * ((card?.offsetWidth ?? el.clientWidth) + gap), behavior: 'smooth' });
  };

  return (
    <>
      <div className="auth-proof-head">
        <div>
          <h2>{t.landing.proofTitle}</h2>
          <p>{t.landing.proofText}</p>
        </div>
        <div className="auth-proof-nav">
          <button type="button" aria-label={t.auto.previous} disabled={ends.start} onClick={() => step(-1)}>
            <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><path d="M10 3 5 8l5 5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" /></svg>
          </button>
          <button type="button" aria-label={t.auto.next} disabled={ends.end} onClick={() => step(1)}>
            <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><path d="m6 3 5 5-5 5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" /></svg>
          </button>
        </div>
      </div>
      <div className="auth-proof" ref={strip}>
        {t.landing.testimonials.map((q, i) => (
          <figure key={q.role}>
            <blockquote><p>{q.quote}</p></blockquote>
            <figcaption>
              <i aria-hidden="true">{PEOPLE[i]?.initials}</i>
              <div><strong>{PEOPLE[i]?.name}</strong><span>{q.role}</span></div>
            </figcaption>
          </figure>
        ))}
      </div>
    </>
  );
}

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

        {t.landing.testimonials.length > 0 && <Testimonials />}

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
