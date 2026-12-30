import assert from 'node:assert/strict';
import test from 'node:test';
import {
  computeCapacityStatus,
  inferProjectContextCategories,
  rankMentorMatches,
  scoreMentorMatch,
} from '../src/mentors/matchingEngine';
import type { MatchCriteria, MentorProfileDTO } from '../src/mentors/types';

function makeMentor(overrides: Partial<MentorProfileDTO> = {}): MentorProfileDTO {
  return {
    id: 'm-1',
    userId: '11111111-1111-4111-8111-111111111111',
    displayName: 'Alex Mentor',
    headline: 'Senior ML Engineer',
    bio: 'Helps teams ship AI/ML models and deploy APIs.',
    technicalSkills: ['Python', 'PyTorch', 'Docker'],
    expertiseAreas: ['Model Deployment', 'MLOps'],
    domains: ['AI/ML', 'Healthcare'],
    preferredTopics: ['deployment', 'architecture'],
    experienceLevel: 'expert',
    programmingLanguages: ['Python', 'TypeScript'],
    techStacks: ['FastAPI', 'Docker', 'AWS'],
    mentoringFormat: 'video_call',
    spokenLanguages: ['English'],
    timezone: 'UTC',
    availabilitySlots: [
      { dayOfWeek: 1, startTime: '14:00', endTime: '18:00' }, // Monday UTC
    ],
    maxCapacity: 3,
    activeMentorships: 0,
    remainingCapacity: 3,
    capacityStatus: 'available',
    isAcceptingRequests: true,
    isPublic: true,
    reputation: {
      reviewCount: 4,
      completedSessionsCount: 5,
      avgTechnicalRelevance: 4.8,
      avgCommunicationQuality: 4.7,
      avgHelpfulness: 4.9,
      avgPracticalRecommendations: 4.8,
      avgOverallRating: 4.8,
    },
    createdAt: '2026-12-01T00:00:00.000Z',
    updatedAt: '2026-12-01T00:00:00.000Z',
    ...overrides,
  };
}

test('inferProjectContextCategories detects project domains accurately', () => {
  const aiTags = inferProjectContextCategories('Building an AI/ML model inference pipeline with PyTorch');
  assert.ok(aiTags.includes('AI/ML & Deployment'));

  const secTags = inferProjectContextCategories('Cybersecurity project needing threat modeling and OAuth review');
  assert.ok(secTags.includes('Cybersecurity'));

  const hwTags = inferProjectContextCategories('Embedded ESP32 IoT sensor firmware');
  assert.ok(hwTags.includes('Hardware & Embedded'));

  const startupTags = inferProjectContextCategories('Startup MVP requiring product validation and pitch feedback');
  assert.ok(startupTags.includes('Product & Startup'));
});

test('computeCapacityStatus handles unavailable, full, limited, and available states', () => {
  assert.equal(computeCapacityStatus(false, 0, 3), 'unavailable');
  assert.equal(computeCapacityStatus(true, 3, 3), 'full');
  assert.equal(computeCapacityStatus(true, 2, 3), 'limited');
  assert.equal(computeCapacityStatus(true, 1, 3), 'available');
});

test('scoreMentorMatch generates transparent scores and human-readable reasons', () => {
  const mentor = makeMentor();
  const criteria: MatchCriteria = {
    projectIdea: 'AI/ML medical triage assistant',
    technicalChallenges: 'Need model deployment guidance with Docker',
    requiredTechnologies: ['Python', 'PyTorch', 'Docker'],
    learningObjectives: ['Learn production deployment'],
    preferredTopics: ['deployment'],
    developmentStage: 'prototype',
    urgency: 'high',
    preferredFormat: 'video_call',
    spokenLanguages: ['English'],
    // Monday 2026-12-28 15:00-16:00 UTC
    preferredTimeSlots: [{ start: '2026-12-28T15:00:00.000Z', end: '2026-12-28T16:00:00.000Z' }],
  };

  const result = scoreMentorMatch(mentor, criteria);
  assert.ok(result.score >= 80, `Expected high score, got ${result.score}`);
  assert.equal(result.matchLevel, 'strong');
  assert.equal(result.dimensionScores.skills, 100);
  assert.equal(result.dimensionScores.format, 100);
  assert.equal(result.dimensionScores.language, 100);
  assert.equal(result.dimensionScores.availability, 100);
  assert.equal(result.matchingSlots.length, 1);
  assert.ok(result.reasons.some((r) => r.includes('Python')));
  assert.ok(result.projectContextTags.includes('AI/ML & Deployment'));
});

