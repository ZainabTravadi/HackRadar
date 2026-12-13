import assert from 'node:assert/strict';
import { test } from 'node:test';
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
    <article data-testid="event-card">
      <a href="/jaipur/events/123"><h2>AI Hackathon</h2></a>
      <img class="event-photo" alt="AI Hackathon event photo"
        src="https://images.example.test/ai.jpg">
    </article>
    <article data-testid="event-card">
      <a href="/jaipur/events/456"><h2>Web Development Meetup</h2></a>
      <img class="event-photo" alt="Web Development Meetup event photo"
        src="https://images.example.test/web.jpg">
    </article>`;

  const results = adapter.parseFixture(html);

  assert.equal(results.length, 2);
  assert.equal(results[0]?.imageUrl, 'https://images.example.test/ai.jpg');
  assert.equal(results[1]?.imageUrl, 'https://images.example.test/web.jpg');
});
