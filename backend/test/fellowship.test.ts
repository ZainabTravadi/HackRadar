import assert from 'assert';

import type { InitiativeApplication } from '../src/db/schema';
import {
  aggregateContributions,
  buildProfileFromAggregate,
  difficultyToPoints,
  hasHackRadarContributionSignal,
  getFellowshipContributorWithDeps,
  getFellowshipLeaderboardWithDeps,
  getPublicContributorsWithDeps,
  getPublicContributorsResultWithDeps,
  getRepositoryContributorsWithStatusWithDeps,
  normalizeDifficultyLabel,
  normalizeGithubUsername,
  pickDifficultyFromLabels,
  recordMergedContributionWithDeps,
  sortLeaderboardEntries,
  verifyMergedUpstreamPullRequestWithDeps,
} from '../src/services/fellowship';

function makeApplication(overrides: Partial<InitiativeApplication> = {}): InitiativeApplication {
  return {
    id: '11111111-1111-1111-1111-111111111111',
    name: 'Alice Example',
    email: 'alice@example.com',
    githubUsername: 'Alice',
    linkedinUrl: null,
    websiteUrl: null,
    interests: [],
    contributionAreas: ['frontend', 'documentation'],
    experienceLevel: 'Intermediate',
    availability: 'Flexible',
    contributionTypes: [],
    motivation: 'Helping out',
    status: 'pending',
    createdAt: new Date('2026-08-01T00:00:00.000Z'),
    updatedAt: new Date('2026-08-01T00:00:00.000Z'),
    privacyConsentAt: null,
    privacyPolicyVersion: null,
    initiativeId: 'b2b2cc87-4f8f-4f31-aea1-f944e05d8f03',
    retentionHold: false,
    ...overrides,
  };
}

