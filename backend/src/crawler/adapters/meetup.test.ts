import assert from 'node:assert/strict';
import { test } from 'node:test';
import { normalize } from '../../pipeline/normalizer';
import { MeetupAdapter } from './meetup';

class TestMeetupAdapter extends MeetupAdapter {
  parseFixture(html: string) {
    return this.createRawHackathons(html);
  }
}

const adapter = new TestMeetupAdapter();

test('Meetup extracts event-specific artwork', () => {
  const html = `<article data-testid="event-card">
    <a href="/jaipur/events/123"><h2>AI Hackathon</h2></a>
    <img class="event-photo" alt="AI Hackathon event photo"
      src="https://secure.meetupstatic.com/photos/event/cover.jpg?width=1200">
  </article>`;

  assert.equal(
    adapter.parseFixture(html)[0]?.imageUrl,
    'https://secure.meetupstatic.com/photos/event/cover.jpg?width=1200',
  );
});

test('Meetup extracts relative lazy-loaded event artwork', () => {
  const html = `<article data-testid="event-card">
    <a href="/jaipur/events/123"><h2>AI Hackathon</h2></a>
    <img data-testid="event-photo" alt="AI Hackathon event photo"
      data-src="/photos/events/cover?width=900">
  </article>`;

  assert.equal(
    adapter.parseFixture(html)[0]?.imageUrl,
    'https://www.meetup.com/photos/events/cover?width=900',
  );
});

test('Meetup extracts event art from a single linked card with Meetup-style markup', () => {
  const html = `<div class="grid">
    <div class="relative flex w-full flex-col overflow-hidden">
      <a class="group inline size-full cursor-pointer" href="/jaipur/events/123">
        <img class="size-full object-cover object-center" alt="AI-DLC in practice"
          src="https://secure.meetupstatic.com/photos/event/cover.jpg">
        <img class="size-full object-cover" alt="Photo of the user"
          src="https://secure.meetupstatic.com/photos/member/avatar.jpg">
        AI-DLC in practiceFri, Dec 18 7:00 PM IST
      </a>
    </div>
  </div>`;

  assert.equal(
    adapter.parseFixture(html)[0]?.imageUrl,
    'https://secure.meetupstatic.com/photos/event/cover.jpg',
  );
});

test('Meetup ignores organizer and member avatars', () => {
  const html = `<article data-testid="event-card">
    <a href="/jaipur/events/123"><h2>AI Hackathon</h2></a>
    <img class="organizer-avatar" alt="Organizer avatar"
      src="https://secure.meetupstatic.com/photos/member/avatar.jpg">
  </article>`;

  assert.equal(adapter.parseFixture(html)[0]?.imageUrl, undefined);
});

test('Meetup leaves missing event photos undefined', () => {
  const html = `<article data-testid="event-card">
    <a href="/jaipur/events/123"><h2>AI Hackathon</h2></a>
  </article>`;

  assert.equal(adapter.parseFixture(html)[0]?.imageUrl, undefined);
});

test('Meetup never assigns an adjacent event card image to another event', () => {
  const html = `
    <div class="grid">
      <div class="relative flex w-full flex-col">
        <a href="/jaipur/events/123">
          <img alt="AI Hackathon" src="https://images.example.test/ai.jpg">
          AI Hackathon
        </a>
      </div>
      <div class="relative flex w-full flex-col">
        <a href="/jaipur/events/456">
          <img alt="Web Development Meetup" src="https://images.example.test/web.jpg">
          Web Development Meetup
        </a>
      </div>
    </div>`;

  const results = adapter.parseFixture(html);

  assert.equal(results.length, 2);
  assert.equal(results[0]?.imageUrl, 'https://images.example.test/ai.jpg');
  assert.equal(results[1]?.imageUrl, 'https://images.example.test/web.jpg');
});

test('Meetup keeps escaped references intact from listing to storage', () => {
  const [item] = adapter.parseFixture(
    '<article><a href="/jaipur/events/123">AI &amp;lt;b&amp;gt;Hackathon&amp;lt;/b&amp;gt; &#8211; 2026</a> Build &amp;#65; tools</article>',
  );
  const result = normalize(item);
  assert.equal(result.title, 'AI &lt;b&gt;Hackathon&lt;/b&gt; \u2013 2026');
  assert.ok(result.description?.includes('Build &#65; tools'));
});
