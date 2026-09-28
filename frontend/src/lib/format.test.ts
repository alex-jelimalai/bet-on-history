import { describe, expect, it } from 'vitest';
import { ago, countdown, dateUTC, dayUTC, money, money0, ordinal, pct, pct0, signed } from './format';

describe('money', () => {
  it('formats with two decimals and a leading sign only when negative', () => {
    expect(money(1234.5)).toBe('$1,234.50');
    expect(money(-10)).toBe('-$10.00');
    expect(money0(999.6)).toBe('$1,000');
  });
  it('signed always carries the sign, so polarity never relies on colour', () => {
    expect(signed(14)).toBe('+$14.00');
    expect(signed(-3.5)).toBe('-$3.50');
    expect(signed(0)).toBe('$0.00');
  });
  it('percentages', () => {
    expect(pct(0.082)).toBe('+8.2%');
    expect(pct(-0.5)).toBe('-50.0%');
    expect(pct0(0.555)).toBe('56%');
  });
});

describe('dates', () => {
  it('historical dates read DD/MM/YYYY in UTC', () => {
    expect(dateUTC('2024-03-09T23:30:00Z')).toBe('09/03/2024');
    expect(dayUTC('2024-03-09T15:00:00Z')).toBe('Sat 09/03/2024');
  });
  it('countdown and ago read naturally', () => {
    expect(countdown(0)).toBe('now');
    expect(countdown(45 * 60000)).toBe('in 45m');
    expect(countdown((2 * 60 + 5) * 60000)).toBe('in 2h 05m');
    expect(countdown((26 * 60) * 60000)).toBe('in 1d 2h');
    expect(ago(20000)).toBe('just now');
    expect(ago(3 * 3600000)).toBe('3h ago');
  });
  it('ordinals', () => {
    expect([1, 2, 3, 4, 11, 12, 13, 21, 22].map(ordinal)).toEqual(['1st', '2nd', '3rd', '4th', '11th', '12th', '13th', '21st', '22nd']);
  });
});
