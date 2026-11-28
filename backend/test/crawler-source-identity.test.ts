import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const baseAdapter = readFileSync(
  resolve(__dirname, '../src/crawler/adapters/baseAdapter.ts'),
  'utf8',
);

const taikaiAdapter = readFileSync(
  resolve(__dirname, '../src/crawler/adapters/taikai/adapter.ts'),
  'utf8',
);

const compositeLookup =
  /\.where\(and\(eq\(hackathons\.source,\s*this\.id as never\),\s*eq\(hackathons\.sourceId,\s*normalized\.sourceId\)\)\)\.limit\(1\)/g;

assert.equal(
  [...baseAdapter.matchAll(compositeLookup)].length,
  2,
  'Both BaseAdapter crawl paths must match by source and sourceId',
);

assert.equal(
  [...taikaiAdapter.matchAll(compositeLookup)].length,
  1,
  'TAIKAI must match by source and sourceId',
);

console.log('Crawler source-specific upsert identity tests passed');