async function run() {
  assert.strictEqual(normalizeGithubUsername('  @Alice '), 'alice');
  assert.strictEqual(normalizeGithubUsername(''), null);

  assert.strictEqual(normalizeDifficultyLabel('difficulty: hard'), 'hard');
  assert.strictEqual(normalizeDifficultyLabel('Expert'), 'expert');
  assert.strictEqual(difficultyToPoints('easy'), 5);
  assert.strictEqual(difficultyToPoints('medium'), 15);
  assert.strictEqual(difficultyToPoints('hard'), 30);
  assert.strictEqual(difficultyToPoints('expert'), 50);
  assert.strictEqual(pickDifficultyFromLabels(['backend', 'difficulty: medium']), 'medium');

  const validContribution = {
    repository: 'ZainabTravadi/HackRadar',
    prNumber: 42,
    prUrl: 'https://github.com/ZainabTravadi/HackRadar/pull/42',
    githubUsername: 'alice',
    mergedAt: '2026-08-14T00:00:00.000Z',
  };

  const verify = (pullRequest: Record<string, unknown>) =>
    verifyMergedUpstreamPullRequestWithDeps(validContribution, {
      upstreamRepository: 'ZainabTravadi/HackRadar',
      requestPullRequest: async () => pullRequest as any,
    });

  assert.deepStrictEqual(
    await verify({
      merged_at: '2026-08-14T00:00:00.000Z',
      base: { repo: { full_name: 'ZainabTravadi/HackRadar' } },
      user: { login: 'alice', type: 'User' },
    }),
    { valid: true },
  );

  assert.strictEqual(
    (await verify({
      merged_at: null,
      base: { repo: { full_name: 'ZainabTravadi/HackRadar' } },
      user: { login: 'alice', type: 'User' },
    })).valid,
    false,
  );

  assert.strictEqual(
    (await verify({
      merged_at: '2026-08-14T00:00:00.000Z',
      base: { repo: { full_name: 'alice/HackRadar' } },
      user: { login: 'alice', type: 'User' },
    })).valid,
    false,
  );

  assert.strictEqual(
    (await verify({
      merged_at: '2026-08-14T00:00:00.000Z',
      base: { repo: { full_name: 'ZainabTravadi/HackRadar' } },
      user: { login: 'copilot', type: 'User' },
    })).valid,
    false,
  );

  const aggregates = aggregateContributions([
    {
      id: '1',
      repository: 'owner/repo',
      applicationId: 'app-1',
      githubUsername: 'alice',
      issueNumber: 1,
      linkedIssueNumbers: ['1'],
      prNumber: 10,
      prUrl: 'https://github.com/owner/repo/pull/10',
      difficulty: 'hard',
      points: 30,
      additions: 200,
      deletions: 50,
      mergedAt: new Date('2026-08-10T00:00:00.000Z'),
      createdAt: new Date('2026-08-10T00:00:00.000Z'),
    } as any,
    {
      id: '2',
      repository: 'owner/repo',
      applicationId: 'app-1',
      githubUsername: 'alice',
      issueNumber: 2,
      linkedIssueNumbers: ['2'],
      prNumber: 11,
      prUrl: 'https://github.com/owner/repo/pull/11',
      difficulty: 'expert',
      points: 50,
      additions: 100,
      deletions: 20,
      mergedAt: new Date('2026-08-11T00:00:00.000Z'),
      createdAt: new Date('2026-08-11T00:00:00.000Z'),
    } as any,
  ]);

  const aggregate = aggregates.get('alice');
  assert.ok(aggregate);
  assert.strictEqual(aggregate?.points, 80);
  assert.strictEqual(aggregate?.hard, 1);
  assert.strictEqual(aggregate?.expert, 1);

  const profile = buildProfileFromAggregate('alice', aggregate, makeApplication(), undefined, null);
  assert.ok(profile);
  assert.strictEqual(profile?.isFellowshipMember, true);
  assert.strictEqual(profile?.displayName, 'alice');
  assert.strictEqual(profile?.points, 80);
  assert.strictEqual((profile as Record<string, unknown>).email, undefined);
  assert.strictEqual((profile as Record<string, unknown>).motivation, undefined);
  assert.strictEqual((profile as Record<string, unknown>).availability, undefined);
  assert.strictEqual((profile as Record<string, unknown>).linkedinUrl, undefined);
  assert.strictEqual((profile as Record<string, unknown>).websiteUrl, undefined);

  const sorted = sortLeaderboardEntries([
    {
      githubUsername: 'beta',
      displayName: 'Beta',
      avatarUrl: '',
      profileUrl: '',
      points: 100,
      mergedPrs: 2,
      easy: 1,
      medium: 0,
      hard: 1,
      expert: 0,
      additions: 10,
      deletions: 2,
      loc: 12,
      contributionAreas: [],
      isFellowshipMember: false,
      firstAwardedAt: '2026-08-12T00:00:00.000Z',
      lastAwardedAt: '2026-08-12T00:00:00.000Z',
    },
    {
      githubUsername: 'alpha',
      displayName: 'Alpha',
      avatarUrl: '',
      profileUrl: '',
      points: 100,
      mergedPrs: 3,
      easy: 0,
      medium: 1,
      hard: 1,
      expert: 0,
      additions: 20,
      deletions: 4,
      loc: 24,
      contributionAreas: [],
      isFellowshipMember: false,
      firstAwardedAt: '2026-08-11T00:00:00.000Z',
      lastAwardedAt: '2026-08-11T00:00:00.000Z',
    },
  ]);
  assert.strictEqual(sorted[0].githubUsername, 'alpha');

  const insertedRows: any[] = [];
  const recordResult = await recordMergedContributionWithDeps(
    {
      repository: 'owner/repo',
      prNumber: 42,
      prUrl: 'https://github.com/owner/repo/pull/42',
      githubUsername: 'alice',
      issueNumber: 7,
      linkedIssueNumbers: [7],
      issueLabels: ['frontend', 'difficulty: medium'],
      issueBody: '<!-- hackradar-track: frontend -->',
      mergedAt: '2026-08-14T00:00:00.000Z',
      additions: 33,
      deletions: 11,
    },
    {
      applications: [makeApplication()],
      insertContribution: async (row) => {
        insertedRows.push(row);
        return insertedRows.length === 1 ? [{ id: 'row-1', ...row }] as any : [];
      },
    },
  );
  assert.strictEqual(recordResult.recorded, true);
  assert.strictEqual(recordResult.duplicate, false);
  assert.strictEqual(insertedRows[0].points, 15);

  const fallbackRows: any[] = [];
  const fallbackDifficultyResult = await recordMergedContributionWithDeps(
    {
      repository: 'owner/repo',
      prNumber: 43,
      prUrl: 'https://github.com/owner/repo/pull/43',
      githubUsername: 'alice',
      issueNumber: 7,
      linkedIssueNumbers: [7],
      issueLabels: ['frontend'],
      issueBody: '<!-- hackradar-track: frontend -->',
      mergedAt: '2026-08-14T00:00:00.000Z',
      additions: 1,
      deletions: 1,
    },
    {
      applications: [makeApplication()],
      insertContribution: async (row) => {
        fallbackRows.push(row);
        return [{ id: 'row-2', ...row }] as any;
      },
    },
  );
  assert.strictEqual(fallbackDifficultyResult.recorded, true);
  assert.strictEqual(fallbackRows[0].difficulty, null);
  assert.strictEqual(fallbackRows[0].points, 0);

  const noIssueRows: any[] = [];
  const noIssueResult = await recordMergedContributionWithDeps(
    {
      repository: 'owner/repo',
      prNumber: 44,
      prUrl: 'https://github.com/owner/repo/pull/44',
      githubUsername: 'charlie',
      mergedAt: '2026-08-15T00:00:00.000Z',
    },
    {
      applications: [],
      insertContribution: async (row) => {
        noIssueRows.push(row);
        return [{ id: 'row-3', ...row }] as any;
      },
    },
  );

  assert.strictEqual(noIssueResult.recorded, true);
  assert.strictEqual(noIssueRows[0].applicationId, null);
  assert.strictEqual(noIssueRows[0].issueNumber, null);
  assert.strictEqual(noIssueRows[0].difficulty, null);
  assert.strictEqual(noIssueRows[0].points, 0);

  const duplicateResult = await recordMergedContributionWithDeps(
    {
      repository: 'owner/repo',
      prNumber: 42,
      prUrl: 'https://github.com/owner/repo/pull/42',
      githubUsername: 'alice',
      issueNumber: 7,
      linkedIssueNumbers: [7],
      issueLabels: ['frontend', 'difficulty: medium'],
      issueBody: '<!-- hackradar-track: frontend -->',
      mergedAt: '2026-08-14T00:00:00.000Z',
      additions: 33,
      deletions: 11,
    },
    {
      applications: [makeApplication()],
      insertContribution: async () => [],
    },
  );
  assert.strictEqual(duplicateResult.recorded, false);
  assert.strictEqual(duplicateResult.duplicate, true);

  const publicContributors = await getPublicContributorsWithDeps({
    loadApplications: async () => [makeApplication()],
    loadContributions: async () => [
      {
        id: '3',
        repository: 'owner/repo',
        applicationId: 'app-1',
        githubUsername: 'alice',
        issueNumber: 3,
        linkedIssueNumbers: ['3'],
        prNumber: 12,
        prUrl: 'https://github.com/owner/repo/pull/12',
        difficulty: 'medium',
        points: 15,
        additions: 5,
        deletions: 2,
        mergedAt: new Date('2026-08-12T00:00:00.000Z'),
        createdAt: new Date('2026-08-12T00:00:00.000Z'),
      } as any,
    ],
    listRepositoryContributors: async () => [
      { login: 'alice', avatar_url: 'https://example.com/alice.png', html_url: 'https://github.com/alice', contributions: 4 } as any,
      { login: 'bob', avatar_url: 'https://example.com/bob.png', html_url: 'https://github.com/bob', contributions: 7 } as any,
    ],
    loadGithubUser: async () => null,
  });
  assert.strictEqual(publicContributors.length, 2);
  assert.strictEqual(publicContributors[0].githubUsername, 'bob');
  assert.strictEqual(publicContributors[0].isFellowshipMember, true);
  assert.strictEqual(publicContributors[1].githubUsername, 'alice');
  assert.strictEqual(publicContributors[1].isFellowshipMember, true);
  assert.strictEqual((publicContributors[1] as Record<string, unknown>).email, undefined);
  assert.strictEqual((publicContributors[1] as Record<string, unknown>).motivation, undefined);

  const humanOnlyDirectory = await getPublicContributorsWithDeps({
    loadApplications: async () => [],
    loadContributions: async () => [
      {
        id: "5",
        repository: "owner/repo",
        applicationId: null,
        githubUsername: "github-bot",
        issueNumber: 5,
        linkedIssueNumbers: ["5"],
        prNumber: 14,
        prUrl: "https://github.com/owner/repo/pull/14",
        difficulty: "easy",
        points: 5,
        additions: 1,
        deletions: 0,
        mergedAt: new Date("2026-08-14T00:00:00.000Z"),
        createdAt: new Date("2026-08-14T00:00:00.000Z"),
      } as any,
    ],
    listRepositoryContributors: async () => [
      { login: "human-user", type: "User", contributions: 5 } as any,
      { login: "copilot", type: "User", contributions: 4 } as any,
      { login: "dependabot[bot]", type: "Bot", contributions: 3 } as any,
      { login: "github-bot", type: "Bot", contributions: 2 } as any,
    ],
    loadGithubUser: async (login) =>
      login === "github-bot" ? { login, type: "Bot" } : null,
  });

  assert.deepStrictEqual(
    humanOnlyDirectory.map((entry) => entry.githubUsername),
    ["human-user"],
  );

  const pagedContributorCalls: number[] = [];
  const pagedContributors = await getRepositoryContributorsWithStatusWithDeps(
    async (page) => {
      pagedContributorCalls.push(page);
      if (page === 1) {
        return Array.from({ length: 100 }, (_, index) => ({
          login: `contributor-${index + 1}`,
          type: "User",
        }));
      }
      return [{ login: "page-two-contributor", type: "User" }];
    },
  );
  assert.deepStrictEqual(pagedContributorCalls, [1, 2]);
  assert.strictEqual(pagedContributors.contributors.length, 101);
  assert.strictEqual(pagedContributors.contributors[100].login, "page-two-contributor");
  assert.strictEqual(pagedContributors.partial, false);


  const emptyDirectory = await getPublicContributorsResultWithDeps({
    listRepositoryContributorsWithStatus: async () => ({
      contributors: [],
      partial: false,
    }),
    loadApplications: async () => [],
    loadContributions: async () => [],
    loadGithubUser: async () => null,
  });
  assert.deepStrictEqual(emptyDirectory.contributors, []);
  assert.strictEqual(emptyDirectory.partial, false);

  await assert.rejects(
    getPublicContributorsResultWithDeps({
      listRepositoryContributorsWithStatus: async () => {
        throw new Error("Private GitHub failure details");
      },
      loadApplications: async () => [],
      loadContributions: async () => [],
      loadGithubUser: async () => null,
    }),
    /Private GitHub failure details/,
  );

  const partialDirectory = await getPublicContributorsResultWithDeps({
    listRepositoryContributorsWithStatus: async () => ({
      contributors: [
        {
          login: "alice",
          avatar_url: "https://example.com/alice.png",
          html_url: "https://github.com/alice",
          contributions: 4,
        } as any,
      ],
      partial: true,
    }),
    loadApplications: async () => [],
    loadContributions: async () => [],
    loadGithubUser: async () => null,
  });
  assert.strictEqual(partialDirectory.contributors.length, 1);
  assert.strictEqual(partialDirectory.contributors[0].githubUsername, "alice");
  assert.strictEqual(partialDirectory.partial, true);

  let recoveryAttempts = 0;
  const recoveredDirectory = async () =>
    getPublicContributorsResultWithDeps({
      listRepositoryContributorsWithStatus: async () => {
        recoveryAttempts += 1;
        if (recoveryAttempts === 1) {
          throw new Error("Temporary GitHub failure");
        }
        return {
          contributors: [
            {
              login: "bob",
              avatar_url: "https://example.com/bob.png",
              html_url: "https://github.com/bob",
              contributions: 2,
            } as any,
          ],
          partial: false,
        };
      },
      loadApplications: async () => [],
      loadContributions: async () => [],
      loadGithubUser: async () => null,
    });

  await assert.rejects(recoveredDirectory(), /Temporary GitHub failure/);
  const recovered = await recoveredDirectory();
  assert.strictEqual(recoveryAttempts, 2);
  assert.strictEqual(recovered.partial, false);
  assert.strictEqual(recovered.contributors[0].githubUsername, "bob");

  const leaderboard = await getFellowshipLeaderboardWithDeps({
    loadApplications: async () => [makeApplication()],
    loadContributions: async () => [
      {
        id: '4',
        repository: 'owner/repo',
        applicationId: 'app-1',
        githubUsername: 'alice',
        issueNumber: 4,
        linkedIssueNumbers: ['4'],
        prNumber: 13,
        prUrl: 'https://github.com/owner/repo/pull/13',
        difficulty: 'hard',
        points: 30,
        additions: 20,
        deletions: 10,
        mergedAt: new Date('2026-08-13T00:00:00.000Z'),
        createdAt: new Date('2026-08-13T00:00:00.000Z'),
      } as any,
    ],
    listRepositoryContributors: async () => [
      { login: 'alice', avatar_url: 'https://example.com/alice.png', html_url: 'https://github.com/alice', contributions: 4 } as any,
    ],
    loadGithubUser: async () => null,
  });
  assert.strictEqual(leaderboard.length, 1);
  assert.strictEqual(leaderboard[0].githubUsername, 'alice');
  assert.strictEqual(leaderboard[0].rank, 1);
  assert.strictEqual(leaderboard[0].points, 30);

  const nonMemberLeaderboard = await getFellowshipLeaderboardWithDeps({
    loadApplications: async () => [],
    loadContributions: async () => [
      {
        id: '5',
        repository: 'owner/repo',
        applicationId: 'app-1',
        githubUsername: 'charlie',
        issueNumber: 5,
        linkedIssueNumbers: ['5'],
        prNumber: 14,
        prUrl: 'https://github.com/owner/repo/pull/14',
        difficulty: 'expert',
        points: 50,
        additions: 40,
        deletions: 20,
        mergedAt: new Date('2026-08-14T00:00:00.000Z'),
        createdAt: new Date('2026-08-14T00:00:00.000Z'),
      } as any,
    ],
    listRepositoryContributors: async () => [],
    loadGithubUser: async () => null,
  });
  assert.strictEqual(nonMemberLeaderboard.length, 1);
  assert.strictEqual(nonMemberLeaderboard[0].githubUsername, 'charlie');
  assert.strictEqual(nonMemberLeaderboard[0].points, 50);
  assert.strictEqual(nonMemberLeaderboard[0].isFellowshipMember, true);

  const filteredExistingRows = await getFellowshipLeaderboardWithDeps({
    loadApplications: async () => [],
    loadContributions: async () => [
      {
        id: 'bot-row',
        repository: 'owner/repo',
        applicationId: null,
        githubUsername: 'copilot',
        issueNumber: null,
        linkedIssueNumbers: [],
        prNumber: 60,
        prUrl: 'https://github.com/owner/repo/pull/60',
        difficulty: null,
        points: 50,
        additions: 100,
        deletions: 10,
        mergedAt: new Date('2026-08-16T00:00:00.000Z'),
        createdAt: new Date('2026-08-16T00:00:00.000Z'),
      } as any,
      {
        id: 'duplicate-row',
        repository: 'owner/repo',
        applicationId: null,
        githubUsername: 'charlie',
        issueNumber: null,
        linkedIssueNumbers: [],
        prNumber: 61,
        prUrl: 'https://github.com/owner/repo/pull/61',
        difficulty: null,
        points: 0,
        additions: 10,
        deletions: 2,
        mergedAt: new Date('2026-08-17T00:00:00.000Z'),
        createdAt: new Date('2026-08-17T00:00:00.000Z'),
      } as any,
      {
        id: 'duplicate-row-copy',
        repository: 'owner/repo',
        applicationId: null,
        githubUsername: 'charlie',
        issueNumber: null,
        linkedIssueNumbers: [],
        prNumber: 61,
        prUrl: 'https://github.com/owner/repo/pull/61',
        difficulty: null,
        points: 0,
        additions: 10,
        deletions: 2,
        mergedAt: new Date('2026-08-17T00:00:00.000Z'),
        createdAt: new Date('2026-08-17T00:00:00.000Z'),
      } as any,
    ],
    listRepositoryContributors: async () => [],
    loadGithubUser: async () => null,
  });
  assert.deepStrictEqual(
    filteredExistingRows.map((entry) => entry.githubUsername),
    ['charlie'],
  );
  assert.strictEqual(filteredExistingRows[0].mergedPrs, 1);

  const contributorProfile = await getFellowshipContributorWithDeps('alice', {
    loadApplications: async () => [makeApplication()],
    loadContributions: async () => [
      {
        id: '6',
        repository: 'owner/repo',
        applicationId: 'app-1',
        githubUsername: 'alice',
        issueNumber: 6,
        linkedIssueNumbers: ['6'],
        prNumber: 15,
        prUrl: 'https://github.com/owner/repo/pull/15',
        difficulty: 'expert',
        points: 50,
        additions: 100,
        deletions: 25,
        mergedAt: new Date('2026-08-14T00:00:00.000Z'),
        createdAt: new Date('2026-08-14T00:00:00.000Z'),
      } as any,
    ],
    listRepositoryContributors: async () => [
      { login: 'alice', avatar_url: 'https://example.com/alice.png', html_url: 'https://github.com/alice', contributions: 4 } as any,
    ],
    loadGithubUser: async () => null,
  });
  assert.ok(contributorProfile);
  assert.strictEqual(contributorProfile?.githubUsername, 'alice');
  assert.strictEqual(contributorProfile?.isFellowshipMember, true);
  assert.strictEqual(contributorProfile?.points, 50);
  assert.strictEqual((contributorProfile as Record<string, unknown>).email, undefined);
  assert.strictEqual((contributorProfile as Record<string, unknown>).motivation, undefined);
  assert.strictEqual((contributorProfile as Record<string, unknown>).availability, undefined);

  assert.strictEqual(hasHackRadarContributionSignal(['frontend'], 'anything'), true);
  assert.strictEqual(hasHackRadarContributionSignal(['misc'], 'plain text'), false);

  console.log('Fellowship backend tests passed');
}

run().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
