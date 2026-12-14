import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ReskilllAdapter } from './reskilll';

class TestReskilllAdapter extends ReskilllAdapter {
  parseFixture(html: string) {
    return this.createRawHackathons(html);
  }
}

const adapter = new TestReskilllAdapter();

function fixture(imageSrc: string): string {
  return `<div class="hackathonCard">
    <a class="eventName" href="/event/test">Test Hackathon</a>
    <img src="${imageSrc.replace(/&/g, '&amp;').replace(/"/g, '&quot;')}">
    <div class="eventDescription">Test description</div>
  </div>`;
}

test('Reskilll rejects HTML documents used as image sources', () => {
  const htmlDocument = '<!DOCTYPE html><html><head><title>Maintenance</title></head><body>Maintenance</body></html>';
  assert.equal(adapter.parseFixture(fixture(htmlDocument))[0]?.imageUrl, null);
});

test('Reskilll rejects HTML snippets used as image sources', () => {
  assert.equal(adapter.parseFixture(fixture('<html><body>Maintenance</body></html>'))[0]?.imageUrl, null);
});

test('Reskilll rejects non-HTTP image sources', () => {
  assert.equal(adapter.parseFixture(fixture('javascript:alert(1)'))[0]?.imageUrl, null);
  assert.equal(adapter.parseFixture(fixture('data:text/html,<html>bad</html>'))[0]?.imageUrl, null);
});

test('Reskilll preserves legitimate image URLs containing spaces', () => {
  const url = 'https://cdn.example.test/event images/spark dtu banner';
  assert.equal(adapter.parseFixture(fixture(url))[0]?.imageUrl, url);
});

test('Reskilll accepts valid image URLs without conventional extensions', () => {
  const url = 'https://cdn.example.test/image?id=123&format=webp';
  assert.equal(adapter.parseFixture(fixture(url))[0]?.imageUrl, url);
});

test('Reskilll rejects plain malformed image source text', () => {
  assert.equal(adapter.parseFixture(fixture('not a URL'))[0]?.imageUrl, null);
});

test('Reskilll leaves imageUrl omitted when a card has no image source', () => {
  const html = `<div class="hackathonCard">
    <a class="eventName" href="/event/test">Test Hackathon</a>
    <div class="eventDescription">Test description</div>
  </div>`;

  assert.equal(adapter.parseFixture(html)[0]?.imageUrl, undefined);
});

test('Reskilll preserves the official Spark DTU artwork URL', () => {
  const url = 'https://content.reskilll.com/WhatsApp Image 2021-11-07 at 13jXm90m8.30';
  const html = `<div class="hackathonCard">
    <a class="eventName" href="/hack/dtuhack">Spark DTU</a>
    <img src="${url}">
    <div class="eventDescription">Spark DTU workshop</div>
  </div>`;

  const result = adapter.parseFixture(html);
  assert.equal(result[0]?.title, 'Spark DTU');
  assert.equal(result[0]?.imageUrl, url);
});

test('Reskilll preserves the official AR MOTORSPORTS artwork URL', () => {
  const url = 'https://content.reskilll.com/WhatsApp Image 2021-11-07 at 13Yzsrkrx.30';
  const html = `<div class="hackathonCard">
    <a class="eventName" href="/hack/prudent">AR MOTORSPORTS - Inter College Hackathon</a>
    <img src="${url}">
    <div class="eventDescription">AR Motorsports hackathon</div>
  </div>`;

  const result = adapter.parseFixture(html);
  assert.equal(result[0]?.title, 'AR MOTORSPORTS - Inter College Hackathon');
  assert.equal(result[0]?.imageUrl, url);
});
test('Reskilll rejects the encoded maintenance page used by India Tour of Open Source ~ Spark AR', () => {
  const html = `<div class="hackathonCard">
    <a class="eventName" href="https://reskilll.com/hack/indiatouroftech">India Tour of Open Source ~ Spark AR</a>
    <img src="&lt;!DOCTYPE html&gt;&lt;html lang=&#34;en&#34;&gt;&lt;head&gt;&lt;title&gt;Reskilll | Hack Code Connect&lt;/title&gt;&lt;/head&gt;&lt;body&gt;&lt;h1&gt;Uh, oh!!&lt;/h1&gt;&lt;h1&gt;It's not you! its us, we will get back online soon.&lt;/h1&gt;&lt;/body&gt;&lt;/html&gt;">
    <div class="eventDescription">leARn Hackathon in collaboration with Spark AR</div>
  </div>`;

  const result = adapter.parseFixture(html);

  assert.equal(result[0]?.title, 'India Tour of Open Source ~ Spark AR');
  assert.equal(result[0]?.imageUrl, null);
});
