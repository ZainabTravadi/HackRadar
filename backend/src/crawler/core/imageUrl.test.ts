import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveImageUrl } from './imageUrl';

const base = 'https://example.com/events/list';

test('resolves absolute image URLs without losing query parameters', () => {
  assert.equal(
    resolveImageUrl('https://cdn.example.com/image?id=42&size=large', base),
    'https://cdn.example.com/image?id=42&size=large',
  );
});

test('resolves relative image URLs', () => {
  assert.equal(
    resolveImageUrl('../images/event.png', base),
    'https://example.com/images/event.png',
  );
});

test('resolves protocol-relative image URLs', () => {
  assert.equal(
    resolveImageUrl('//cdn.example.com/event.webp', base),
    'https://cdn.example.com/event.webp',
  );
});

test('rejects HTML and malformed candidates', () => {
  assert.equal(resolveImageUrl('<html><body>Not an image</body></html>', base), undefined);
  assert.equal(resolveImageUrl('http://[invalid', base), undefined);
  assert.equal(resolveImageUrl('javascript:alert(1)', base), undefined);
});

test('rejects placeholder images', () => {
  assert.equal(resolveImageUrl('/assets/placeholder.png', base), undefined);
  assert.equal(resolveImageUrl('/images/transparent.gif', base), undefined);
});

test('preserves omitted and explicit null image values', () => {
  assert.equal(resolveImageUrl(undefined, base), undefined);
  assert.equal(resolveImageUrl(null, base), null);
});

test('rejects credential-bearing image URLs', () => {
  assert.equal(resolveImageUrl('https://user:pass@cdn.example.com/event.png', base), undefined);
  assert.equal(resolveImageUrl('https://user@cdn.example.com/event.png', base), undefined);
  assert.equal(resolveImageUrl('//user:pass@cdn.example.com/event.png', base), undefined);
});
