import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { once } from 'node:events';
import type { AddressInfo } from 'node:net';
import { PgDialect } from 'drizzle-orm/pg-core';
import type { DeveloperProfile, Team, TeamInvitation } from '../src/db/schema';

// Isolate server and database mocks from other tests in the runner.
if (!process.env.HACKRADAR_TEAM_DETAIL_INVITE_TEST_CHILD) {
  execFileSync(process.execPath, ['-r', 'ts-node/register', __filename], {
    stdio: 'inherit',
    env: {
      ...process.env,
      HACKRADAR_TEAM_DETAIL_INVITE_TEST_CHILD: '1',
      TEAM_AUTH_SECRET: 'test-team-auth-secret-value',
      LOCAL_SCHEDULER: 'false',
      PORT: '0',
    },
  });
} else {
  void run().catch((error: unknown) => {
    console.error(error);
    process.exitCode = 1;
  });
}

function makeProfileRow(userId: string, displayName: string, skills: string[], roles: string[]): DeveloperProfile {
  const now = new Date();
  return {
    id: `profile-${userId}`,
    userId,
    displayName,
    bio: `${displayName} bio`,
    avatarUrl: null,
    languages: skills,
    frameworks: ['React'],
    databases: ['PostgreSQL'],
    tools: ['Git'],
    domains: ['AI'],
    experienceLevel: 'intermediate',
    preferredRoles: roles,
    collaborationStyle: null,
    availability: 'flexible',
    participationMode: 'online',
    githubUsername: null,
    githubUrl: null,
    githubSummary: null,
    eligibleHackathons: [],
    isPublic: true,
    openToMatching: true,
    createdAt: now,
    updatedAt: now,
  };
}

function parseWhereSql(dialect: PgDialect, condition: unknown): { sql: string; params: unknown[] } {
  return dialect.sqlToQuery(condition as Parameters<PgDialect['sqlToQuery']>[0]);
}

