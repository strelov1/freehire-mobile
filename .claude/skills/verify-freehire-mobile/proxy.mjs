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
// Auto-apply and its conversation, kept in memory: nothing is ever applied to.
const attempts = [];
let confirmEach = false;
let told = 0;
const readJson = async (req) => {
  let text = '';
  for await (const chunk of req) text += chunk;
  return text ? JSON.parse(text) : {};
};
const sse = (res, headers, events) => {
  res.writeHead(200, { ...headers, 'content-type': 'text/event-stream' });
  res.end(events.map(([name, data]) => `event: ${name}\ndata: ${JSON.stringify({ type: name, ...data })}\n\n`).join(''));
};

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
    // Answered here: a 401 from production would sign the stand-in user out.
    if (path.endsWith('/match')) return send(200, { data: { total: 0, exact_count: 0, adjacent_count: 0, coverage_percent: 0, matched: [], adjacent: [], missing: [] } });
    if (path === '/api/v1/me/plan') return send(200, { data: { plan: 'pro', resets_at: '2099-01-01T00:00:00Z', pro_until: '2099-01-01T00:00:00Z', pro_source: 'granted' } });
    if (path === '/api/v1/me/auto-apply') return send(200, { data: { attempts } });
    if (path === '/api/v1/me/auto-apply-settings') {
      if (req.method === 'PUT') confirmEach = !!(await readJson(req)).confirm_each;
      return send(200, { data: { confirm_each: confirmEach } });
    }
    const apply = /^\/api\/v1\/jobs\/([^/]+)\/auto-apply$/.exec(path);
    if (apply && req.method === 'POST') {
      attempts.unshift({ job_slug: apply[1], title: apply[1], company: 'Stand-in', status: 'pending_review', last_activity_at: new Date().toISOString() });
      return send(200, { data: { status: 'queued' } });
    }
    const sessions = '/api/v1/assistant/sessions';
    const session = { id: 'apply-1', preset: 'apply', label: 'Stand-in application' };
    if (path === sessions) return send(200, { data: req.method === 'POST' ? session : [session] });
    if (path === `${sessions}/apply-1`) return send(200, { data: { session, messages: [] } });
    if (path === `${sessions}/apply-1/sync`) {
      if (told++) { res.writeHead(204, headers); return res.end(); }
      return sse(res, headers, [['assistant_text', { text: 'Your application is ready. Shall I send it?' }], ['result', { stop_reason: 'end_turn' }]]);
    }
    if (path === `${sessions}/apply-1/messages`) {
      const { text } = await readJson(req);
      return sse(res, headers, [['user_prompt', { text }], ['assistant_text', { text: 'Stand-in reply: nothing was sent.' }], ['result', { stop_reason: 'end_turn' }]]);
    }
    if (path === '/api/v1/me/tracking/saved' || path.endsWith('/saved-slugs')) return send(200, { data: [...saved] });
    const save = /^\/api\/v1\/jobs\/([^/]+)\/save$/.exec(path);
    if (save) { if (req.method === 'DELETE') saved.delete(save[1]); else saved.add(save[1]); return send(200, { data: {} }); }
    if (path.startsWith('/api/v1/me/')) return send(200, { data: [], meta: { offset: 0, limit: 20, total: 0, unread_count: 0 } });
  }
  if (req.method !== 'GET' || path.startsWith('/api/v1/assistant') || path.startsWith('/api/v1/me/') || path.includes('/auth/me')) return send(401, { error: 'unauthorized' });

  let upstream;
  try {
    upstream = await fetch('https://freehire.me' + req.url, { headers: { accept: 'application/json' } });
  } catch (error) {
    return send(502, { error: String(error) });
  }
  const body = await upstream.json().catch(() => null);
  if (signedIn() && path.startsWith('/api/v1/jobs/') && body?.data?.public_slug) body.data.auto_apply_available = true;
  if (extremes() && path === '/api/v1/jobs/search' && Array.isArray(body?.data) && !Number(url.searchParams.get('offset'))) body.data.unshift(synthetic);
  send(upstream.status, body);
}).listen(8080, () => console.log('proxy on 8080'));
