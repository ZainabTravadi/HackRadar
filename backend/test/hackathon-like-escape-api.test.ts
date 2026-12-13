import { mockListQuery } from './helpers/mockListQuery';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { once } from 'node:events';
import type { AddressInfo } from 'node:net';
import { PgDialect } from 'drizzle-orm/pg-core';
import type { Hackathon } from '../src/db/schema';

if (!process.env.HACKRADAR_LIKE_ESCAPE_TEST_CHILD) {
  execFileSync(process.execPath, ['-r', 'ts-node/register', __filename], {
    stdio: 'inherit',
    env: { ...process.env, HACKRADAR_LIKE_ESCAPE_TEST_CHILD: '1', PORT: '0', LOCAL_SCHEDULER: 'false' },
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
  const rows: Hackathon[] = [
    {
      id: '1',
      sourceId: '1',
      slug: 'percent-hack',
      title: '100% AI_Hack',
      source: 'devpost',
      sourceUrl: 'https://example.com/1',
      status: 'open',
      mode: 'online',
      registrationDeadline: days(5),
      submissionDeadline: null,
      endDate: null,
      updatedAt: days(-1),
      scrapedAt: days(-1),
      description: 'Literal 100% and _underscore_',
      imageUrl: null,
      countryCode: 'US',
      prizeDescription: null,
      prizePool: null,
      themes: ['ai_ml', '100%'],
      organizerName: null,
      startDate: null,
      eligibility: 'unknown',
      location: '100% Remote',
      prizeType: 'unknown',
      participantCount: null,
      canonicalId: null,
      isDuplicate: false,
      rawData: null,
    },
  ];

  const dialect = new PgDialect();
  const capturedQueries: Array<{ sql: string; params: unknown[] }> = [];

  const dbModule = await import('../src/db');
  const rateLimit = await import('../src/middleware/publicRateLimit');
  Object.defineProperty(rateLimit, 'consumePublicRateLimit', {
    value: async () => ({ limit: 100, remaining: 99, resetAt: 0, limited: false }),
  });

  const fakeDb = {
    select: () => ({
      from: () => ({
        then: (resolve: (items: Hackathon[]) => void) => resolve([...rows]),
        where: (condition: Parameters<PgDialect['sqlToQuery']>[0]) => {
          const query = dialect.sqlToQuery(condition);
          capturedQueries.push({ sql: query.sql, params: query.params });
          return {
            orderBy: (...orders: Parameters<PgDialect['sqlToQuery']>[0][]) => mockListQuery(rows, query, orders),
            then: (resolve: (items: Hackathon[]) => void) => resolve([...rows]),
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

    // 1. Query filter with literal % and _
    const qRes = await fetch(`${baseUrl}/api/hackathons?q=${encodeURIComponent('100% _hack')}`);
    assert.equal(qRes.status, 200);
    const qQuery = capturedQueries.at(-1)!;
    assert.match(qQuery.sql, /ESCAPE '\\'/);
    assert.ok(qQuery.params.includes('%100\\% \\_hack%'));

    const backslashRes = await fetch(`${baseUrl}/api/hackathons?q=${encodeURIComponent('\\%')}`);
    assert.equal(backslashRes.status, 200);
    const backslashQuery = capturedQueries.at(-1)!;
    assert.ok(backslashQuery.params.includes(String.raw`%\\\%%`));

    // 2. Country filter with literal % and _
    const countryRes = await fetch(`${baseUrl}/api/hackathons?country=${encodeURIComponent('U_S%')}`);
    assert.equal(countryRes.status, 200);
    const countryQuery = capturedQueries.at(-1)!;
    assert.match(countryQuery.sql, /ESCAPE '\\'/);
    assert.ok(countryQuery.params.includes('%u\\_s\\%%'));

    const ordinaryCountryRes = await fetch(`${baseUrl}/api/hackathons?country=US`);
    assert.equal(ordinaryCountryRes.status, 200);
    const ordinaryCountryQuery = capturedQueries.at(-1)!;
    assert.ok(ordinaryCountryQuery.params.includes('%us%'));

    // 3. Theme filter with literal % and _
    const themeRes = await fetch(`${baseUrl}/api/hackathons?theme=${encodeURIComponent('ai_ml%')}`);
    assert.equal(themeRes.status, 200);
    const themeQuery = capturedQueries.at(-1)!;
    assert.match(themeQuery.sql, /ESCAPE '\\'/);
    assert.ok(themeQuery.params.includes('%ai\\_ml\\%%'));

    const ordinaryThemeRes = await fetch(`${baseUrl}/api/hackathons?theme=ai`);
    assert.equal(ordinaryThemeRes.status, 200);
    const ordinaryThemeQuery = capturedQueries.at(-1)!;
    assert.ok(ordinaryThemeQuery.params.includes('%ai%'));

    // 4. Ordinary substring search without wildcards
    const plainRes = await fetch(`${baseUrl}/api/hackathons?q=Hack`);
    assert.equal(plainRes.status, 200);
    const plainQuery = capturedQueries.at(-1)!;
    assert.ok(plainQuery.params.includes('%Hack%'));

    console.log('Hackathon LIKE wildcard escaping API tests passed');
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
}