async function run(): Promise<void> {
  const now = Date.now();
  const future = new Date(now + 7 * 86_400_000);
  const past = new Date(now - 86_400_000);

  const hackathonId = '11111111-1111-4111-8111-111111111111';
  const teamId = '22222222-2222-4222-8222-222222222222';
  const ownerId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  const memberSenderId = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
  const bystanderMemberId = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
  const invitedUserCId = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
  const invitedUserDId = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee';
  const expiredUserId = 'ffffffff-ffff-4fff-8fff-ffffffffffff';
  const declinedUserId = '99999999-9999-4999-8999-999999999999';

  const team: Team = {
    id: teamId,
    hackathonId,
    ownerId,
    name: 'Alpha Squad',
    description: 'Building something useful',
    objectives: 'Win cleanly',
    targetSize: 4,
    requiredRoles: ['Backend Developer', 'Frontend Developer', 'UI/UX Designer'],
    requiredSkills: ['TypeScript', 'React', 'Figma'],
    isOpen: true,
    createdAt: new Date(now - 10_000),
    updatedAt: new Date(now - 5_000),
  };

  const profiles = new Map<string, DeveloperProfile>([
    [ownerId, makeProfileRow(ownerId, 'Owner Alice', ['TypeScript'], ['Backend Developer'])],
    [memberSenderId, makeProfileRow(memberSenderId, 'Member Bob', ['JavaScript'], ['Frontend Developer'])],
    [bystanderMemberId, makeProfileRow(bystanderMemberId, 'Member Grace', ['Python'], ['Data Scientist'])],
    [invitedUserCId, makeProfileRow(invitedUserCId, 'Candidate Carol', ['Figma'], ['UI/UX Designer'])],
    [invitedUserDId, makeProfileRow(invitedUserDId, 'Candidate Dan', ['Go'], ['Backend Developer'])],
    [expiredUserId, makeProfileRow(expiredUserId, 'Expired Eve', ['Rust'], ['Systems Engineer'])],
    [declinedUserId, makeProfileRow(declinedUserId, 'Declined Frank', ['Java'], ['Backend Developer'])],
  ]);

  const members = [
    { id: 'm-1', teamId, hackathonId, userId: ownerId, role: 'owner' as const, joinedAt: new Date(now - 9_000) },
    { id: 'm-2', teamId, hackathonId, userId: memberSenderId, role: 'member' as const, joinedAt: new Date(now - 8_000) },
    { id: 'm-3', teamId, hackathonId, userId: bystanderMemberId, role: 'member' as const, joinedAt: new Date(now - 7_000) },
  ];

  const invitations: TeamInvitation[] = [
    {
      id: 'inv-owner-to-c',
      teamId,
      hackathonId,
      senderId: ownerId,
      recipientId: invitedUserCId,
      message: 'Private owner invitation for Carol',
      status: 'pending',
      expiresAt: future,
      respondedAt: null,
      createdAt: new Date(now - 3_000),
      updatedAt: new Date(now - 3_000),
    },
    {
      id: 'inv-bob-to-d',
      teamId,
      hackathonId,
      senderId: memberSenderId,
      recipientId: invitedUserDId,
      message: 'Invitation sent by Bob to Dan',
      status: 'pending',
      expiresAt: future,
      respondedAt: null,
      createdAt: new Date(now - 2_000),
      updatedAt: new Date(now - 2_000),
    },
    {
      id: 'inv-owner-to-bob',
      teamId,
      hackathonId,
      senderId: ownerId,
      recipientId: memberSenderId,
      message: 'Pending invite addressed to Bob',
      status: 'pending',
      expiresAt: future,
      respondedAt: null,
      createdAt: new Date(now - 1_000),
      updatedAt: new Date(now - 1_000),
    },
    {
      id: 'inv-expired',
      teamId,
      hackathonId,
      senderId: ownerId,
      recipientId: expiredUserId,
      message: 'Already expired invite',
      status: 'pending',
      expiresAt: past,
      respondedAt: null,
      createdAt: new Date(now - 20_000),
      updatedAt: new Date(now - 20_000),
    },
    {
      id: 'inv-declined',
      teamId,
      hackathonId,
      senderId: ownerId,
      recipientId: declinedUserId,
      message: 'Already declined invite',
      status: 'declined',
      expiresAt: future,
      respondedAt: new Date(now - 1_500),
      createdAt: new Date(now - 15_000),
      updatedAt: new Date(now - 1_500),
    },
  ];

  const schema = await import('../src/db/schema');
  const dbModule = await import('../src/db');
  const rateLimit = await import('../src/middleware/publicRateLimit');
  const { signAuthToken } = await import('../src/teams/auth');
  Object.defineProperty(rateLimit, 'consumePublicRateLimit', {
    value: async () => ({ limit: 100, remaining: 99, resetAt: 0, limited: false }),
  });
  const dialect = new PgDialect();
  const capturedInvitationQueries: Array<{ sql: string; params: unknown[] }> = [];

  const fakeDb = {
    select: () => ({
      from: (table: unknown) => {
        if (table === schema.teamMembers) {
          return {
            where: async (condition: unknown) => {
              const query = parseWhereSql(dialect, condition);
              return members
                .filter((m) => query.params.includes(m.teamId) && query.params.includes(m.userId))
                .map((m) => ({ id: m.id, role: m.role }));
            },
            innerJoin: () => ({
              where: async (condition: unknown) => {
                const query = parseWhereSql(dialect, condition);
                return members
                  .filter((m) => query.params.includes(m.teamId))
                  .map((m) => ({
                    userId: m.userId,
                    role: m.role,
                    joinedAt: m.joinedAt,
                    profile: profiles.get(m.userId)!,
                  }));
              },
            }),
          };
        }

        if (table === schema.teams) {
          return {
            where: (condition: unknown) => ({
              limit: async (n: number) => {
                const query = parseWhereSql(dialect, condition);
                return query.params.includes(team.id) ? [team].slice(0, n) : [];
              },
            }),
          };
        }

        if (table === schema.hackathons) {
          return {
            where: (condition: unknown) => ({
              limit: async (n: number) => {
                const query = parseWhereSql(dialect, condition);
                if (!query.params.includes(hackathonId)) return [];
                return [
                  {
                    id: hackathonId,
                    slug: 'alpha-hack',
                    title: 'Alpha Hack',
                    themes: ['AI'],
                    mode: 'online',
                    status: 'open',
                    eligibility: 'open',
                    registrationDeadline: future,
                    sourceUrl: 'https://example.com/alpha-hack',
                  },
                ].slice(0, n);
              },
            }),
          };
        }

        if (table === schema.teamInvitations) {
          return {
            leftJoin: () => ({
              where: (condition: unknown) => {
                const query = parseWhereSql(dialect, condition);
                capturedInvitationQueries.push(query);
                const nowMs = Date.now();
                const hasParticipantScope =
                  query.sql.includes('"team_invitations"."sender_id"') &&
                  query.sql.includes('"team_invitations"."recipient_id"');
                // Extract the viewerId bound to the sender/recipient OR clause.
                const scopedViewerId = hasParticipantScope ? String(query.params[query.params.length - 1]) : null;
                return {
                  orderBy: async () => {
                    return invitations
                      .filter((inv) => {
                        if (!query.params.includes(inv.teamId)) return false;
                        if (inv.status !== 'pending') return false;
                        if (inv.expiresAt.getTime() <= nowMs) return false;
                        if (scopedViewerId !== null) {
                          return inv.senderId === scopedViewerId || inv.recipientId === scopedViewerId;
                        }
                        return true;
                      })
                      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
                      .map((inv) => ({
                        id: inv.id,
                        recipientId: inv.recipientId,
                        message: inv.message,
                        status: inv.status,
                        expiresAt: inv.expiresAt,
                        createdAt: inv.createdAt,
                        recipientName: profiles.get(inv.recipientId)?.displayName ?? null,
                      }));
                  },
                };
              },
            }),
          };
        }

        throw new Error('Unexpected table queried in test fakeDb');
      },
    }),
  };

  Object.defineProperty(dbModule, 'db', { value: fakeDb });

  const { server } = await import('../src/server');
  if (!server.listening) await once(server, 'listening');
  const base = 'http://127.0.0.1:' + (server.address() as AddressInfo).port;

  const authHeader = (userId: string, email: string) => ({
    authorization: `Bearer ${signAuthToken(userId, email)}`,
  });

  try {
    // 1. Unauthenticated request is rejected
    const unauthRes = await fetch(`${base}/api/teams/${teamId}`);
    assert.equal(unauthRes.status, 401);

    // 2. Non-member cannot view team or invitations
    const nonMemberRes = await fetch(`${base}/api/teams/${teamId}`, {
      headers: authHeader(invitedUserCId, 'carol@example.com'),
    });
    assert.equal(nonMemberRes.status, 404);
    assert.deepEqual(await nonMemberRes.json(), { error: 'Team not found.' });

    // 3. Team owner sees all active pending invitations (not expired or declined)
    capturedInvitationQueries.length = 0;
    const ownerRes = await fetch(`${base}/api/teams/${teamId}`, {
      headers: authHeader(ownerId, 'alice@example.com'),
    });
    assert.equal(ownerRes.status, 200);
    const ownerBody = await ownerRes.json();
    assert.equal(ownerBody.team.id, teamId);
    assert.equal(ownerBody.hackathon.id, hackathonId);
    assert.equal(ownerBody.members.length, 3);
    assert.deepEqual(
      ownerBody.pendingInvitations.map((i: { id: string }) => i.id),
      ['inv-owner-to-bob', 'inv-bob-to-d', 'inv-owner-to-c']
    );
    assert.equal(capturedInvitationQueries.length, 1);
    assert.equal(capturedInvitationQueries[0].sql.includes('"team_invitations"."sender_id"'), false);
    assert.equal(capturedInvitationQueries[0].sql.includes('"team_invitations"."recipient_id"'), false);

    // 4. Regular member who sent/received some invitations sees ONLY their own, never others'
    capturedInvitationQueries.length = 0;
    const memberRes = await fetch(`${base}/api/teams/${teamId}`, {
      headers: authHeader(memberSenderId, 'bob@example.com'),
    });
    assert.equal(memberRes.status, 200);
    const memberBody = await memberRes.json();
    assert.equal(memberBody.team.id, teamId);
    assert.equal(memberBody.hackathon.id, hackathonId);
    assert.equal(memberBody.members.length, 3);
    assert.deepEqual(memberBody.skillGap, ownerBody.skillGap);
    assert.deepEqual(
      memberBody.pendingInvitations.map((i: { id: string }) => i.id),
      ['inv-owner-to-bob', 'inv-bob-to-d']
    );
    const memberJson = JSON.stringify(memberBody.pendingInvitations);
    assert.equal(memberJson.includes(invitedUserCId), false);
    assert.equal(memberJson.includes('Private owner invitation for Carol'), false);
    assert.equal(memberJson.includes('Candidate Carol'), false);
    assert.equal(capturedInvitationQueries.length, 1);
    assert.match(
      capturedInvitationQueries[0].sql,
      /"team_invitations"\."sender_id" = \$\d+ or "team_invitations"\."recipient_id" = \$\d+/
    );
    assert.equal(capturedInvitationQueries[0].params.includes(memberSenderId), true);

    // 5. Regular member unrelated to any invitation receives an empty pendingInvitations array
    capturedInvitationQueries.length = 0;
    const bystanderRes = await fetch(`${base}/api/teams/${teamId}`, {
      headers: authHeader(bystanderMemberId, 'grace@example.com'),
    });
    assert.equal(bystanderRes.status, 200);
    const bystanderBody = await bystanderRes.json();
    assert.equal(bystanderBody.team.id, teamId);
    assert.equal(bystanderBody.hackathon.id, hackathonId);
    assert.equal(bystanderBody.members.length, 3);
    assert.deepEqual(bystanderBody.skillGap, ownerBody.skillGap);
    assert.deepEqual(bystanderBody.pendingInvitations, []);
    assert.equal(capturedInvitationQueries.length, 1);
    assert.match(
      capturedInvitationQueries[0].sql,
      /"team_invitations"\."sender_id" = \$\d+ or "team_invitations"\."recipient_id" = \$\d+/
    );
    assert.equal(capturedInvitationQueries[0].params.includes(bystanderMemberId), true);

    // 6. Skill-gap endpoint continues working for regular members without exposing invitations
    const skillGapRes = await fetch(`${base}/api/teams/${teamId}/skill-gap`, {
      headers: authHeader(bystanderMemberId, 'grace@example.com'),
    });
    assert.equal(skillGapRes.status, 200);
    const skillGapBody = await skillGapRes.json();
    assert.deepEqual(skillGapBody.analysis, ownerBody.skillGap);
    assert.equal('pendingInvitations' in skillGapBody, false);
  } finally {
    await new Promise<void>((resolve, reject) => server.close((error) => (error ? reject(error) : resolve())));
  }

  console.log('Team detail invitation authorization tests passed.');
}
