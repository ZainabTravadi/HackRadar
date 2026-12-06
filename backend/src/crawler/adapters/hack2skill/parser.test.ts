import test from 'node:test';
import assert from 'node:assert/strict';

import { parseHack2SkillPayload } from './parser';

const API_FIXTURE = {
  data: [
    {
      _id: 'evt-001',
      eventUrl: 'genai-buildathon-2027',
      title: '  GenAI Buildathon 2027  ',
      mode: 'Online',
      participation: 'Team',
      registrationStart: '2027-01-05T00:00:00.000Z',
      registrationEnd: '2027-01-20T18:30:00.000Z',
      submissionStart: '2027-01-21T00:00:00.000Z',
      submissionEnd: '2027-02-01T18:30:00.000Z',
      thumbnail: ' https://cdn.hack2skill.com/genai.png ',
      organisation: { name: 'Hack2skill Labs' },
    },
    {
      _id: 'evt-002',
      eventUrl: 'campus-hack',
      title: 'Campus Hack',
      submissionStart: '2027-03-01T00:00:00.000Z',
      registrationEnd: '2027-02-25T00:00:00.000Z',
      organizer: 'Campus Club',
    },
    { _id: '', eventUrl: 'missing-id', title: 'Missing ID' },
    { _id: 'evt-003', eventUrl: '', title: 'Missing URL' },
    { _id: 'evt-004', eventUrl: 'missing-title', title: '   ' },
    null,
    'not-an-event',
    ['nested', 'array'],
  ],
};

test('Hack2Skill parser maps API events to raw hackathons', () => {
  const [event] = parseHack2SkillPayload(API_FIXTURE);

  assert.equal(event?.title, 'GenAI Buildathon 2027');
  assert.equal(event?.description, 'GenAI Buildathon 2027 Online Team');
  assert.equal(event?.sourceUrl, 'https://hack2skill.com/event/genai-buildathon-2027');
  assert.equal(event?.sourceId, 'evt-001');
  assert.equal(event?.source, 'hack2skill');
  assert.equal(event?.imageUrl, 'https://cdn.hack2skill.com/genai.png');
  assert.equal(event?.organizerName, 'Hack2skill Labs');
  assert.equal(event?.locationText, 'Online Team');
});

test('Hack2Skill parser maps registration and submission dates', () => {
  const [event] = parseHack2SkillPayload(API_FIXTURE);

  assert.equal(event?.startDate?.toISOString(), '2027-01-05T00:00:00.000Z');
  assert.equal(event?.registrationDeadline?.toISOString(), '2027-01-20T18:30:00.000Z');
  assert.equal(event?.submissionDeadline?.toISOString(), '2027-02-01T18:30:00.000Z');
  assert.equal(event?.endDate?.toISOString(), '2027-02-01T18:30:00.000Z');
});

test('Hack2Skill parser falls back to submission start and registration end for missing dates', () => {
  const [, event] = parseHack2SkillPayload(API_FIXTURE);

  assert.equal(event?.startDate?.toISOString(), '2027-03-01T00:00:00.000Z');
  assert.equal(event?.endDate?.toISOString(), '2027-02-25T00:00:00.000Z');
  assert.equal(event?.submissionDeadline, undefined);
  assert.equal(event?.organizerName, 'Campus Club');
  assert.equal(event?.imageUrl, undefined);
  assert.equal(event?.locationText, undefined);
});

test('Hack2Skill parser skips entries without an id, event URL or title and non-object entries', () => {
  const events = parseHack2SkillPayload(API_FIXTURE);

  assert.deepEqual(events.map((event) => event.sourceId), ['evt-001', 'evt-002']);
});

test('Hack2Skill parser ignores invalid and non-string dates', () => {
  const [event] = parseHack2SkillPayload({
    data: [{
      _id: 'evt-005',
      eventUrl: 'bad-dates',
      title: 'Bad Dates Hack',
      registrationStart: 'not a date',
      registrationEnd: 1767225600000,
      submissionEnd: '',
    }],
  });

  assert.equal(event?.startDate, undefined);
  assert.equal(event?.endDate, undefined);
  assert.equal(event?.registrationDeadline, undefined);
  assert.equal(event?.submissionDeadline, undefined);
});

test('Hack2Skill parser returns no events for payloads without a data array', () => {
  assert.deepEqual(parseHack2SkillPayload({}), []);
  assert.deepEqual(parseHack2SkillPayload({ data: 'unexpected' }), []);
  assert.deepEqual(parseHack2SkillPayload({ data: [] }), []);
  assert.deepEqual(parseHack2SkillPayload(''), []);
});

const HTML_FIXTURE = `
  <a href="/hackathon/smart-india">Smart India Hackathon</a>
  <a href="https://hack2skill.com/hackathon/smart-india">Smart India Hackathon duplicate</a>
  <a href="https://hack2skill.com/event/hack-the-cloud">Hack the Cloud</a>
  <a href="/event/design-sprint" aria-label="Design sprint"></a>
  <a href="https://hack2skill.com/about">About us</a>
  <a href="https://example.com/hackathon/other">Other Hackathon</a>
  <a href="mailto:hello@hack2skill.com">Hack support</a>
  <a href="javascript:void(0)">Hack menu</a>
`;

test('Hack2Skill parser falls back to hackathon links in HTML payloads', () => {
  const items = parseHack2SkillPayload(HTML_FIXTURE);

  assert.deepEqual(
    items.map((item) => [item.title, item.sourceUrl]),
    [
      ['Smart India Hackathon', 'https://hack2skill.com/hackathon/smart-india'],
      ['Hack the Cloud', 'https://hack2skill.com/event/hack-the-cloud'],
    ],
  );

  for (const item of items) {
    assert.equal(item.source, 'hack2skill');
    assert.equal(item.sourceId, item.sourceUrl);
    assert.equal(item.description, `Hack2skill event from ${item.sourceUrl}`);
  }
});

test('Hack2Skill HTML parsing caps results at 25 events', () => {
  const html = Array.from({ length: 30 }, (_, index) => `<a href="/hackathon/event-${index}">Event ${index}</a>`).join('');

  assert.equal(parseHack2SkillPayload(html).length, 25);
});
