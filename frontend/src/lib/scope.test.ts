import { describe, expect, it } from 'vitest';
import type { Catalogue } from '../api/types';
import { fitSeason, seasonsFor } from './scope';

/* Two leagues that cover different years, and a cup that covers one. */
const catalogue: Catalogue = {
  dataset: { code: 'history', name: 'Historical results', synthetic: false },
  competitions: [
    { code: 'EPL', name: 'Premier League', kind: 'LEAGUE', countryCode: 'ENG', shortName: 'EPL', seasons: ['2020/21', '2021/22', '2022/23'] },
    { code: 'LIGA', name: 'La Liga', kind: 'LEAGUE', countryCode: 'ESP', shortName: 'LIGA', seasons: ['2019/20', '2020/21'] },
    { code: 'UCL', name: 'Champions League', kind: 'EUROPE', countryCode: 'EUR', shortName: 'UCL', seasons: ['2021/22'] }
  ],
  seasons: ['2019/20', '2020/21', '2021/22', '2022/23'],
  liveSeason: { label: '2022/23', sourceSeason: '2022/23' }
};

describe('seasonsFor', () => {
  it('offers only the seasons the chosen competitions have games in', () => {
    expect(seasonsFor(catalogue, ['EPL'])).toEqual(['2020/21', '2021/22', '2022/23']);
    expect(seasonsFor(catalogue, ['LIGA'])).toEqual(['2019/20', '2020/21']);
    expect(seasonsFor(catalogue, ['LIGA', 'UCL'])).toEqual(['2019/20', '2020/21', '2021/22']);
  });

  it('offers every season with data when nothing is chosen', () => {
    expect(seasonsFor(catalogue, [])).toEqual(catalogue.seasons);
  });
});

describe('fitSeason', () => {
  it('keeps a season the competitions still cover', () => {
    const scope = { competitions: ['EPL', 'LIGA'], season: '2020/21', teams: ['arsenal'] };
    expect(fitSeason(scope, catalogue)).toBe(scope);
  });

  it('moves to the latest covered season when the season drops out', () => {
    expect(fitSeason({ competitions: ['LIGA'], season: '2022/23', teams: [] }, catalogue).season).toBe('2020/21');
  });

  it('leaves the season alone when nothing is chosen', () => {
    expect(fitSeason({ competitions: [], season: '2022/23', teams: [] }, catalogue).season).toBe('2022/23');
  });
});
