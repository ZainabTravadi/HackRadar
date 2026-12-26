import assert from 'node:assert/strict';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { signAuthToken } from '../src/teams/auth';
import { handleTeamRoute, type TeamRouteDependencies } from '../src/api/teamRoutes';
import { assertEligibilityConfirmed, isRequesterEligibleForEvent, type HackathonEventInfo } from '../src/teams/service';

const restrictedEvent: HackathonEventInfo = {
  id: '11111111-1111-4111-8111-111111111111',
  slug: 'restricted-event',
  title: 'Restricted Event',
  themes: ['AI'],
  mode: 'online',
  status: 'upcoming',
  eligibility: 'student_only',
  registrationDeadline: null,
  sourceUrl: 'https://example.test/event',
};
const openEvent: HackathonEventInfo = { ...restrictedEvent, eligibility: 'open' };

const profile = {
  id: '22222222-2222-4222-8222-222222222222',
  userId: '33333333-3333-4333-8333-333333333333',
  displayName: 'Test Developer',
  bio: null,
  avatarUrl: null,
  languages: ['TypeScript'],
  frameworks: [],
  databases: [],
  tools: [],
  domains: [],
  experienceLevel: 'intermediate' as const,
  preferredRoles: ['Frontend'],
  collaborationStyle: null,
  availability: 'flexible' as const,
  participationMode: 'online' as const,
  githubUsername: null,
  githubUrl: null,
  githubSummary: null,
  isPublic: true,
  openToMatching: true,
  eligibleHackathons: [] as string[],
  updatedAt: new Date('2026-01-01T00:00:00.000Z'),
};

function dependencies(eligible = false): TeamRouteDependencies {
  return {
    getProfileByUserId: async () => ({ ...profile, eligibleHackathons: eligible ? [restrictedEvent.id] : [] }) as never,
    getHackathonByIdOrSlug: async (ref) => ref === 'open-event' ? openEvent : restrictedEvent,
    confirmEligibility: async () => 1,
    assertRequesterEligibleForEvent: async (_userId, event) => {
      if (!isRequesterEligibleForEvent(event, eligible ? [restrictedEvent.id] : [])) {
        throw Object.assign(new Error('Confirm your eligibility for this hackathon before continuing.'), { statusCode: 403 });
      }
    },
    createTeamWithOwner: async () => ({ id: 'team-1' }) as never,
    listEligibleCandidates: async () => [],
    sendTeamInvitation: async () => ({ id: 'invitation-1' }) as never,
  };
}

async function request(path: string, method: string, body: unknown, deps: TeamRouteDependencies) {
  const token = signAuthToken(profile.userId, 'test@example.com');
  const req = { method, headers: { authorization: `Bearer ${token}` } } as unknown as IncomingMessage;
  const res = {} as ServerResponse;
  const captured: { response?: { status: number; body: unknown } } = {};
  const handled = await handleTeamRoute(
    req,
    res,
    new URL(`http://localhost${path}`),
    undefined,
    (_res, status, payload) => { captured.response = { status, body: payload }; },
    async () => body,
    deps,
  );
  assert.equal(handled, true);
  assert.ok(captured.response);
  return captured.response;
}

assert.equal(isRequesterEligibleForEvent(restrictedEvent, []), false);
assert.equal(isRequesterEligibleForEvent(restrictedEvent, [restrictedEvent.id]), true);
assert.equal(isRequesterEligibleForEvent(openEvent, []), true);
for (const eligibility of ['regional', 'invite_only'] as const) {
  assert.equal(isRequesterEligibleForEvent({ ...restrictedEvent, eligibility }, []), false);
  assert.equal(isRequesterEligibleForEvent({ ...restrictedEvent, eligibility }, [restrictedEvent.id]), true);
}
assert.throws(() => assertEligibilityConfirmed(restrictedEvent, []), (error: unknown) =>
  error instanceof Error && 'statusCode' in error && error.statusCode === 403);
assert.doesNotThrow(() => assertEligibilityConfirmed(restrictedEvent, [restrictedEvent.id]));
assert.doesNotThrow(() => assertEligibilityConfirmed(openEvent, []));

