import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { once } from 'node:events';
import type { AddressInfo } from 'node:net';
import { PgDialect } from 'drizzle-orm/pg-core';
import type { DeveloperProfile } from '../src/db/schema';

const TEAM_ID = '11111111-1111-4111-8111-111111111111';
const HACKATHON_ID = '22222222-2222-4222-8222-222222222222';
const OWNER_ID = '33333333-3333-4333-8333-333333333333';
const MEMBER_ID = '44444444-4444-4444-8444-444444444444';
const OTHER_MEMBER_ID = '55555555-5555-4555-8555-555555555555';
const RECIPIENT_A_ID = '66666666-6666-4666-8666-666666666666';
const RECIPIENT_B_ID = '77777777-7777-4777-8777-777777777777';
const OUTSIDER_ID = '88888888-8888-4888-8888-888888888888';
const AVAILABLE_CANDIDATE_ID = '99999999-9999-4999-8999-999999999999';
const INVITE_A_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const INVITE_B_ID = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const INVITE_DECLINED_ID = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';

function makeProfile(userId: string, displayName: string, skills: string[]): DeveloperProfile {
  const now = new Date('2026-01-15T00:00:00.000Z');
  return {
    id: userId,
    userId,
    displayName,
    bio: null,
    avatarUrl: null,
    languages: skills,
    frameworks: [],
    databases: [],
    tools: [],
    domains: ['Web'],
    experienceLevel: 'intermediate',
    preferredRoles: ['Frontend Developer'],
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

if (!process.env.HACKRADAR_TEAM_DETAIL_INVITES_TEST_CHILD) {
  execFileSync(process.execPath, ['-r', 'ts-node/register', __filename], {
    stdio: 'inherit',
    env: {
      ...process.env,
      HACKRADAR_TEAM_DETAIL_INVITES_TEST_CHILD: '1',
      PORT: '0',
      LOCAL_SCHEDULER: 'false',
      TEAM_AUTH_SECRET: 'team-detail-invites-test-secret',
    },
  });
} else {
  void run().catch((error: unknown) => {
    console.error(error);
    process.exitCode = 1;
  });
}

async function run(): Promise<void> {
  const dialect = new PgDialect();
  const joinedAt = new Date('2026-02-01T00:00:00.000Z');
  const createdAt = new Date('2026-03-01T12:00:00.000Z');
  const expiresAt = new Date('2026-03-08T12:00:00.000Z');

  const team = {
    id: TEAM_ID,
    hackathonId: HACKATHON_ID,
    ownerId: OWNER_ID,
    name: 'Radar Builders',
    description: 'Ship a matching demo',
    objectives: 'Cover frontend and backend',
    targetSize: 4,
    requiredRoles: ['Frontend Developer', 'Backend Developer'],
    requiredSkills: ['TypeScript', 'PostgreSQL'],
    isOpen: true,
    createdAt: joinedAt,
    updatedAt: joinedAt,
  };

  const memberships = [
    { id: 'm-owner', teamId: TEAM_ID, userId: OWNER_ID, role: 'owner' as const, joinedAt },
    { id: 'm-member', teamId: TEAM_ID, userId: MEMBER_ID, role: 'member' as const, joinedAt },
    { id: 'm-other', teamId: TEAM_ID, userId: OTHER_MEMBER_ID, role: 'member' as const, joinedAt },
    { id: 'm-recipient', teamId: TEAM_ID, userId: RECIPIENT_A_ID, role: 'member' as const, joinedAt },
  ];

  const profiles = new Map<string, DeveloperProfile>([
    [OWNER_ID, makeProfile(OWNER_ID, 'Owner Ada', ['TypeScript'])],
    [MEMBER_ID, makeProfile(MEMBER_ID, 'Member Ben', ['PostgreSQL'])],
    [OTHER_MEMBER_ID, makeProfile(OTHER_MEMBER_ID, 'Member Cleo', ['Python'])],
    [RECIPIENT_A_ID, makeProfile(RECIPIENT_A_ID, 'Invitee Dana', ['Go'])],
    [RECIPIENT_B_ID, makeProfile(RECIPIENT_B_ID, 'Invitee Evan', ['Rust'])],
    [OUTSIDER_ID, makeProfile(OUTSIDER_ID, 'Outsider', ['Rust'])],
    [AVAILABLE_CANDIDATE_ID, makeProfile(AVAILABLE_CANDIDATE_ID, 'Available Candidate', ['Rust'])],
  ]);

  const invitations = [
    {
      id: INVITE_A_ID,
      teamId: TEAM_ID,
      hackathonId: HACKATHON_ID,
      senderId: OWNER_ID,
      recipientId: RECIPIENT_A_ID,
      message: 'Owner invite for Dana',
      status: 'pending' as const,
      expiresAt,
      createdAt,
      recipientName: 'Invitee Dana',
    },
    {
      id: INVITE_B_ID,
      teamId: TEAM_ID,
      hackathonId: HACKATHON_ID,
      senderId: MEMBER_ID,
      recipientId: RECIPIENT_B_ID,
      message: 'Member invite for Evan',
      status: 'pending' as const,
      expiresAt,
      createdAt: new Date('2026-03-02T12:00:00.000Z'),
      recipientName: 'Invitee Evan',
    },
    {
      // Evan previously declined an invitation from this same team (owner-sent).
      id: INVITE_DECLINED_ID,
      teamId: TEAM_ID,
      hackathonId: HACKATHON_ID,
      senderId: OWNER_ID,
      recipientId: OUTSIDER_ID,
      message: 'Owner invite outsider declined',
      status: 'declined' as const,
      expiresAt,
      createdAt,
      recipientName: 'Outsider',
    },
  ];

  const hackathon = {
    id: HACKATHON_ID,
    slug: 'radar-hack',
    title: 'Radar Hack',
    themes: ['Web'],
    mode: 'online' as const,
    status: 'open' as const,
    eligibility: 'open' as const,
    registrationDeadline: new Date('2026-04-01T00:00:00.000Z'),
    sourceUrl: 'https://example.com/radar-hack',
  };

  const dbModule = await import('../src/db');
  const schema = await import('../src/db/schema');
  const rateLimit = await import('../src/middleware/publicRateLimit');
  Object.defineProperty(rateLimit, 'consumePublicRateLimit', {
    value: async () => ({ limit: 100, remaining: 99, resetAt: 0, limited: false }),
  });

  const fakeDb = {
    update: () => ({
      set: () => ({
        where: async () => [],
      }),
    }),
    select: (projection?: Record<string, unknown>) => {
      let table: unknown;
      const builder: {
        from: (nextTable: unknown) => typeof builder;
        innerJoin: () => typeof builder;
        leftJoin: () => typeof builder;
        where: (condition: Parameters<PgDialect['sqlToQuery']>[0]) => typeof builder;
        orderBy: () => typeof builder;
        limit: () => typeof builder;
        then: Promise<unknown[]>['then'];
      } = {
        from(nextTable) {
          table = nextTable;
          return builder;
        },
        innerJoin() {
          return builder;
        },
        leftJoin() {
          return builder;
        },
        where(condition) {
          const query = dialect.sqlToQuery(condition);
          builder.then = (resolve, reject) => Promise.resolve(execute(table, projection, query.params)).then(resolve, reject);
          return builder;
        },
        orderBy() {
          return builder;
        },
        limit() {
          return builder;
        },
        then(resolve, reject) {
          return Promise.resolve(execute(table, projection, [])).then(resolve, reject);
        },
      };
      return builder;
    },
  };

  function execute(table: unknown, projection: Record<string, unknown> | undefined, params: unknown[]): unknown[] {
    if (table === schema.developerProfiles) {
      if (!projection && params.length > 1) return Array.from(profiles.values());
      const profile = profiles.get(String(params[0] ?? ''));
      return profile ? [profile] : [];
    }
    if (table === schema.teamMembers) {
      if (projection && 'count' in projection) {
        return [{ count: memberships.filter((row) => row.teamId === String(params[0] ?? '')).length }];
      }
      if (projection && 'profile' in projection) {
        return memberships
          .filter((row) => row.teamId === TEAM_ID)
          .map((row) => ({
            userId: row.userId,
            role: row.role,
            joinedAt: row.joinedAt,
            profile: profiles.get(row.userId),
          }));
      }
      if (projection && 'userId' in projection) {
        return memberships
          .filter(() => String(params[0] ?? '') === HACKATHON_ID)
          .map((row) => ({ userId: row.userId }));
      }
      if (projection && 'teamId' in projection) {
        return memberships
          .filter((row) => row.userId === String(params[0] ?? '') && String(params[1] ?? '') === HACKATHON_ID)
          .map((row) => ({ teamId: row.teamId }));
      }
      const teamId = String(params[0] ?? '');
      const userId = String(params[1] ?? '');
      return memberships
        .filter((row) => row.teamId === teamId && row.userId === userId)
        .map((row) => ({ id: row.id, role: row.role }));
    }
    if (table === schema.teams) {
      return String(params[0] ?? '') === TEAM_ID ? [team] : [];
    }
    if (table === schema.teamInvitations) {
      if (projection && 'recipientId' in projection && params.includes('declined')) {
        const hackathonId = String(params[0] ?? '');
        const teamIds = params.slice(1, -1).map(String);
        return invitations
          .filter((row) => row.hackathonId === hackathonId && teamIds.includes(row.teamId) && row.status === 'declined')
          .map((row) => ({ recipientId: row.recipientId }));
      }
      if (params.includes('declined')) {
        const [teamId, recipientId] = [String(params[0] ?? ''), String(params[1] ?? '')];
        return invitations
          .filter((row) => row.teamId === teamId && row.recipientId === recipientId && row.status === 'declined')
          .map((row) => ({ id: row.id }));
      }
      // Pending-guard queries pass (teamId, recipientId, 'pending'); the
      // team-detail query passes (teamId, 'pending', expiresAt) and filters in JS.
      const pendingRows = params.length >= 3 && params[2] === 'pending'
        ? invitations.filter((row) => row.teamId === TEAM_ID && row.status === 'pending' && row.recipientId === String(params[1]))
        : invitations.filter((row) => row.teamId === TEAM_ID && row.status === 'pending');
      return pendingRows
        .map((row) => ({
          id: row.id,
          senderId: row.senderId,
          recipientId: row.recipientId,
          message: row.message,
          status: row.status,
          expiresAt: row.expiresAt,
          createdAt: row.createdAt,
          recipientName: row.recipientName,
        }));
    }
    if (table === schema.hackathons) {
      return String(params[0] ?? '') === HACKATHON_ID ? [hackathon] : [];
    }
    return [];
  }

  Object.defineProperty(dbModule, 'db', { value: fakeDb });

  const { getTeamDetails, listEligibleCandidates, sendTeamInvitation } = await import('../src/teams/service');
  const { signAuthToken } = await import('../src/teams/auth');

  team.isOpen = false;
  await assert.rejects(
    sendTeamInvitation({
      teamId: TEAM_ID,
      senderId: OWNER_ID,
      recipientId: OUTSIDER_ID,
      message: 'Please join our team',
    }),
    (error: unknown) => error instanceof Error && error.message === 'This team is not accepting invitations.' &&
      'statusCode' in error && error.statusCode === 409,
  );
  team.isOpen = true;

  // #317: a declined invitation is team-sticky — neither the original sender
  // nor another member of the same team can re-invite the developer.
  team.targetSize = 10;
  for (const senderId of [OWNER_ID, MEMBER_ID]) {
    await assert.rejects(
      sendTeamInvitation({
        teamId: TEAM_ID,
        senderId,
        recipientId: OUTSIDER_ID,
        message: 'Please join our team',
      }),
      (error: unknown) => error instanceof Error && error.message === 'This developer already declined an invitation from this team.' &&
        'statusCode' in error && error.statusCode === 409,
    );
  }

  const eligibleCandidates = await listEligibleCandidates(OWNER_ID, hackathon);
  assert.equal(eligibleCandidates.some((candidate) => candidate.userId === OUTSIDER_ID), false);
  assert.equal(eligibleCandidates.some((candidate) => candidate.userId === AVAILABLE_CANDIDATE_ID), true);

  const ownerDetails = await getTeamDetails(TEAM_ID, OWNER_ID);
  assert.ok(ownerDetails);
  assert.equal(ownerDetails.team.id, TEAM_ID);
  assert.equal(ownerDetails.members.length, 4);
  assert.equal(ownerDetails.hackathon?.id, HACKATHON_ID);
  assert.equal(ownerDetails.pendingInvitations.length, 2);
  assert.deepEqual(
    ownerDetails.pendingInvitations.map((invitation) => invitation.id).sort(),
    [INVITE_A_ID, INVITE_B_ID]
  );
  for (const invitation of ownerDetails.pendingInvitations) {
    assert.ok(invitation.recipientId);
    assert.ok(invitation.message);
    assert.equal(invitation.status, 'pending');
    assert.ok(invitation.expiresAt);
    assert.ok(invitation.createdAt);
    assert.equal('senderId' in invitation, false);
  }

  const memberDetails = await getTeamDetails(TEAM_ID, MEMBER_ID);
  assert.ok(memberDetails);
  assert.equal(memberDetails.team.name, 'Radar Builders');
  assert.equal(memberDetails.members.length, 4);
  assert.equal(memberDetails.pendingInvitations.length, 1);
  assert.equal(memberDetails.pendingInvitations[0]?.id, INVITE_B_ID);
  assert.equal(memberDetails.pendingInvitations[0]?.recipientId, RECIPIENT_B_ID);
  assert.equal(memberDetails.pendingInvitations[0]?.message, 'Member invite for Evan');
  assert.equal(
    memberDetails.pendingInvitations.some((invitation) => invitation.recipientId === RECIPIENT_A_ID),
    false
  );
  assert.equal(
    memberDetails.pendingInvitations.some((invitation) => invitation.message === 'Owner invite for Dana'),
    false
  );

  const otherMemberDetails = await getTeamDetails(TEAM_ID, OTHER_MEMBER_ID);
  assert.ok(otherMemberDetails);
  assert.deepEqual(otherMemberDetails.pendingInvitations, []);
  assert.equal(otherMemberDetails.members.length, 4);
  assert.equal(otherMemberDetails.team.requiredSkills.includes('TypeScript'), true);

  const recipientDetails = await getTeamDetails(TEAM_ID, RECIPIENT_A_ID);
  assert.ok(recipientDetails);
  assert.equal(recipientDetails.pendingInvitations.length, 1);
  assert.equal(recipientDetails.pendingInvitations[0]?.id, INVITE_A_ID);
  assert.equal(recipientDetails.pendingInvitations[0]?.recipientId, RECIPIENT_A_ID);
  assert.equal(recipientDetails.pendingInvitations[0]?.message, 'Owner invite for Dana');
  assert.equal(
    recipientDetails.pendingInvitations.some((invitation) => invitation.id === INVITE_B_ID),
    false
  );

  const outsiderDetails = await getTeamDetails(TEAM_ID, OUTSIDER_ID);
  assert.equal(outsiderDetails, null);

  const { server } = await import('../src/server');
  if (!server.listening) await once(server, 'listening');
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;

  const request = async (userId: string | null, email: string) => {
    const headers: Record<string, string> = {};
    if (userId) headers.Authorization = `Bearer ${signAuthToken(userId, email)}`;
    const response = await fetch(`${base}/api/teams/${TEAM_ID}`, { headers });
    return { status: response.status, body: await response.json() as Record<string, unknown> };
  };

  try {
    const unauthenticated = await request(null, '');
    assert.equal(unauthenticated.status, 401);

    const outsider = await request(OUTSIDER_ID, 'outsider@example.com');
    assert.equal(outsider.status, 404);

    for (const [senderId, email] of [[OWNER_ID, 'owner@example.com'], [MEMBER_ID, 'member@example.com']]) {
      const inviteResponse = await fetch(`${base}/api/invitations`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${signAuthToken(senderId, email)}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ teamId: TEAM_ID, recipientId: OUTSIDER_ID, message: 'Please join our team' }),
      });
      assert.equal(inviteResponse.status, 409);
      assert.equal(
        (await inviteResponse.json() as { error: string }).error,
        'This developer already declined an invitation from this team.',
      );
    }

    const ownerResponse = await request(OWNER_ID, 'owner@example.com');
    assert.equal(ownerResponse.status, 200);
    const ownerBody = ownerResponse.body as {
      team: { id: string; name: string; requiredSkills: string[] };
      members: Array<{ role: string; profile: { userId: string } }>;
      pendingInvitations: Array<{
        id: string;
        recipientId: string;
        message: string | null;
        status: string;
        expiresAt: string;
        createdAt: string;
      }>;
      skillGap: { requiredSkills: string[]; missingSkills: string[]; coveragePercentage: number };
      hackathon: { id: string };
    };
    assert.equal(ownerBody.team.id, TEAM_ID);
    assert.equal(ownerBody.team.name, 'Radar Builders');
    assert.equal(ownerBody.members.length, 4);
    assert.equal(ownerBody.hackathon.id, HACKATHON_ID);
    assert.deepEqual(ownerBody.team.requiredSkills, ['TypeScript', 'PostgreSQL']);
    assert.equal(ownerBody.skillGap.requiredSkills.includes('TypeScript'), true);
    assert.equal(typeof ownerBody.skillGap.coveragePercentage, 'number');
    assert.equal(ownerBody.pendingInvitations.length, 2);
    const ownerInvite = ownerBody.pendingInvitations.find((invitation) => invitation.id === INVITE_A_ID);
    assert.ok(ownerInvite);
    assert.equal(ownerInvite.recipientId, RECIPIENT_A_ID);
    assert.equal(ownerInvite.message, 'Owner invite for Dana');
    assert.equal(ownerInvite.status, 'pending');
    assert.ok(ownerInvite.expiresAt);
    assert.ok(ownerInvite.createdAt);

    const memberResponse = await request(MEMBER_ID, 'member@example.com');
    assert.equal(memberResponse.status, 200);
    const memberBody = memberResponse.body as typeof ownerBody;
    assert.equal(memberBody.team.id, TEAM_ID);
    assert.equal(memberBody.members.length, 4);
    assert.equal(memberBody.skillGap.requiredSkills.includes('PostgreSQL'), true);
    assert.equal(memberBody.pendingInvitations.length, 1);
    assert.equal(memberBody.pendingInvitations[0]?.id, INVITE_B_ID);
    assert.equal(memberBody.pendingInvitations[0]?.recipientId, RECIPIENT_B_ID);
    const leaked = JSON.stringify(memberBody.pendingInvitations);
    assert.equal(leaked.includes(RECIPIENT_A_ID), false);
    assert.equal(leaked.includes('Owner invite for Dana'), false);
    assert.equal(leaked.includes(INVITE_A_ID), false);

    const otherMemberResponse = await request(OTHER_MEMBER_ID, 'cleo@example.com');
    assert.equal(otherMemberResponse.status, 200);
    const otherMemberBody = otherMemberResponse.body as typeof ownerBody;
    assert.deepEqual(otherMemberBody.pendingInvitations, []);
    assert.equal(otherMemberBody.members.length, 4);
    assert.equal(otherMemberBody.team.name, 'Radar Builders');
    assert.equal(typeof otherMemberBody.skillGap.coveragePercentage, 'number');
    const otherPending = JSON.stringify(otherMemberBody.pendingInvitations);
    assert.equal(otherPending.includes(RECIPIENT_A_ID), false);
    assert.equal(otherPending.includes(RECIPIENT_B_ID), false);
    assert.equal(otherPending.includes('Owner invite for Dana'), false);
    assert.equal(otherPending.includes('Member invite for Evan'), false);

    const recipientResponse = await request(RECIPIENT_A_ID, 'dana@example.com');
    assert.equal(recipientResponse.status, 200);
    const recipientBody = recipientResponse.body as typeof ownerBody;
    assert.equal(recipientBody.pendingInvitations.length, 1);
    assert.equal(recipientBody.pendingInvitations[0]?.id, INVITE_A_ID);
    assert.equal(recipientBody.pendingInvitations[0]?.message, 'Owner invite for Dana');
    assert.equal(JSON.stringify(recipientBody.pendingInvitations).includes(INVITE_B_ID), false);
    assert.equal(recipientBody.members.length, 4);
    assert.equal(typeof recipientBody.skillGap.coveragePercentage, 'number');

    console.log('Team detail pending invitation visibility tests passed.');
  } finally {
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
}
