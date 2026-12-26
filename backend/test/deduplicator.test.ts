import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import type { DuplicateCandidate } from '../src/crawler/core/deduplicator';

if (!process.env.HACKRADAR_DEDUP_TEST_CHILD) {
  execFileSync(process.execPath, ['-r', 'ts-node/register', __filename], {
    stdio: 'inherit', env: { ...process.env, HACKRADAR_DEDUP_TEST_CHILD: '1' },
  });
} else {
  void run().catch(error => { console.error(error); process.exitCode = 1; });
}

async function run() {
  const database = await import('../src/db');
  let rows: DuplicateCandidate[] = [];
  let lookupCount = 0;
  Object.defineProperty(database, 'db', {
    value: { select: () => ({ from: async () => { lookupCount += 1; return rows; } }) }, configurable: true,
  });
  const { Deduplicator } = await import('../src/crawler/core/deduplicator');
  const dedup = new Deduplicator();
  const stored: DuplicateCandidate = {
    source: 'devpost', sourceId: 'one', sourceUrl: 'https://www.example.org/Event/?utm_source=feed',
    title: 'City Hack', organizerName: 'Tech Club', location: 'Delhi',
    startDate: new Date('2027-01-10T09:00:00Z'),
  };
  const candidate: DuplicateCandidate = {
    ...stored, source: 'mlh', sourceId: 'two', sourceUrl: 'https://other.example.org/hack',
  };
  rows = [stored];
  assert.equal(await dedup.isDuplicate({ ...candidate, sourceUrl: 'http://example.org/Event#info' }), true);
  assert.equal(await dedup.isDuplicate(candidate), true);
  assert.equal(await dedup.isDuplicate({ ...candidate, startDate: new Date('2027-02-10') }), false);
  assert.equal(await dedup.isDuplicate({ ...candidate, startDate: null }), false);
  assert.equal(await dedup.isDuplicate({ ...candidate, title: 'Different event' }), false);
  assert.equal(await dedup.isDuplicate({ ...candidate, source: 'devpost', title: 'Different event' }), false);
  assert.equal(await dedup.isDuplicate('devpost', 'one', ''), true);
  assert.equal(await dedup.isDuplicate('mlh', 'one', ''), false);
  assert.equal(await dedup.isDuplicate({ ...candidate, title: '', sourceUrl: 'https://example.org/event' }), false);
  assert.equal(await dedup.isDuplicate({ ...candidate, startDate: null, endDate: stored.startDate }), false);
  rows = Array.from({ length: 201 }, (_, index) => ({
    source: 'mlh', sourceId: String(index), sourceUrl: 'https://other.example.org/' + index,
  }));
  rows.push(stored);
  assert.equal(await dedup.isDuplicate(candidate), true);

  rows = [stored];
  lookupCount = 0;
  assert.deepEqual(await dedup.findDuplicates([
    candidate,
    { ...candidate, title: 'Different event' },
    { ...candidate, startDate: new Date('2027-02-10') },
  ]), [true, false, false]);
  assert.equal(lookupCount, 1, 'batch lookup loads existing records once for all candidates');
}
