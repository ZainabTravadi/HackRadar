import test from 'node:test';
import assert from 'node:assert/strict';

import {
  isImageContentType,
  isValidImageUrl,
  parseLablabPayload,
  removeInvalidLablabImages,
} from './parser';

test('parses legacy Lablab event links', () => {
  const html = `
    <div class="event-card">
      <a href="/ai-hackathons/legacy-event">
        <h2>Legacy AI Hackathon</h2>
        <time datetime="2026-06-15T00:00:00Z"></time>
        <img src="/images/legacy.webp">
      </a>
    </div>
  `;
  const events = parseLablabPayload(html, 'https://lablab.ai/event');

  assert.equal(events.length, 1);
  assert.equal(events[0].title, 'Legacy AI Hackathon');
  assert.equal(events[0].sourceUrl, 'https://lablab.ai/ai-hackathons/legacy-event');
  assert.equal(events[0].imageUrl, 'https://lablab.ai/images/legacy.webp');
  assert.equal(events[0].startDate?.toISOString(), '2026-06-15T00:00:00.000Z');
});

test('parses current Starfield cards and preserves stable Lablab identity', () => {
  const html = `
    <article>
      <div data-slot="media"><picture><img src="/events/card.webp"></picture></div>
      <h2 data-slot="title"><a href="/ai-hackathons/starfield-event">Starfield Event</a></h2>
      <p data-slot="meta">Build an AI project.</p>
    </article>
  `;
  const events = parseLablabPayload(html, 'https://starfieldlabs.ai/ai-hackathons');

  assert.equal(events.length, 1);
  assert.equal(events[0].sourceUrl, 'https://starfieldlabs.ai/ai-hackathons/starfield-event');
  assert.equal(events[0].sourceId, 'https://lablab.ai/ai-hackathons/starfield-event');
  assert.equal(events[0].imageUrl, 'https://starfieldlabs.ai/events/card.webp');
});

test('rejects image URLs that redirect to HTML', async () => {
  const fetcher = (async () => new Response('<html>not an image</html>', {
    status: 200,
    headers: { 'content-type': 'text/html' },
  })) as typeof fetch;

  assert.equal(await isValidImageUrl('https://example.com/redirect', fetcher), false);

  const html = `
    <article>
      <h2><a href="/ai-hackathons/event">Event</a></h2>
      <img src="/redirect-to-html">
    </article>
  `;
  const sanitized = await removeInvalidLablabImages(
    html,
    'https://starfieldlabs.ai/ai-hackathons',
    fetcher,
  );

  const events = parseLablabPayload(sanitized, 'https://starfieldlabs.ai/ai-hackathons');
  assert.equal(events[0].imageUrl, null);
});

test('preserves image candidates when validation is unavailable', async () => {
  const fetcher = (async () => {
    throw new Error('temporary network failure');
  }) as typeof fetch;
  const html = `
    <article>
      <h2><a href="/ai-hackathons/event">Event</a></h2>
      <img src="/images/event.webp">
    </article>
  `;

  const sanitized = await removeInvalidLablabImages(
    html,
    'https://starfieldlabs.ai/ai-hackathons',
    fetcher,
  );
  const events = parseLablabPayload(sanitized, 'https://starfieldlabs.ai/ai-hackathons');

  assert.equal(events[0].imageUrl, 'https://starfieldlabs.ai/images/event.webp');
});

test('keeps cards without artwork image-free', () => {
  const html = `
    <article>
      <h2 data-slot="title"><a href="/ai-hackathons/no-art">No Artwork Event</a></h2>
      <p data-slot="meta">An event without a banner.</p>
    </article>
  `;
  const events = parseLablabPayload(html, 'https://starfieldlabs.ai/ai-hackathons');

  assert.equal(events.length, 1);
  assert.equal(events[0].imageUrl, null);
});

test('recovers the verified artwork for the exact withdrawn event slugs', () => {
  const html = `
    <article><h2><a href="/ai-hackathons/ibm-bob-hackathon">IBM Bob Hackathon</a></h2></article>
    <article><h2><a href="/ai-hackathons/alpaca-ai-trading-agents-hackathon">Alpaca AI Trading Agents Hackathon</a></h2></article>
  `;
  const events = parseLablabPayload(html, 'https://starfieldlabs.ai/ai-hackathons');

  assert.equal(
    events.find((event) => event.sourceUrl.endsWith('/ibm-bob-hackathon'))?.imageUrl,
    'https://storage.googleapis.com/lablab-static-eu/events/Main_Banner_IBM_BOB_Hackathon_2_vxadtnyaotelzvj2rusn6z8i.jpg',
  );
  assert.equal(
    events.find((event) => event.sourceUrl.endsWith('/alpaca-ai-trading-agents-hackathon'))?.imageUrl,
    'https://storage.googleapis.com/lablab-static-eu/events/main-banner_fxo90dbt1arkl5tzfnylx4yi.jpg',
  );
});

test('recognizes image content types only', () => {
  assert.equal(isImageContentType('image/webp'), true);
  assert.equal(isImageContentType('image/jpeg; charset=binary'), true);
  assert.equal(isImageContentType('text/html'), false);
  assert.equal(isImageContentType(null), false);
});

test('falls back to a ranged GET when the image host rejects HEAD', async () => {
  const methods: string[] = [];
  const fetcher = (async (_url: string | URL | Request, init?: RequestInit) => {
    methods.push(init?.method ?? 'GET');
    return methods.length === 1
      ? new Response(null, { status: 405 })
      : new Response(null, { status: 200, headers: { 'content-type': 'image/webp' } });
  }) as typeof fetch;

  assert.equal(await isValidImageUrl('https://images.example.test/banner.webp', fetcher), true);
  assert.deepEqual(methods, ['HEAD', 'GET']);
});
