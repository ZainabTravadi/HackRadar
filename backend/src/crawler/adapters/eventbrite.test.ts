import assert from 'node:assert/strict';
import { test } from 'node:test';
import { normalize } from '../../pipeline/normalizer';
import { EventbriteAdapter } from './eventbrite';

class TestAdapter extends EventbriteAdapter {
  parseFixture(html: string) {
    return this.createRawHackathons(html);
  }
}

const adapter = new TestAdapter();

test('extracts Eventbrite event artwork and preserves CDN query parameters', () => {
  const image = 'https://img.evbuc.com/example.jpg?auto=format%2Ccompress&q=85';
  const html = `<article><a href="https://www.eventbrite.com/e/example-123"><h2>Example Hackathon</h2><img src="${image}"></a></article>`;

  assert.equal(adapter.parseFixture(html)[0]?.imageUrl, image);
});

test('ignores generic Eventbrite branding', () => {
  const html = `<article><a href="https://www.eventbrite.com/e/example-123"><h2>Example Hackathon</h2><img src="https://cdn.evbstatic.com/eventbrite-logo.png"></a></article>`;

  assert.equal(adapter.parseFixture(html)[0]?.imageUrl, undefined);
});

test('does not use branding-only page metadata as event artwork', () => {
  const html = `
    <head><meta property="og:image" content="https://cdn.evbstatic.com/eventbrite-logo.png"></head>
    <article><a href="https://www.eventbrite.com/e/example-123"><h2>Example Hackathon</h2></a></article>`;

  assert.equal(adapter.parseFixture(html)[0]?.imageUrl, undefined);
});

test('selects the largest srcset candidate', () => {
  const small = 'https://img.evbuc.com/small.jpg?w=320';
  const large = 'https://img.evbuc.com/large.jpg?w=1200';
  const html = `<article><a href="https://www.eventbrite.com/e/example-123"><h2>Example Hackathon</h2><img srcset="${small} 320w, ${large} 1200w"></a></article>`;

  assert.equal(adapter.parseFixture(html)[0]?.imageUrl, large);
});

test('prefers the highest-resolution srcset over a lower-resolution lazy URL', () => {
  const small = 'https://img.evbuc.com/small.jpg?w=320';
  const large = 'https://img.evbuc.com/large.jpg?w=1200';
  const html = `<article><a href="https://www.eventbrite.com/e/example-123"><h2>Example Hackathon</h2><img data-src="${small}" srcset="${small} 320w, ${large} 1200w"></a></article>`;

  assert.equal(adapter.parseFixture(html)[0]?.imageUrl, large);
});

test('does not use a neighboring event card image', () => {
  const html = `
    <div>
      <article><a href="https://www.eventbrite.com/e/first-123"><h2>First Hackathon</h2></a></article>
      <article><a href="https://www.eventbrite.com/e/second-456"><h2>Second Hackathon</h2><img src="https://img.evbuc.com/second.jpg"></a></article>
    </div>`;

  const results = adapter.parseFixture(html);

  assert.equal(results.length, 2);
  assert.equal(results[0]?.imageUrl, undefined);
  assert.equal(results[1]?.imageUrl, 'https://img.evbuc.com/second.jpg');
});

test('prefers lazy-loaded artwork over a placeholder', () => {
  const actual = 'https://img.evbuc.com/actual.jpg?width=1200';
  const html = `<article><a href="https://www.eventbrite.com/e/example-123"><h2>Example Hackathon</h2><img src="https://cdn.evbstatic.com/placeholder.png" data-src="${actual}"></a></article>`;

  assert.equal(adapter.parseFixture(html)[0]?.imageUrl, actual);
});

test('returns no image when the event card has no artwork', () => {
  const html = `<article><a href="https://www.eventbrite.com/e/example-123"><h2>Example Hackathon</h2></a></article>`;

  assert.equal(adapter.parseFixture(html)[0]?.imageUrl, undefined);
});


test('Eventbrite keeps escaped references intact from listing to storage', () => {
  const [item] = adapter.parseFixture(
    '<article><a href="https://www.eventbrite.com/e/example-123">AI &amp;lt;b&amp;gt;Hackathon&amp;lt;/b&amp;gt; &#8211; 2026</a> Build &amp;#65; tools</article>',
  );
  const result = normalize(item);
  assert.equal(result.title, 'AI &lt;b&gt;Hackathon&lt;/b&gt; \u2013 2026');
  assert.ok(result.description?.includes('Build &#65; tools'));
});
