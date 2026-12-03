import assert from 'node:assert/strict';
import { summarizeCrawlResults } from '../src/ops/crawlJobSummary';

assert.deepEqual(
  summarizeCrawlResults([{ success: true }]),
  { success: 1, failed: 0, skipped: 0, totalSources: 1, status: 'succeeded' },
);

assert.deepEqual(
  summarizeCrawlResults([{ success: false }]),
  { success: 0, failed: 1, skipped: 0, totalSources: 1, status: 'failed' },
);

assert.deepEqual(
  summarizeCrawlResults([{ success: false, skipped: true }]),
  { success: 0, failed: 0, skipped: 1, totalSources: 1, status: 'skipped' },
);

assert.deepEqual(
  summarizeCrawlResults([
    { success: true },
    { success: false, skipped: true },
  ]),
  { success: 1, failed: 0, skipped: 1, totalSources: 2, status: 'succeeded' },
);

assert.deepEqual(
  summarizeCrawlResults([
    { success: true },
    { success: false },
    { success: false, skipped: true },
  ]),
  { success: 1, failed: 1, skipped: 1, totalSources: 3, status: 'failed' },
);

assert.deepEqual(
  summarizeCrawlResults([]),
  { success: 0, failed: 0, skipped: 0, totalSources: 0, status: 'succeeded' },
);

console.log('Crawl job summary tests passed.');
