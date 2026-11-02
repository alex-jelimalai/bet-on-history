import { afterEach, describe, expect, it } from 'vitest';
import { applyRouteMeta } from './seo';

describe('route meta', () => {
  afterEach(() => { document.head.innerHTML = ''; });

  it('points every address at the front page except the legal pages', () => {
    document.head.innerHTML = '<link rel="canonical" href="https://pastpitch.com/">';
    const href = () => document.querySelector<HTMLLinkElement>('link[rel="canonical"]')?.href;
    applyRouteMeta('/login');
    expect(href()).toBe('https://pastpitch.com/');
    applyRouteMeta('/terms');
    expect(href()).toBe('https://pastpitch.com/terms');
    applyRouteMeta('/findings/every-home-team');
    expect(href()).toBe('https://pastpitch.com/findings/every-home-team');
    applyRouteMeta('/');
    expect(href()).toBe('https://pastpitch.com/');
  });

  it('asks search engines to skip the members\' pages and nothing else', () => {
    const robots = () => document.querySelector('meta[name="robots"]')?.getAttribute('content');
    applyRouteMeta('/plans');
    expect(robots()).toBe('noindex');
    applyRouteMeta('/plans');
    expect(document.querySelectorAll('meta[name="robots"]')).toHaveLength(1);
    for (const p of ['/manual', '/auto', '/live', '/s/AbCdEfGhIjKlMnOpQrStUv']) {
      applyRouteMeta(p);
      expect(robots(), p).toBe('noindex');
    }
    applyRouteMeta('/');
    expect(robots()).toBeUndefined();
    applyRouteMeta('/login');
    expect(robots()).toBeUndefined();
  });
});
