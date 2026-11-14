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
