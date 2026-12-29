import test from 'node:test';
import assert from 'node:assert/strict';

import { parseDevpostPayload } from './parser';
import { DevpostAdapter } from './adapter';
import { normalize } from '../../../pipeline/normalizer';

const validHackathon = {
  id: 123,
  title: 'AI Buildathon',
  url: 'https://devpost.com/hackathons/ai-buildathon',
  tagline: 'Build useful AI tools',
  submission_period_dates: '2027-01-01T00:00:00Z - 2027-01-31T00:00:00Z',
  prize_amount: '$5,000',
  registrations_count: '1,200',
  location: 'Online',
  organization_name: 'Example Org',
};

test('Devpost parser skips null and malformed records while preserving valid records', () => {
  const parsed = parseDevpostPayload({
    hackathons: [
      validHackathon,
      null,
      undefined,
      'not a record',
      42,
      [],
      {},
      { ...validHackathon, title: 123 },
      { ...validHackathon, url: null },
      { ...validHackathon, id: {} },
      { ...validHackathon, tagline: 123 },
      { ...validHackathon, prize_amount: {} },
      { ...validHackathon, registrations_count: [] },
      { ...validHackathon, organization_name: false },
    ],
  });

  assert.equal(parsed.length, 1);
  assert.equal(parsed[0]?.title, 'AI Buildathon');
  assert.equal(parsed[0]?.sourceId, '123');
  assert.equal(parsed[0]?.sourceUrl, validHackathon.url);
  assert.equal(parsed[0]?.description, 'Build useful AI tools');
  assert.equal(parsed[0]?.organizerName, 'Example Org');
  assert.equal(parsed[0]?.locationText, 'Online');
  assert.equal(parsed[0]?.prizeText, '$5,000');
  assert.equal(parsed[0]?.startDate?.toISOString(), '2027-01-01T00:00:00.000Z');
  assert.equal(parsed[0]?.submissionDeadline?.toISOString(), '2027-01-31T00:00:00.000Z');
  assert.equal(parsed[0]?.participantCount, 1200);
});

test('Devpost parser skips malformed records without emitting partial records', () => {
  const parsed = parseDevpostPayload({
    hackathons: [
      { id: 1, title: 'Missing URL' },
      { id: 2, url: 'https://devpost.com/hackathons/missing-title' },
      { id: 3, title: 'Invalid optional field', url: 'https://devpost.com/hackathons/invalid', location: 99 },
    ],
  });

  assert.deepEqual(parsed, []);
});

test('Devpost parser returns an empty list for invalid payload shapes', () => {
  for (const payload of [null, undefined, [], 'invalid', 42, {}, { hackathons: null }]) {
    assert.deepEqual(parseDevpostPayload(payload), []);
  }
});

test('Devpost parser skips unusable event URLs and registration counts', () => {
  const parsed = parseDevpostPayload({
    hackathons: [
      validHackathon,
      { ...validHackathon, id: 124, url: 'not a URL' },
      { ...validHackathon, id: 125, url: 'mailto:team@example.com' },
      { ...validHackathon, id: 126, registrations_count: 'Infinity' },
      { ...validHackathon, id: 127, registrations_count: '12,00' },
      { ...validHackathon, id: 128, registrations_count: -10 },
      { ...validHackathon, id: 129, registrations_count: '2,147,483,648' },
      { ...validHackathon, id: 130, registrations_count: '12' },
    ],
  });

  assert.deepEqual(parsed.map(({ sourceId, participantCount }) => [sourceId, participantCount]), [
    ['123', 1200],
    ['130', 12],
  ]);
});

test('Devpost parser keeps listings with blank optional fields', () => {
  const [item] = parseDevpostPayload({
    hackathons: [{ ...validHackathon, tagline: null, prize_amount: ' ', registrations_count: ' ' }],
  });

  assert.equal(item?.sourceId, '123');
  assert.equal(item?.description, validHackathon.title);
  assert.equal(item?.prizeText, '');
  assert.equal(item?.participantCount, undefined);
});

