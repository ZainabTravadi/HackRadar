import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildSafeIcsFilename,
  escapeIcsText,
  foldIcsLine,
  formatIcsParamValue,
  formatIcsUtcTimestamp,
  generateHackathonIcs,
} from '../src/tracker/icsGenerator';

test('escapeIcsText escapes backslash, semicolon, comma, and newlines per RFC 5545', () => {
  assert.equal(
    escapeIcsText('AI, ML; Cloud\\Ops\r\nLine 2\nLine 3'),
    'AI\\, ML\\; Cloud\\\\Ops\\nLine 2\\nLine 3'
  );
});

test('foldIcsLine folds long UTF-8 lines to <= 75 octets without splitting multibyte characters', () => {
  const longLine = `SUMMARY:${'🚀'.repeat(30)} HackRadar Builder Event`;
  const folded = foldIcsLine(longLine);
  const segments = folded.split('\r\n');
  assert.ok(segments.length > 1);

  for (let i = 0; i < segments.length; i++) {
    assert.ok(
      Buffer.byteLength(segments[i], 'utf8') <= 75,
      `Segment ${i} exceeded 75 octets: ${Buffer.byteLength(segments[i], 'utf8')}`
    );
    if (i > 0) {
      assert.ok(segments[i].startsWith(' '), 'Continuation line must start with space');
    }
  }

  // Unfolding restores the exact original string with zero replacement characters.
  const unfolded = segments.map((s, i) => (i === 0 ? s : s.slice(1))).join('');
  assert.equal(unfolded, longLine);
  assert.equal(unfolded.includes('\uFFFD'), false);
});

test('formatIcsUtcTimestamp outputs YYYYMMDDTHHMMSSZ', () => {
  const date = new Date('2026-12-05T07:08:09.123Z');
  assert.equal(formatIcsUtcTimestamp(date), '20261205T070809Z');
});

test('buildSafeIcsFilename prevents header injection, path traversal, and unsafe chars', () => {
  assert.equal(
    buildSafeIcsFilename('../../evil"\r\nX-Injected: true.ics'),
    'evil-x-injected-true-ics-schedule.ics'
  );
  assert.equal(buildSafeIcsFilename('!!!'), 'hackathon-schedule.ics');
  assert.equal(buildSafeIcsFilename('AI Builders Sprint!').endsWith('.ics'), true);
  assert.equal(/[\r\n"\\/]/.test(buildSafeIcsFilename('a\rb\nc"d/e\\f')), false);
});

test('generateHackathonIcs emits RFC 5545 CRLF VCALENDAR with stable UIDs and VALARMs', () => {
  const fixedNow = new Date('2026-12-01T00:00:00Z');
  const ics = generateHackathonIcs(
    {
      id: '11111111-1111-4111-8111-111111111111',
      slug: 'ai-builders-sprint',
      title: 'AI Builders Sprint; Edition #1',
      description: 'Build practical AI agents, tools, and workflows.\nJoin worldwide.',
      sourceUrl: 'https://example.com/ai-builders-sprint',
      organizerName: 'HackRadar Demo',
      location: 'Online',
      mode: 'online',
      registrationDeadline: '2026-12-10T18:00:00Z',
      submissionDeadline: '2026-12-15T18:00:00Z',
      startDate: '2026-12-12T09:00:00Z',
      endDate: '2026-12-15T18:00:00Z',
    },
    { now: fixedNow }
  );

  // Every line break must be CRLF, and file must end with CRLF.
  assert.ok(ics.endsWith('\r\n'));
  const bareLf = ics.replace(/\r\n/g, '');
  assert.equal(bareLf.includes('\n'), false);
  assert.equal(bareLf.includes('\r'), false);

  assert.match(ics, /BEGIN:VCALENDAR\r\n/);
  assert.match(ics, /VERSION:2\.0\r\n/);
  assert.match(ics, /UID:11111111-1111-4111-8111-111111111111-registration@hackradar\r\n/);
  assert.match(ics, /UID:11111111-1111-4111-8111-111111111111-submission@hackradar\r\n/);
  assert.match(ics, /UID:11111111-1111-4111-8111-111111111111-event@hackradar\r\n/);
  assert.match(ics, /DTSTAMP:20261201T000000Z\r\n/);
  assert.match(ics, /BEGIN:VALARM\r\n/);
  assert.match(ics, /TRIGGER:-P1D\r\n/);
  assert.match(ics, /TRIGGER:-PT3H\r\n/);
  assert.match(ics, /AI Builders Sprint\\; Edition #1/);
  assert.match(ics, /END:VCALENDAR\r\n$/);
});

test('formatIcsParamValue quotes CN values with special delimiters and strips quotes/CTLs', () => {
  assert.equal(formatIcsParamValue('Devpost'), 'Devpost');
  assert.equal(formatIcsParamValue('Acme Labs, Inc.'), '"Acme Labs, Inc."');
  assert.equal(formatIcsParamValue('Org; Track: AI'), '"Org; Track: AI"');
  assert.equal(formatIcsParamValue('Evil"\r\nX-Injected: true'), '"Evil X-Injected: true"');
  assert.equal(formatIcsParamValue('"""\r\n\t'), '');
});

test('generateHackathonIcs quotes ORGANIZER CN per RFC 5545 Section 3.2 without backslash escaping', () => {
  const ics = generateHackathonIcs({
    id: '33333333-3333-4333-8333-333333333333',
    slug: 'acme-hack',
    title: 'Acme Hack',
    sourceUrl: 'https://example.com/acme',
    organizerName: 'Acme Labs, Inc.; Dept: AI',
    registrationDeadline: '2026-12-10T18:00:00Z',
  });

  assert.match(ics, /ORGANIZER;CN="Acme Labs, Inc\.; Dept: AI":mailto:noreply@hackradar\.local\r\n/);
  assert.equal(ics.includes('CN=Acme Labs\\,'), false);

  const injected = generateHackathonIcs({
    id: '44444444-4444-4444-8444-444444444444',
    slug: 'evil-hack',
    title: 'Evil Hack',
    sourceUrl: 'https://example.com/evil',
    organizerName: 'Evil"\r\nATTENDEE:mailto:attacker@evil.example',
    registrationDeadline: '2026-12-10T18:00:00Z',
  });

  assert.equal(/\r\nATTENDEE:/.test(injected), false);
  assert.equal(injected.includes('CN="Evil"'), false);

  const quotesOnly = generateHackathonIcs({
    id: '55555555-5555-4555-8555-555555555555',
    slug: 'empty-org',
    title: 'Empty Org',
    sourceUrl: 'https://example.com/empty-org',
    organizerName: '"""\r\n',
    registrationDeadline: '2026-12-10T18:00:00Z',
  });

  assert.match(quotesOnly, /ORGANIZER:mailto:noreply@hackradar\.local\r\n/);
});

test('generateHackathonIcs gracefully emits empty valid VCALENDAR when all dates are missing', () => {
  const ics = generateHackathonIcs({
    id: '22222222-2222-4222-8222-222222222222',
    slug: 'tbd-event',
    title: 'TBD Event',
    sourceUrl: 'https://example.com/tbd',
    registrationDeadline: null,
    submissionDeadline: null,
    startDate: null,
    endDate: null,
  });

  assert.match(ics, /BEGIN:VCALENDAR\r\n/);
  assert.equal(ics.includes('BEGIN:VEVENT'), false);
  assert.match(ics, /END:VCALENDAR\r\n$/);
});
