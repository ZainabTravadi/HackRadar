import test from 'node:test';
import assert from 'node:assert/strict';

import { parseDevpostPayload } from './parser';

const validHackathon = {
  id: 123,
  title: 'AI Buildathon',
  url: 'https://devpost.com/hackathons/ai-buildathon',
  tagline: 'Build useful AI tools',
  submission_period_dates: 'Jan 1, 2027 - Jan 31, 2027',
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

test('Devpost parser keeps valid records surrounding malformed entries', () => {
  const secondHackathon = {
    ...validHackathon,
    id: 'second-event',
    title: 'Second Buildathon',
    url: 'https://devpost.com/hackathons/second-buildathon',
  };

  const parsed = parseDevpostPayload({
    hackathons: [validHackathon, null, { title: false }, secondHackathon],
  });

  assert.equal(parsed.length, 2);
  assert.deepEqual(parsed.map((item) => item.sourceId), ['123', 'second-event']);
});
