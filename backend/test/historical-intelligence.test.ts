import assert from 'node:assert/strict';
import {
  aggregateTechnologyTrends,
  analyzeSponsorEvolution,
  analyzeThemeEvolution,
} from '../src/historical/analyzer';
import { normalizeHistoricalIngestionPayload } from '../src/historical/ingestion';

export function runHistoricalIntelligenceTests() {
  const editions = [
    {
      id: 'ed-1',
      parentHackathonId: 'hack-1',
      editionName: 'HackTest 2024',
      year: 2024,
      startDate: null,
      endDate: null,
      location: 'Online',
      format: 'online',
      themes: ['AI', 'Web3'],
      prizeAmount: 10000,
      prizeCurrency: 'USD',
      sourceUrl: null,
      isVerified: true,
    },
    {
      id: 'ed-2',
      parentHackathonId: 'hack-1',
      editionName: 'HackTest 2025',
      year: 2025,
      startDate: null,
      endDate: null,
      location: 'Online',
      format: 'online',
      themes: ['AI', 'Climate'],
      prizeAmount: 15000,
      prizeCurrency: 'USD',
      sourceUrl: null,
      isVerified: true,
    },
  ];

  const themeEvo = analyzeThemeEvolution(editions);
  assert.deepEqual(themeEvo.recurringThemes, [{ theme: 'AI', editionCount: 2 }]);
  assert.deepEqual(themeEvo.newlyIntroduced, ['Climate']);
  assert.deepEqual(themeEvo.discontinued, ['Web3']);

  const sponsorEvo = analyzeSponsorEvolution(editions, [
    { id: 's-1', editionId: 'ed-1', sponsorName: 'Acme Cloud', sponsorCategory: 'Gold', challengeTrack: null, sourceUrl: null },
    { id: 's-2', editionId: 'ed-2', sponsorName: 'Acme Cloud', sponsorCategory: 'Gold', challengeTrack: null, sourceUrl: null },
    { id: 's-3', editionId: 'ed-1', sponsorName: 'OldCorp', sponsorCategory: 'Silver', challengeTrack: null, sourceUrl: null },
    { id: 's-4', editionId: 'ed-2', sponsorName: 'NewLabs', sponsorCategory: 'Silver', challengeTrack: null, sourceUrl: null },
  ]);
  assert.deepEqual(sponsorEvo.recurringSponsors, ['Acme Cloud']);
  assert.deepEqual(sponsorEvo.newSponsors, ['NewLabs']);
  assert.deepEqual(sponsorEvo.discontinuedSponsors, ['OldCorp']);

  const techTrends = aggregateTechnologyTrends([
    {
      id: 'o-1',
      editionId: 'ed-1',
      projectTitle: 'Proj A',
      projectDescription: null,
      outcomeType: 'winner',
      awardCategory: 'Grand Prize',
      teamName: 'Team A',
      technologies: ['Python', 'React'],
      repoUrl: null,
      announcementUrl: null,
      isVerified: true,
    },
    {
      id: 'o-2',
      editionId: 'ed-2',
      projectTitle: 'Proj B',
      projectDescription: null,
      outcomeType: 'finalist',
      awardCategory: null,
      teamName: 'Team B',
      technologies: ['Python'],
      repoUrl: null,
      announcementUrl: null,
      isVerified: false,
    },
  ]);
  assert.equal(techTrends[0].technology, 'Python');
  assert.equal(techTrends[0].count, 2);
  assert.equal(techTrends[0].verificationStatus, 'verified');

  const normalized = normalizeHistoricalIngestionPayload({
    editions: [{
      editionName: '  HackTest 2026  ',
      year: 2026,
      format: 'online',
      sourceUrl: 'https://example.com/results',
      themes: [' AI ', '', 'Web3'],
      outcomes: [{ projectTitle: 'Winner', outcomeType: 'winner', repoUrl: 'javascript:alert(1)', technologies: ['TypeScript'] }],
      sponsors: [{ sponsorName: 'Acme', sourceUrl: 'https://example.com/acme' }],
    }, {
      editionName: 'Invalid year',
      year: 1800,
    }],
  });
  assert.equal(normalized.editions.length, 1);
  assert.equal(normalized.editions[0].editionName, 'HackTest 2026');
  assert.equal(normalized.editions[0].outcomes?.[0].repoUrl, null);
  assert.equal(normalized.editions[0].sponsors?.[0].sourceUrl, 'https://example.com/acme');
}
