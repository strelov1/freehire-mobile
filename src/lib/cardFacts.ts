/**
 * What a job card says about a posting, as pure functions — the mobile port of
 * the web's `jobRowFacts.ts`, `cardLocation.ts` and the label rules behind them
 * (hire/web/src/lib), so one posting reads the same on the phone and the site.
 */

import { cardTags, formatCount, humanize, regionLabel, timeAgoLong, workArrangement } from './format';
import { COUNTRY_NAMES, SKILL_LABELS, SOURCE_LABELS, SOURCE_LOGO_DOMAINS } from './labels.generated';
import type { Job } from './types';

// --- Names ------------------------------------------------------------------

function titleCase(slug: string): string {
  return humanize(slug).replace(/ ([a-z])/g, (_, letter: string) => ` ${letter.toUpperCase()}`);
}

export function skillLabel(slug: string): string {
  return SKILL_LABELS[slug] ?? titleCase(slug.replace(/-/g, '_'));
}

export function countryName(code: string): string {
  return COUNTRY_NAMES[code.toLowerCase()] ?? code.toUpperCase();
}

/** The flag emoji for an ISO alpha-2 code: its two letters as regional
 *  indicators. Anything else comes back as the upper-cased code. */
export function countryFlag(code: string): string {
  const up = code.trim().toUpperCase();
  if (!/^[A-Z]{2}$/.test(up)) return up;
  return String.fromCodePoint(...[...up].map((letter) => 0x1f1e6 + letter.charCodeAt(0) - 65));
}

// --- Source -----------------------------------------------------------------

const SOURCE_KINDS: Record<string, string> = {
  ats: 'ATS',
  aggregator: 'Aggregator',
  company: 'Company',
  social: 'Community',
};

export type CardSource = { label: string; kind: string | null; domain: string | undefined };

/** Where the posting was read from. The whatjobs-<country> sources are one brand
 *  split per publisher account, and a reader sees the brand once. */
export function cardSource(job: Job): CardSource | null {
  if (!job.source) return null;
  const slug = job.source.toLowerCase();
  const family = slug.startsWith('whatjobs-') ? 'whatjobs' : slug;
  return {
    label: SOURCE_LABELS[family] ?? titleCase(family.replace(/-/g, '_')),
    kind: (job.source_type && SOURCE_KINDS[job.source_type]) || null,
    domain: SOURCE_LOGO_DOMAINS[family],
  };
}

// --- Employer credentials ---------------------------------------------------

/** Register-backed visa-sponsor licences, with the body that publishes each
 *  register. Facts about the employer, not promises about this role. */
const CREDENTIALS: [slug: string, label: string][] = [
  ['uk-skilled-worker-sponsor', 'Licensed UK sponsor · GOV.UK'],
  ['nl-recognised-sponsor', 'Recognised NL sponsor · IND'],
  ['us-h1b-sponsor', 'H-1B sponsor · USCIS'],
  ['ca-lmia-employer', 'LMIA employer · ESDC'],
  ['ie-permit-employer', 'Irish permit employer · DETE'],
  ['dk-fast-track-company', 'Danish Fast-track · SIRI'],
];

export function credentialLabels(collections: string[] | null | undefined): string[] {
  if (!collections?.length) return [];
  return CREDENTIALS.filter(([slug]) => collections.includes(slug)).map(([, label]) => label);
}

// --- Location ---------------------------------------------------------------

const ARRANGEMENT_WORDS = [
  'remote',
  'anywhere',
  'worldwide',
  'global',
  'hybrid',
  'onsite',
  'on-site',
  'on site',
  'fully remote',
  '100% remote',
];

const COUNTRY_ALIASES: Record<string, string[]> = {
  ae: ['uae', 'u.a.e.'],
  cz: ['czech republic'],
  gb: ['uk', 'u.k.'],
  tr: ['turkey'],
  us: ['usa', 'u.s.', 'u.s.a.', 'united states of america'],
};

/**
 * The part of a posting's location line the card has not already said: the flags
 * name the country and the geo tag names the arrangement, so what is left is
 * usually the city. Null when nothing is left.
 */
export function cardLocation(
  location: string | null | undefined,
  countries: string[] | undefined,
): string | null {
  const shown = new Set<string>(ARRANGEMENT_WORDS);
  for (const code of countries ?? []) {
    const lower = code.toLowerCase();
    shown.add(lower);
    shown.add(countryName(code).toLowerCase());
    for (const alias of COUNTRY_ALIASES[lower] ?? []) shown.add(alias);
  }
  const adds = (text: string) => text !== '' && !shown.has(text.toLowerCase());

  const parts: string[] = [];
  for (const segment of (location ?? '').split(/\s*[,;|]\s*|\s+[-–]\s+/)) {
    const m = /^(.*?)\s*\(([^)]*)\)$/.exec(segment.trim());
    const head = (m?.[1] ?? segment).trim();
    const qualifier = (m?.[2] ?? '').trim();
    if (adds(head) && adds(qualifier)) parts.push(`${head} (${qualifier})`);
    else if (adds(head)) parts.push(head);
    else if (adds(qualifier)) parts.push(qualifier);
  }
  return parts.length > 0 ? parts.join(', ') : null;
}

// --- The card's lines -------------------------------------------------------

export const MAX_FLAGS = 5;

const EQUITY_LABELS: Record<string, string> = {
  salary_and_equity: 'Salary + equity',
  equity_only: 'Equity only',
};

function questionsLabel(n: number | null | undefined): string | null {
  if (n == null || !Number.isInteger(n) || n < 0) return null;
  if (n === 0) return 'No extra questions';
  return n === 1 ? '1 question' : `${n} questions`;
}

export type CardLines = {
  /** Arrangement, and the region when no flag names a country. */
  geoTags: string[];
  /** The facts line, in order; the salary follows it. */
  metaFacts: string[];
};

/**
 * The geography line and the facts line, which split `cardTags` between them.
 * `hideCompany` is the employer's own page, where the card draws no rail and its
 * view count leads the facts line instead.
 */
export function cardLines(job: Job, { hideCompany = false } = {}): CardLines {
  const tags = cardTags(job);
  const hasCountries = !!job.countries?.length;
  const region = regionLabel(job.regions);
  const geoTags = [workArrangement(job.work_mode ?? job.enrichment?.work_mode), hasCountries ? null : region].filter(
    (t): t is string => !!t,
  );
  const views = job.view_count ?? 0;

  const metaFacts = [
    timeAgoLong(job.posted_at),
    hideCompany && views > 0 ? `${formatCount(views)} ${views === 1 ? 'view' : 'views'}` : null,
    job.application_deadline ? `Apply by ${job.application_deadline}` : null,
    // A region the flags already name says one place twice.
    ...tags.filter((t) => !geoTags.includes(t) && !(hasCountries && t === region)),
    (job.equity && EQUITY_LABELS[job.equity]) || null,
    job.closed_at ? null : questionsLabel(job.apply_questions),
  ].filter((f): f is string => !!f);

  return { geoTags, metaFacts };
}