test('Devpost parser keeps valid records surrounding malformed entries', () => {
  const secondHackathon = {
    ...validHackathon,
    id: 'second-event',
    title: 'Second Buildathon',
    url: 'https://second-buildathon.devpost.com/',
  };

  const parsed = parseDevpostPayload({
    hackathons: [validHackathon, null, { title: false }, secondHackathon],
  });

  assert.equal(parsed.length, 2);
  assert.deepEqual(parsed.map((item) => item.sourceId), ['123', 'second-event']);
  assert.equal(parsed[1]?.sourceUrl, secondHackathon.url);
});

test('Devpost parser resolves protocol-relative listing thumbnails to HTTPS', () => {
  const [item] = parseDevpostPayload({
    hackathons: [{
      ...validHackathon,
      thumbnail_url: '//d112y698adiu2z.cloudfront.net/photos/production/challenge_thumbnails/005/321/162/datas/medium_square.png',
    }],
  }, 'https://devpost.com/api/hackathons');

  assert.equal(
    item?.imageUrl,
    'https://d112y698adiu2z.cloudfront.net/photos/production/challenge_thumbnails/005/321/162/datas/medium_square.png',
  );
});

test('Devpost parser preserves valid absolute listing thumbnail URLs', () => {
  const thumbnailUrl = 'https://images.example-cdn.com/events/ai-buildathon.jpg';
  const [item] = parseDevpostPayload({
    hackathons: [{ ...validHackathon, thumbnail_url: thumbnailUrl }],
  }, 'https://devpost.com/api/hackathons');

  assert.equal(item?.imageUrl, thumbnailUrl);
});

test('Devpost parser leaves absent or invalid listing thumbnails unset', () => {
  const parsed = parseDevpostPayload({
    hackathons: [
      validHackathon,
      { ...validHackathon, id: 124, thumbnail_url: null },
      { ...validHackathon, id: 125, thumbnail_url: 'javascript:alert(1)' },
      { ...validHackathon, id: 126, thumbnail_url: 'not a URL' },
      { ...validHackathon, id: 127, thumbnail_url: 42 },
    ],
  }, 'https://devpost.com/api/hackathons');

  assert.equal(parsed.length, 5);
  assert.ok(parsed.every((item) => item.imageUrl === undefined));
});

test('Devpost parser maps declared themes into themeText and normalization classifies them (#319)', () => {
  const [item] = parseDevpostPayload({
    hackathons: [{
      ...validHackathon,
      title: 'Buildathon',
      url: 'https://devpost.com/hackathons/buildathon',
      tagline: 'Build something great',
      themes: [
        { name: 'Blockchain' },
        { name: ' ', title: 'Machine Learning' },
        'Web3',
        { name: 42, slug: 'ai' },
        { name: 42 },
        '  ',
        null,
      ],
    }],
  });

  assert.equal(item?.themeText, 'Blockchain, Machine Learning, Web3, ai');
  assert.ok(item);
  const normalized = normalize(item);
  assert.ok(normalized.themes?.includes('web3'), `expected web3 theme, got ${normalized.themes}`);
  assert.ok(normalized.themes?.includes('ai'));
  assert.ok(!normalized.themes?.includes('open'), `unexpected open fallback, got ${normalized.themes}`);
});

test('Devpost adapter supplies the fetched response URL when parsing listing thumbnails', () => {
  const adapter = new DevpostAdapter();
  const parseResponse = adapter as unknown as {
    parseResponse: (snapshot: {
      url: string;
      rawJson: string;
      rawHtml?: string;
      method: string;
      statusCode: number;
      responseTimeMs: number;
      timestamp: string;
      headers: Record<string, string>;
    }) => Array<{ imageUrl?: string }>;
  };

  const [item] = parseResponse.parseResponse({
    url: 'https://devpost.com/api/hackathons?page=1',
    method: 'GET',
    statusCode: 200,
    responseTimeMs: 1,
    timestamp: new Date().toISOString(),
    headers: {},
    rawJson: JSON.stringify({
      hackathons: [{
        ...validHackathon,
        thumbnail_url: '//cdn.example.com/cosmo-hacks-2026.png',
      }],
    }),
  });

  assert.equal(item?.imageUrl, 'https://cdn.example.com/cosmo-hacks-2026.png');
});
