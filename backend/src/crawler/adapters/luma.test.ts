import assert from 'node:assert/strict';
import { test } from 'node:test';
import { LumaAdapter } from './luma';
import { classifyPage } from '../core/pageClassifier';
import { Parser } from '../core/parser';
import type { RawResponseSnapshot } from '../core/types';
import type { RawHackathon } from '../../pipeline/normalizer';

class TestLumaAdapter extends LumaAdapter {
  parseFixture(html: string) {
    return this.createRawHackathons(html);
  }

  seed(items: RawHackathon[]) {
    this.parsedItems = items;
  }

  parseDetail(snapshot: RawResponseSnapshot) {
    return this.parseResponse(snapshot);
  }

  getItems() {
    return this.parsedItems;
  }

  getDetailUrls() {
    return this.detailUrls();
  }
}

function snapshot(url: string, html: string): RawResponseSnapshot {
  return {
    url,
    method: 'GET',
    statusCode: 200,
    responseTimeMs: 100,
    timestamp: new Date().toISOString(),
    headers: { 'content-type': 'text/html' },
    rawHtml: html,
  };
}

test('Luma event URLs classify separately from discovery pages and lookalike hosts', () => {
  const parser = new Parser();
  const links = parser.parseHtml(`
    <a href="https://lu.ma/legacy-event">Legacy Hackathon</a>
    <a href="https://luma.com/current-event">Current Hackathon</a>
    <a href="https://evil-luma.com/fake-event">Fake Hackathon</a>
  `, 'luma');

  assert.deepEqual(
    links.map((event) => event.sourceUrl),
    ['https://lu.ma/legacy-event', 'https://luma.com/current-event'],
  );
  assert.equal(classifyPage('', 'https://luma.com/current-event').classification, 'EVENT');
  assert.equal(classifyPage('', 'https://lu.ma/legacy-event').classification, 'EVENT');
  assert.equal(classifyPage('', 'https://lu.ma/discover?city=sf').classification, 'CATEGORY');
});

const cardFixture = `
  <article data-testid="event-card">
    <a href="https://luma.com/ai-builders-hackathon">
      <h2>AI Builders Hackathon</h2>
    </a>
    <img
      alt="AI Builders Hackathon event cover"
      src="https://images.example.test/events/ai-builders-cover"
    >
  </article>
`;

test('Luma parses event cards on the current luma.com host', () => {
  const adapter = new TestLumaAdapter();
  const events = adapter.parseFixture(cardFixture);

  assert.equal(events.length, 1);
  assert.match(events[0].sourceUrl, /luma\.com\/ai-builders-hackathon/);
  assert.equal(events[0].sourceId, 'https://lu.ma/ai-builders-hackathon');
  assert.equal(
    events[0].imageUrl,
    'https://images.example.test/events/ai-builders-cover',
  );
});

test('Luma parses legacy lu.ma event links', () => {
  const adapter = new TestLumaAdapter();
  const events = adapter.parseFixture(`
    <article data-testid="event-card">
      <a href="https://lu.ma/legacy-event">
        <h2>Legacy Event</h2>
      </a>
      <img alt="Legacy Event cover"
        src="https://images.example.test/events/legacy">
    </article>
  `);

  assert.equal(events.length, 1);
  assert.match(events[0].sourceUrl, /lu\.ma\/legacy-event/);
  assert.equal(events[0].sourceId, 'https://lu.ma/legacy-event');
});

test('Luma schedules discovered events for detail artwork extraction', () => {
  const adapter = new TestLumaAdapter();
  adapter.seed(adapter.parseFixture(cardFixture));

  assert.deepEqual(adapter.getDetailUrls(), ['https://luma.com/ai-builders-hackathon']);
});

test('Luma keeps event ownership when a legacy event detail redirects to luma.com', () => {
  const adapter = new TestLumaAdapter();
  const events = adapter.parseFixture(`
    <article data-testid="event-card">
      <a href="https://lu.ma/legacy-event">
        <h2>Legacy Event</h2>
      </a>
    </article>
  `);
  adapter.seed(events);
  const original = adapter.getItems()[0];

  const result = adapter.parseDetail(snapshot(
    'https://luma.com/legacy-event',
    `
      <html>
        <head>
          <link rel="canonical" href="https://luma.com/legacy-event">
          <meta property="og:url" content="https://luma.com/legacy-event">
          <meta property="og:image"
            content="https://cdn.example.test/transformed/legacy-art?format=webp">
        </head>
      </html>
    `,
  ));

  assert.equal(result.length, 0);
  assert.equal(adapter.getItems().length, 1);
  assert.equal(adapter.getItems()[0].source, 'luma');
  assert.equal(adapter.getItems()[0].sourceUrl, original.sourceUrl);
  assert.equal(adapter.getItems()[0].sourceId, original.sourceId);
  assert.equal(
    adapter.getItems()[0].imageUrl,
    'https://cdn.example.test/transformed/legacy-art?format=webp',
  );
});

test('Luma detail metadata enriches only the matching event artwork', () => {
  const adapter = new TestLumaAdapter();
  const events = adapter.parseFixture(cardFixture);
  adapter.seed(events);

  const result = adapter.parseDetail(snapshot(
    'https://luma.com/ai-builders-hackathon',
    `
      <html>
        <head>
          <meta property="og:url"
            content="https://luma.com/ai-builders-hackathon">
          <meta property="og:image"
            content="https://cdn.example.test/transformed/event-art?width=1200">
        </head>
        <body><h1>AI Builders Hackathon</h1></body>
      </html>
    `,
  ));

  assert.equal(result.length, 0, 'detail pages must not create duplicate events');
  assert.equal(adapter.getItems().length, 1);
  assert.equal(
    adapter.getItems()[0].imageUrl,
    'https://cdn.example.test/transformed/event-art?width=1200',
  );
});

test('Luma rejects artwork whose canonical identity belongs to another event', () => {
  const adapter = new TestLumaAdapter();
  const events = adapter.parseFixture(cardFixture);
  adapter.seed(events);

  adapter.parseDetail(snapshot(
    'https://luma.com/ai-builders-hackathon',
    `
      <html>
        <head>
          <meta property="og:url"
            content="https://luma.com/different-event">
          <meta property="og:image"
            content="https://cdn.example.test/events/wrong-event">
        </head>
      </html>
    `,
  ));

  assert.equal(
    adapter.getItems()[0].imageUrl,
    'https://images.example.test/events/ai-builders-cover',
  );
});

test('Luma ignores category pages when extracting detail artwork', () => {
  const adapter = new TestLumaAdapter();
  const events = adapter.parseFixture(cardFixture);
  adapter.seed(events);

  const result = adapter.parseDetail(snapshot(
    'https://luma.com/discover',
    `
      <html>
        <head>
          <meta property="og:image"
            content="https://cdn.example.test/category-art">
        </head>
      </html>
    `,
  ));

  assert.equal(result.length, 0);
  assert.equal(
    adapter.getItems()[0].imageUrl,
    'https://images.example.test/events/ai-builders-cover',
  );
});