test('rankMentorMatches excludes unavailable and full mentors by default and deprioritizes when included', () => {
  const available = makeMentor({
    userId: '11111111-1111-4111-8111-111111111111',
    displayName: 'Open Mentor',
    technicalSkills: ['React', 'Node.js'],
    techStacks: ['MERN'],
    programmingLanguages: ['JavaScript'],
    expertiseAreas: ['Backend Architecture'],
    domains: ['Web'],
  });
  const fullMentor = makeMentor({
    userId: '22222222-2222-4222-8222-222222222222',
    displayName: 'Full Mentor',
    activeMentorships: 3,
    remainingCapacity: 0,
    capacityStatus: 'full',
  });
  const unavailableMentor = makeMentor({
    userId: '33333333-3333-4333-8333-333333333333',
    displayName: 'Paused Mentor',
    isAcceptingRequests: false,
    capacityStatus: 'unavailable',
  });

  const criteria: MatchCriteria = {
    projectIdea: 'AI/ML app',
    technicalChallenges: 'Model deployment',
    requiredTechnologies: ['Python', 'PyTorch'],
    learningObjectives: [],
    preferredTopics: [],
    spokenLanguages: ['English'],
    preferredTimeSlots: [],
  };

  const defaultRanked = rankMentorMatches([available, fullMentor, unavailableMentor], criteria);
  assert.equal(defaultRanked.length, 1);
  assert.equal(defaultRanked[0].mentor.displayName, 'Open Mentor');

  const withUnavailable = rankMentorMatches([fullMentor, unavailableMentor, available], {
    ...criteria,
    includeUnavailable: true,
  });
  assert.equal(withUnavailable.length, 3);
  const fullResult = withUnavailable.find((r) => r.mentor.displayName === 'Full Mentor')!;
  const pausedResult = withUnavailable.find((r) => r.mentor.displayName === 'Paused Mentor')!;
  assert.equal(fullResult.matchLevel, 'limited');
  assert.equal(pausedResult.matchLevel, 'limited');
  assert.ok(fullResult.gaps.some((g) => g.toLowerCase().includes('capacity')));
  assert.ok(pausedResult.gaps.some((g) => g.toLowerCase().includes('not accepting')));
});

test('scoreMentorMatch prioritizes available mentors when hackathon deadline is within 7 days', () => {
  const mentor = makeMentor();
  const baseCriteria: MatchCriteria = {
    projectIdea: 'React web app',
    technicalChallenges: 'Debugging API calls',
    requiredTechnologies: ['Docker'],
    learningObjectives: [],
    preferredTopics: [],
    spokenLanguages: ['English'],
    preferredTimeSlots: [],
  };
  const withoutDeadline = scoreMentorMatch(mentor, baseCriteria);
  const withDeadline = scoreMentorMatch(mentor, { ...baseCriteria, upcomingDeadlineDays: 3 });

  assert.ok(withDeadline.score >= withoutDeadline.score + 2);
  assert.ok(withDeadline.reasons.some((r) => r.includes('upcoming deadline in 3 day(s)')));
});

test('rankMentorMatches respects excludeUserIds to suppress recently declined mentors', () => {
  const declined = makeMentor({ userId: '44444444-4444-4444-8444-444444444444', displayName: 'Declined Mentor' });
  const fresh = makeMentor({ userId: '55555555-5555-4555-8555-555555555555', displayName: 'Fresh Mentor' });
  const ranked = rankMentorMatches(
    [declined, fresh],
    {
      requiredTechnologies: ['Python'],
      learningObjectives: [],
      preferredTopics: [],
      spokenLanguages: ['English'],
      preferredTimeSlots: [],
    },
    { excludeUserIds: [declined.userId] }
  );
  assert.equal(ranked.length, 1);
  assert.equal(ranked[0].mentor.displayName, 'Fresh Mentor');
});
