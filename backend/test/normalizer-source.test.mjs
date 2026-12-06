import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { normalizeSource } from '../dist/pipeline/normalizer.js';

describe('normalizeSource', () => {
  const supportedSources = [
    'devpost',
    'mlh',
    'devfolio',
    'unstop',
    'dorahacks',
    'taikai',
    'hackerearth',
    'hack2skill',
    'reskilll',
    'lablab',
    'ethglobal',
    'angelhack',
    'hackclub',
    'university',
    'eventbrite',
    'luma',
    'meetup',
    'github',
    'reddit',
    'discord',
    'telegram',
    'linkedin',
    'twitter',
    'facebook',
    'google',
    'manual',
  ];

  for (const source of supportedSources) {
    it(`preserves supported source: ${source}`, () => {
      assert.equal(normalizeSource(source), source);
    });
  }

  it('falls back to manual for unsupported sources', () => {
    assert.equal(normalizeSource('unknown-source'), 'manual');
  });

  it('falls back to manual for empty source', () => {
    assert.equal(normalizeSource(''), 'manual');
  });
});
