import test from 'node:test';
import assert from 'node:assert/strict';

import { normalizeDevfolioEventUrl, parseDevfolioPayload } from './parser';

test('normalizes canonical Devfolio event URLs', () => {
  assert.equal(
    normalizeDevfolioEventUrl('https://devfolio.co/hackathons/ai-buildathon'),
    'https://devfolio.co/hackathons/ai-buildathon',
  );
});

test('removes tracking query parameters without changing event identity', () => {
  assert.equal(
    normalizeDevfolioEventUrl('https://devfolio.co/hackathons/ai-buildathon?utm_source=newsletter&ref=abc'),
    'https://devfolio.co/hackathons/ai-buildathon',
  );
});

test('removes fragments without changing event identity', () => {
  assert.equal(
    normalizeDevfolioEventUrl('https://devfolio.co/hackathons/ai-buildathon#details'),
    'https://devfolio.co/hackathons/ai-buildathon',
  );
});

test('normalizes the www host and trailing slash', () => {
  assert.equal(
    normalizeDevfolioEventUrl('https://www.devfolio.co/hackathons/ai-buildathon/?ref=home'),
    'https://devfolio.co/hackathons/ai-buildathon',
  );
});

test('preserves the stored identity of HTTP events with tracked URLs', () => {
  const sourceUrl = 'http://devfolio.co/hackathons/ai-buildathon';
  const items = parseDevfolioPayload(`
    <a href="${sourceUrl}/?utm_source=one#details">AI Buildathon</a>
    <a href="${sourceUrl}">AI Buildathon duplicate</a>
  `);

  assert.equal(items.length, 1);
  assert.equal(items[0]?.sourceUrl, sourceUrl);
  assert.equal(items[0]?.sourceId, sourceUrl);
});

test('rejects unrelated hosts and invalid Devfolio paths', () => {
  for (const url of [
    'https://example.com/hackathons/ai-buildathon',
    'https://notdevfolio.co/hackathons/ai-buildathon',
    'https://devfolio.co.evil.com/hackathons/ai-buildathon',
    'https://devfolio.co/organize',
    'https://devfolio.co/hackathons/organize',
    'https://devfolio.co/hackathons',
    'https://devfolio.co/hackathons/',
    'https://devfolio.co/hackathons/ai-buildathon/details',
    'https://devfolio.co/assets/logo.png',
    'javascript:alert(1)',
  ]) {
    assert.equal(normalizeDevfolioEventUrl(url), null, url);
  }
});

test('parser deduplicates event URLs after removing tracking parameters and fragments', () => {
  const html = `
    <a href="https://devfolio.co/hackathons/ai-buildathon?utm_source=one">AI Buildathon</a>
    <a href="https://devfolio.co/hackathons/ai-buildathon#details">AI Buildathon duplicate</a>
  `;

  const items = parseDevfolioPayload(html);

  assert.equal(items.length, 1);
  assert.equal(items[0]?.sourceUrl, 'https://devfolio.co/hackathons/ai-buildathon');
  assert.equal(items[0]?.sourceId, 'https://devfolio.co/hackathons/ai-buildathon');
});

test('accepts verified Devfolio organizer subdomains', () => {
  assert.equal(
    normalizeDevfolioEventUrl('https://hacknorth.devfolio.co/overview?ref=home'),
    'https://hacknorth.devfolio.co/overview',
  );
});

test('rejects reserved and unrelated Devfolio subdomains', () => {
  for (const url of [
    'https://assets.devfolio.co/overview',
    'https://api.devfolio.co/overview',
    'https://organize.devfolio.co/overview',
    'https://example.com/overview',
    'https://hacknorth.devfolio.co/settings',
    'https://devfolio.co.evil.com/overview',
  ]) {
    assert.equal(normalizeDevfolioEventUrl(url), null, url);
  }
});

