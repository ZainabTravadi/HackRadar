import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { PgDialect } from 'drizzle-orm/pg-core';
import type { Hackathon, NewHackathon } from '../src/db/schema';

if (!process.env.HACKRADAR_REFRESH_TEST_CHILD) {
  execFileSync(process.execPath, ['-r', 'ts-node/register', __filename], {
    stdio: 'inherit',
    env: { ...process.env, HACKRADAR_REFRESH_TEST_CHILD: '1' },
  });
} else {
  void run().catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });
}

async function run() {
  const scrapedAt = new Date('2026-01-01T00:00:00Z');
  const initialDeadline = new Date('2026-06-01T00:00:00Z');
  const updatedDeadline = new Date('2026-07-15T00:00:00Z');

  const store: Hackathon[] = [
    {
      id: 'id-1',
      sourceId: 'src-1',
      slug: 'original-slug-1',
      title: 'Original Title 1',
      source: 'devpost',
      sourceUrl: 'https://devpost.com/1',
      status: 'open',
      mode: 'online',
      registrationDeadline: initialDeadline,
      submissionDeadline: null,
      endDate: null,
      updatedAt: scrapedAt,
      scrapedAt,
      description: 'Original description 1',
      imageUrl: 'https://example.com/old.png',
      countryCode: 'US',
      prizeDescription: '$1000',
      prizePool: 1000,
      themes: ['ai'],
      organizerName: 'Org 1',
      startDate: null,
      eligibility: 'open',
      location: 'Remote',
      prizeType: 'cash',
      participantCount: 50,
      canonicalId: 'canon-1',
      isDuplicate: true,
      rawData: JSON.stringify({ v: 1 }),
    },
    {
      id: 'id-2',
      sourceId: 'src-2',
      slug: 'original-slug-2',
      title: 'Original Title 2',
      source: 'devpost',
      sourceUrl: 'https://devpost.com/2',
      status: 'open',
      mode: 'in_person',
      registrationDeadline: initialDeadline,
      submissionDeadline: null,
      endDate: null,
      updatedAt: scrapedAt,
      scrapedAt,
      description: 'Original description 2',
      imageUrl: 'https://example.com/2.png',
      countryCode: 'IN',
      prizeDescription: null,
      prizePool: null,
      themes: ['web'],
      organizerName: 'Org 2',
      startDate: null,
      eligibility: 'unknown',
      location: 'Mumbai',
      prizeType: 'unknown',
      participantCount: null,
      canonicalId: null,
      isDuplicate: false,
      rawData: JSON.stringify({ v: 1 }),
    },
  ];

  const dialect = new PgDialect();
  const dbModule = await import('../src/db');

  const fakeDb = {
    insert: () => ({
      values: (val: NewHackathon) => ({
        onConflictDoNothing: () => ({
          returning: async () => {
            const exists = store.some((r) => r.source === val.source && r.sourceId === val.sourceId);
            if (exists) return [];
            return [{ id: 'new-id' }];
          },
        }),
      }),
    }),
    update: () => ({
      set: (patch: Partial<Hackathon>) => ({
        where: async (condition: Parameters<PgDialect['sqlToQuery']>[0]) => {
          const query = dialect.sqlToQuery(condition);
          const [source, sourceId] = query.params.map(String);
          const idx = store.findIndex((r) => r.source === source && r.sourceId === sourceId);
          if (idx !== -1) {
            store[idx] = { ...store[idx], ...patch };
          }
        },
      }),
    }),
  };
  Object.defineProperty(dbModule, 'db', { value: fakeDb });

  const { BaseAdapter } = await import('../src/crawler/adapters/baseAdapter');
  class TestAdapter extends BaseAdapter {
    readonly id = 'devpost';
    readonly name = 'TestAdapter';
    constructor() {
      super({
        id: 'devpost',
        name: 'TestAdapter',
        baseUrl: 'https://devpost.com',
        delayMs: 0,
        concurrency: 1,
        retryAfterMs: 0,
        enableProxy: false,
        timeoutMs: 1000,
        userAgent: 'test',
      });
    }
    async crawl() {
      return [];
    }
    async runPersist(item: NewHackathon) {
      return this.persistListing(item);
    }
  }

  const adapter = new TestAdapter();
  const outcome = await adapter.runPersist({
    source: 'devpost',
    sourceId: 'src-1',
    slug: 'new-slug-should-not-overwrite',
    title: 'Updated Title 1',
    sourceUrl: 'https://devpost.com/1-updated',
    status: 'closing_soon',
    mode: 'hybrid',
    eligibility: 'student_only',
    prizeType: 'cash',
    registrationDeadline: updatedDeadline,
    description: null,
    imageUrl: null,
    rawData: JSON.stringify({ v: 2 }),
  });

  assert.equal(outcome, 'updated');
  assert.equal(store.length, 2);

  const updated = store[0];
  assert.equal(updated.title, 'Updated Title 1');
  assert.equal(updated.registrationDeadline?.toISOString(), updatedDeadline.toISOString());
  assert.equal(updated.description, null);
  assert.equal(updated.imageUrl, null);
  assert.equal(updated.mode, 'hybrid');
  // Protected fields remain intact
  assert.equal(updated.id, 'id-1');
  assert.equal(updated.slug, 'original-slug-1');
  assert.equal(updated.canonicalId, 'canon-1');
  assert.equal(updated.isDuplicate, true);
  assert.equal(updated.scrapedAt.toISOString(), scrapedAt.toISOString());

  // Sibling record from the same source remains unchanged
  const sibling = store[1];
  assert.equal(sibling.title, 'Original Title 2');
  assert.equal(sibling.description, 'Original description 2');
  assert.equal(sibling.registrationDeadline?.toISOString(), initialDeadline.toISOString());

  console.log('Persist listing refresh tests passed');
}
