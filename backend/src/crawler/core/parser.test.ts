import test from 'node:test';
import assert from 'node:assert/strict';

import { Parser } from './parser';
import { Validator } from './validator';
import { normalize, parsePrize } from '../../pipeline/normalizer';
import { cleanHackathonTitle } from '../../pipeline/qualityCleanup';

test('parser filters login, pricing, docs, blog and footer links from listing pages', () => {
  const parser = new Parser();
  const html = `
    <html>
      <body>
        <nav>
          <a href="/pricing">Pricing</a>
          <a href="/docs/getting-started">Docs</a>
        </nav>
        <main>
          <a href="https://example.com/hackathons/ai-accelerator" title="AI Accelerator Hackathon">AI Accelerator Hackathon</a>
          <a href="https://example.com/login">Login</a>
          <a href="https://example.com/blog/announcing-hackathon">Blog post</a>
        </main>
        <footer>
          <a href="https://example.com/contact">Contact</a>
        </footer>
      </body>
    </html>
  `;

  const items = parser.parseHtml(html, 'devpost');

  assert.equal(items.length, 1);
  assert.equal(items[0]?.title, 'AI Accelerator Hackathon');
  assert.equal(items[0]?.sourceUrl, 'https://example.com/hackathons/ai-accelerator');
});

test('parser rejects dashboard, profile, blog, guide, organizer and host landing pages', () => {
  const parser = new Parser();
  const html = `
    <html>
      <body>
        <main>
          <a href="https://example.com/dashboard">Your hackathons</a>
          <a href="https://example.com/profile/alice">Alice's profile</a>
          <a href="https://example.com/guides/how-to-start">How to start</a>
          <a href="https://example.com/organizers">Organizers</a>
          <a href="https://example.com/host-a-hackathon">Host a Hackathon</a>
          <a href="https://example.com/hackathons/ai-accelerator" title="AI Accelerator Hackathon">AI Accelerator Hackathon</a>
        </main>
      </body>
    </html>
  `;

  const items = parser.parseHtml(html, 'devpost');

  assert.equal(items.length, 1);
  assert.equal(items[0]?.title, 'AI Accelerator Hackathon');
});

test('parsePrize extracts complete dollar amounts without truncating larger values', () => {
  assert.deepEqual(parsePrize('$100'), { prizePool: 100, prizeType: 'cash' });
  assert.deepEqual(parsePrize('$1000'), { prizePool: 1000, prizeType: 'cash' });
  assert.deepEqual(parsePrize('$1,000'), { prizePool: 1000, prizeType: 'cash' });
  assert.deepEqual(parsePrize('$2.5k'), { prizePool: 2500, prizeType: 'cash' });
  assert.deepEqual(parsePrize('Prize pool: $100 and $1,000'), { prizePool: 1100, prizeType: 'cash' });
  assert.deepEqual(parsePrize('1000 participants'), { prizePool: null, prizeType: 'unknown' });
});

test('parsePrize accepts punctuation after complete dollar amounts', () => {
  assert.deepEqual(parsePrize('$100, $1,000, and $2.5 K.'), { prizePool: 3600, prizeType: 'cash' });
  assert.deepEqual(parsePrize('Prizes include $1,000.50.'), { prizePool: 1000.5, prizeType: 'cash' });
});

test('parsePrize rejects incomplete amounts and requires a standalone k suffix', () => {
  assert.deepEqual(parsePrize('$1,23'), { prizePool: null, prizeType: 'unknown' });
  assert.deepEqual(parsePrize('$1000.50.25'), { prizePool: null, prizeType: 'unknown' });
  assert.deepEqual(parsePrize('$100 keyboard'), { prizePool: 100, prizeType: 'cash' });
});

