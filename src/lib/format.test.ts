import { formatSalary, profileLocationSummary, timeAgoLong } from './format';
import type { LocationPreferences } from './types';

describe('profileLocationSummary', () => {
  it('returns no lines for null', () => {
    expect(profileLocationSummary(null)).toEqual([]);
  });

  it('summarizes work modes as one line', () => {
    const loc: LocationPreferences = { work_modes: ['remote', 'onsite'], relocation: { open: false } };
    expect(profileLocationSummary(loc)).toEqual(['Open to: Remote, On-site']);
  });

  it('summarizes remote reach, labelling regions and uppercasing countries', () => {
    const loc: LocationPreferences = {
      remote: { regions: ['eu', 'latam'], countries: ['de', 'br'] },
      relocation: { open: false },
    };
    expect(profileLocationSummary(loc)).toEqual(['Remote: Europe, LATAM, DE, BR']);
  });

  it('summarizes the base as country and city together', () => {
    const loc: LocationPreferences = { base: { country: 'de', city: 'Berlin' }, relocation: { open: false } };
    expect(profileLocationSummary(loc)).toEqual(['Based in: Berlin, DE']);
  });

  it('summarizes the base with only a country', () => {
    const loc: LocationPreferences = { base: { country: 'de' }, relocation: { open: false } };
    expect(profileLocationSummary(loc)).toEqual(['Based in: DE']);
  });

  it('summarizes the base with only a city', () => {
    const loc: LocationPreferences = { base: { city: 'Berlin' }, relocation: { open: false } };
    expect(profileLocationSummary(loc)).toEqual(['Based in: Berlin']);
  });

  it('includes relocation targets only when open is true', () => {
    const loc: LocationPreferences = {
      relocation: { open: true, regions: ['uk'], countries: ['us'] },
    };
    expect(profileLocationSummary(loc)).toEqual(['Open to relocation: UK, US']);
  });

  it('omits relocation when open is true but no targets are set', () => {
    const loc: LocationPreferences = { relocation: { open: true } };
    expect(profileLocationSummary(loc)).toEqual([]);
  });

  it('omits relocation entirely when open is false, even with targets present', () => {
    const loc: LocationPreferences = {
      relocation: { open: false, regions: ['uk'], countries: ['us'] },
    };
    expect(profileLocationSummary(loc)).toEqual([]);
  });

  it('orders all parts consistently, each independently omitted when empty', () => {
    const loc: LocationPreferences = {
      work_modes: ['hybrid'],
      remote: { regions: ['eu'] },
      base: { country: 'de', city: 'Berlin' },
      relocation: { open: true, countries: ['us'] },
    };
    expect(profileLocationSummary(loc)).toEqual([
      'Open to: Hybrid',
      'Remote: Europe',
      'Based in: Berlin, DE',
      'Open to relocation: US',
    ]);
  });
});

describe('timeAgoLong', () => {
  const ago = (seconds: number) => new Date(Date.now() - seconds * 1000).toISOString();

  it.each([
    [10, 'just now'],
    [3600, '1 hour ago'],
    [86400, 'yesterday'],
    [3 * 86400, '3 days ago'],
    [14 * 86400, '2 weeks ago'],
  ])('%i seconds → %s', (seconds, expected) => {
    expect(timeAgoLong(ago(seconds))).toBe(expected);
  });

  it('is empty without a timestamp', () => {
    expect(timeAgoLong(null)).toBe('');
  });
});

describe('compact salary', () => {
  it('keeps the tenths that tell two small bounds apart', () => {
    const pay = { salary_min: 2400, salary_max: 2500, salary_currency: 'USD', salary_period: 'month' };

    expect(formatSalary(pay, 'compact')).toBe('2.4K – 2.5K $ / mo');
  });
});
