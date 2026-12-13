import test from 'node:test';
import assert from 'node:assert/strict';

import { parseDoraHacksPayload } from './parser';

const LISTING_FIXTURE = `
  <nav>
    <a href="https://dorahacks.io/blog/weekly-update">Hackathon recap blog</a>
    <a href="/guides/how-to-hack">Hacker guide</a>
    <a href="https://dorahacks.io/news/launch">Hack news</a>
    <a href="javascript:void(0)">Hack the planet</a>
    <a href="mailto:team@dorahacks.io">Email the hackathon team</a>
    <a href="">Empty hack link</a>
    <a href="/buidl/12345">Explore projects</a>
    <a href="https://example.com/hackathon/not-dorahacks">Hackathon elsewhere</a>
  </nav>
  <ul>
    <li>
      <a href="https://dorahacks.io/hackathon/web3-summer">Web3 Summer Hackathon</a>
      <span>Build   on-chain apps
        with a  $50k prize pool</span>
    </li>
    <li><a href="/hackathon/ai-agents-sprint" aria-label="AI Agents Sprint"></a></li>
    <li><a href="https://dorahacks.io/hackathon/web3-summer">Web3 Summer Hackathon (again)</a></li>
  </ul>
`;

test('DoraHacks parser extracts absolute and relative hackathon links from a listing', () => {
  const items = parseDoraHacksPayload(LISTING_FIXTURE);

  assert.deepEqual(
    items.map((item) => item.sourceUrl),
    [
      'https://dorahacks.io/hackathon/web3-summer',
      'https://dorahacks.io/hackathon/ai-agents-sprint',
    ],
  );

  for (const item of items) {
    assert.equal(item.source, 'dorahacks');
    assert.equal(item.sourceId, item.sourceUrl);
    assert.equal((item.rawData as { href?: string }).href, item.sourceUrl);
  }
});

test('DoraHacks parser uses link text, then aria-label, for titles', () => {
  const [first, second] = parseDoraHacksPayload(LISTING_FIXTURE);

  assert.equal(first?.title, 'Web3 Summer Hackathon');
  assert.equal(second?.title, 'AI Agents Sprint');
});

test('DoraHacks parser keeps the first occurrence of a duplicated link', () => {
  const items = parseDoraHacksPayload(`
    <a href="/hackathon/defi-week">DeFi Week Hackathon</a>
    <a href="https://dorahacks.io/hackathon/defi-week">DeFi Week Hackathon duplicate</a>
  `);

  assert.equal(items.length, 1);
  assert.equal(items[0]?.title, 'DeFi Week Hackathon');
});

test('DoraHacks parser rejects blog, guide, news, script, mail and non-event links', () => {
  const urls = parseDoraHacksPayload(LISTING_FIXTURE).map((item) => item.sourceUrl);

  for (const rejected of [
    'https://dorahacks.io/blog/weekly-update',
    'https://dorahacks.io/guides/how-to-hack',
    'https://dorahacks.io/news/launch',
    'https://dorahacks.io/buidl/12345',
    'https://example.com/hackathon/not-dorahacks',
  ]) {
    assert.equal(urls.includes(rejected), false, `${rejected} should be rejected`);
  }
  assert.equal(urls.some((url) => url.startsWith('javascript:') || url.startsWith('mailto:')), false);
});

test('DoraHacks parser builds descriptions from collapsed surrounding text', () => {
  const [item] = parseDoraHacksPayload(LISTING_FIXTURE);

  assert.equal(
    item?.description,
    'Web3 Summer Hackathon Build on-chain apps with a $50k prize pool',
  );
});

test('DoraHacks parser falls back to a generic description when there is no context', () => {
  const [item] = parseDoraHacksPayload('<a href="/hackathon/x1">Hack</a>');

  assert.equal(item?.description, 'DoraHacks event from https://dorahacks.io/hackathon/x1');
});

test('DoraHacks parser truncates long titles and descriptions', () => {
  const longTitle = `Hackathon ${'a'.repeat(100)}`;
  const longContext = 'context '.repeat(60);
  const [item] = parseDoraHacksPayload(`<div><a href="/hackathon/long">${longTitle}</a> ${longContext}</div>`);

  assert.equal(item?.title.length, 80);
  assert.ok(item?.title.endsWith('...'));
  assert.equal(item?.description.length, 220);
});

test('DoraHacks parser returns no events for empty or link-free input', () => {
  assert.deepEqual(parseDoraHacksPayload(''), []);
  assert.deepEqual(parseDoraHacksPayload('<p>No events right now</p>'), []);
  assert.deepEqual(parseDoraHacksPayload('<a>Hackathon without href</a>'), []);
});

test('DoraHacks parser caps results at 25 events', () => {
  const html = Array.from({ length: 30 }, (_, index) => `<a href="/hackathon/event-${index}">Hackathon ${index}</a>`).join('');
  const items = parseDoraHacksPayload(html);

  assert.equal(items.length, 25);
  assert.equal(items[24]?.sourceUrl, 'https://dorahacks.io/hackathon/event-24');
});
