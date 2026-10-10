import { afterEach, describe, expect, it } from 'vitest';
import { meta } from '../test/fixtures';
import { describePattern, leadLabel, roundText, teamPick, teamsSummary } from '../lib/text';
import { en, type Messages } from './en';
import { LANGS, lang, langTag, msgs, setLang } from '.';

/* Every string leaf with its path, calling functions with sample arguments so
   their output can be compared too. */
function leaves(m: unknown, path = ''): [string, string][] {
  if (typeof m === 'string') return [[path, m]];
  if (typeof m === 'function') {
    const args = Array.from({ length: m.length }, (_, i) => (i === 0 ? 2 : 'Arsenal'));
    const out = (m as (...a: unknown[]) => unknown)(...args);
    return typeof out === 'string' || typeof out === 'number' ? [[path + '()', String(out)]] : [];
  }
  if (Array.isArray(m)) return m.flatMap((v, i) => leaves(v, path + '[' + i + ']'));
  if (m && typeof m === 'object') return Object.entries(m).flatMap(([k, v]) => leaves(v, path ? path + '.' + k : k));
  return [];
}

/* Strings that rightly read the same in English: the brand, symbols, and
   words these languages share or borrow (German "Name", French "Score",
   Italian "Password", Romanian "Profit"). A new entry should be one of those,
   not a missed translation. */
const SAME_OK = /^(\d|[12X]{1,2}|1X|X2|12|\+1|ROI|Enter|VS|FT|Live|Bankroll|n\/a|Over 2\.5|Under 2\.5|.*\(H\)|.*\(A\)|Arsenal|, |: )/;
const SHARED = new Set(['Bet on History', 'Simulator', 'Teams', 'Start', 'Name', 'Final', 'Notifications', 'Date', 'Score',
  'NEUT', 'Double chance', 'Account', 'Email', 'Password', 'Profit']);

describe('catalogues', () => {
  afterEach(() => setLang('en'));

  it('English is the default', () => {
    expect(lang()).toBe('en');
    expect(langTag()).toBe('en-AU');
    expect(msgs()).toBe(en);
  });

  it('offers the eight languages under their own names', () => {
    expect(LANGS.map((l) => l.messages.langName)).toEqual(['English', 'Română', 'Русский', 'Français', 'Italiano', 'Español', 'Português', 'Deutsch']);
  });

  it('every language has the same keys as English, including the keyed tables', () => {
    const keys = (m: Messages) => leaves(m).map(([p]) => p).sort();
    LANGS.forEach((l) => {
      expect(keys(l.messages), l.id).toEqual(keys(en));
      expect(Object.keys(l.messages.football.presets).sort(), l.id).toEqual(Object.keys(en.football.presets).sort());
      expect(l.messages.weekdays, l.id).toHaveLength(7);
      expect(l.messages.auth.strength, l.id).toHaveLength(5);
    });
  });

  it('leaves no long English sentence untranslated', () => {
    const english = new Map(leaves(en));
    const same = Object.fromEntries(LANGS.filter((l) => l.id !== 'en').map((l) => [l.id,
      leaves(l.messages).filter(([p, v]) => v.length > 3 && v === english.get(p) && !SAME_OK.test(v) && !SHARED.has(v)).map(([p, v]) => p + ' = ' + v)]));
    expect(same).toEqual({ ro: [], ru: [], fr: [], it: [], es: [], pt: [], de: [] });
  });

  it('keeps the house rule against en and em dashes', () => {
    LANGS.forEach((l) => leaves(l.messages).forEach(([p, v]) => expect(v, l.id + ' ' + p).not.toMatch(/[\u2013\u2014]/)));
  });
});

describe('grammar', () => {
  afterEach(() => setLang('en'));

  it('English keeps its ordinals and plurals', () => {
    expect([1, 2, 3, 4, 11, 12, 13, 21, 22].map((n) => en.manual.tablePos(n, '1.50').split(' ')[0]))
      .toEqual(['1st', '2nd', '3rd', '4th', '11th', '12th', '13th', '21st', '22nd']);
    expect(en.scope.clubs(1)).toBe('1 club');
    expect(en.scope.clubs(3)).toBe('3 clubs');
    expect(leadLabel(3 * 3600000)).toBe('3 hours');
    expect(leadLabel(48 * 3600000)).toBe('2 days');
  });

  it('Russian uses its three plural forms', () => {
    setLang('ru');
    const forms = [1, 2, 5, 21, 22, 25].map((n) => msgs().scope.clubs(n));
    expect(new Set(forms.map((f) => f.split(' ').slice(1).join(' '))).size).toBe(3);
    expect(forms[0].split(' ')[1]).toBe(forms[3].split(' ')[1]);
  });

  it('Romanian adds "de" from twenty', () => {
    setLang('ro');
    expect(msgs().scope.clubs(20)).toMatch(/^20 de /);
    expect(msgs().scope.clubs(5)).not.toMatch(/ de /);
  });

  it('pattern sentences, picks and rounds follow the language', () => {
    const p = { id: 'a', on: true, n: 2, trigger: 'W', venue: 'home' as const, bet: 'win', stake: 10, exclude: [] };
    const english = describePattern(meta, p);
    LANGS.filter((l) => l.id !== 'en').forEach((l) => {
      setLang(l.id);
      expect(describePattern(meta, p), l.id).not.toBe(english);
      expect(teamPick('Arsenal', 'win'), l.id).toContain('Arsenal');
      expect(roundText({ stage: 'GROUP', round: 3, groupLabel: 'C', leg: null }), l.id).toMatch(/C.*3|3.*C/);
      expect(teamsSummary(['A', 'B', 'C', 'D']), l.id).toContain('2');
    });
  });
});
