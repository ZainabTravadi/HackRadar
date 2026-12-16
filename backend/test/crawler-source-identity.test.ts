import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { PgDialect } from 'drizzle-orm/pg-core';
import { generateSlug } from '../src/pipeline/normalizer';
import type { RawHackathon } from '../src/pipeline/normalizer';
import type { NewHackathon } from '../src/db/schema';
import { classifyCrawlResult } from '../src/crawler/core/crawlResultAggregation';

// Isolate the fake database from the other asynchronous backend unit tests.
if (!process.env.HACKRADAR_IDENTITY_TEST_CHILD) {
  execFileSync(process.execPath, ['-r', 'ts-node/register', __filename], {
    stdio: 'inherit', env: { ...process.env, HACKRADAR_IDENTITY_TEST_CHILD: '1' },
  });
} else {
  void run().catch((error) => { console.error(error); process.exitCode = 1; });
}

async function run() {
  const collisionSlugOne = generateSlug('Same event title', 'devpost', 'first-123456');
  const collisionSlugTwo = generateSlug('Same event title', 'devpost', 'second-123456');
  assert.notEqual(collisionSlugOne, collisionSlugTwo);
  assert.equal(collisionSlugOne, generateSlug('Same event title', 'devpost', 'first-123456'));

  const ordinarySlug = generateSlug('My Hackathon Event', 'devpost', 'event-987654');
  assert.match(ordinarySlug, /^my-hackathon-event-devpost-987654-[a-f0-9]{10}$/);
  assert.equal(ordinarySlug, generateSlug('My Hackathon Event', 'devpost', 'event-987654'));
  assert.notEqual(
    generateSlug('Same event title', 'devpost', '---'),
    generateSlug('Same event title', 'devpost', '___'),
  );

  const database = await import('../src/db');
  const rows = new Map<string, NewHackathon>();
  const dialect = new PgDialect();
  let onListingConflict: (() => void) | undefined;
  const fakeDb = {
    execute: async () => [],
    select: () => ({ from: () => ({ where: () => ({ limit: async () => [] }) }) }),
    insert: () => ({ values: (value: NewHackathon) => ({
      onConflictDoNothing: () => ({ returning: async () => {
        const key = JSON.stringify([value.source, value.sourceId]);
        if (rows.has(key)) {
          onListingConflict?.();
          return [];
        }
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
  const { UnstopAdapter } = await import('../src/crawler/adapters/unstop/adapter');
  const { resolveImageUrl } = await import('../src/crawler/core/imageUrl');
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
    persistFixture(item: NewHackathon, signal?: AbortSignal, sourceItem?: RawHackathon) {
      return this.persistListing(item, signal, sourceItem);
    }
  }
  const cancelledInsert = new TestAdapter('devpost');
  const { normalize } = await import('../src/pipeline/normalizer');
  const existingItem = normalize(raw('cancelled-update'));
  await cancelledInsert.persistFixture(existingItem);
  const controller = new AbortController();
  const timeout = new Error('Crawl timed out');
  onListingConflict = () => controller.abort(timeout);
  const existingRow = rows.get(JSON.stringify(['devpost', 'cancelled-update']));
  await assert.rejects(cancelledInsert.persistFixture(existingItem, controller.signal), timeout);
  assert.strictEqual(rows.get(JSON.stringify(['devpost', 'cancelled-update'])), existingRow);
  onListingConflict = undefined;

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
    const curatedRow: NewHackathon = {
      ...firstRow,
      imageUrl: 'https://curated.example/image.png',
      slug: 'curated-slug',
      canonicalId: '11111111-1111-4111-8111-111111111111',
      isDuplicate: true,
      eligibility: 'regional',
      countryCode: 'CA',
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
    const refreshedSource = { ...raw('one'), registrationDeadline: refreshed.registrationDeadline };
    await adapter.persistFixture(refreshed, undefined, refreshedSource);
    const refreshedRow = rows.get(firstKey)!;
    assert.equal(refreshedRow.title, 'Refreshed source title');
    assert.equal(refreshedRow.description, null);
    assert.equal(refreshedRow.registrationDeadline?.toISOString(), '2027-03-01T00:00:00.000Z');
    assert.equal(refreshedRow.eligibility, 'regional');
    assert.equal(refreshedRow.countryCode, 'CA');
    assert.equal(refreshedRow.imageUrl, 'https://curated.example/image.png');

    // A valid upstream thumbnail fills a previously empty image column.
    const imageKey = JSON.stringify(['devpost', 'thumbnail-refresh']);
    const imageSource = raw('thumbnail-refresh');
    await adapter.persistFixture(normalize(imageSource), undefined, imageSource);
    assert.equal(rows.get(imageKey)?.imageUrl, null);
    const thumbnail = 'https://cdn.example.com/devpost/thumbnail-refresh.jpg';
    const imageUpdate = { ...imageSource, imageUrl: thumbnail };
    await adapter.persistFixture(normalize(imageUpdate), undefined, imageUpdate);
    assert.equal(rows.get(imageKey)?.imageUrl, thumbnail);

    // Missing/invalid source thumbnails are represented as undefined and must
    // not erase an already valid image during a later listing refresh.
    await adapter.persistFixture(normalize(imageSource), undefined, imageSource);
    assert.equal(rows.get(imageKey)?.imageUrl, thumbnail);
    assert.equal(refreshedRow.slug, 'curated-slug');
    assert.equal(refreshedRow.canonicalId, '11111111-1111-4111-8111-111111111111');
    assert.equal(refreshedRow.isDuplicate, true);
    assert.equal(rows.get(JSON.stringify(['devpost', 'two'])), siblingSnapshot);
    assert.equal(rows.size, 3);

    const eligibilitySource = { ...refreshedSource, eligibility: 'student_only' as const };
    await adapter.persistFixture({ ...refreshed, eligibility: 'student_only' }, undefined, eligibilitySource);
    assert.equal(rows.get(firstKey)?.eligibility, 'student_only');

    await adapter.persistFixture({ ...refreshed, description: undefined, title: 'Second refresh' });
    assert.equal(rows.get(firstKey)?.description, null);
    assert.equal(rows.get(firstKey)?.title, 'Second refresh');
    adapter.items = [raw('two', 'devpost', 'second-update')];
    result = await adapter[path](); assert.equal(result.updatedItems, 1);
    assert.ok(rows.get(JSON.stringify(['devpost', 'two']))?.updatedAt instanceof Date);
    const other = new TestAdapter('mlh'); other.allowFixtures(); other.items = [raw('one', 'mlh')];
    assert.equal((await other[path]()).newItems, 1); assert.equal(rows.size, 4);
    adapter.items = [raw('first-123456'), raw('second-123456')];
    assert.equal((await adapter[path]()).newItems, 2);
    assert.notEqual(rows.get(JSON.stringify(['devpost', 'first-123456']))?.slug, rows.get(JSON.stringify(['devpost', 'second-123456']))?.slug);
  }

  rows.clear();
  const angelhack = new TestAdapter('angelhack');
  const staleArtwork = {
    ...raw('placeholder-artwork', 'angelhack'),
    imageUrl: 'https://angelhack.com/assets/empty.svg',
  };
  const staleArtworkKey = JSON.stringify(['angelhack', 'placeholder-artwork']);
  await angelhack.persistFixture(normalize(staleArtwork), undefined, staleArtwork);
  const clearedArtwork = { ...staleArtwork, imageUrl: null };
  await angelhack.persistFixture(normalize(clearedArtwork), undefined, clearedArtwork);
  assert.equal(rows.get(staleArtworkKey)?.imageUrl, null);

  rows.clear();
  const reskilll = new TestAdapter('reskilll');
  const malformedArtwork = {
    ...raw('https://reskilll.com/hack/indiatouroftech', 'reskilll'),
    sourceUrl: 'https://reskilll.com/hack/indiatouroftech',
    imageUrl: '<!DOCTYPE html><html><body>Maintenance</body></html>',
  };
  const malformedArtworkKey = JSON.stringify(['reskilll', malformedArtwork.sourceId]);
  await reskilll.persistFixture(normalize(malformedArtwork), undefined, malformedArtwork);
  const clearedMalformedArtwork = { ...malformedArtwork, imageUrl: null };
  await reskilll.persistFixture(normalize(clearedMalformedArtwork), undefined, clearedMalformedArtwork);
  assert.equal(rows.get(malformedArtworkKey)?.imageUrl, null);

  class TestUnstopAdapter extends UnstopAdapter {
    registrationDeadline: string | undefined;
    artworkFields: Record<string, unknown> = {};

    protected override async validateImageCandidate(
      candidate: string | null | undefined,
      baseUrl: string,
    ): Promise<string | null | undefined> {
      return resolveImageUrl(candidate, baseUrl);
    }
    protected override async fetchWithRetry() {
      return {
        ...snapshot,
        rawJson: JSON.stringify({ data: [{
          id: 'campus-buildathon',
          title: 'Campus Buildathon',
          public_url: 'hackathons/campus-buildathon',
          registration_deadline: this.registrationDeadline,
          updated_at: '2027-01-15T10:00:00Z',
          ...this.artworkFields,
        }] }),
      };
    }

    protected override async delay() { /* no network delay */ }
  }

  for (const path of ['crawlListings', 'crawlListingsIncremental'] as const) {
    rows.clear();
    const unstop = new TestUnstopAdapter();
    const key = JSON.stringify(['unstop', 'campus-buildathon']);
    unstop.registrationDeadline = '2027-01-15T10:00:00Z';
    assert.equal((await unstop[path]()).newItems, 1);
    assert.equal(rows.get(key)?.imageUrl, null);

    const validArtwork = 'https://cdn.example.test/campus-buildathon-cover.png';
    unstop.registrationDeadline = undefined;
    unstop.artworkFields = { bannerImageUrl: validArtwork };
    assert.equal((await unstop[path]()).updatedItems, 1);
    assert.equal(rows.get(key)?.registrationDeadline, null);
    assert.equal(rows.get(key)?.imageUrl, validArtwork);

    // Invalid candidates are treated as omitted source data, not an instruction
    // to erase a previously persisted, valid image.
    unstop.artworkFields = { bannerImageUrl: 'javascript:alert(1)', logoUrl2: 'data:image/png;base64,AAAA' };
    assert.equal((await unstop[path]()).updatedItems, 1);
    assert.equal(rows.get(key)?.imageUrl, validArtwork);

    // A later partial payload with no artwork fields also preserves the image.
    unstop.artworkFields = {};
    assert.equal((await unstop[path]()).updatedItems, 1);
    assert.equal(rows.get(key)?.imageUrl, validArtwork);

    unstop.registrationDeadline = '2027-02-01T10:00:00Z';
    assert.equal((await unstop[path]()).updatedItems, 1);
    assert.equal(rows.get(key)?.registrationDeadline?.toISOString(), '2027-02-01T10:00:00.000Z');
    assert.equal(rows.get(key)?.imageUrl, validArtwork);
  }

  rows.clear();
  const taikai = new TaikaiAdapter();
  const internals = taikai as unknown as {
    fetchPage: (page: number, signal?: AbortSignal) => Promise<typeof snapshot>;
    delay: () => Promise<void>;
  };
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
  // A later page failure must not discard listings processed from earlier pages.
  rows.clear();
  let pageCalls = 0;
  let firstPageWasSaved = false;
  const partialPayload = {
    data: {
      challengesPageInfo: { pageCount: 2 },
      challenges: [{ id: 'partial-first', slug: 'partial-first', name: 'First page event', organization: { slug: 'org', name: 'Org' } }],
    },
  };
  internals.fetchPage = async () => {
    pageCalls += 1;
    if (pageCalls === 1) return { ...snapshot, rawJson: JSON.stringify(partialPayload) };
    firstPageWasSaved = rows.has(JSON.stringify(['taikai', 'partial-first']));
    throw new Error('Second page unavailable');
  };

  taikaiResult = await taikai.crawlListings();
  assert.equal(pageCalls, 2);
  assert.equal(firstPageWasSaved, true);
  assert.equal(rows.has(JSON.stringify(['taikai', 'partial-first'])), true);
  assert.equal(taikaiResult.newItems, 1);
  assert.equal(taikaiResult.pages, 1);
  assert.equal(taikaiResult.requests, 2);
  assert.equal(taikaiResult.failed, 1);
  assert.equal(taikaiResult.invalidPages, 1);
  assert.equal(taikaiResult.parserErrors, 0);
  assert.equal(classifyCrawlResult(taikaiResult).status, 'partial_success');

  // Both successful pages are processed and reported.
  rows.clear();
  pageCalls = 0;
  internals.fetchPage = async () => {
    pageCalls += 1;
    const id = pageCalls === 1 ? 'success-first' : 'success-second';
    return {
      ...snapshot,
      rawJson: JSON.stringify({
        data: {
          challengesPageInfo: { pageCount: 5 },
          challenges: [{ id, slug: id, name: id, organization: { slug: 'org', name: 'Org' } }],
        },
      }),
    };
  };

  taikaiResult = await taikai.crawlListings();
  assert.equal(pageCalls, 2);
  assert.equal(taikaiResult.pages, 2);
  assert.equal(taikaiResult.requests, 2);
  assert.equal(taikaiResult.newItems, 2);
  assert.equal(taikaiResult.failed, 0);
  assert.equal(taikaiResult.parserErrors, 0);
  assert.equal(rows.size, 2);
  assert.equal(classifyCrawlResult(taikaiResult).status, 'success');

  // A first-page failure is reported distinctly and does not throw.
  rows.clear();
  pageCalls = 0;
  internals.fetchPage = async () => {
    pageCalls += 1;
    throw new Error('First page unavailable');
  };

  taikaiResult = await taikai.crawlListings();
  assert.equal(pageCalls, 1);
  assert.equal(taikaiResult.pages, 0);
  assert.equal(taikaiResult.requests, 1);
  assert.equal(taikaiResult.newItems, 0);
  assert.equal(taikaiResult.failed, 1);
  assert.equal(taikaiResult.invalidPages, 1);
  assert.equal(taikaiResult.parserErrors, 0);
  assert.equal(rows.size, 0);
  assert.equal(classifyCrawlResult(taikaiResult).status, 'failure');

  const emptyPage = {
    ...snapshot,
    rawJson: JSON.stringify({ data: { challengesPageInfo: { pageCount: 2 }, challenges: [] } }),
  };
  for (const response of [
    { statusCode: 503, rawJson: JSON.stringify(partialPayload), parserErrors: 0 },
    { statusCode: 200, rawJson: JSON.stringify({ errors: [{ message: 'Source error' }] }), parserErrors: 1 },
    { statusCode: 200, rawJson: '{', parserErrors: 1 },
  ]) {
    internals.fetchPage = async (page) => page === 0 ? emptyPage : { ...snapshot, ...response };
    taikaiResult = await taikai.crawlListings();
    assert.equal(taikaiResult.requests, 2);
    assert.equal(taikaiResult.failed, 1);
    assert.equal(taikaiResult.invalidPages, 1);
    assert.equal(taikaiResult.parserErrors, response.parserErrors);
    assert.equal(rows.size, 0);
    assert.equal(classifyCrawlResult(taikaiResult).status, 'partial_success');
  }

  internals.fetchPage = async () => ({
    ...snapshot,
    rawJson: JSON.stringify({
      data: { ...partialPayload.data, challengesPageInfo: { pageCount: 1 } },
      errors: [{ message: 'Source error with usable data' }],
    }),
  });
  taikaiResult = await taikai.crawlListings();
  assert.equal(taikaiResult.failed, 1);
  assert.equal(taikaiResult.newItems, 1);
  assert.equal(classifyCrawlResult(taikaiResult).status, 'partial_success');

  rows.clear();
  const pageController = new AbortController();
  const pageTimeout = new Error('TAIKAI crawl timed out');
  internals.fetchPage = async (page, signal) => {
    assert.strictEqual(signal, pageController.signal);
    if (page === 0) return { ...snapshot, rawJson: JSON.stringify(partialPayload) };
    pageController.abort(pageTimeout);
    return { ...snapshot, rawJson: JSON.stringify(payload) };
  };
  await assert.rejects(taikai.crawlListings(pageController.signal), pageTimeout);
  assert.deepEqual([...rows.keys()], [JSON.stringify(['taikai', 'partial-first'])]);

  console.log('Crawler source identity behavior tests passed');
}