test('parsePrize scales million and billion prize pools', () => {
  assert.deepEqual(parsePrize('$1.5 million in prizes'), { prizePool: 1_500_000, prizeType: 'cash' });
  assert.deepEqual(parsePrize('$2M prize pool'), { prizePool: 2_000_000, prizeType: 'cash' });
  assert.deepEqual(parsePrize('$500K in prizes'), { prizePool: 500_000, prizeType: 'cash' });
  assert.deepEqual(parsePrize('$1.2 billion'), { prizePool: 1_200_000_000, prizeType: 'cash' });
  assert.deepEqual(parsePrize('$3B in prizes and swag'), { prizePool: 3_000_000_000, prizeType: 'mixed' });
  assert.deepEqual(parsePrize('Prize pool: $1 million and $250k'), { prizePool: 1_250_000, prizeType: 'cash' });
  assert.deepEqual(parsePrize('$750 thousand in prizes'), { prizePool: 750_000, prizeType: 'cash' });
});

test('parsePrize does not scale amounts followed by ordinary words', () => {
  assert.deepEqual(parsePrize('$100 marketing budget'), { prizePool: 100, prizeType: 'cash' });
  assert.deepEqual(parsePrize('$100 monthly stipend'), { prizePool: 100, prizeType: 'cash' });
  assert.deepEqual(parsePrize('$100 bonus'), { prizePool: 100, prizeType: 'cash' });
});

test('normalizer cleans noisy titles and formats participant counts into descriptions', () => {
  const normalized = normalize({
    title: 'View Save this event Tomorrow at 6:00 PM • AI Buildathon',
    description: 'Join the buildathon for builders in New York. Online and in person.',
    sourceUrl: 'https://example.com/hackathons/ai-buildathon',
    sourceId: 'ai-buildathon',
    source: 'devpost',
    locationText: 'New York, USA',
    participantCount: 496,
    rawData: {},
  });

  assert.equal(normalized.title, 'AI Buildathon');
  assert.match(normalized.description ?? '', /496 participants/i);
  assert.match(normalized.description ?? '', /Online|Hybrid|In-person/i);
  assert.equal(normalized.prizeDescription, null);
  assert.equal(normalized.rawData, null);
});

test('title cleanup removes repeated, case-insensitive listing prefixes', () => {
  for (const prefix of [
    'view', 'save this event', 'share this event', 'sales end soon', 'just added',
    'tomorrow at', 'today at', 'this weekend', 'this week', 'next week',
    'next weekend', 'starting soon',
  ]) {
    assert.equal(cleanHackathonTitle(`${prefix.toUpperCase()}: AI Buildathon`), 'AI Buildathon');
  }
  assert.equal(cleanHackathonTitle(' View - Save this event | Tomorrow at 6:00 PM • AI Buildathon '), 'AI Buildathon');
});

test('title cleanup preserves complete titles and words that resemble prefixes', () => {
  assert.equal(cleanHackathonTitle('View-point Hackathon'), 'View-point Hackathon');
  assert.equal(cleanHackathonTitle('Viewers Buildathon'), 'Viewers Buildathon');
  assert.equal(cleanHackathonTitle('6 PM Buildathon'), '6 PM Buildathon');
  assert.equal(cleanHackathonTitle('View'), 'View');
  assert.equal(cleanHackathonTitle('  AI &amp; Builders  '), 'AI & Builders');
  assert.equal(cleanHackathonTitle(''), '');
  assert.equal(cleanHackathonTitle('  '), '');
  assert.equal(cleanHackathonTitle('View:', { title: 'AI Buildathon' }), 'View:');
});

test('validator rejects placeholder titles and incomplete records', () => {
  const validator = new Validator();
  const raw = {
    title: 'Hackathon',
    description: '',
    sourceUrl: 'https://example.com/event',
    sourceId: 'event-1',
    source: 'devpost' as const,
    rawData: {},
  };

  const issues = validator.validate(raw);
  assert.ok(issues.some((issue) => issue.reason.includes('placeholder') || issue.reason.includes('insufficient')));
});
