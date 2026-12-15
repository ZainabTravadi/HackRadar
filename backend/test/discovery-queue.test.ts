import assert from 'node:assert/strict';
import { extractDiscoveryCandidates } from '../src/crawler/core/discoveryQueue';

const candidates = extractDiscoveryCandidates(`
  <a href="https://www.devpost.com/hackathons/one">valid subdomain</a>
  <a href="https://devpost.com/hackathons/two">valid root</a>
  <a href="https://evildevpost.com/hackathons/three">lookalike hostname</a>
  <a href="https://devpost.com.attacker.example/hackathons/four">suffix hostname</a>
  <a href="https://attacker.example/hackathon/five">untrusted generic path</a>
  <a href="https://lu.ma/eventslug">legacy Luma event</a>
  <a href="https://luma.com/eventslug">current Luma event</a>
  <a href="https://www.luma.com/another-event">Luma www event</a>
  <a href="https://evil-luma.com/fake">lookalike Luma hostname</a>
  <a href="https://luma.com.attacker.example/fake">suffix hostname</a>
  <a href="https://luma.com/discover">discovery page</a>
`, 'https://devpost.com/');

assert.deepEqual(
  candidates.map(({ ownerAdapter }) => ownerAdapter),
  ['devpost', 'devpost', 'luma', 'luma', 'luma'],
  'accept trusted event URLs and reject invalid or discovery URLs',
);

assert.deepEqual(
  candidates
    .filter(({ ownerAdapter }) => ownerAdapter === 'luma')
    .map(({ sourceUrl }) => new URL(sourceUrl).hostname),
  ['lu.ma', 'luma.com', 'www.luma.com'],
  'preserve the original Luma host identity',
);

const redirectedLumaCandidates = extractDiscoveryCandidates(`
  <a href="https://lu.ma/shared-event?utm_source=legacy">legacy event URL</a>
  <a href="https://luma.com/shared-event">current event URL</a>
`, 'https://devpost.com/');

assert.equal(redirectedLumaCandidates.length, 2);
assert.ok(redirectedLumaCandidates.every(({ ownerAdapter }) => ownerAdapter === 'luma'));
assert.equal(
  redirectedLumaCandidates[0].canonicalUrl,
  redirectedLumaCandidates[1].canonicalUrl,
  'legacy and redirected Luma URLs share one canonical event identity',
);

console.log('Luma discovery URL classification tests passed.');

const lablabCandidates = extractDiscoveryCandidates(`
  <a href="https://lablab.ai/event">Legacy listing</a>
  <a href="https://lablab.ai/ai-hackathons/ibm-bob-hackathon">Legacy event</a>
  <a href="https://lablab.build/ai-hackathons/alpaca-ai-trading-agents-hackathon">Original event</a>
  <a href="https://starfieldlabs.ai/ai-hackathons/starfield-event">Starfield event</a>
  <a href="https://images.starfieldlabs.ai/events/banner.webp">Image asset</a>
`, 'https://starfieldlabs.ai/ai-hackathons');

assert.deepEqual(
  lablabCandidates.map(({ ownerAdapter }) => ownerAdapter),
  ['lablab', 'lablab', 'lablab', 'lablab'],
);
console.log('Lablab and Starfield discovery ownership tests passed');
