import test from 'node:test';
import assert from 'node:assert/strict';

import { resolveSourceLink } from './sourceLink';

const DORAHACKS = { baseUrl: 'https://dorahacks.io', domain: 'dorahacks.io' };

test('resolveSourceLink accepts links on the source domain and its subdomains', () => {
  assert.equal(resolveSourceLink('https://dorahacks.io/hackathon/a', DORAHACKS), 'https://dorahacks.io/hackathon/a');
  assert.equal(resolveSourceLink('https://www.dorahacks.io/hackathon/a', DORAHACKS), 'https://www.dorahacks.io/hackathon/a');
  assert.equal(resolveSourceLink('https://events.dorahacks.io/hackathon/a', DORAHACKS), 'https://events.dorahacks.io/hackathon/a');
  assert.equal(resolveSourceLink('HTTP://DoraHacks.IO/hackathon/a', DORAHACKS), 'http://dorahacks.io/hackathon/a');
});

test('resolveSourceLink resolves relative and protocol-relative links against the source', () => {
  assert.equal(resolveSourceLink('/hackathon/a', DORAHACKS), 'https://dorahacks.io/hackathon/a');
  assert.equal(resolveSourceLink('  hackathon/a  ', DORAHACKS), 'https://dorahacks.io/hackathon/a');
  assert.equal(resolveSourceLink('//dorahacks.io/hackathon/a', DORAHACKS), 'https://dorahacks.io/hackathon/a');
});

test('resolveSourceLink rejects unrelated hosts that mention the source domain', () => {
  for (const href of [
    'https://example.com/hackathon/a',
    'https://evil.com/dorahacks.io/hackathon/a',
    'https://evil.com/hackathon/a?next=dorahacks.io',
    'https://evil.com/hackathon/a#dorahacks.io',
    'https://dorahacks.io@evil.com/hackathon/a',
    'https://dorahacks.io.evil.com/hackathon/a',
    'https://notdorahacks.io/hackathon/a',
    '//evil.com/dorahacks.io/hackathon/a',
  ]) {
    assert.equal(resolveSourceLink(href, DORAHACKS), null, `${href} should be rejected`);
  }
});

test('resolveSourceLink rejects credentials, non-web protocols and unusable hrefs', () => {
  for (const href of [
    'https://user:pass@dorahacks.io/hackathon/a',
    'https://user@dorahacks.io/hackathon/a',
    'javascript:alert(1)',
    'mailto:team@dorahacks.io',
    'data:text/html,dorahacks.io',
    'ftp://dorahacks.io/hackathon/a',
    'http://[invalid',
    '',
    '   ',
    undefined,
  ]) {
    assert.equal(resolveSourceLink(href, DORAHACKS), null, `${String(href)} should be rejected`);
  }
});

test('resolveSourceLink treats a trailing-dot host as the same domain', () => {
  assert.equal(
    resolveSourceLink('https://dorahacks.io./hackathon/a', DORAHACKS),
    'https://dorahacks.io./hackathon/a',
  );
  assert.equal(
    resolveSourceLink('https://www.dorahacks.io./hackathon/a', DORAHACKS),
    'https://www.dorahacks.io./hackathon/a',
  );
  assert.equal(
    resolveSourceLink('https://dorahacks.io/hackathon/a', { ...DORAHACKS, domain: 'DoraHacks.io.' }),
    'https://dorahacks.io/hackathon/a',
  );
  // Normalizing the dot must not widen the match to lookalike hosts.
  assert.equal(resolveSourceLink('https://dorahacks.io.evil.com./hackathon/a', DORAHACKS), null);
  assert.equal(resolveSourceLink('https://notdorahacks.io./hackathon/a', DORAHACKS), null);
  for (const domain of ['.', ' . ', '..', '...']) {
    assert.equal(
      resolveSourceLink('https://dorahacks.io/hackathon/a', { ...DORAHACKS, domain }),
      null,
      `${domain} should be rejected as a configured domain`,
    );
  }
});
