import test from 'node:test';
import assert from 'node:assert/strict';

import { normalize } from './normalizer';
import { cleanHackathonDescription, cleanHackathonTitle, inferHackathonOrganizer } from './qualityCleanup';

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

test('removes entity-encoded HTML markup', () => {
  assert.equal(infer('&lt;b&gt;Google&lt;/b&gt;'), 'Google');
  assert.equal(
    infer('&lt;script&gt;alert(&quot;xss&quot;)&lt;/script&gt;Microsoft'),
    'Microsoft',
  );
  assert.equal(
    infer('&amp;lt;style&amp;gt;body { color: red }&amp;lt;/style&amp;gt;ACM'),
    'ACM',
  );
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
  const result = infer('😀'.repeat(150));

  assert.equal(Array.from(result ?? '').length, 120);
  assert.equal(result?.includes('\uFFFD'), false);
});

test('preserves legitimate organizer names', () => {
  assert.equal(infer('Google'), 'Google');
  assert.equal(infer('ACM Student Chapter'), 'ACM Student Chapter');
  assert.equal(infer('Open AI Community'), 'Open AI Community');
});

test('normalization sanitizes only the organizer field', () => {
  const normalized = normalize({
    title: 'AI Factory 2026',
    description: 'Build practical AI products with a global community.',
    sourceUrl: 'https://lablab.ai/event/ai-factory-2026',
    sourceId: 'ai-factory-2026',
    source: 'lablab',
    organizerName: '<script>alert("xss")</script>AI Factory',
    locationText: 'Online',
    imageUrl: 'https://example.com/ai-factory.png',
    rawData: {},
  });

  assert.equal(normalized.organizerName, 'AI Factory');
  assert.equal(normalized.title, 'AI Factory 2026');
  assert.equal(
    normalized.description?.startsWith('Build practical AI products with a global community.'),
    true,
  );
  assert.equal(normalized.description?.includes('script'), false);
  assert.equal(normalized.location, 'Online');
  assert.equal(normalized.imageUrl, 'https://example.com/ai-factory.png');
});

test('normalization preserves an omitted image URL', () => {
  const normalized = normalize({
    title: 'Image Test 2026',
    description: 'A test event description.',
    sourceUrl: 'https://example.com/event',
    sourceId: 'image-test-2026',
    source: 'lablab',
    rawData: {},
  });

  assert.equal(normalized.imageUrl, undefined);
});

test('normalization preserves an explicit image clear', () => {
  const normalized = normalize({
    title: 'Image Test 2026',
    description: 'A test event description.',
    sourceUrl: 'https://example.com/event',
    sourceId: 'image-test-2026',
    source: 'lablab',
    imageUrl: null,
    rawData: {},
  });

  assert.equal(normalized.imageUrl, null);
});

test('title cleanup does not double-decode escaped entities', () => {
  // &amp;lt; is escaped text for the literal characters &lt; — decoding it
  // twice would resurrect a real <b> tag in the stored title.
  assert.equal(
    cleanHackathonTitle('&amp;lt;b&amp;gt;AI Hack&amp;lt;/b&amp;gt; 2026'),
    '&lt;b&gt;AI Hack&lt;/b&gt; 2026',
  );
  assert.equal(cleanHackathonTitle('Fish &amp; Chips'), 'Fish & Chips');
});

test('title cleanup decodes numeric and hex entities', () => {
  assert.equal(
    cleanHackathonTitle('Builder&#x2019;s Cup &#8211; AI &amp; ML'),
    'Builder’s Cup – AI & ML',
  );
  assert.equal(cleanHackathonTitle('Builder&#39;s Cup'), "Builder's Cup");
});

test('title cleanup leaves unknown and unsafe entities untouched', () => {
  assert.equal(
    cleanHackathonTitle('AI &unknown; Hack &#xD800; &#0;'),
    'AI &unknown; Hack &#xD800; &#0;',
  );
});

test('description cleanup decodes entities in a single pass', () => {
  assert.equal(
    cleanHackathonDescription('Build &amp;lt;cool&amp;gt; things &#x2014; together', 'AI Hack 2026'),
    'Build &lt;cool&gt; things — together',
  );
});

test('normalization preserves one layer of escaping in stored descriptions and fallback titles', () => {
  const raw = {
    source: 'devpost' as const,
    sourceUrl: 'https://example.com/entity-test',
    sourceId: 'entity-test',
    title: '&amp;lt;b&amp;gt;AI Hack&amp;lt;/b&amp;gt; 2026',
    description: 'Build &amp;lt;cool&amp;gt; things &#x2014; &amp;#65; &amp;amp; more',
    rawData: {},
  };
  const result = normalize(raw);
  assert.equal(result.title, '&lt;b&gt;AI Hack&lt;/b&gt; 2026');
  assert.equal(result.description, 'Build &lt;cool&gt; things \u2014 &#65; &amp; more');
  assert.equal(normalize({ ...raw, description: '' }).description, result.title);
  assert.equal(cleanHackathonDescription(raw.title, result.title), '');
});

test('cleanup preserves unsupported and unsafe references while folding whitespace', () => {
  const unsafe = '&constructor; &unknown; &#31; &#127; &#x85; &#159; &#xDFFF; &#1114112;';
  assert.equal(cleanHackathonTitle(unsafe), unsafe);
  assert.equal(cleanHackathonDescription(unsafe, 'Test'), unsafe);
  assert.equal(cleanHackathonTitle('Build&#9;with&#10;AI&#13;&#160;&#X1F680;'), 'Build with AI \u{1F680}');
});
