import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { PgDialect } from 'drizzle-orm/pg-core';
import type { RawHackathon } from '../src/pipeline/normalizer';
import type { NewHackathon } from '../src/db/schema';

// Isolate the fake database from the other asynchronous backend unit tests.
if (!process.env.HACKRADAR_IDENTITY_TEST_CHILD) {
  execFileSync(process.execPath, ['-r', 'ts-node/register', __filename], {
    stdio: 'inherit', env: { ...process.env, HACKRADAR_IDENTITY_TEST_CHILD: '1' },
  });
} else {
  void run().catch((error) => { console.error(error); process.exitCode = 1; });
}

async function run() {
  const database = await import('../src/db');
  const rows = new Map<string, NewHackathon>();
  const dialect = new PgDialect();
  const fakeDb = {
    execute: async () => [],
    select: () => ({ from: () => ({ where: () => ({ limit: async () => [] }) }) }),
    insert: () => ({ values: (value: NewHackathon) => ({
      onConflictDoNothing: () => ({ returning: async () => {
        const key = JSON.stringify([value.source, value.sourceId]);
        if (rows.has(key)) return [];
        if ([...rows.values()].some((row) => row.slug === value.slug)) {
          throw { cause: { code: '23505', constraint: 'hackathons_slug_unique' } };
        }
        rows.set(key, { ...value });
        return [{ id: key }];
      } }),
    }) }),
    update: () => ({ set: (value: Partial<NewHackathon>) => ({ where: async (condition: Parameters<PgDialect['sqlToQuery']>[0]) => {
      const query = dialect.sqlToQuery(condition);
      const key = JSON.stringify(query.params);
      const row = rows.get(key);
      assert.ok(row, `Expected row for composite identity ${key}`);
      rows.set(key, { ...row, ...value });
    } }) }),
  };
  Object.defineProperty(database, 'db', { value: fakeDb, configurable: true });
  const { BaseAdapter } = await import('../src/crawler/adapters/baseAdapter');
  const { TaikaiAdapter } = await import('../src/crawler/adapters/taikai/adapter');
  const { Validator } = await import('../src/crawler/core/validator');
  const config = { id: 'devpost', name: 'test', baseUrl: 'https://example.com', delayMs: 0, concurrency: 1, retryAfterMs: 0, timeoutMs: 1, enableProxy: false, userAgent: 'test' };
  const snapshot = { url: 'https://example.com', method: 'GET', statusCode: 200, responseTimeMs: 1, timestamp: new Date().toISOString(), headers: {}, rawJson: '{}' };
  const raw = (id: string, source: RawHackathon['source'] = 'devpost', data = id): RawHackathon => ({
    source, sourceId: id, sourceUrl: `https://example.com/events/${id}`, title: 'Same event title', description: 'A hackathon for builders', rawData: { data },
  });
  class TestAdapter extends BaseAdapter {
    id: string;
    name = 'test';
    items: RawHackathon[] = [];
    constructor(source: string) { super({ ...config, id: source }); this.id = source; }
    protected override listingUrls() { return ['https://example.com']; }
    protected override async fetchWithRetry() { return snapshot; }
    protected override parseResponse() { return this.items; }
    protected override async delay() { /* no network delay */ }
    allowFixtures() { this.validator.validate = (item) => item.sourceId?.trim() ? [] : [{ sourceId: '', reason: 'missing source id' }]; }
    persistFixture(item: NewHackathon) { return this.persistListing(item); }
  }
  for (const sourceId of [undefined, null, '', '  ']) {
    assert.ok(new Validator().validate({ ...raw(''), sourceId: sourceId as string }).some((v) => v.reason === 'missing source id'));
  }
  for (const path of ['crawlListings', 'crawlListingsIncremental'] as const) {
    rows.clear();
    const adapter = new TestAdapter('devpost'); adapter.allowFixtures();
    adapter.items = [raw('one'), raw('two'), raw('one'), raw('')];
    let result = await adapter[path]();
    assert.equal(result.newItems, 2); assert.equal(result.duplicates, 1); assert.equal(result.failed, 1);
    assert.equal(rows.size, 2);
    const secondBefore = rows.get(JSON.stringify(['devpost', 'two']));
    const firstBefore = rows.get(JSON.stringify(['devpost', 'one']));
    adapter.items = [{ ...raw(' one ', 'devpost', 'first-update'), title: 'Changed event title' }];
    result = await adapter[path]();
    assert.equal(result.updatedItems, 1); assert.equal(result.newItems, 0);
    assert.notEqual(rows.get(JSON.stringify(['devpost', 'one'])), firstBefore);
    assert.equal(rows.get(JSON.stringify(['devpost', 'two'])), secondBefore);

    // Source-owned values refresh; explicit null clears; undefined preserves.
    const firstKey = JSON.stringify(['devpost', 'one']);
    const firstRow = rows.get(firstKey)!;
    const curatedRow = {
      ...firstRow,
      imageUrl: 'https://curated.example/image.png',
      slug: 'curated-slug',
      canonicalId: '11111111-1111-4111-8111-111111111111',
      isDuplicate: true,
    };
    rows.set(firstKey, curatedRow);
    const siblingSnapshot = rows.get(JSON.stringify(['devpost', 'two']));
    const refreshed = {
      ...firstRow,
      title: 'Refreshed source title',
      description: null,
      registrationDeadline: new Date('2027-03-01T00:00:00.000Z'),
      imageUrl: undefined,
    };
    await adapter.persistFixture(refreshed);
    const refreshedRow = rows.get(firstKey)!;
    assert.equal(refreshedRow.title, 'Refreshed source title');
    assert.equal(refreshedRow.description, null);
    assert.equal(refreshedRow.registrationDeadline?.toISOString(), '2027-03-01T00:00:00.000Z');
    assert.equal(refreshedRow.imageUrl, 'https://curated.example/image.png');
    assert.equal(refreshedRow.slug, 'curated-slug');
    assert.equal(refreshedRow.canonicalId, '11111111-1111-4111-8111-111111111111');
    assert.equal(refreshedRow.isDuplicate, true);
    assert.equal(rows.get(JSON.stringify(['devpost', 'two'])), siblingSnapshot);

    await adapter.persistFixture({ ...refreshed, description: undefined, title: 'Second refresh' });
    assert.equal(rows.get(firstKey)?.description, null);
    assert.equal(rows.get(firstKey)?.title, 'Second refresh');
    adapter.items = [raw('two', 'devpost', 'second-update')];
    result = await adapter[path](); assert.equal(result.updatedItems, 1);
    assert.ok(rows.get(JSON.stringify(['devpost', 'two']))?.updatedAt instanceof Date);
    const other = new TestAdapter('mlh'); other.allowFixtures(); other.items = [raw('one', 'mlh')];
    assert.equal((await other[path]()).newItems, 1); assert.equal(rows.size, 3);
    adapter.items = [raw('first-123456'), raw('second-123456')];
    assert.equal((await adapter[path]()).newItems, 2);
    assert.notEqual(rows.get(JSON.stringify(['devpost', 'first-123456']))?.slug, rows.get(JSON.stringify(['devpost', 'second-123456']))?.slug);
  }
  rows.clear();
  const taikai = new TaikaiAdapter();
  const internals = taikai as unknown as { validator: { validate: () => unknown[] }; fetchPage: () => Promise<typeof snapshot>; delay: () => Promise<void> };
  internals.validator.validate = () => [];
  internals.delay = async () => {};
  let payload = { data: { challengesPageInfo: { pageCount: 1 }, challenges: [
    { id: 'one', slug: 'first', name: 'Same event title', organization: { slug: 'org', name: 'Org' } },
    { id: 'two', slug: 'second', name: 'Same event title', organization: { slug: 'org', name: 'Org' } },
  ] } };
  internals.fetchPage = async () => ({ ...snapshot, rawJson: JSON.stringify(payload) });
  let taikaiResult = await taikai.crawlListings(); assert.equal(taikaiResult.newItems, 2); assert.equal(rows.size, 2);
  const secondTaikaiBefore = rows.get(JSON.stringify(['taikai', 'two']));
  const firstTaikaiBefore = rows.get(JSON.stringify(['taikai', 'one']));
  payload = { data: { challengesPageInfo: { pageCount: 1 }, challenges: [
    { id: 'one', slug: 'first', name: 'Changed event title', organization: { slug: 'org', name: 'Org' } },
  ] } };
  taikaiResult = await taikai.crawlListings(); assert.equal(taikaiResult.updatedItems, 1); assert.equal(rows.size, 2);
  assert.notEqual(rows.get(JSON.stringify(['taikai', 'one'])), firstTaikaiBefore);
  assert.equal(rows.get(JSON.stringify(['taikai', 'two'])), secondTaikaiBefore);
  payload.data.challenges = [{ id: 'two', slug: 'second', name: 'Second changed title', organization: { slug: 'org', name: 'Org' } }];
  taikaiResult = await taikai.crawlListings(); assert.equal(taikaiResult.updatedItems, 1);
  assert.notEqual(rows.get(JSON.stringify(['taikai', 'two'])), secondTaikaiBefore);
  console.log('Crawler source identity behavior tests passed');
}
