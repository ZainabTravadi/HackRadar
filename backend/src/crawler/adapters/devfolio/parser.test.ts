import test from 'node:test';
import assert from 'node:assert/strict';

import { normalizeDevfolioEventUrl, parseDevfolioPayload } from './parser';

test('normalizes canonical Devfolio event URLs', () => {
  assert.equal(
    normalizeDevfolioEventUrl('https://devfolio.co/hackathons/ai-buildathon'),
    'https://devfolio.co/hackathons/ai-buildathon',
  );
});

test('removes tracking query parameters without changing event identity', () => {
  assert.equal(
    normalizeDevfolioEventUrl('https://devfolio.co/hackathons/ai-buildathon?utm_source=newsletter&ref=abc'),
    'https://devfolio.co/hackathons/ai-buildathon',
  );
});

test('removes fragments without changing event identity', () => {
  assert.equal(
    normalizeDevfolioEventUrl('https://devfolio.co/hackathons/ai-buildathon#details'),
    'https://devfolio.co/hackathons/ai-buildathon',
  );
});

test('normalizes the www host and trailing slash', () => {
  assert.equal(
    normalizeDevfolioEventUrl('https://www.devfolio.co/hackathons/ai-buildathon/?ref=home'),
    'https://devfolio.co/hackathons/ai-buildathon',
  );
});

test('preserves the stored identity of HTTP events with tracked URLs', () => {
  const sourceUrl = 'http://devfolio.co/hackathons/ai-buildathon';
  const items = parseDevfolioPayload(`
    <a href="${sourceUrl}/?utm_source=one#details">AI Buildathon</a>
    <a href="${sourceUrl}">AI Buildathon duplicate</a>
  `);

  assert.equal(items.length, 1);
  assert.equal(items[0]?.sourceUrl, sourceUrl);
  assert.equal(items[0]?.sourceId, sourceUrl);
});

test('rejects unrelated hosts and invalid Devfolio paths', () => {
  for (const url of [
    'https://example.com/hackathons/ai-buildathon',
    'https://notdevfolio.co/hackathons/ai-buildathon',
    'https://devfolio.co.evil.com/hackathons/ai-buildathon',
    'https://devfolio.co/organize',
    'https://devfolio.co/hackathons',
    'https://devfolio.co/hackathons/',
    'https://devfolio.co/hackathons/ai-buildathon/details',
    'https://devfolio.co/assets/logo.png',
    'javascript:alert(1)',
  ]) {
    assert.equal(normalizeDevfolioEventUrl(url), null, url);
  }
});

test('parser deduplicates event URLs after removing tracking parameters and fragments', () => {
  const html = `
    <a href="https://devfolio.co/hackathons/ai-buildathon?utm_source=one">AI Buildathon</a>
    <a href="https://devfolio.co/hackathons/ai-buildathon#details">AI Buildathon duplicate</a>
  `;

  const items = parseDevfolioPayload(html);

  assert.equal(items.length, 1);
  assert.equal(items[0]?.sourceUrl, 'https://devfolio.co/hackathons/ai-buildathon');
  assert.equal(items[0]?.sourceId, 'https://devfolio.co/hackathons/ai-buildathon');
});
