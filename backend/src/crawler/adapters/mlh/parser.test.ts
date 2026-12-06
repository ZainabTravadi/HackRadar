import test from 'node:test';
import assert from 'node:assert/strict';

import { parseMlhPayload } from './parser';

const SEASON_FIXTURE = `
  <html>
    <head>
      <link rel="stylesheet" href="https://mlh.io/assets/application.css">
      <script src="https://mlh.io/js/app.js"></script>
    </head>
    <body>
      <a href="https://mlh.io/seasons/2027/events">2027 Season</a>
      <a href="https://mlh.io/about">About</a>
      <a href="https://mlh.io/fellowship">Fellowship</a>
      <img src="https://events.mlh.io/events/logo.png">
      <a href="https://events.mlh.io/events/">All events</a>
      <div class="event">
        <a href="https://events.mlh.io/events/hack-the-north?utm_source=mlh#apply">Hack the North</a>
      </div>
      <div class="event">
        <a href="https://www.events.mlh.io/events/hack-the-north/">Hack the North again</a>
      </div>
      <p>Register at https://events.mlh.io/events/global-hack-week.</p>
      <footer>Major League Hacking</footer>
    </body>
  </html>
`;

test('MLH parser extracts event URLs from links and plain text', () => {
  const items = parseMlhPayload(SEASON_FIXTURE);

  assert.deepEqual(
    items.map((item) => item.sourceUrl),
    [
      'https://events.mlh.io/events/hack-the-north',
      'https://events.mlh.io/events/global-hack-week',
    ],
  );

  for (const item of items) {
    assert.equal(item.source, 'mlh');
    assert.equal(item.sourceId, item.sourceUrl);
    assert.equal((item.rawData as { url?: string }).url, item.sourceUrl);
  }
});

test('MLH parser canonicalizes query, fragment, www and trailing slash variants', () => {
  const items = parseMlhPayload(`
    https://events.mlh.io/events/hackmit?ref=home
    https://www.events.mlh.io/events/hackmit/
    https://events.mlh.io/events/hackmit#faq
  `);

  assert.equal(items.length, 1);
  assert.equal(items[0]?.sourceUrl, 'https://events.mlh.io/events/hackmit');
});

test('MLH parser rejects assets, season pages, site pages and slug-less event links', () => {
  const urls = parseMlhPayload(SEASON_FIXTURE).map((item) => item.sourceUrl);

  for (const rejected of [
    'https://mlh.io/assets/application.css',
    'https://mlh.io/js/app.js',
    'https://mlh.io/seasons/2027/events',
    'https://mlh.io/about',
    'https://mlh.io/fellowship',
    'https://events.mlh.io/events/logo.png',
    'https://events.mlh.io/events',
  ]) {
    assert.equal(urls.includes(rejected), false, `${rejected} should be rejected`);
  }
});

test('MLH parser derives titles and descriptions from the event slug', () => {
  const [item] = parseMlhPayload(SEASON_FIXTURE);

  assert.equal(item?.title, 'Hack The North');
  assert.equal(item?.description, 'MLH event: Hack The North');
});

test('MLH parser reads the organizer from the page', () => {
  const [mlh] = parseMlhPayload(SEASON_FIXTURE);
  const [hosted] = parseMlhPayload('<p>Hosted by Campus Coders</p> https://events.mlh.io/events/campus-hack');
  const [unknown] = parseMlhPayload('https://events.mlh.io/events/no-organizer');

  assert.equal(mlh?.organizerName, 'Major League Hacking');
  assert.equal(hosted?.organizerName, 'Campus Coders');
  assert.equal(unknown?.organizerName, undefined);
});

test('MLH parser returns no events for empty or event-free input', () => {
  assert.deepEqual(parseMlhPayload(''), []);
  assert.deepEqual(parseMlhPayload('<a href="https://mlh.io/about">About</a>'), []);
});

test('MLH parser caps results at 25 events', () => {
  const html = Array.from({ length: 30 }, (_, index) => `https://events.mlh.io/events/event-${index}`).join(' ');

  assert.equal(parseMlhPayload(html).length, 25);
});
