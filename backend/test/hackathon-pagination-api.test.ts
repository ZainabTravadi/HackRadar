import { computeHackathonStatus } from '../src/pipeline/status';
import { mockListQuery } from './helpers/mockListQuery';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { once } from 'node:events';
import type { AddressInfo } from 'node:net';
import { PgDialect } from 'drizzle-orm/pg-core';
import type { Hackathon } from '../src/db/schema';

if (!process.env.HACKRADAR_PAGINATION_TEST_CHILD) {
  execFileSync(process.execPath, ['-r', 'ts-node/register', __filename], {
    stdio: 'inherit',
    env: { ...process.env, HACKRADAR_PAGINATION_TEST_CHILD: '1', PORT: '0', LOCAL_SCHEDULER: 'false' },
  });
} else {
  void run().catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });
}

async function run() {
  const now = Date.now();
  const days = (n: number) => new Date(now + n * 86_400_000);
  const makeRow = (slug: string, title: string, deadlineDays: number, mode: Hackathon['mode'] = 'online'): Hackathon => ({
    id: slug,
    sourceId: slug,
    slug,
    title,
    source: 'devpost',
    sourceUrl: `https://example.com/${slug}`,
    status: 'open',
    mode,
    registrationDeadline: days(deadlineDays),
    submissionDeadline: null,
    endDate: null,
    updatedAt: days(-1),
    scrapedAt: days(-1),
    description: '',
    imageUrl: null,
    countryCode: null,
    prizeDescription: null,
    prizePool: null,
    themes: [],
    organizerName: null,
    startDate: null,
    eligibility: 'unknown',
    location: null,
    prizeType: 'unknown',
    participantCount: null,
    canonicalId: null,
    isDuplicate: false,
    rawData: null,
  });

  const rows: Hackathon[] = [
    makeRow('alpha', 'Alpha Hack', 5, 'online'),
    makeRow('bravo', 'Bravo Hack', 1, 'online'),
    makeRow('charlie', 'Charlie Hack', 3, 'hybrid'),
    makeRow('delta', 'Delta Hack', 2, 'online'),
    makeRow('ended-one', 'Ended Hack', -2, 'online'),
  ];
  const eventbriteImage = 'https://img.evbuc.com/example.jpg?w=1200&auto=format%2Ccompress&q=85';
  rows[0].source = 'eventbrite';
  rows[0].imageUrl = eventbriteImage;
  // An event is ended only by its own end date, not by a past registration deadline.
  rows[4].endDate = days(-1);
  rows[0].themes = ['AI'];
  rows[0].countryCode = 'IN';
  rows[1].source = 'mlh';
  rows[1].themes = ['Web'];
  rows[1].countryCode = 'US';

  const dbModule = await import('../src/db');
  const rateLimit = await import('../src/middleware/publicRateLimit');
  Object.defineProperty(rateLimit, 'consumePublicRateLimit', {
    value: async () => ({ limit: 100, remaining: 99, resetAt: 0, limited: false }),
  });

  const fakeDb = {
    select: (projection?: Record<string, unknown>) => ({
      from: () => ({
        then: (resolve: (items: Hackathon[]) => void) => resolve([...rows]),
        where: (condition: Parameters<PgDialect['sqlToQuery']>[0]) => {
          const query = new PgDialect().sqlToQuery(condition);
          if (projection) {
            assert.deepEqual(Object.keys(projection).sort(), ['countryCode', 'source', 'themes']);
            assert.match(query.sql, /case/i);
            assert.match(query.sql, /<> 'ended'/);
            return Promise.resolve(rows.filter(row => computeHackathonStatus({
              registrationDeadline: row.registrationDeadline,
              submissionDeadline: row.submissionDeadline,
              startDate: row.startDate,
              eventEndDate: row.endDate,
            }) !== 'ended').map(({ themes, countryCode, source }) => ({ themes, countryCode, source })));
          }
          return {
            orderBy: (...orders: Parameters<PgDialect['sqlToQuery']>[0][]) => mockListQuery(rows, query, orders),
            limit: async (count: number) => rows.filter((row) => row.slug === query.params[0]).slice(0, count),
          };
        },
      }),
    }),
  };
  Object.defineProperty(dbModule, 'db', { value: fakeDb });

  const { server } = await import('../src/server');
  if (!server.listening) await once(server, 'listening');

  try {
    const baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;

    // 1. Unpaginated compatibility: default sort is closing (bravo=1, delta=2, charlie=3, alpha=5), ended excluded
    const allRes = await fetch(`${baseUrl}/api/hackathons`);
    assert.equal(allRes.status, 200);
    const allBody = (await allRes.json()) as Array<{ slug: string; imageUrl: string | null }>;
    assert.deepEqual(allBody.map((h) => h.slug), ['bravo', 'delta', 'charlie', 'alpha']);
    const listedEventbrite = allBody.find((hackathon) => hackathon.slug === 'alpha');
    assert.equal(listedEventbrite?.imageUrl, eventbriteImage);

    const detailRes = await fetch(`${baseUrl}/api/hackathons/alpha`);
    assert.equal(detailRes.status, 200);
    const detailBody = (await detailRes.json()) as { imageUrl: string | null };
    assert.equal(detailBody.imageUrl, listedEventbrite?.imageUrl);

    // 2. Valid limit and offset
    const page1Res = await fetch(`${baseUrl}/api/hackathons?limit=2&offset=0`);
    assert.equal(page1Res.status, 200);
    const page1 = (await page1Res.json()) as Array<{ slug: string }>;
    assert.deepEqual(page1.map((h) => h.slug), ['bravo', 'delta']);

    const page2Res = await fetch(`${baseUrl}/api/hackathons?limit=2&offset=1`);
    assert.equal(page2Res.status, 200);
    const page2 = (await page2Res.json()) as Array<{ slug: string }>;
    assert.deepEqual(page2.map((h) => h.slug), ['delta', 'charlie']);

    // 3. Offset without limit
    const offsetOnlyRes = await fetch(`${baseUrl}/api/hackathons?offset=2`);
    assert.equal(offsetOnlyRes.status, 200);
    const offsetOnly = (await offsetOnlyRes.json()) as Array<{ slug: string }>;
    assert.deepEqual(offsetOnly.map((h) => h.slug), ['charlie', 'alpha']);

    // 4. Boundary values
    const minLimitRes = await fetch(`${baseUrl}/api/hackathons?limit=1`);
    assert.equal(minLimitRes.status, 200);
    const minLimit = (await minLimitRes.json()) as Array<{ slug: string }>;
    assert.equal(minLimit.length, 1);

    const maxLimitRes = await fetch(`${baseUrl}/api/hackathons?limit=100&offset=0`);
    assert.equal(maxLimitRes.status, 200);
    const maxLimit = (await maxLimitRes.json()) as Array<{ slug: string }>;
    assert.equal(maxLimit.length, 4);

    const maxOffsetRes = await fetch(`${baseUrl}/api/hackathons?offset=100000`);
    assert.equal(maxOffsetRes.status, 200);
    assert.deepEqual(await maxOffsetRes.json(), []);

    // 5. Compact filter metadata includes options across the full matching catalog.
    const optionsRes = await fetch(`${baseUrl}/api/hackathons/options`);
    assert.equal(optionsRes.status, 200);
    assert.deepEqual(await optionsRes.json(), {
      themes: ['AI', 'Web'],
      countries: ['IN', 'US'],
      platforms: ['Devpost', 'Eventbrite', 'MLH'],
    });

    // 6. Out-of-range page returns empty array
    const emptyRes = await fetch(`${baseUrl}/api/hackathons?limit=2&offset=50`);
    assert.equal(emptyRes.status, 200);
    assert.deepEqual(await emptyRes.json(), []);

    // 7. Sort and filter interaction
    const sortedRes = await fetch(`${baseUrl}/api/hackathons?sort=name-asc&limit=2&offset=1`);
    assert.equal(sortedRes.status, 200);
    const sorted = (await sortedRes.json()) as Array<{ slug: string }>;
    assert.deepEqual(sorted.map((h) => h.slug), ['bravo', 'charlie']);

    const filteredRes = await fetch(`${baseUrl}/api/hackathons?mode=online&limit=1&offset=1`);
    assert.equal(filteredRes.status, 200);
    const filtered = (await filteredRes.json()) as Array<{ slug: string }>;
    assert.deepEqual(filtered.map((h) => h.slug), ['delta']);

    // 8. Invalid, negative, fractional, empty, and over-limit values return 400
    for (const query of [
      'limit=0',
      'limit=-1',
      'limit=1.5',
      'limit=abc',
      'limit=',
      'limit=101',
      'offset=-1',
      'offset=1.5',
      'offset=abc',
      'offset=',
      'offset=100001',
    ]) {
      const badRes = await fetch(`${baseUrl}/api/hackathons?${query}`);
      assert.equal(badRes.status, 400, `Expected 400 for ?${query}`);
      const errBody = (await badRes.json()) as { error?: string };
      assert.ok(errBody.error && errBody.error.length > 0, `Expected error message for ?${query}`);
    }

    console.log('Hackathon pagination API tests passed');
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
}
