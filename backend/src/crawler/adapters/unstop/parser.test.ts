import test from 'node:test';
import assert from 'node:assert/strict';

import { parseUnstopPayload } from './parser';

const aarambhLogoCandidate = 'https://cdn.example.test/uploads/opportunity/aarambh-hr-hackathon.png';

test('Unstop parser maps an explicit registration deadline', () => {
  const deadline = '2027-01-31T23:59:00.000Z';

  const parsed = parseUnstopPayload({
    data: [
      {
        id: 101,
        title: 'Unstop Hackathon',
        registration_deadline: deadline,
        updated_at: '2027-02-05T10:00:00.000Z',
      },
    ],
  });

  assert.equal(parsed.length, 1);
  assert.equal(
    parsed[0]?.registrationDeadline?.toISOString(),
    new Date(deadline).toISOString(),
  );
});

test('Unstop parser does not infer a registration deadline from updated_at', () => {
  const updatedAt = '2027-02-05T10:00:00.000Z';

  const parsed = parseUnstopPayload({
    data: [
      {
        id: 102,
        title: 'Unstop Hackathon Without Deadline',
        updated_at: updatedAt,
      },
    ],
  });

  assert.equal(parsed.length, 1);
  assert.equal(parsed[0]?.registrationDeadline, undefined);
  assert.equal(
    (parsed[0]?.rawData as { entry?: { updated_at?: string } } | undefined)
      ?.entry?.updated_at,
    updatedAt,
  );
});

test('Unstop event cover takes precedence over the organisation-logo fallback', () => {
  const eventCover = 'https://cdn.example.test/events/aarambh-cover.webp';
  const parsed = parseUnstopPayload({
    data: {
      data: [{
        id: 1853268,
        title: 'AARAMBH - The HR Hackathon',
        bannerImageUrl: eventCover,
        logoUrl2: aarambhLogoCandidate,
      }],
    },
  });

  assert.equal(parsed.length, 1);
  assert.equal(parsed[0]?.imageUrl, eventCover);
});

test('AARAMBH uses logoUrl2 only when no supported event cover is present', () => {
  const parsed = parseUnstopPayload({
    data: {
      data: [{
        id: 1853268,
        title: 'AARAMBH - The HR Hackathon',
        public_url: 'hackathons/aarambh-the-hr-hackathon-mishuk-labs-1853268',
        logoUrl2: aarambhLogoCandidate,
      }],
    },
  });

  assert.equal(parsed.length, 1);
  assert.equal(parsed[0]?.source, 'unstop');
  assert.equal(parsed[0]?.sourceId, '1853268');
  assert.equal(parsed[0]?.sourceUrl, 'https://unstop.com/hackathons/aarambh-the-hr-hackathon-mishuk-labs-1853268');
  assert.equal(parsed[0]?.imageUrl, aarambhLogoCandidate);
});

test('Unstop parser prefers bannerImageUrl over logoUrl2', () => {
  const parsed = parseUnstopPayload({
    data: [{
      id: 103,
      title: 'Cover precedence',
      bannerImageUrl: 'https://cdn.example.test/banner.png',
      logoUrl2: aarambhLogoCandidate,
    }],
  });

  assert.equal(parsed[0]?.imageUrl, 'https://cdn.example.test/banner.png');
});

test('invalid event cover falls back to a valid logoUrl2 candidate', () => {
  const parsed = parseUnstopPayload({
    data: [{
      id: 104,
      title: 'Invalid cover',
      bannerImageUrl: 'javascript:alert(1)',
      logoUrl2: aarambhLogoCandidate,
    }],
  });

  assert.equal(parsed[0]?.imageUrl, aarambhLogoCandidate);
});

test('Unstop artwork URLs are normalized and non-HTTP candidates are rejected', () => {
  const parsed = parseUnstopPayload({
    data: [
      { id: 105, title: 'Protocol relative', bannerImageUrl: '//cdn.example.test/event.png' },
      { id: 106, title: 'Relative', bannerImageUrl: '/uploads/event.png' },
      { id: 107, title: 'Invalid scheme', logoUrl2: 'data:image/png;base64,AAAA' },
      { id: 108, title: 'Missing artwork' },
      { id: 109, title: 'Malformed text', bannerImageUrl: 'not a URL' },
    ],
  });

  assert.deepEqual(parsed.map((item) => item.imageUrl), [
    'https://cdn.example.test/event.png',
    'https://unstop.com/uploads/event.png',
    undefined,
    undefined,
    undefined,
  ]);
});
