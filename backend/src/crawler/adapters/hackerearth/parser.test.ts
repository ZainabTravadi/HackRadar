import test from 'node:test';
import assert from 'node:assert/strict';

import { parseHackerEarthPayload } from './parser';

const LISTING_FIXTURE = `
  <header>
    <a href="/login">Log in</a>
    <a href="https://www.hackerearth.com/signup">Sign up</a>
    <a href="/challenges/">Challenges</a>
    <a href="/hackathons/">Hackathons</a>
    <a href="/competitions">Competitions</a>
    <a href="/practice/">Practice</a>
    <a href="/blog/hackathon-tips">Blog</a>
    <a href="javascript:void(0)">Menu</a>
    <a href="mailto:support@hackerearth.com">Support</a>
  </header>
  <section>
    <a href="https://www.hackerearth.com/hackathon/climate-code">Climate Code Hackathon</a>
    <a href="/challenge/data-sprint">Data Sprint</a>
    <a href="/competitions/ml-cup" aria-label="ML Cup"></a>
    <a href="/hackathon/climate-code">Climate Code Hackathon duplicate</a>
    <a href="/hackathon/banner.png">Banner</a>
    <a href="https://example.com/hackathon/elsewhere">Elsewhere</a>
  </section>
`;

test('HackerEarth parser extracts hackathon, challenge and competition links', () => {
  const items = parseHackerEarthPayload(LISTING_FIXTURE);

  assert.deepEqual(
    items.map((item) => [item.title, item.sourceUrl]),
    [
      ['Climate Code Hackathon', 'https://www.hackerearth.com/hackathon/climate-code'],
      ['Data Sprint', 'https://www.hackerearth.com/challenge/data-sprint'],
      ['ML Cup', 'https://www.hackerearth.com/competitions/ml-cup'],
    ],
  );

  for (const item of items) {
    assert.equal(item.source, 'hackerearth');
    assert.equal(item.sourceId, item.sourceUrl);
    assert.equal(item.description, `HackerEarth challenge from ${item.sourceUrl}`);
    assert.equal((item.rawData as { href?: string }).href, item.sourceUrl);
  }
});

test('HackerEarth parser rejects navigation, auth, listing, asset and off-site links', () => {
  const urls = parseHackerEarthPayload(LISTING_FIXTURE).map((item) => item.sourceUrl);

  for (const rejected of [
    'https://www.hackerearth.com/login',
    'https://www.hackerearth.com/signup',
    'https://www.hackerearth.com/challenges/',
    'https://www.hackerearth.com/hackathons/',
    'https://www.hackerearth.com/competitions',
    'https://www.hackerearth.com/practice/',
    'https://www.hackerearth.com/blog/hackathon-tips',
    'https://www.hackerearth.com/hackathon/banner.png',
    'https://example.com/hackathon/elsewhere',
  ]) {
    assert.equal(urls.includes(rejected), false, `${rejected} should be rejected`);
  }
});

test('HackerEarth parser deduplicates relative and absolute forms of the same link', () => {
  const items = parseHackerEarthPayload(`
    <a href="/hackathon/open-source-week">Open Source Week</a>
    <a href="https://www.hackerearth.com/hackathon/open-source-week">Open Source Week again</a>
  `);

  assert.equal(items.length, 1);
  assert.equal(items[0]?.title, 'Open Source Week');
});

test('HackerEarth parser uses a fallback title and truncates long titles', () => {
  const [untitled, long] = parseHackerEarthPayload(`
    <a href="/challenge/untitled"></a>
    <a href="/challenge/long">${'Long challenge name '.repeat(10)}</a>
  `);

  assert.equal(untitled?.title, 'HackerEarth challenge');
  assert.equal(long?.title.length, 80);
  assert.ok(long?.title.endsWith('...'));
});

test('HackerEarth parser returns no events for empty or link-free input', () => {
  assert.deepEqual(parseHackerEarthPayload(''), []);
  assert.deepEqual(parseHackerEarthPayload('<p>Nothing scheduled</p>'), []);
});

test('HackerEarth parser caps results at 25 events', () => {
  const html = Array.from({ length: 30 }, (_, index) => `<a href="/hackathon/event-${index}">Event ${index}</a>`).join('');

  assert.equal(parseHackerEarthPayload(html).length, 25);
});
