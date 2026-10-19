import { describe, expect, it } from 'vitest';
import { isMemberPage, pathForTab, sharedPath, sharedToken, tabFromPath } from './routes';

describe('simulator addresses', () => {
  it('gives each mode a page and keeps / for manual play', () => {
    expect(tabFromPath('/')).toBe('manual');
    expect(tabFromPath('/manual')).toBe('manual');
    expect(tabFromPath('/auto')).toBe('auto');
    expect(tabFromPath('/live')).toBe('live');
    expect(pathForTab('manual')).toBe('/');
    expect(pathForTab('auto')).toBe('/auto');
    expect(pathForTab('live')).toBe('/live');
  });

  it('opens a shared strategy on the auto tab', () => {
    expect(sharedToken(sharedPath('AbCdEfGhIjKlMnOpQrStUv'))).toBe('AbCdEfGhIjKlMnOpQrStUv');
    expect(tabFromPath('/s/AbCdEfGhIjKlMnOpQrStUv')).toBe('auto');
    expect(sharedToken('/s/')).toBeNull();
    expect(sharedToken('/s/a.b')).toBeNull();
    expect(sharedToken('/auto')).toBeNull();
  });

  it('knows which pages are for members only', () => {
    ['/manual', '/auto', '/live', '/plans', '/s/abc'].forEach((p) => expect(isMemberPage(p), p).toBe(true));
    ['/', '/login', '/terms', '/privacy', '/s/', '/other'].forEach((p) => expect(isMemberPage(p), p).toBe(false));
  });
});
