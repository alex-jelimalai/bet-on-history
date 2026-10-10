import { describe, expect, it } from 'vitest';
import { freeName, sameName } from './names';

describe('live strategy names', () => {
  it('match ignoring case and outer spaces', () => {
    expect(sameName('Streaks and bounces', '  streaks AND bounces ')).toBe(true);
    expect(sameName('Streaks', 'Streaks 2')).toBe(false);
  });

  it('suggest the first free numbered name', () => {
    expect(freeName('Streaks', ['Bounces'])).toBe('Streaks');
    expect(freeName('Streaks', ['streaks'])).toBe('Streaks (2)');
    expect(freeName('Streaks', ['Streaks', 'Streaks (2)'])).toBe('Streaks (3)');
  });

  it('stay within 60 characters', () => {
    const long = 'x'.repeat(60);
    expect(freeName(long, [long])).toBe('x'.repeat(56) + ' (2)');
  });
});
