import { test } from 'node:test';
import assert from 'node:assert/strict';
import { scoreCompatibility } from '../src/teams/matchingEngine';
import { analyzeTeamSkillGaps, suggestBalancedTeams } from '../src/teams/teamFormation';
import { extractGitHubUsername, validateProfileInput } from '../src/teams/validation';
import type { PublicDeveloperProfile } from '../src/teams/types';

function makeProfile(overrides: Partial<PublicDeveloperProfile>): PublicDeveloperProfile {
  return {
    id: overrides.id ?? 'p-1',
    userId: overrides.userId ?? 'u-1',
    displayName: overrides.displayName ?? 'Dev One',
    bio: null,
    avatarUrl: null,
    languages: overrides.languages ?? ['TypeScript'],
    frameworks: overrides.frameworks ?? ['React'],
    databases: overrides.databases ?? ['PostgreSQL'],
    tools: overrides.tools ?? ['Git'],
    domains: overrides.domains ?? ['AI', 'Web'],
    experienceLevel: overrides.experienceLevel ?? 'intermediate',
    preferredRoles: overrides.preferredRoles ?? ['Frontend Developer'],
    collaborationStyle: null,
    availability: overrides.availability ?? 'flexible',
    participationMode: overrides.participationMode ?? 'online',
    githubUsername: null,
    githubUrl: null,
    githubSummary: null,
    isPublic: true,
    openToMatching: true,
    updatedAt: new Date().toISOString(),
  };
}

test('profile validation, compatibility and balanced formation', () => {
  // 1. Validation & GitHub username parsing
  assert.equal(extractGitHubUsername('octocat'), 'octocat');
  assert.equal(extractGitHubUsername('https://github.com/ZainabTravadi'), 'ZainabTravadi');
  assert.equal(extractGitHubUsername('https://evil.example/octocat'), null);

  const valid = validateProfileInput({
    displayName: 'Ada Lovelace',
    languages: ['Python', 'python', 'TypeScript'],
    experienceLevel: 'advanced',
    githubUrl: 'https://github.com/octocat',
  });
  assert.ok(valid.data);
  assert.equal(valid.data.languages.length, 2);
  assert.equal(valid.data.githubUsername, 'octocat');

  const invalid = validateProfileInput({ displayName: 'A' });
  assert.ok(invalid.error);

  // 2. Compatibility scoring
  const alice = makeProfile({
    userId: 'alice',
    displayName: 'Alice',
    languages: ['TypeScript'],
    frameworks: ['React'],
    preferredRoles: ['Frontend Developer'],
    domains: ['AI', 'Automation'],
  });
  const bob = makeProfile({
    userId: 'bob',
    displayName: 'Bob',
    languages: ['TypeScript', 'Python'],
    frameworks: ['Node.js', 'FastAPI'],
    preferredRoles: ['Backend Developer', 'AI/ML Engineer'],
    domains: ['AI'],
  });
  const compat = scoreCompatibility(alice, bob, {
    hackathonThemes: ['AI', 'Automation'],
    requiredSkills: ['React', 'Node.js', 'Cloud'],
  });
  assert.ok(compat.score >= 0 && compat.score <= 100);
  assert.equal(compat.factors.length, 6);
  assert.ok(compat.sharedSkills.includes('TypeScript'));
  assert.ok(compat.complementarySkills.includes('Python'));
  assert.ok(compat.missingSkills.includes('Cloud'));
  assert.ok(compat.explanation.length > 0);

  // 3. Team skill gap analysis
  const gap = analyzeTeamSkillGaps(
    [alice, bob],
    ['React', 'Node.js', 'Machine Learning'],
    ['Frontend Developer', 'Backend Developer', 'UI/UX Designer']
  );
  assert.equal(gap.coveragePercentage, 67);
  assert.deepEqual(gap.missingSkills, ['Machine Learning']);
  assert.deepEqual(gap.missingRoles, ['UI/UX Designer']);

  // 4. Smart team formation suggestions
  const carol = makeProfile({
    userId: 'carol',
    displayName: 'Carol',
    languages: ['CSS', 'TypeScript'],
    frameworks: ['Figma'],
    preferredRoles: ['UI/UX Designer'],
    domains: ['AI'],
  });
  const suggestions = suggestBalancedTeams(alice, [bob, carol], {
    targetSize: 3,
    requiredRoles: ['Frontend Developer', 'Backend Developer', 'UI/UX Designer'],
    requiredSkills: ['React', 'Node.js', 'Figma'],
  });
  assert.ok(suggestions.length >= 1);
  assert.equal(suggestions[0].members.length, 3);
  assert.equal(suggestions[0].missingRoles.length, 0);
  assert.equal(suggestions.length, 1);
  assert.equal(valid.data.isPublic, false);
  assert.equal(valid.data.openToMatching, false);
  const python = scoreCompatibility(alice, bob, { requiredSkills: ['Python'] });
  assert.ok(python.score > scoreCompatibility(alice, bob, { requiredSkills: ['Rust'] }).score);
  const pair = suggestBalancedTeams(alice, [bob, carol], { targetSize: 2, requiredSkills: ['Figma', 'Python'] });
  assert.equal(pair[0].alternatives.length, 1);
});

test('hackathon interest matches whole words only', () => {
  const interest = (domain: string, theme = 'ai') => scoreCompatibility(
    makeProfile({ domains: [domain] }),
    makeProfile({ userId: 'u-2', domains: [domain] }),
    { hackathonThemes: [theme] },
  ).factors.find((factor) => factor.key === 'hackathonInterest')!.rawScore;

  for (const domain of ['AI', 'AI tools', 'AI/ML', 'Generative-AI']) {
    assert.equal(interest(domain), 100, domain);
  }
  for (const domain of ['Blockchain', 'Retail', 'Email tools', 'Supply Chain', 'Learning']) {
    assert.equal(interest(domain), 0, domain);
  }

  // Related words from the theme classifier still count.
  for (const [domain, theme] of [['GenAI', 'ai'], ['Healthcare', 'health'], ['Cybersecurity', 'security'], ['Blockchain', 'web3']]) {
    assert.equal(interest(domain, theme), 100, `${domain} / ${theme}`);
  }
});
