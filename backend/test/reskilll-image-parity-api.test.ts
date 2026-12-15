import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { once } from 'node:events';
import type { AddressInfo } from 'node:net';
import { PgDialect } from 'drizzle-orm/pg-core';
import { mockListQuery } from './helpers/mockListQuery';
import type { Hackathon } from '../src/db/schema';

if (!process.env.HACKRADAR_IMAGE_PARITY_TEST_CHILD) {
  execFileSync(process.execPath, ['-r', 'ts-node/register', __filename], {
    stdio: 'inherit',
    env: { ...process.env, HACKRADAR_IMAGE_PARITY_TEST_CHILD: '1', PORT: '0', LOCAL_SCHEDULER: 'false' },
  });
} else {
  void run().catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });
}

async function run() {
  const imageUrl = 'https://cdn.example.test/event images/spark dtu banner';
  let row: Hackathon = {
    id: 'reskilll-image-parity',
    sourceId: 'reskilll-image-parity',
    slug: 'reskilll-image-parity',
    title: 'Reskilll Image Parity Test',
    source: 'reskilll',
    sourceUrl: 'https://reskilll.com/event/test',
    status: 'open',
    mode: 'online',
    registrationDeadline: new Date(Date.now() + 5 * 86_400_000),
    submissionDeadline: null,
    endDate: null,
    updatedAt: new Date(),
    scrapedAt: new Date(),
    description: 'API image parity regression test',
    imageUrl,
    countryCode: 'IN',
    prizeDescription: null,
    prizePool: null,
    themes: [],
    organizerName: 'Reskilll',
    startDate: null,
    eligibility: 'unknown',
    location: null,
    prizeType: 'unknown',
    participantCount: null,
    canonicalId: null,
    isDuplicate: false,
    rawData: null,
  };

  const dbModule = await import('../src/db');
  const rateLimit = await import('../src/middleware/publicRateLimit');

  Object.defineProperty(rateLimit, 'consumePublicRateLimit', {
    value: async () => ({ limit: 100, remaining: 99, resetAt: 0, limited: false }),
  });

  const dialect = new PgDialect();
  const fakeDb = {
    select: () => ({
      from: () => ({
        then: (resolve: (items: Hackathon[]) => void) => resolve([row]),
        where: (condition: Parameters<PgDialect['sqlToQuery']>[0]) => {
          const query = dialect.sqlToQuery(condition);
          return {
            orderBy: (...orders: Parameters<PgDialect['sqlToQuery']>[0][]) => mockListQuery([row], query, orders),
            limit: (limit: number) => ({
              then: (resolve: (items: Hackathon[]) => void) =>
                resolve(limit > 0 && query.params.includes(row.slug) ? [row] : []),
            }),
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

    const listResponse = await fetch(`${baseUrl}/api/hackathons?platform=reskilll`);
    assert.equal(listResponse.status, 200);
    const list = await listResponse.json() as Array<{ slug: string; imageUrl: string | null }>;

    const listEvent = list.find((event) => event.slug === row.slug);
    assert.ok(listEvent, 'Expected the Reskilll event in the list response');

    const detailResponse = await fetch(`${baseUrl}/api/hackathons/${row.slug}`);
    assert.equal(detailResponse.status, 200);
    const detail = await detailResponse.json() as { slug: string; imageUrl: string | null };

    assert.equal(listEvent.imageUrl, imageUrl);
    assert.equal(detail.imageUrl, imageUrl);
    assert.equal(listEvent.imageUrl, detail.imageUrl);

    console.log('Reskilll image list/detail API parity test passed');

    const lumaImageUrl = 'https://cdn.example.test/transformed/luma-art?width=1200';
    row = {
      ...row,
      id: 'luma-image-parity',
      sourceId: 'https://luma.com/luma-image-parity',
      slug: 'luma-image-parity',
      title: 'Luma Image Parity Test',
      source: 'luma',
      sourceUrl: 'https://luma.com/luma-image-parity',
      imageUrl: lumaImageUrl,
      organizerName: 'Luma',
    };

    const lumaListResponse = await fetch(`${baseUrl}/api/hackathons?platform=luma`);
    assert.equal(lumaListResponse.status, 200);
    const lumaList = await lumaListResponse.json() as Array<{ slug: string; imageUrl: string | null }>;
    const lumaListEvent = lumaList.find((event) => event.slug === row.slug);
    assert.ok(lumaListEvent, 'Expected the Luma event in the list response');

    const lumaDetailResponse = await fetch(`${baseUrl}/api/hackathons/${row.slug}`);
    assert.equal(lumaDetailResponse.status, 200);
    const lumaDetail = await lumaDetailResponse.json() as { slug: string; imageUrl: string | null };

    assert.equal(lumaListEvent.imageUrl, lumaImageUrl);
    assert.equal(lumaDetail.imageUrl, lumaImageUrl);
    assert.equal(lumaListEvent.imageUrl, lumaDetail.imageUrl);
    console.log('Luma image list/detail API parity test passed');
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
}
