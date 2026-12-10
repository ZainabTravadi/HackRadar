import test from 'node:test';
import assert from 'node:assert/strict';

import { inferHackathonOrganizer } from './qualityCleanup';

function infer(organizerName: string): string | null {
  return inferHackathonOrganizer(
    {
      organizerName,
      rawData: {},
    } as Parameters<typeof inferHackathonOrganizer>[0],
    '',
    '',
  );
}

test('sanitizes HTML markup from organizer names', () => {
  assert.equal(infer('<b>Google</b>'), 'Google');
  assert.equal(infer('<div>ACM Student Chapter</div>'), 'ACM Student Chapter');
});

test('decodes HTML entities in organizer names', () => {
  assert.equal(infer('Microsoft &amp; GitHub'), 'Microsoft & GitHub');
});

test('removes dangerous HTML elements and their contents', () => {
  assert.equal(
    infer('<script>alert("xss")</script>Google'),
    'Google',
  );

  assert.equal(
    infer('<style>body { display: none }</style>Microsoft'),
    'Microsoft',
  );

  assert.equal(
    infer('<iframe src="javascript:alert(1)">malicious</iframe>ACM'),
    'ACM',
  );
});

test('handles malformed organizer HTML', () => {
  assert.equal(infer('<b>Google'), 'Google');
  assert.equal(infer('<div><strong>Microsoft</div>'), 'Microsoft');
});

test('returns null for empty or dangerous-only organizer values', () => {
  assert.equal(infer(''), null);
  assert.equal(infer('<script>alert("xss")</script>'), null);
  assert.equal(infer('<style>body { color: red }</style>'), null);
});

test('limits sanitized organizer names to 120 characters', () => {
  assert.equal(infer('A'.repeat(150))?.length, 120);
});

test('preserves legitimate organizer names', () => {
  assert.equal(infer('Google'), 'Google');
  assert.equal(infer('ACM Student Chapter'), 'ACM Student Chapter');
  assert.equal(infer('Open AI Community'), 'Open AI Community');
});
