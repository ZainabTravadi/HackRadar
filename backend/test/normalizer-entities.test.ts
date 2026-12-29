import assert from 'node:assert/strict';

import { decodeHtmlEntities, normalize, stripHtml } from '../src/pipeline/normalizer';

// 1. Named HTML entities
assert.equal(stripHtml('AI &amp; ML &quot;Builders&quot; &apos;26&apos;'), 'AI & ML "Builders" \'26\'');
assert.equal(stripHtml('5 &lt; 10 &gt; 2&nbsp;ok'), '5 < 10 > 2 ok');
assert.equal(decodeHtmlEntities('Wait&hellip;'), 'Wait…');

// 2. Decimal and hexadecimal numeric entities
assert.equal(stripHtml('Builder&#39;s Cup &#x2013; &#x24;500 &amp; &#8364;200'), "Builder's Cup \u2013 $500 & \u20ac200");
assert.equal(decodeHtmlEntities('A&#x26;B &#38; C'), 'A&B & C');
assert.equal(decodeHtmlEntities('&#X2013;'), '–');

// 3. Single-pass decoding (prevents double-unescaping) and safe handling of malformed/unsupported entities
assert.equal(stripHtml('&amp;lt;script&amp;gt; &unknown; &constructor; &#99999999; &#xD800; &#0; &amp'), '&lt;script&gt; &unknown; &constructor; &#99999999; &#xD800; &#0; &amp');

// 4. End-to-end normalization for location, prize, and theme text
const normalized = normalize({
  source: 'devpost',
  sourceId: 'entity-test-1',
  title: 'Entity Test Hackathon',
  description: 'Build cool tools for developers.',
  sourceUrl: 'https://example.com/entity-test',
  locationText: 'San Francisco &amp; Bay Area&#39;s Hub',
  prizeText: '&#36;10,000 &amp; Swag',
  themeText: 'AI &amp; Machine Learning',
  mode: 'hybrid',
  rawData: {},
});

assert.equal(normalized.location, "San Francisco & Bay Area's Hub");
assert.equal(normalized.prizeDescription, '$10,000 & Swag');
assert.equal(normalized.prizePool, 10000);
assert.ok(normalized.themes?.includes('ai'));

// 5. Country survives normalization as an ISO alpha-2 code (#316)
const withCountry = normalize({
  source: 'devfolio',
  sourceId: 'country-test-1',
  title: 'Country Test Hackathon',
  description: 'Build cool tools for developers.',
  sourceUrl: 'https://example.com/country-test',
  locationText: 'Bengaluru, India',
  country: ' India ',
  rawData: {},
});
assert.equal(withCountry.countryCode, 'IN');

const withCountryCode = normalize({
  source: 'devfolio',
  sourceId: 'country-test-2',
  title: 'Country Code Test Hackathon',
  description: 'Build cool tools for developers.',
  sourceUrl: 'https://example.com/country-code-test',
  country: 'IN',
  rawData: {},
});
assert.equal(withCountryCode.countryCode, 'IN');

const withoutCountry = normalize({
  source: 'devpost',
  sourceId: 'country-test-3',
  title: 'Country Test Hackathon',
  description: 'Build cool tools for developers.',
  sourceUrl: 'https://example.com/country-test-3',
  rawData: {},
});
assert.equal(withoutCountry.countryCode, null);

console.log('Normalizer HTML entity decoding tests passed');
