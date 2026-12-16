import test from 'node:test';
import assert from 'node:assert/strict';
import axios, { type AxiosRequestConfig, type AxiosResponse } from 'axios';

import { TaikaiAdapter } from './adapter';
import type { RawResponseSnapshot } from '../../core/types';
import type { NewHackathon } from '../../../db/schema';
import type { RawHackathon } from '../../../pipeline/normalizer';

const challenge = {
  id: 'challenge-1',
  slug: 'test-hackathon',
  name: 'Test Hackathon',
  shortDescription: 'A test hackathon',
  organization: {
    name: 'Test Organization',
    slug: 'test-org',
  },
};

function response(status: number, data: unknown): AxiosResponse {
  return {
    status,
    statusText: String(status),
    data,
    headers: {},
    config: { url: 'https://api.taikai.network/api/graphql' } as AxiosRequestConfig,
  } as AxiosResponse;
}

class TestTaikaiAdapter extends TaikaiAdapter {
  readonly persisted: Array<{ item: NewHackathon; sourceItem?: RawHackathon }> = [];

  protected override async saveRawCrawl(_snapshot: RawResponseSnapshot): Promise<void> {}

  protected override async delay(_ms: number): Promise<void> {}

  protected override async persistListing(item: NewHackathon, _signal?: AbortSignal, sourceItem?: RawHackathon): Promise<'new' | 'updated'> {
    this.persisted.push({ item, sourceItem });
    return 'new';
  }
}

test('HTTP failures are counted as crawl failures', async (t) => {
  t.mock.method(axios, 'request', async () => response(500, {
    errors: [{ message: 'Sensitive server detail' }],
  }));

  const result = await new TestTaikaiAdapter().crawlListings();

  assert.equal(result.failed, 1);
  assert.equal(result.invalidPages, 1);
  assert.equal(result.requests, 1);
  assert.equal(result.pages, 1);
  assert.equal(result.itemsFound, 0);
});

test('GraphQL errors without data are counted as failures', async (t) => {
  t.mock.method(axios, 'request', async () => response(200, {
    errors: [{ message: 'Sensitive GraphQL detail' }],
  }));

  const result = await new TestTaikaiAdapter().crawlListings();

  assert.equal(result.failed, 1);
  assert.equal(result.invalidPages, 1);
  assert.equal(result.parserErrors, 1);
  assert.equal(result.itemsFound, 0);
});

test('GraphQL errors with usable data process records as partial failures', async (t) => {
  const errorDetails = 'Sensitive partial error detail';
  const errorLogs: string[] = [];
  t.mock.method(console, 'error', (...args: Parameters<typeof console.error>) => {
    errorLogs.push(args.map(String).join(' '));
  });
  t.mock.method(axios, 'request', async () => response(200, {
    data: {
      challenges: [challenge],
      challengesPageInfo: { pageCount: 1 },
    },
    errors: [{ message: errorDetails }],
  }));

  const result = await new TestTaikaiAdapter().crawlListings();

  assert.equal(result.failed, 1);
  assert.equal(result.itemsFound, 1);
  assert.equal(result.newItems, 1);
  assert.ok(errorLogs.length > 0);
  assert.ok(errorLogs.every((message) => !message.includes(errorDetails)));
});

test('valid empty GraphQL data is a successful empty crawl', async (t) => {
  t.mock.method(axios, 'request', async () => response(200, {
    data: {
      challenges: [],
      challengesPageInfo: { pageCount: 1 },
    },
  }));

  const result = await new TestTaikaiAdapter().crawlListings();

  assert.equal(result.failed, 0);
  assert.equal(result.itemsFound, 0);
  assert.equal(result.requests, 1);
  assert.equal(result.invalidPages, 0);
});

test('valid GraphQL records continue through parsing and persistence', async (t) => {
  t.mock.method(axios, 'request', async () => response(200, {
    data: {
      challenges: [{ ...challenge, industries: [{ title: 'Healthcare' }] }],
      challengesPageInfo: { pageCount: 1 },
    },
  }));

  const adapter = new TestTaikaiAdapter();
  const result = await adapter.crawlListings();

  assert.equal(result.failed, 0);
  assert.equal(result.itemsFound, 1);
  assert.equal(result.newItems, 1);
  const [persisted] = adapter.persisted;
  assert.equal(persisted.item.location, null);
  assert.ok(persisted.sourceItem);
  assert.equal(persisted.sourceItem.locationText, undefined);
});

test('Taikai does not persist image candidates served as HTML', async (t) => {
  const imageUrl = 'https://cdn.example.test/event.jpg';
  const methods: string[] = [];
  t.mock.method(axios, 'request', async (config: AxiosRequestConfig) => {
    methods.push(config.method?.toUpperCase() ?? 'GET');
    if (config.method?.toUpperCase() === 'HEAD') {
      const headResponse = response(200, undefined);
      headResponse.headers = { 'content-type': 'text/html' };
      return headResponse;
    }

    return response(200, {
      data: {
        challenges: [{
          ...challenge,
          industries: [{ title: 'Healthcare' }],
          cardImageFile: { url: imageUrl },
        }],
        challengesPageInfo: { pageCount: 1 },
      },
    });
  });

  const adapter = new TestTaikaiAdapter();
  await adapter.crawlListings();

  assert.deepEqual(methods, ['POST', 'HEAD']);
  assert.equal(adapter.persisted[0]?.item.imageUrl, undefined);
  assert.equal(adapter.persisted[0]?.sourceItem?.imageUrl, undefined);
});

test('valid JSON text GraphQL responses continue through parsing', async (t) => {
  t.mock.method(axios, 'request', async () => response(200, JSON.stringify({
    data: {
      challenges: [challenge],
      challengesPageInfo: { pageCount: 1 },
    },
  })));

  const result = await new TestTaikaiAdapter().crawlListings();

  assert.equal(result.failed, 0);
  assert.equal(result.itemsFound, 1);
  assert.equal(result.newItems, 1);
});

test('malformed GraphQL data is not treated as a valid empty result', async (t) => {
  t.mock.method(axios, 'request', async () => response(200, {
    data: {},
  }));

  const result = await new TestTaikaiAdapter().crawlListings();

  assert.equal(result.failed, 1);
  assert.equal(result.invalidPages, 1);
  assert.equal(result.parserErrors, 1);
  assert.equal(result.itemsFound, 0);
});