test('parses actual hackathons from structured listing data', () => {
  const event = {
    uuid: 'b6c18abf752947ea96e07c766da8b32e',
    name: 'HackNorth: Polar Edition',
    slug: 'hacknorth',
    type: 'HACKATHON',
    starts_at: '2026-12-17T03:30:00+00:00',
    ends_at: '2026-12-18T06:00:00+00:00',
    is_online: false,
    participants_count: 100,
    settings: {},
  };

  const html = `
    <script id="__NEXT_DATA__" type="application/json">
      ${JSON.stringify({
        props: {
          pageProps: {
            dehydratedState: {
              queries: [{
                queryHash: '["fetchAllHackathonTypes"]',
                state: {
                  data: {
                    open_hackathons: [event],
                    past_hackathons: [],
                    upcoming_hackathons: [],
                    featured_hackathons: [],
                  },
                },
              }],
            },
          },
        },
      })}
    </script>
    <a href="/organize">Organize</a>
    <a href="/hackathons">Browse hackathons</a>
  `;

  const items = parseDevfolioPayload(html);

  assert.equal(items.length, 1);
  assert.equal(items[0]?.title, 'HackNorth: Polar Edition');
  assert.equal(items[0]?.sourceId, 'https://devfolio.co/hackathons/hacknorth');
  assert.equal(items[0]?.sourceUrl, 'https://devfolio.co/hackathons/hacknorth');
  assert.equal(items[0]?.imageUrl, undefined);
  assert.equal(items[0]?.rawData.devfolioUuid, event.uuid);
});

test('extracts the official cover image from event microsite metadata', () => {
  const event = {
    uuid: 'b6c18abf752947ea96e07c766da8b32e',
    name: 'HackNorth: Polar Edition',
    slug: 'hacknorth',
    type: 'HACKATHON',
    tagline: 'A 24-hour hackathon.',
    cover_img: 'https://assets.devfolio.co/hackathons/example/cover/198.png',
    starts_at: '2026-12-17T03:30:00+00:00',
    ends_at: '2026-12-18T06:00:00+00:00',
    is_online: false,
    city: 'Chennai',
    country: 'India',
    settings: {},
  };

  const html = `
    <script id="__NEXT_DATA__" type="application/json">
      ${JSON.stringify({ props: { pageProps: { hackathon: event } } })}
    </script>
  `;

  const items = parseDevfolioPayload(html);

  assert.equal(items.length, 1);
  assert.equal(
    items[0]?.imageUrl,
    'https://assets.devfolio.co/hackathons/example/cover/198.png',
  );
  assert.equal(items[0]?.sourceId, 'https://devfolio.co/hackathons/hacknorth');
  assert.equal(items[0]?.locationText, 'Chennai, India');
  assert.equal(items[0]?.country, 'India');
  assert.equal(items[0]?.rawData.devfolioUuid, event.uuid);
});

test('records a missing microsite cover as null', () => {
  const event = {
    uuid: 'missing-cover-uuid',
    name: 'No Cover Hackathon',
    slug: 'no-cover',
    type: 'HACKATHON',
    tagline: 'An event without a cover.',
    settings: {},
  };

  const html = `
    <script id="__NEXT_DATA__" type="application/json">
      ${JSON.stringify({ props: { pageProps: { hackathon: event } } })}
    </script>
  `;

  const items = parseDevfolioPayload(html);

  assert.equal(items.length, 1);
  assert.equal(items[0]?.imageUrl, null);
});

test('ignores non-hackathon records in structured listing data', () => {
  const html = `
    <script id="__NEXT_DATA__" type="application/json">
      ${JSON.stringify({
        props: {
          pageProps: {
            dehydratedState: {
              queries: [{
                state: {
                  data: {
                    open_hackathons: [{
                      uuid: 'not-an-event',
                      name: 'Navigation',
                      slug: 'navigation',
                      type: 'COMMUNITY',
                    }],
                  },
                },
              }],
            },
          },
        },
      })}
    </script>
  `;

  assert.deepEqual(parseDevfolioPayload(html), []);
});

test('resolves relative official cover URLs against the source page', () => {
  const event = {
    uuid: 'relative-cover-uuid',
    name: 'Relative Cover Hackathon',
    slug: 'relative-cover',
    type: 'HACKATHON',
    cover_img: '../covers/relative-cover.webp',
    settings: {},
  };
  const html = `
    <script id="__NEXT_DATA__" type="application/json">
      ${JSON.stringify({ props: { pageProps: { hackathon: event } } })}
    </script>
  `;

  const items = parseDevfolioPayload(html, 'https://relative-cover.devfolio.co/overview');

  assert.equal(items[0]?.imageUrl, 'https://relative-cover.devfolio.co/covers/relative-cover.webp');
});
