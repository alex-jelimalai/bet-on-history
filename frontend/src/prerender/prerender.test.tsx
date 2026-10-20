import { describe, expect, it } from 'vitest';
import { en } from '../i18n/en';
import { homeMarkup, prerender } from './home';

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

  it('fills the empty root of index.html and refuses any other page', () => {
    const page = '<body><div id="root"></div></body>';
    expect(prerender(page)).toMatch(/<div id="root"><div class="auth">/);
    expect(() => prerender('<body><div id="app"></div></body>')).toThrow(/root/);
  });
});
