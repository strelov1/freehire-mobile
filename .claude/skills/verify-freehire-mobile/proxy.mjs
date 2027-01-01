// Read-only stand-in API for checking cards in Expo web: forwards GETs to prod,
// answers the session and private reads itself, and never forwards a write.
import { createServer } from 'node:http';
import { existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const flags = join(tmpdir(), 'freehire-verify');

const signedIn = () => existsSync(join(flags, 'signed-in'));
const extremes = () => existsSync(join(flags, 'extremes'));
const saved = new Set();

const synthetic = {
  public_slug: 'synthetic-extreme', source: 'whatjobs-uk', source_type: 'aggregator',
  title: 'Principal Staff Backend and Platform Infrastructure Engineer (Distributed Systems, Payments)',
  company: 'The Extraordinarily Long Company Name Holdings International', company_slug: 'x',
  location: 'London, Manchester, Edinburgh, United Kingdom', countries: ['gb', 'fr', 'de', 'us', 'ca', 'nl', 'ie'],
  regions: ['uk', 'eu'], work_mode: 'remote', direct_apply: true, view_count: 15432,
  collections: ['uk-skilled-worker-sponsor', 'us-h1b-sponsor'], equity: 'salary_and_equity', apply_questions: 12,
  application_deadline: '2027-02-28',
  skills: ['event-driven-architecture', 'postgresql', 'go', 'kubernetes', 'terraform', 'kafka', 'redis'],
  posted_at: new Date(Date.now() - 40 * 86400000).toISOString(),
  reality: { class: 'likely-evergreen', age_days: 210, repost_count: 4, mass_posting_count: 1, fake_freshness: false },
  enrichment: { salary_min: 1200000, salary_max: 1600000, salary_currency: 'GBP', salary_period: 'year', employment_type: 'full_time', seniority: 'principal' },
  description: '<p>Own the platform.</p>',
};

createServer(async (req, res) => {
  const headers = {
    'access-control-allow-origin': req.headers.origin ?? '*',
    'access-control-allow-credentials': 'true',
    'access-control-allow-headers': req.headers['access-control-request-headers'] ?? '*',
    'access-control-allow-methods': 'GET,POST,PUT,PATCH,DELETE,OPTIONS',
    'content-type': 'application/json',
  };
  const send = (status, body) => { res.writeHead(status, headers); res.end(JSON.stringify(body)); };
  if (req.method === 'OPTIONS') return send(204, {});
  const url = new URL(req.url, 'http://x');
  const path = url.pathname;
  console.log(req.method, path);

  if (signedIn()) {
    const user = { id: 1, email: 'verify@example.com', role: 'user', beta_tester: false };
    if (path.endsWith('/auth/me')) return send(200, { data: user, user });
    if (path === '/api/v1/me/profile') return send(200, { data: { specializations: [], skills: ['aws', 'python', 'sql', 'postgresql', 'go', 'java'], seniorities: [], excluded_skills: [], location_preferences: null } });
    if (path === '/api/v1/me/tracking/saved' || path.endsWith('/saved-slugs')) return send(200, { data: [...saved] });
    const save = /^\/api\/v1\/jobs\/([^/]+)\/save$/.exec(path);
    if (save) { if (req.method === 'DELETE') saved.delete(save[1]); else saved.add(save[1]); return send(200, { data: {} }); }
    if (path.startsWith('/api/v1/me/')) return send(200, { data: [], meta: { offset: 0, limit: 20, total: 0, unread_count: 0 } });
  }
  if (req.method !== 'GET' || path.startsWith('/api/v1/me/') || path.includes('/auth/me')) return send(401, { error: 'unauthorized' });

  let upstream;
  try {
    upstream = await fetch('https://freehire.me' + req.url, { headers: { accept: 'application/json' } });
  } catch (error) {
    return send(502, { error: String(error) });
  }
  const body = await upstream.json().catch(() => null);
  if (extremes() && path === '/api/v1/jobs/search' && Array.isArray(body?.data) && !Number(url.searchParams.get('offset'))) body.data.unshift(synthetic);
  send(upstream.status, body);
}).listen(8080, () => console.log('proxy on 8080'));
