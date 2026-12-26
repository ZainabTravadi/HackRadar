import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { PgDialect } from 'drizzle-orm/pg-core';

if (!process.env.HACKRADAR_PLATFORM_FILTER_TEST_CHILD) {
  execFileSync(process.execPath, ['-r', 'ts-node/register', __filename], {
    stdio: 'inherit',
    env: { ...process.env, HACKRADAR_PLATFORM_FILTER_TEST_CHILD: '1' },
  });
} else {
  void run().catch((error: unknown) => {
    console.error(error);
    process.exitCode = 1;
  });
}

async function run(): Promise<void> {
  const dbModule = await import('../src/db');
  const pgDialect = new PgDialect();

  const futureDate = new Date(Date.now() + 14 * 86_400_000);
  const sampleRows = [
    {
      id: 'h-lablab',
      slug: 'lablab-ai-hack',
      title: 'LabLab AI Agents Hack',
      source: 'lablab' as const,
      description: 'Build AI agents',
      imageUrl: null,
      registrationDeadline: futureDate,
      submissionDeadline: futureDate,
      startDate: futureDate,
      endDate: futureDate,
      mode: 'online' as const,
      status: 'open' as const,
      countryCode: 'US',
      location: null,
      prizePool: null,
      prizeDescription: null,
      themes: ['AI'],
      organizerName: null,
      sourceUrl: 'https://lablab.ai/event/agents',
      eligibility: 'open' as const,
      updatedAt: new Date(),
      scrapedAt: new Date(),
    },
    {
      id: 'h-twitter',
      slug: 'x-builder-jam',
      title: 'X Builder Jam',
      source: 'twitter' as const,
      description: 'Social API hack',
      imageUrl: null,
      registrationDeadline: futureDate,
      submissionDeadline: futureDate,
      startDate: futureDate,
      endDate: futureDate,
      mode: 'online' as const,
      status: 'open' as const,
      countryCode: 'IN',
      location: null,
      prizePool: null,
      prizeDescription: null,
      themes: ['Web'],
      organizerName: null,
      sourceUrl: 'https://x.com/jam',
      eligibility: 'open' as const,
      updatedAt: new Date(),
      scrapedAt: new Date(),
    },
  ];

  const filterRows = (sqlInput: unknown) => {
    const query = sqlInput ? pgDialect.sqlToQuery(sqlInput as never) : { sql: '', params: [] };
    const requestedSource = query.params.find((p) => p === 'lablab' || p === 'twitter');
    return requestedSource
      ? sampleRows.filter((row) => row.source === requestedSource)
      : sampleRows;
  };

  const makeListChain = (whereClause: unknown) => ({
    orderBy: () => ({
      $dynamic: () => ({
        limit: () => undefined,
        offset: () => undefined,
        then: (resolve: (rows: unknown[]) => void, reject?: (err: unknown) => void) =>
          Promise.resolve(filterRows(whereClause)).then(resolve, reject),
      }),
    }),
  });

  Object.defineProperty(dbModule, 'db', {
    configurable: true,
    value: {
      select: (projection?: Record<string, unknown>) => ({
        from: () => ({
          where: (whereClause: unknown) => {
            if (projection) {
              return Promise.resolve(
                filterRows(whereClause).map(({ themes, countryCode, source }) => ({
                  themes,
                  countryCode,
                  source,
                })),
              );
            }
            return makeListChain(whereClause);
          },
        }),
      }),
    },
  });

  const { handleHackathonRoute, resolvePlatformSource } = await import('../src/api/hackathonRoutes');

  // Direct unit checks for ID and display-label normalization.
  assert.equal(resolvePlatformSource('lablab'), 'lablab');
  assert.equal(resolvePlatformSource('lablab.ai'), 'lablab');
  assert.equal(resolvePlatformSource('X'), 'twitter');
  assert.equal(resolvePlatformSource('twitter'), 'twitter');
  assert.equal(resolvePlatformSource('GitHub Events'), 'github');
  assert.equal(resolvePlatformSource('Google Events'), 'google');
  assert.equal(resolvePlatformSource('Hack Club'), 'hackclub');
  assert.equal(resolvePlatformSource('not-a-platform'), null);

  const invokeGet = async (path: string) => {
    let status = 0;
    let body: unknown;
    const sendJson = (_res: ServerResponse, statusCode: number, payload: unknown) => {
      status = statusCode;
      body = payload;
    };
    const handled = await handleHackathonRoute(
      { method: 'GET' } as IncomingMessage,
      {} as ServerResponse,
      new URL(`http://localhost${path}`),
      undefined,
      sendJson,
    );
    assert.equal(handled, true);
    return { status, body };
  };

  // Options -> filter contract round-trip for mismatched labels.
  const optionsRes = await invokeGet('/api/hackathons/options');
  assert.equal(optionsRes.status, 200);
  const { platforms } = optionsRes.body as { platforms: string[] };
  assert.deepEqual(platforms, ['X', 'lablab.ai']);

  const byLabel = await invokeGet(`/api/hackathons?platform=${encodeURIComponent('lablab.ai')}`);
  assert.equal(byLabel.status, 200);
  assert.deepEqual((byLabel.body as Array<{ slug: string }>).map((r) => r.slug), ['lablab-ai-hack']);

  const byId = await invokeGet('/api/hackathons?platform=lablab');
  assert.equal(byId.status, 200);
  assert.deepEqual((byId.body as Array<{ slug: string }>).map((r) => r.slug), ['lablab-ai-hack']);

  const xByLabel = await invokeGet('/api/hackathons?platform=X');
  assert.equal(xByLabel.status, 200);
  assert.deepEqual((xByLabel.body as Array<{ slug: string }>).map((r) => r.slug), ['x-builder-jam']);

  const invalid = await invokeGet('/api/hackathons?platform=unknown-source');
  assert.equal(invalid.status, 400);

  console.log('Hackathon platform filter contract tests passed');
}
