import assert from 'node:assert/strict';
import { normalize, stripHtml, type RawHackathon } from '../src/pipeline/normalizer';

assert.equal(stripHtml('Tom &amp; Jerry'), 'Tom & Jerry', 'ampersand decodes');
assert.equal(stripHtml('&lt;b&gt; &quot;x&quot; &apos;y&apos;'), '<b> "x" \'y\'', 'named entities decode');
assert.equal(stripHtml('it&#39;s'), "it's", 'decimal numeric entity decodes');
assert.equal(stripHtml('caf&#xE9; &#X41;'), 'café A', 'hexadecimal numeric entities decode');
assert.equal(stripHtml('A&nbsp;B'), 'A B', 'nbsp becomes a space');
assert.equal(stripHtml('&amp;lt;'), '&lt;', 'entities are decoded once, not twice');
assert.equal(stripHtml('<p>R&amp;D</p>'), 'R&D', 'tags are removed before decoding');
assert.equal(stripHtml('&unknown; &#0; &#1114112; &#xD800; &amp'), '&unknown; &#0; &#1114112; &#xD800; &amp', 'malformed or unsupported entities stay as they are');

const raw: RawHackathon = {
  source: 'devpost',
  sourceId: 'entities',
  title: 'Entity test',
  description: 'Entity test',
  sourceUrl: 'https://example.com/entities',
  locationText: 'Berlin &amp; Online',
  prizeText: '$1,000 &amp; swag',
  themeText: 'Health &amp; Wellness',
  rawData: {},
};
const result = normalize(raw);
assert.ok(!JSON.stringify(result).includes('&amp;'), 'normalized listing has no encoded ampersands');
assert.ok(result.prizeDescription?.includes('$1,000 & swag'), 'prize text is decoded');
assert.ok(result.location?.includes('Berlin & Online'), 'location text is decoded');

console.log('HTML entity decoding tests passed.');
