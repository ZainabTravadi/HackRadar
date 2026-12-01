import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { once } from 'node:events';
import type { AddressInfo } from 'node:net';
import { PgDialect } from 'drizzle-orm/pg-core';
import type { Hackathon } from '../src/db/schema';
import { computeHackathonStatus } from '../src/pipeline/status';

// Server and database mocks are isolated from other asynchronously running tests.
if (!process.env.HACKRADAR_STATUS_TEST_CHILD) {
  execFileSync(process.execPath, ['-r', 'ts-node/register', __filename], {
    stdio: 'inherit', env: { ...process.env, HACKRADAR_STATUS_TEST_CHILD: '1', PORT: '0', LOCAL_SCHEDULER: 'false' },
  });
} else {
  void run().catch((error) => { console.error(error); process.exitCode = 1; });
}

async function run() {
  const now = Date.now();
  const days = (n: number) => new Date(now + n * 86_400_000);
  const row = (slug: string, deadline: Date | null, status: Hackathon['status'], mode: Hackathon['mode'] = 'online') => ({
    id: slug, sourceId: slug, slug, title: slug, source: 'devpost', sourceUrl: `https://example.com/${slug}`, status, mode,
    registrationDeadline: deadline, submissionDeadline: null, endDate: null, updatedAt: days(-1), scrapedAt: days(-1),
    description: '', imageUrl: null, countryCode: null, prizeDescription: null, prizePool: null, themes: [], organizerName: null,
    startDate: null, eligibility: 'unknown', location: null, prizeType: 'unknown', participantCount: null, canonicalId: null, isDuplicate: false, rawData: null,
  } as Hackathon);
  const rows = [row('active', days(10), 'ended'), row('closing', days(1), 'open'), row('past', days(-1), 'open'), row('no-dates', null, 'ended'), row('hybrid-active', days(20), 'ended', 'hybrid')];
  rows[0].updatedAt = days(-5); rows[1].updatedAt = days(-2); rows[4].updatedAt = days(-1);
  const dialect = new PgDialect();
  const dbModule = await import('../src/db');
  const rateLimit = await import('../src/middleware/publicRateLimit');
  Object.defineProperty(rateLimit, 'consumePublicRateLimit', { value: async () => ({ limit: 100, remaining: 99, resetAt: 0, limited: false }) });
  const fakeDb = { select: () => ({ from: () => ({
    then: (resolve: (items: Hackathon[]) => void) => resolve([...rows]),
    where: async (condition: Parameters<PgDialect['sqlToQuery']>[0]) => {
      const query = dialect.sqlToQuery(condition);
      return rows.filter((item) => {
        const mode = query.params.find((p) => ['online', 'hybrid', 'in_person', 'unknown'].includes(String(p)));
        if (mode && item.mode !== mode) return false;
        const search = query.params.find((p) => typeof p === 'string' && p.startsWith('%'));
        return !search || item.title.toLowerCase().includes(String(search).slice(1, -1).toLowerCase());
      });
    },
  }) }) };
  Object.defineProperty(dbModule, 'db', { value: fakeDb });
  const { server } = await import('../src/server');
  if (!server.listening) await once(server, 'listening');
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const request = async (path: string) => { const response = await fetch(base + path); return { code: response.status, body: await response.json() as any }; };
  try {
    let result = await request('/api/hackathons');
    assert.equal(result.code, 200);
    assert.deepEqual(result.body.map((r: { slug: string }) => r.slug), ['no-dates', 'closing', 'active', 'hybrid-active']);
    result = await request('/api/hackathons?limit=2');
    assert.equal(result.code, 200);
    assert.deepEqual(result.body.map((r: { slug: string }) => r.slug), ['no-dates', 'closing']);

    result = await request('/api/hackathons?limit=2&offset=1');
    assert.deepEqual(result.body.map((r: { slug: string }) => r.slug), ['closing', 'active']);

    result = await request('/api/hackathons?offset=2');
    assert.deepEqual(result.body.map((r: { slug: string }) => r.slug), ['active', 'hybrid-active']);

    result = await request('/api/hackathons?offset=100');
    assert.deepEqual(result.body, []);

    result = await request('/api/hackathons?limit=2&offset=100');
    assert.deepEqual(result.body, []);

    result = await request('/api/hackathons?sort=newest&limit=2');
    assert.deepEqual(result.body.map((r: { slug: string }) => r.slug), ['hybrid-active', 'no-dates']);

    result = await request('/api/hackathons?status=open&sort=newest&limit=1&offset=1');
    assert.deepEqual(result.body.map((r: { slug: string }) => r.slug), ['active']);

    for (const value of ['0', '-1', '101', '1.5', 'abc', '%20']) {
      assert.equal((await request(`/api/hackathons?limit=${value}`)).code, 400);
    }

    for (const value of ['-1', '1.5', 'abc', '%20', '9007199254740992']) {
      assert.equal((await request(`/api/hackathons?offset=${value}`)).code, 400);
    }

    assert.deepEqual((await request('/api/hackathons?offset=9007199254740991')).body, []);
    const expected: Record<string, string[]> = {
      closing: ['no-dates', 'closing', 'active', 'hybrid-active'],
      newest: ['hybrid-active', 'no-dates', 'closing', 'active'],
      'deadline-latest': ['hybrid-active', 'active', 'closing', 'no-dates'],
      'name-asc': ['active', 'closing', 'hybrid-active', 'no-dates'],
      'name-desc': ['no-dates', 'hybrid-active', 'closing', 'active'],
    };
    for (const [sort, slugs] of Object.entries(expected)) {
      for (const query of ['', '&mode=online', '&status=open', '&mode=online&status=open&q=active']) {
        const actual = await request(`/api/hackathons?sort=${sort}${query}`);
        assert.equal(actual.code, 200);
        const subset = slugs.filter((slug) => (!query.includes('mode=online') || slug !== 'hybrid-active') &&
          (!query.includes('status=open') || ['active', 'hybrid-active'].includes(slug)) &&
          (!query.includes('q=active') || slug.includes('active')));
        assert.deepEqual(actual.body.map((item: { slug: string }) => item.slug), subset);
        const repeated = await request(`/api/hackathons?sort=${sort}${query}`);
        assert.deepEqual(repeated.body.map((item: { slug: string }) => item.slug), subset);
      }
    }
    assert.deepEqual((await request('/api/hackathons?sort=')).body.map((r: { slug: string }) => r.slug), expected.closing);
    for (const value of ['bad', '%20', 'CLOSING', 'name-asc%2Cnewest']) {
      assert.equal((await request(`/api/hackathons?sort=${value}`)).code, 400);
    }
    assert.equal((await request('/api/hackathons?sort=name%2Dasc')).code, 200);
    assert.deepEqual((await request('/api/hackathons?sort=name-asc&sort=bad')).body.map((r: { slug: string }) => r.slug), expected['name-asc']);
    assert.equal((await request('/api/hackathons?sort=bad&sort=name-asc')).code, 400);
    result = await request('/api/hackathons?status=ended'); assert.deepEqual(result.body.map((r: { status: string }) => r.status), ['ended']); assert.equal(result.body[0].slug, 'past');
    result = await request('/api/hackathons?status=closing-soon'); assert.equal(result.body[0].slug, 'closing'); assert.equal(result.body[0].status, 'closing-soon');
    result = await request('/api/hackathons?status=%20CLOSING_SOON%20'); assert.equal(result.body[0].slug, 'closing');
    result = await request('/api/hackathons?status=open&sort=newest'); assert.deepEqual(result.body.map((r: { slug: string }) => r.slug), ['hybrid-active', 'active']); assert.ok(result.body.every((r: { status: string }) => r.status === 'open'));
    result = await request('/api/hackathons?status=open&mode=online&q=active&sort=closing'); assert.deepEqual(result.body.map((r: { slug: string }) => r.slug), ['active']);
    result = await request('/api/hackathons?status=upcoming'); assert.equal(result.body[0].slug, 'no-dates'); assert.equal(result.body[0].status, 'upcoming');
    result = await request('/api/hackathons?status=all'); assert.ok(!result.body.some((r: { slug: string }) => r.slug === 'past'));
    for (const value of ['nonsense', 'constructor', 'open,ended']) { result = await request(`/api/hackathons?status=${value}`); assert.equal(result.code, 400); }
    result = await request('/api/hackathons?status=open&sort=bad'); assert.equal(result.code, 400);
    result = await request('/api/hackathons/closing'); assert.equal(result.body.status, 'closing-soon');
    rows.push(row('invalid-date', new Date('invalid'), 'open'));
    result = await request('/api/hackathons?status=upcoming');
    const invalid = result.body.find((r: { slug: string }) => r.slug === 'invalid-date');
    assert.equal(invalid.status, 'upcoming'); assert.equal(invalid.registrationDeadline, null);
  } finally { await new Promise<void>((resolve, reject) => server.close((err) => err ? reject(err) : resolve())); }

  // Preserve the existing deadline precedence and boundaries, including offset dates.
  const RealDate = Date; const fixed = Date.parse('2030-01-01T00:00:00Z');
  class FixedDate extends RealDate { constructor(value?: string | number) { super(value === undefined ? fixed : value); } static now() { return fixed; } }
  globalThis.Date = FixedDate as DateConstructor;
  try {
    assert.equal(computeHackathonStatus({}), 'upcoming');
    assert.equal(computeHackathonStatus({ registrationDeadline: 'invalid', eventEndDate: null }), 'upcoming');
    assert.equal(computeHackathonStatus({ registrationDeadline: 'invalid', submissionDeadline: '2030-01-05T00:00:00Z' }), 'open');
    assert.equal(computeHackathonStatus({ registrationDeadline: '2029-12-31T23:59:59.999Z', eventEndDate: '2030-01-10T00:00:00Z' }), 'ended');
    assert.equal(computeHackathonStatus({ registrationDeadline: '2030-01-01T05:30:00+05:30' }), 'closing_soon');
    assert.equal(computeHackathonStatus({ registrationDeadline: '2030-01-04T00:00:00Z' }), 'closing_soon');
    assert.equal(computeHackathonStatus({ registrationDeadline: '2030-01-04T00:00:00.001Z' }), 'open');
    assert.equal(computeHackathonStatus({ eventEndDate: '2030-01-02T00:00:00Z' }), 'closing_soon');
  } finally { globalThis.Date = RealDate; }
  console.log('Computed status endpoint and date behavior tests passed');
}
