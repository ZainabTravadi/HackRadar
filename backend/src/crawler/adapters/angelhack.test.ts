import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AngelHackAdapter } from './angelhack';

class TestAngelHackAdapter extends AngelHackAdapter {
  parseFixture(html: string) {
    return this.createRawHackathons(html);
  }
}

const adapter = new TestAngelHackAdapter();

function eventCard(image: string): string {
  return `<a href="/event/test-hackathon">
    <h2>Test Hackathon</h2>
    <p>Hackathon event 15 Dec 2026</p>
    ${image}
  </a>`;
}

test('AngelHack preserves a valid direct image source', () => {
  const direct = 'https://images.example.test/event.jpg';

  const result = adapter.parseFixture(
    eventCard(`<img src="${direct}">`),
  );

  assert.equal(result[0]?.imageUrl, direct);
});

test('AngelHack prefers lazy JPEG over placeholder SVG', () => {
  const lazy = 'https://images.example.test/databricks.jpg';

  const result = adapter.parseFixture(
    eventCard(`<img src="https://angelhack.com/assets/empty.svg" data-lazy-src="${lazy}">`),
  );

  assert.equal(result[0]?.imageUrl, lazy);
});

test('AngelHack returns undefined for placeholder-only images', () => {
  const result = adapter.parseFixture(
    eventCard('<img src="https://angelhack.com/assets/placeholder.svg">'),
  );

  assert.equal(result[0]?.imageUrl, undefined);
});

test('AngelHack selects lazy srcset candidate when lazy src is absent', () => {
  const image = 'https://images.example.test/event-large.jpg';

  const result = adapter.parseFixture(
    eventCard(`<img src="https://angelhack.com/assets/empty.svg" data-lazy-srcset="https://images.example.test/event-small.jpg 400w, ${image} 1200w">`),
  );

  assert.equal(result[0]?.imageUrl, image);
});

test('AngelHack rejects invalid and non-HTTP lazy image URLs', () => {
  const result = adapter.parseFixture(
    eventCard('<img src="data:image/svg+xml,%3Csvg%3E" data-lazy-src="javascript:alert(1)">'),
  );

  assert.equal(result[0]?.imageUrl, undefined);
});
