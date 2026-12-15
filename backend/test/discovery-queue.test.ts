import assert from 'node:assert/strict';
import { extractDiscoveryCandidates } from '../src/crawler/core/discoveryQueue';

const candidates = extractDiscoveryCandidates(`
  <a href="https://www.devpost.com/hackathons/one">valid subdomain</a>
  <a href="https://devpost.com/hackathons/two">valid root</a>
  <a href="https://evildevpost.com/hackathons/three">lookalike hostname</a>
  <a href="https://devpost.com.attacker.example/hackathons/four">suffix hostname</a>
  <a href="https://attacker.example/hackathon/five">untrusted generic path</a>
`, 'https://devpost.com/');

assert.deepEqual(candidates.map(({ ownerAdapter }) => ownerAdapter), ['devpost', 'devpost']);
console.log('Discovery URL host classification tests passed');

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
