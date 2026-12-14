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

test('AngelHack preserves a valid direct SVG image source', () => {
  const direct = 'https://images.example.test/event-art.svg';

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

test('AngelHack selects the JPEG for the Databricks Building Intelligent Apps fixture', () => {
  const image = 'https://angelhack.com/wp-content/uploads/image1-7-1024x538.jpg';
  const html = `<a href="https://angelhack.com/event/databricks-building-intelligent-apps-hackathon/">
    <h2>Databricks Building Intelligent Apps Hackathon</h2>
    <p>Hackathon event 15 Dec 2026</p>
    <img src="data:image/svg+xml,%3Csvg%20xmlns='http://www.w3.org/2000/svg'%20viewBox='0%200%20800%20420'%3E%3C/svg%3E"
      data-lazy-src="${image}"
      data-lazy-srcset="${image} 1024w, https://angelhack.com/wp-content/uploads/image1-7.jpg 1800w">
  </a>`;

  const result = adapter.parseFixture(html);

  assert.equal(result[0]?.title, 'Databricks Building Intelligent Apps Hackathon');
  assert.equal(result[0]?.imageUrl, image);
});

test('AngelHack returns null for placeholder-only images', () => {
  const result = adapter.parseFixture(
    eventCard('<img src="https://angelhack.com/assets/placeholder.svg">'),
  );

  assert.equal(result[0]?.imageUrl, null);
});

test('AngelHack omits imageUrl when a card has no image source', () => {
  const result = adapter.parseFixture(eventCard(''));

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

  assert.equal(result[0]?.imageUrl, null);
});
