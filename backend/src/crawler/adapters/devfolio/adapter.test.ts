import assert from 'node:assert/strict';
import { test } from 'node:test';

import type { NewHackathon } from '../../../db/schema';
import type { RawHackathon } from '../../../pipeline/normalizer';
import { parseDevfolioPayload } from './parser';
import { DevfolioAdapter } from './adapter';

class TestDevfolioAdapter extends DevfolioAdapter {
  readonly persisted: Array<{ item: NewHackathon; sourceItem?: RawHackathon }> = [];

  constructor(private readonly detailHtml: string) {
    super();
  }

  seed(items: RawHackathon[]): void {
    this.parsedItems = items;
  }

  protected override async fetchWithRetry(
    url: string,
    _conditionalHeaders?: { etag?: string; lastModified?: string },
    _signal?: AbortSignal,
  ) {
    return {
      url,
      method: 'GET',
      statusCode: 200,
      responseTimeMs: 10,
      timestamp: new Date().toISOString(),
      headers: { 'content-type': 'text/html' },
      rawHtml: this.detailHtml,
    };
  }

  protected override delay(_ms: number, _signal?: AbortSignal): Promise<void> {
    return Promise.resolve();
  }

  protected override async persistListing(
    item: NewHackathon,
    _signal?: AbortSignal,
    sourceItem?: RawHackathon,
  ): Promise<'new' | 'updated'> {
    this.persisted.push({ item, sourceItem });
    return 'updated';
  }
}

function listingHtml(event: Record<string, unknown>): string {
  return `
    <script id="__NEXT_DATA__" type="application/json">
      ${JSON.stringify({
        props: {
          pageProps: {
            dehydratedState: {
              queries: [{ state: { data: { open_hackathons: [event] } } }],
            },
          },
        },
      })}
    </script>
  `;
}

function detailHtml(event: Record<string, unknown>): string {
  return `
    <script id="__NEXT_DATA__" type="application/json">
      ${JSON.stringify({ props: { pageProps: { hackathon: event } } })}
    </script>
  `;
}

test('Devfolio detail cover refresh keeps canonical event identity', async () => {
  const listingEvent = {
    uuid: 'hacknorth-uuid',
    name: 'HackNorth',
    slug: 'hacknorth',
    type: 'HACKATHON',
    settings: {},
  };
  const adapter = new TestDevfolioAdapter(detailHtml({
    name: 'HackNorth',
    slug: 'hacknorth',
    type: 'HACKATHON',
    cover_img: '../covers/hacknorth.png',
    settings: {},
  }));
  adapter.seed(parseDevfolioPayload(listingHtml(listingEvent)));

  const result = await adapter.crawlDetails();

  assert.equal(result.updatedItems, 1);
  assert.equal(adapter.persisted.length, 1);
  assert.equal(adapter.persisted[0].item.sourceId, 'https://devfolio.co/hackathons/hacknorth');
  assert.equal(adapter.persisted[0].item.imageUrl, 'https://hacknorth.devfolio.co/covers/hacknorth.png');
  assert.equal(adapter.persisted[0].sourceItem?.rawData.devfolioUuid, 'hacknorth-uuid');
});

test('Devfolio detail refresh persists null when the event has no cover', async () => {
  const listingEvent = {
    uuid: 'no-cover-uuid',
    name: 'No Cover Hackathon',
    slug: 'no-cover',
    type: 'HACKATHON',
    settings: {},
  };
  const adapter = new TestDevfolioAdapter(detailHtml({
    name: 'No Cover Hackathon',
    slug: 'no-cover',
    type: 'HACKATHON',
    settings: {},
  }));
  adapter.seed(parseDevfolioPayload(listingHtml(listingEvent)));

  const result = await adapter.crawlDetails();

  assert.equal(result.updatedItems, 1);
  assert.equal(adapter.persisted.length, 1);
  assert.equal(adapter.persisted[0].item.sourceId, 'https://devfolio.co/hackathons/no-cover');
  assert.equal(adapter.persisted[0].item.imageUrl, null);
});