async function run() {
  let profilelessCreateCalls = 0;
  const profilelessCreate = await request('/api/teams', 'POST', { hackathonSlug: 'restricted-event', name: 'Test Team' }, {
    ...dependencies(true),
    getProfileByUserId: async () => null,
    createTeamWithOwner: async () => { profilelessCreateCalls += 1; return { id: 'team-1' } as never; },
  });
  assert.equal(profilelessCreate.status, 400);
  assert.deepEqual(profilelessCreate.body, { error: 'Please complete your developer profile first.' });
  assert.equal(profilelessCreateCalls, 0);

  let createCalls = 0;
  const unconfirmedCreate = await request('/api/teams', 'POST', { hackathonSlug: 'restricted-event', name: 'Test Team' }, {
    ...dependencies(false), createTeamWithOwner: async () => { createCalls += 1; return { id: 'team-1' } as never; },
  });
  assert.equal(unconfirmedCreate.status, 403);
  assert.equal(createCalls, 0);

  const confirmedCreate = await request('/api/teams', 'POST', { hackathonSlug: 'restricted-event', name: 'Test Team' }, dependencies(true));
  assert.equal(confirmedCreate.status, 201);
  const openCreate = await request('/api/teams', 'POST', { hackathonSlug: 'open-event', name: 'Open Team' }, dependencies(false));
  assert.equal(openCreate.status, 201);

  let candidateReads = 0;
  const unconfirmedSuggest = await request('/api/teams/suggest', 'POST', { hackathonSlug: 'restricted-event' }, {
    ...dependencies(false), listEligibleCandidates: async () => { candidateReads += 1; return []; },
  });
  assert.equal(unconfirmedSuggest.status, 403);
  assert.equal(candidateReads, 0);
  assert.equal((await request('/api/teams/suggest', 'POST', { hackathonSlug: 'restricted-event' }, dependencies(true))).status, 200);
  assert.equal((await request('/api/teams/suggest', 'POST', { hackathonSlug: 'open-event' }, dependencies(false))).status, 200);

  let recommendationCandidateReads = 0;
  const unconfirmedRecommendations = await request('/api/matching/recommendations?hackathon=restricted-event', 'GET', undefined, {
    ...dependencies(false),
    listEligibleCandidates: async () => { recommendationCandidateReads += 1; return []; },
  });
  assert.equal(unconfirmedRecommendations.status, 200);
  assert.deepEqual((unconfirmedRecommendations.body as { recommendations: unknown[] }).recommendations, []);
  assert.equal(recommendationCandidateReads, 0);
  let confirmedRecommendationCandidateReads = 0;
  const confirmedRecommendations = await request('/api/matching/recommendations?hackathon=restricted-event', 'GET', undefined, {
    ...dependencies(true),
    listEligibleCandidates: async () => { confirmedRecommendationCandidateReads += 1; return []; },
  });
  assert.equal(confirmedRecommendations.status, 200);
  assert.equal(confirmedRecommendationCandidateReads, 1);

  let confirmCalls = 0;
  const missingProfileConfirmation = await request('/api/matching/eligibility?hackathon=restricted-event', 'POST', undefined, {
    ...dependencies(false),
    confirmEligibility: async () => { confirmCalls += 1; return 0; },
  });
  assert.equal(missingProfileConfirmation.status, 400);
  assert.deepEqual(missingProfileConfirmation.body, { error: 'Developer profile required to confirm eligibility.' });
  const existingProfileConfirmation = await request('/api/matching/eligibility?hackathon=restricted-event', 'POST', undefined, {
    ...dependencies(false),
    confirmEligibility: async () => { confirmCalls += 1; return 1; },
  });
  assert.equal(existingProfileConfirmation.status, 200);
  assert.deepEqual(existingProfileConfirmation.body, { confirmed: true });
  assert.equal(confirmCalls, 2);

  const invitationForbidden = await request('/api/invitations', 'POST', {
    teamId: '44444444-4444-4444-8444-444444444444', recipientId: '55555555-5555-4555-8555-555555555555',
  }, {
    ...dependencies(false), sendTeamInvitation: async () => {
      throw Object.assign(new Error('Confirm your eligibility for this hackathon before inviting teammates.'), { statusCode: 403 });
    },
  });
  assert.equal(invitationForbidden.status, 403);
  const invitationCreated = await request('/api/invitations', 'POST', {
    teamId: '44444444-4444-4444-8444-444444444444', recipientId: '55555555-5555-4555-8555-555555555555',
  }, dependencies(true));
  assert.equal(invitationCreated.status, 201);

  console.log('Restricted hackathon eligibility route tests passed.');
}

void run().catch((error: unknown) => { console.error(error); process.exitCode = 1; });
