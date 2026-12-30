import assert from 'node:assert/strict';
import { matchCrossHackathonTeammates } from '../src/crossTeam/engine';

export function runCrossTeamCompatibilityTests() {
  const me = {
    id: 'u1',
    displayName: 'Alice',
    skills: ['React', 'TypeScript'],
    roles: ['Frontend Developer'],
    interests: ['AI', 'Developer Tools'],
    timezoneOffsetHours: 5.5,
    availableDays: ['Saturday', 'Sunday'],
    collaborationMode: 'hybrid' as const,
    experienceLevel: 'intermediate' as const,
  };

  const complementary = {
    id: 'u2',
    displayName: 'Bob',
    skills: ['Python', 'PostgreSQL'],
    roles: ['Backend Developer'],
    interests: ['AI'],
    timezoneOffsetHours: 5.5,
    availableDays: ['Saturday', 'Sunday'],
    collaborationMode: 'hybrid' as const,
    experienceLevel: 'intermediate' as const,
  };

  const missingData = {
    id: 'u3',
    displayName: 'Carol',
    skills: [],
    roles: [],
    interests: [],
    availableDays: [],
  };

  const matches = matchCrossHackathonTeammates(me, [me, complementary, missingData]);

  // Self must be excluded
  assert.equal(matches.length, 2);
  // Complementary teammate ranks first
  assert.equal(matches[0].candidateId, 'u2');
  assert.equal(matches[0].availabilityLabel, 'strong_overlap');
  assert.deepEqual(matches[0].complementaryRoles, ['Backend Developer']);
  assert.deepEqual(matches[0].sharedInterests, ['AI']);

  // Missing profile info is labeled insufficient_data rather than potential_conflict
  const carol = matches.find((m) => m.candidateId === 'u3');
  assert.equal(carol?.availabilityLabel, 'insufficient_data');
}
