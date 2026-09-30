import { describe, expect, it } from 'vitest';
import { meta } from '../test/fixtures';
import { describePattern, firstLegText, teamPick, tieText } from './text';

describe('knockout copy', () => {
  it('reads an aggregate win', () => {
    expect(tieText({ winner: 'Arsenal', loser: 'Bayern Munchen', winnerGoals: 3, loserGoals: 2, via: 'AGGREGATE', final: false }))
      .toBe('Arsenal go through 3-2 on aggregate.');
  });
  it('reads a shoot-out after a level tie', () => {
    expect(tieText({ winner: 'Porto', loser: 'Inter', winnerGoals: 2, loserGoals: 2, via: 'PENALTIES', final: false }))
      .toBe('Level 2-2 on aggregate, Porto go through on penalties.');
  });
  it('reads a final', () => {
    expect(tieText({ winner: 'Milan', loser: 'Ajax', winnerGoals: 1, loserGoals: 0, via: 'RESULT', final: true })).toBe('Milan win the final.');
    expect(tieText({ winner: 'Milan', loser: 'Ajax', winnerGoals: 1, loserGoals: 1, via: 'PENALTIES', final: true })).toBe('Level at full time, Milan win the final on penalties.');
    expect(tieText(null)).toBe('');
  });
  it('reads the first leg', () => {
    expect(firstLegText({ home: 'Bayern Munchen', away: 'Arsenal', homeGoals: 1, awayGoals: 1 })).toBe('First leg: Bayern Munchen 1-1 Arsenal');
    expect(firstLegText(null)).toBe('');
  });
});

describe('patterns', () => {
  it('describes a pattern as a sentence', () => {
    expect(describePattern(meta, { id: 'a', on: true, n: 2, trigger: 'W', venue: 'home', bet: 'win', stake: 10, exclude: [] }))
      .toBe('After 2 wins in a row, bet on the team to win, home games only');
    expect(describePattern(meta, { id: 'a', on: true, n: 1, trigger: 'L', venue: 'any', bet: 'win', stake: 10, exclude: [] }))
      .toBe('After a loss, bet on the team to win');
    expect(describePattern(meta, { id: 'a', on: true, n: 0, trigger: 'W', venue: 'away', bet: 'win', stake: 10, exclude: [] }))
      .toBe('Every game, bet on the team to win, away games only');
    expect(describePattern(meta, { id: 'a', on: true, n: 1, trigger: 'L', venue: 'any', bet: 'win', stake: 10, exclude: ['barcelona', 'real-madrid'] }))
      .toBe('After a loss, bet on the team to win, not against Barcelona and Real Madrid');
  });
  it('team picks are relative to the team', () => {
    expect(teamPick('Arsenal', 'win')).toBe('Arsenal to win');
    expect(teamPick('Arsenal', 'under')).toBe('Under 2.5 goals');
  });
});
