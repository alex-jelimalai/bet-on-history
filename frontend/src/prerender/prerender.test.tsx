import { describe, expect, it } from 'vitest';
import { en } from '../i18n/en';
import { FINDINGS } from '../findings/findings';
import { homeMarkup, pageMarkup, prerender, withPageMeta } from './home';

describe('prerendered front page', () => {
  it('carries the pitch, the about section and the legal links as plain HTML', () => {
    const html = homeMarkup();
    expect(html).toContain('<h1>' + en.auth.pitchTitle + '</h1>');
    expect(html).toContain(en.landing.whatTitle);
    expect(html).toContain(en.landing.faq[0].q);
    expect(html).toContain(en.landing.testimonials[0].quote);
    expect(html).toContain('href="/terms"');
    expect(html).toContain('href="/login#register"');
    /* No form yet: the session check is pending until the app runs. */
    expect(html).not.toContain('<form');
    expect(html).toContain(en.common.checkingSession);
  });

  it('renders every findings page with its words, its numbers and its chart', () => {
    const index = pageMarkup('/findings');
    expect(index).toContain('<h1>' + en.findings.title + '</h1>');
    for (const f of FINDINGS) {
      expect(index).toContain('href="/findings/' + f.slug + '"');
      const page = pageMarkup('/findings/' + f.slug);
      expect(page).toContain('<h1>' + f.title + '</h1>');
      expect(page).toContain(f.belief.replace(/'/g, '&#x27;'));
      expect(page).toContain('<svg viewBox="0 0 640 240"');
      expect(page).toContain(en.findings.methodTitle);
    }
  });

  it('gives a findings page its own head', () => {
    const template = '<title>PastPitch | x</title><meta name="description" content="x"><link rel="canonical" href="https://pastpitch.com/">'
      + '<meta property="og:url" content="https://pastpitch.com/"><meta property="og:title" content="x"><meta property="og:description" content="x">'
      + '<meta name="twitter:title" content="x"><meta name="twitter:description" content="x"><meta property="og:type" content="website">'
      + '<script type="application/ld+json">{}</script>';
    const out = withPageMeta(template, { path: '/findings/a', title: 'A & B', description: 'Says "so"' });
    expect(out).toContain('<title>A &amp; B | PastPitch</title>');
    expect(out).toContain('<meta name="description" content="Says &quot;so&quot;">');
    expect(out).toContain('<link rel="canonical" href="https://pastpitch.com/findings/a">');
    expect(out).toContain('<meta property="og:type" content="article">');
    expect(out).not.toContain('ld+json');
    expect(() => withPageMeta('<title>x</title>', { path: '/findings/a', title: 'A', description: 'B' })).toThrow(/lacks/);
  });

  it('fills the empty root of index.html and refuses any other page', () => {
    const page = '<body><div id="root"></div></body>';
    expect(prerender(page)).toMatch(/<div id="root"><div class="auth">/);
    expect(() => prerender('<body><div id="app"></div></body>')).toThrow(/root/);
  });
});
