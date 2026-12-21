import { mockListQuery } from './helpers/mockListQuery';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { once } from 'node:events';
import type { AddressInfo } from 'node:net';
import { PgDialect } from 'drizzle-orm/pg-core';
import type { Hackathon } from '../src/db/schema';
import type { ContributorProfile } from '../src/services/fellowship';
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
  const row = (slug: string, deadline: Date | null, status: Hackathon['status'], mode: Hackathon['mode'] = 'online', endDate: Date | null = null) => ({
    id: slug, sourceId: slug, slug, title: slug, source: 'devpost', sourceUrl: `https://example.com/${slug}`, status, mode,
    registrationDeadline: deadline, submissionDeadline: null, endDate, updatedAt: days(-1), scrapedAt: days(-1),
    description: '', imageUrl: null, countryCode: null, prizeDescription: null, prizePool: null, themes: [], organizerName: null,
    startDate: null, eligibility: 'unknown', location: null, prizeType: 'unknown', participantCount: null, canonicalId: null, isDuplicate: false, rawData: null,
  } as Hackathon);
  const rows = [row('active', days(10), 'ended'), row('closing', days(1), 'open'), row('past', days(-1), 'open', 'online', days(-1)), row('no-dates', null, 'ended'), row('hybrid-active', days(20), 'ended', 'hybrid')];
  rows[0].eligibility = 'student_only';
  rows[1].eligibility = 'invite_only';
  rows[0].location = 'Jaipur';
  rows[1].location = 'New York City';
  rows[1].countryCode = 'US';
  rows[0].updatedAt = days(-5); rows[1].updatedAt = days(-2); rows[4].updatedAt = days(-1);
  const dialect = new PgDialect();
  const dbModule = await import('../src/db');
  const rateLimit = await import('../src/middleware/publicRateLimit');
  const fellowship = await import('../src/services/fellowship');
  const contributor: ContributorProfile = {
    githubUsername: 'test-user',
    displayName: 'Test User',
    avatarUrl: 'https://example.com/avatar.png',
    profileUrl: 'https://github.com/test-user',
    contributions: 0,
    mergedPrs: 0,
    isFellowshipMember: true,
    contributionAreas: [],
  };
  const fellowshipLookups: string[] = [];
  Object.defineProperty(fellowship, 'getFellowshipContributor', {
    value: async (username: string): Promise<ContributorProfile | null> => {
      fellowshipLookups.push(username);
      return username === contributor.githubUsername ? contributor : null;
    },
  });
  Object.defineProperty(rateLimit, 'consumePublicRateLimit', { value: async () => ({ limit: 100, remaining: 99, resetAt: 0, limited: false }) });
  let fullTableReads = 0;
  let slugQueries = 0;
  let failSlugQuery = false;
  const slugLimits: number[] = [];
  const fakeDb = { select: (projection?: Record<string, unknown>) => ({ from: () => ({
    then: (resolve: (items: Hackathon[]) => void) => {
      fullTableReads += 1;
      resolve([...rows]);
    },
    where: (condition: Parameters<PgDialect['sqlToQuery']>[0]) => {
      const query = dialect.sqlToQuery(condition);
      const execute = async () => {
        if (projection) {
          assert.deepEqual(Object.keys(projection).sort(), ['countryCode', 'source', 'themes']);
          assert.match(query.sql, /case/i);
          const requested = query.params.find(p => ['open', 'ended', 'upcoming', 'closing_soon'].includes(String(p)));
          if (!requested) assert.match(query.sql, /<> 'ended'/);
          const mode = query.params.find(p => ['online', 'hybrid', 'in_person', 'unknown'].includes(String(p)));
          const platform = query.params.find(p => ['devpost', 'meetup'].includes(String(p)));
          const likes = query.params.filter(p => typeof p === 'string' && p.startsWith('%'));
          return rows.filter(item => {
            const status = computeHackathonStatus({ registrationDeadline: item.registrationDeadline, submissionDeadline: item.submissionDeadline, startDate: item.startDate, eventEndDate: item.endDate });
            return (requested ? status === requested : status !== 'ended') &&
              (!mode || item.mode === mode) && (!platform || item.source === platform) &&
              likes.every(p => [item.title, item.countryCode, item.location, ...item.themes].some(v => v?.toLowerCase().includes(String(p).slice(1, -1).toLowerCase())));
          }).map(({ themes, countryCode, source }) => ({ themes, countryCode, source }));
        }
        if (query.sql.includes('"slug"') && query.params.length === 1) {
          assert.equal(query.sql, '"hackathons"."slug" = $1');
          slugQueries += 1;
          if (failSlugQuery) throw new Error('Simulated database failure');
          return rows.filter((item) => item.slug === String(query.params[0]));
        }
        return rows.filter((item) => {
          const mode = query.params.find((p) => ['online', 'hybrid', 'in_person', 'unknown'].includes(String(p)));
          if (mode && item.mode !== mode) return false;
          const search = query.params.find((p) => typeof p === 'string' && p.startsWith('%'));
          return !search || item.title.toLowerCase().includes(String(search).slice(1, -1).toLowerCase());
        });
      };
      return {
        orderBy: (...orders: Parameters<PgDialect['sqlToQuery']>[0][]) => mockListQuery(rows, query, orders),
        then: (resolve: (items: unknown[]) => void, reject?: (err: unknown) => void) =>
          execute().then(resolve, reject),
        limit: async (count: number) => {
          if (query.sql.includes('"slug"')) slugLimits.push(count);
          return (await execute()).slice(0, count);
        },
      };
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
    assert.deepEqual(result.body.map((r: { slug: string }) => r.slug), ['closing', 'active', 'hybrid-active', 'no-dates']);
    const closingFromList = result.body.find((r: { slug: string }) => r.slug === 'closing');
    const activeFromList = result.body.find((r: { slug: string }) => r.slug === 'active');
    const noDatesFromList = result.body.find((r: { slug: string }) => r.slug === 'no-dates');
    assert.equal(closingFromList.location, 'New York City');
    assert.equal(closingFromList.country, 'US');
    assert.equal(activeFromList.location, 'Jaipur');
    assert.equal(activeFromList.country, undefined);
    assert.equal(noDatesFromList.location, null);
    assert.equal(activeFromList.eligibility, 'student_only');
    assert.equal(closingFromList.eligibility, 'invite_only');
    assert.equal(noDatesFromList.eligibility, 'unknown');
    const expected: Record<string, string[]> = {
      closing: ['closing', 'active', 'hybrid-active', 'no-dates'],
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
    const fullTableReadsBeforeDetail = fullTableReads;
    const slugQueriesBeforeDetail = slugQueries;
    result = await request('/api/hackathons/closing');
    assert.equal(result.code, 200);
    assert.equal(result.body.slug, 'closing');
    assert.equal(result.body.eligibility, 'invite_only');
    assert.equal(result.body.status, 'closing-soon');
    assert.equal(result.body.location, 'New York City');
    assert.equal(result.body.country, 'US');
    const { updatedHoursAgo: detailAge, ...detailFields } = result.body;
    const { updatedHoursAgo: listAge, ...listFields } = closingFromList;
    assert.deepEqual(detailFields, listFields);
    assert.ok(detailAge === listAge || detailAge === listAge + 1);
    const missing = await request('/api/hackathons/does-not-exist');
    assert.equal(missing.code, 404);
    assert.deepEqual(missing.body, { error: 'Not found' });
    assert.equal(fullTableReads, fullTableReadsBeforeDetail);
    assert.equal(slugQueries, slugQueriesBeforeDetail + 2);
    assert.deepEqual(slugLimits, [1, 1]);
    rows.push(row('special &% slug', days(5), 'open'));
    result = await request('/api/hackathons/special%20%26%25%20slug');
    assert.equal(result.code, 200);
    assert.equal(result.body.slug, 'special &% slug');
    assert.equal(fullTableReads, fullTableReadsBeforeDetail);
    assert.equal(slugQueries, slugQueriesBeforeDetail + 3);
    assert.deepEqual(slugLimits, [1, 1, 1]);
    failSlugQuery = true;
    result = await request('/api/hackathons/closing');
    assert.equal(result.code, 503);
    assert.deepEqual(result.body, { error: 'Service temporarily unavailable.' });
    failSlugQuery = false;
    result = await request('/api/fellowship/contributors/test%2Duser');
    assert.equal(result.code, 200);
    assert.deepEqual(result.body.contributor, contributor);
    assert.deepEqual(fellowshipLookups, ['test-user']);

    result = await request('/api/fellowship/contributors/absent%2Duser');
    assert.equal(result.code, 404);
    assert.deepEqual(result.body, { error: 'Contributor not found' });

    const slugQueriesBeforeMalformed = slugQueries;
    for (const prefix of ['/api/hackathons', '/api/fellowship/contributors']) {
      for (const segment of ['%', '%ZZ', '%E2%82']) {
        result = await request(`${prefix}/${segment}`);
        assert.equal(result.code, 400, `${prefix}/${segment}`);
        assert.deepEqual(result.body, { error: 'Malformed URL path encoding' });
      }
    }
    assert.equal(slugQueries, slugQueriesBeforeMalformed);
    assert.deepEqual(fellowshipLookups, ['test-user', 'absent-user']);
    rows.push(row('invalid-date', new Date('invalid'), 'open'));
    result = await request('/api/hackathons?status=upcoming');
    const invalid = result.body.find((r: { slug: string }) => r.slug === 'invalid-date');
    assert.equal(invalid.status, 'upcoming'); assert.equal(invalid.registrationDeadline, null);

    // Lifecycle regressions: closed participant deadlines must not hide ongoing events.
    const registrationClosed = row('past-registration', days(-2), 'upcoming', 'online', days(6));
    registrationClosed.source = 'meetup';
    registrationClosed.themes = ['RegClosed'];
    registrationClosed.imageUrl = 'https://images.example.test/meetup-event.jpg';
    const submissionClosed = row('past-submission', null, 'upcoming', 'online', days(6));
    submissionClosed.submissionDeadline = days(-2);
    submissionClosed.themes = ['SubClosed'];
    rows.push(registrationClosed, submissionClosed);
    rows.find((item) => item.slug === 'past')!.themes = ['EndedOnly'];

    result = await request('/api/hackathons');
    const ongoing = result.body.filter((r: { slug: string }) => ['past-registration', 'past-submission'].includes(r.slug));
    assert.deepEqual(
      ongoing.map((r: { slug: string; status: string }) => [r.slug, r.status]),
      [['past-registration', 'open'], ['past-submission', 'open']],
    );
    assert.ok(!result.body.some((r: { slug: string }) => r.slug === 'past'));
    for (const slug of ['past-registration', 'past-submission']) {
      const detail = await request(`/api/hackathons/${slug}`);
      const listed = result.body.find((r: { slug: string }) => r.slug === slug);
      assert.equal(detail.body.status, listed.status, `${slug} detail must match the list`);
      assert.equal(detail.body.imageUrl, listed.imageUrl, `${slug} image must match between list and detail`);
    }
    result = await request('/api/hackathons?status=ended');
    assert.deepEqual(result.body.map((r: { slug: string }) => r.slug), ['past']);
    result = await request('/api/hackathons?status=open');
    assert.ok(result.body.some((r: { slug: string }) => r.slug === 'past-registration'));
    assert.ok(result.body.some((r: { slug: string }) => r.slug === 'past-submission'));
    let options = await request('/api/hackathons/options');
    assert.deepEqual(options.body.themes, ['RegClosed', 'SubClosed']);
    options = await request('/api/hackathons/options?status=ended');
    assert.deepEqual(options.body.themes, ['EndedOnly']);
    registrationClosed.countryCode = 'IN';
    registrationClosed.themes = ['Zulu', 'RegClosed', 'Alpha', 'Alpha', ''];
    submissionClosed.countryCode = 'IN';
    options = await request('/api/hackathons/options?mode=online&status=open&q=past-registration&country=IN&theme=Alpha&platform=meetup');
    assert.equal(options.code, 200);
    assert.deepEqual(options.body, { themes: ['Alpha', 'RegClosed', 'Zulu'], countries: ['IN'], platforms: ['Meetup'] });
    options = await request('/api/hackathons/options?status=all');
    assert.deepEqual(options.body.themes, ['Alpha', 'RegClosed', 'SubClosed', 'Zulu']);
    assert.deepEqual(options.body.countries, ['IN', 'US']);
    assert.deepEqual(options.body.platforms, ['Devpost', 'Meetup']);
    for (const query of ['status=bad', 'mode=bad', 'platform=bad', 'status=constructor']) {
      assert.equal((await request('/api/hackathons/options?' + query)).code, 400);
    }
  } finally { await new Promise<void>((resolve, reject) => server.close((err) => err ? reject(err) : resolve())); }

  // Lifecycle boundaries: only a past event end date ends an event, including offset dates.
  const RealDate = Date; const fixed = Date.parse('2030-01-01T00:00:00Z');
  class FixedDate extends RealDate { constructor(value?: string | number) { super(value === undefined ? fixed : value); } static now() { return fixed; } }
  globalThis.Date = FixedDate as DateConstructor;
  try {
    assert.equal(computeHackathonStatus({}), 'upcoming');
    assert.equal(computeHackathonStatus({ registrationDeadline: 'invalid', eventEndDate: null }), 'upcoming');
    assert.equal(computeHackathonStatus({ registrationDeadline: 'invalid', submissionDeadline: '2030-01-05T00:00:00Z' }), 'open');
    assert.equal(computeHackathonStatus({ registrationDeadline: '2029-12-31T23:59:59.999Z', eventEndDate: '2030-01-10T00:00:00Z' }), 'open');
    assert.equal(computeHackathonStatus({ registrationDeadline: '2029-12-31T23:59:59.999Z' }), 'open');
    assert.equal(computeHackathonStatus({ eventEndDate: '2029-12-31T23:59:59.999Z' }), 'ended');
    assert.equal(computeHackathonStatus({ eventEndDate: '2029-12-31T05:30:00+05:30' }), 'ended');
    assert.equal(computeHackathonStatus({ eventEndDate: 'invalid' }), 'upcoming');
    assert.equal(computeHackathonStatus({ registrationDeadline: '2030-01-01T05:30:00+05:30' }), 'closing_soon');
    assert.equal(computeHackathonStatus({ registrationDeadline: '2030-01-04T00:00:00Z' }), 'closing_soon');
    assert.equal(computeHackathonStatus({ registrationDeadline: '2030-01-04T00:00:00.001Z' }), 'open');
    assert.equal(computeHackathonStatus({ eventEndDate: '2030-01-02T00:00:00Z' }), 'closing_soon');
    assert.equal(computeHackathonStatus({ startDate: '2030-01-05T00:00:00Z' }), 'upcoming');
  } finally { globalThis.Date = RealDate; }
  console.log('Computed status endpoint and date behavior tests passed');
}
