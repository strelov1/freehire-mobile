import { cardLines, cardLocation, cardSource, countryFlag, credentialLabels, skillLabel } from '@/lib/cardFacts';
import type { Job } from '@/lib/types';

const job = (over: Partial<Job>): Job => ({ public_slug: 'a', title: 'T', company: 'C', ...over });

describe('cardLines', () => {
  it('splits arrangement and region from the facts', () => {
    const lines = cardLines(
      job({ work_mode: 'remote', regions: ['eu'], enrichment: { employment_type: 'full_time', seniority: 'senior' } }),
    );

    expect(lines.geoTags).toEqual(['Remote', 'Europe']);
    expect(lines.metaFacts).toEqual(['Full-time', 'Senior']);
  });

  it('falls back to the arrangement the enrichment states', () => {
    expect(cardLines(job({ enrichment: { work_mode: 'remote' } })).geoTags).toEqual(['Remote']);
  });

  it('drops the region a flag already names', () => {
    const lines = cardLines(job({ regions: ['uk'], countries: ['gb'] }));

    expect(lines.geoTags).toEqual([]);
    expect(lines.metaFacts).toEqual([]);
  });

  it('adds the deadline, equity and what the form asks', () => {
    const lines = cardLines(
      job({ application_deadline: '2027-02-01', equity: 'equity_only', apply_questions: 0 }),
    );

    expect(lines.metaFacts).toEqual(['Apply by 2027-02-01', 'Equity only', 'No extra questions']);
  });

  it('keeps questions off a closed posting', () => {
    expect(cardLines(job({ apply_questions: 3, closed_at: '2027-01-01T00:00:00Z' })).metaFacts).toEqual([]);
  });

  it('leads with the views only where there is no company rail to carry them', () => {
    expect(cardLines(job({ view_count: 1 })).metaFacts).toEqual([]);
    expect(cardLines(job({ view_count: 1 }), { hideCompany: true }).metaFacts).toEqual(['1 view']);
  });
});

describe('cardLocation', () => {
  it.each([
    ['New York, USA', ['us'], 'New York'],
    ['Remote (US)', ['us'], null],
    ['Zagreb (Sesvete)', ['hr'], 'Zagreb (Sesvete)'],
    ['Germany', ['de'], null],
    ['', [], null],
  ])('%s → %s', (location, countries, expected) => {
    expect(cardLocation(location, countries)).toBe(expected);
  });
});

describe('labels', () => {
  it('names skills from the dictionary, and reads an unknown slug as words', () => {
    expect(skillLabel('ci-cd')).toBe('CI/CD');
    expect(skillLabel('not-a-skill')).toBe('Not A Skill');
  });

  it('folds the per-country whatjobs sources into the one brand', () => {
    expect(cardSource(job({ source: 'whatjobs-ae', source_type: 'aggregator' }))).toMatchObject({
      label: 'WhatJobs',
      kind: 'Aggregator',
    });
    expect(cardSource(job({}))).toBeNull();
  });

  it('draws a flag only for a two-letter code', () => {
    expect(countryFlag('fr')).toBe('🇫🇷');
    expect(countryFlag('xyz')).toBe('XYZ');
  });

  it('labels only the register-backed credentials', () => {
    expect(credentialLabels(['techstars', 'us-h1b-sponsor'])).toEqual(['H-1B sponsor · USCIS']);
  });
});
