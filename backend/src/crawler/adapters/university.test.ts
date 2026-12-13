import assert from 'node:assert/strict';
import { test } from 'node:test';
import { UniversityAdapter } from './university';

class TestUniversityAdapter extends UniversityAdapter {
  parseFixture(html: string) {
    return this.createRawHackathons(html);
  }
}

const adapter = new TestUniversityAdapter();
const wix = (path: string) => `https://static.wixstatic.com/media/${path}`;

test('University listing selects full-size artwork over the 64x40 Wix LQIP', () => {
  const full = wix('abc/v1/fill/w_1200,h_800,al_c,q_90/cover.jpg');
  const html = `<div class="wixui-repeater__item"><img alt="Qatar '27" src="${wix('abc/v1/fill/w_64,h_40,blur_2,q_10/placeholder.jpg')}" data-src="${full}"><p>Qatar event</p></div>`;
  assert.equal(adapter.parseFixture(html)[0]?.imageUrl, full);
});

test('University listing selects the full-size candidate from Wix srcset', () => {
  const full = wix('xyz/v1/fill/w_1600,h_900,q_90/cover.jpg');
  const low = wix('xyz/v1/fill/w_64,h_40,blur_2,q_10/placeholder.jpg');
  const html = `<div class="wixui-repeater__item"><img alt="Qatar '27" src="${low}" srcset="${low} 64w, ${full} 1600w"><p>Qatar event</p></div>`;
  assert.equal(adapter.parseFixture(html)[0]?.imageUrl, full);
});

test('University listing returns no artwork when only a Wix LQIP exists', () => {
  const low = wix('low/v1/fill/w_64,h_40,blur_2,q_10/placeholder.jpg');
  const html = `<div class="wixui-repeater__item"><img alt="Qatar '27" src="${low}"><p>Qatar event</p></div>`;
  assert.equal(adapter.parseFixture(html)[0]?.imageUrl, undefined);
});

test('University listing rejects malformed and non-HTTP artwork candidates', () => {
  const html = `<div class="wixui-repeater__item"><img alt="Qatar '27" src="not a URL" data-src="javascript:alert(1)"><p>Qatar event</p></div>`;
  assert.equal(adapter.parseFixture(html)[0]?.imageUrl, undefined);
});

test('University detail metadata is associated only with the exact configured event', () => {
  const matching = adapter.parseFixture(`<link rel="canonical" href="https://hackathon.cornell.edu/qatar"><meta property="og:title" content="Precision Health AI Hackathon - Qatar"><meta property="og:image" content="https://images.example.test/qatar.jpg">`);
  assert.equal(matching[0]?.sourceId, 'https://hackathon.cornell.edu/qatar');
  assert.equal(matching[0]?.imageUrl, 'https://images.example.test/qatar.jpg');
  const unrelated = adapter.parseFixture(`<link rel="canonical" href="https://hackathon.cornell.edu/other"><meta property="og:title" content="Cornell University unrelated page"><meta property="og:image" content="https://images.example.test/wrong.jpg">`);
  assert.equal(unrelated.length, 0);
});
