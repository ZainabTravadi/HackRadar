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
        <img src="/images/legacy.webp">
      </a>
    </div>
  `;
  const events = parseLablabPayload(html, 'https://lablab.ai/event');

  assert.equal(events.length, 1);
  assert.equal(events[0].title, 'Legacy AI Hackathon');
  assert.equal(events[0].sourceUrl, 'https://lablab.ai/ai-hackathons/legacy-event');
  assert.equal(events[0].imageUrl, 'https://lablab.ai/images/legacy.webp');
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

test('recognizes image content types only', () => {
  assert.equal(isImageContentType('image/webp'), true);
  assert.equal(isImageContentType('image/jpeg; charset=binary'), true);
  assert.equal(isImageContentType('text/html'), false);
  assert.equal(isImageContentType(null), false);
});
