import { describe, expect, it } from 'vitest';
import { passwordRules, strength, validEmail, validateRegistration } from './password';
import { safeNext } from './safeNext';

describe('redirect allow-list', () => {
  it('names only the app\'s own pages', () => {
    ['/', '/manual', '/auto', '/live', '/plans', '/s/AbCdEfGhIjKlMnOpQrStUv'].forEach((n) => expect(safeNext(n)).toBe(n));
  });
  it('never sends a user off the site', () => {
    ['https://evil.example', '//evil.example', '/\\evil.example', 'javascript:alert(1)', '/admin', '/auto/x', '/s/', '/s/a.b', '/live?x=1', '', null, undefined]
      .forEach((n) => expect(safeNext(n)).toBe('/'));
  });
});

describe('email rule', () => {
  it('accepts a plus in the name and refuses one in the domain', () => {
    expect(validEmail('mary+trial@mail.example.co.uk')).toBe(true);
    expect(validEmail('mary@+1gmail.com')).toBe(false);
    expect(validEmail('mary@gmail')).toBe(false);
  });
});

describe('password feedback', () => {
  it('matches the server rules', () => {
    expect(passwordRules('short', 'a@b.co').find((r) => r.id === 'length')?.ok).toBe(false);
    expect(passwordRules('password123', 'a@b.co').find((r) => r.id === 'common')?.ok).toBe(false);
    expect(passwordRules('mary.jones.harbour', 'mary.jones@example.com').find((r) => r.id === 'email')?.ok).toBe(false);
    expect(passwordRules('blue harbour lantern 7', 'a@b.co').every((r) => r.ok)).toBe(true);
    expect(strength('blue harbour lantern 7').label).toBe('Strong');
  });
  it('validates a registration before it is sent', () => {
    const e = validateRegistration({ name: 'A', email: 'nope', password: 'x', confirm: 'y', adult: false, terms: false });
    expect(Object.keys(e).sort()).toEqual(['adult', 'confirm', 'email', 'name', 'password', 'terms']);
  });
});
