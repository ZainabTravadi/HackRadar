import test from 'node:test';
import assert from 'node:assert/strict';

import { parseDoraHacksPayload } from '../src/crawler/adapters/dorahacks/parser';
import { parseHack2SkillPayload } from '../src/crawler/adapters/hack2skill/parser';
import { parseHackerEarthPayload } from '../src/crawler/adapters/hackerearth/parser';
import { parseMlhPayload } from '../src/crawler/adapters/mlh/parser';

function links(hrefs: string[], title: string): string {
  return hrefs.map((href) => `<a href="${href}">${title}</a>`).join('\n');
}

function sourceUrls(items: Array<{ sourceUrl: string }>): string[] {
  return items.map((item) => item.sourceUrl);
}

test('DoraHacks parser validates event links against the DoraHacks host', () => {
  const items = parseDoraHacksPayload(links([
    'https://dorahacks.io/hackathon/on-host',
    'https://www.dorahacks.io/hackathon/www-host',
    '/hackathon/relative',
    'https://evil.com/dorahacks.io/hackathon/in-path',
    'https://evil.com/hackathon/in-query?ref=dorahacks.io',
    'https://dorahacks.io@evil.com/hackathon/in-username',
    'https://dorahacks.io.evil.com/hackathon/suffix-host',
    'https://user@dorahacks.io/hackathon/with-credentials',
  ], 'Hackathon'));

  assert.deepEqual(sourceUrls(items), [
    'https://dorahacks.io/hackathon/on-host',
    'https://www.dorahacks.io/hackathon/www-host',
    'https://dorahacks.io/hackathon/relative',
  ]);
});

test('Hack2Skill parser validates HTML event links against the Hack2Skill host', () => {
  const items = parseHack2SkillPayload(links([
    'https://hack2skill.com/hackathon/on-host',
    'https://vision.hack2skill.com/hackathon/subdomain',
    '/hackathon/relative',
    'https://evil.com/hack2skill.com/hackathon/in-path',
    'https://evil.com/hackathon/in-query?ref=hack2skill.com',
    'https://hack2skill.com@evil.com/hackathon/in-username',
    'https://hack2skill.com.evil.com/hackathon/suffix-host',
  ], 'Hackathon'));

  assert.deepEqual(sourceUrls(items), [
    'https://hack2skill.com/hackathon/on-host',
    'https://vision.hack2skill.com/hackathon/subdomain',
    'https://hack2skill.com/hackathon/relative',
  ]);
});

test('HackerEarth parser validates event links against the HackerEarth host', () => {
  const items = parseHackerEarthPayload(links([
    'https://www.hackerearth.com/hackathon/www-host',
    'https://hackerearth.com/hackathon/apex-host',
    '/challenge/relative',
    'https://evil.com/hackerearth.com/hackathon/in-path',
    'https://evil.com/x?next=hackerearth.com/hackathon/in-query',
    'https://www.hackerearth.com@evil.com/hackathon/in-username',
    'https://hackerearth.com.evil.com/hackathon/suffix-host',
  ], 'Challenge'));

  assert.deepEqual(sourceUrls(items), [
    'https://www.hackerearth.com/hackathon/www-host',
    'https://hackerearth.com/hackathon/apex-host',
    'https://www.hackerearth.com/challenge/relative',
  ]);
});

test('MLH parser validates event links against the MLH events host', () => {
  const items = parseMlhPayload([
    'https://events.mlh.io/events/on-host',
    'https://www.events.mlh.io/events/www-host',
    'https://evil.com/events.mlh.io/events/in-path',
    'https://evil.com/redirect?next=events.mlh.io/events/in-query',
    'https://events.mlh.io@evil.com/events/in-username',
    'https://events.mlh.io.evil.com/events/suffix-host',
    'https://user@events.mlh.io/events/with-credentials',
  ].join('\n'));

  assert.deepEqual(sourceUrls(items), [
    'https://events.mlh.io/events/on-host',
    'https://events.mlh.io/events/www-host',
  ]);
});
