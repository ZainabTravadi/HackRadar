import assert from 'node:assert/strict';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import test from 'node:test';
import { URL } from 'node:url';
import { handleMentorRoute, type MentorRouteDependencies } from '../src/api/mentorRoutes';
import { MentorRequestError } from '../src/mentors/validation';
import type { MentorProfileDTO, MentorshipRequestDTO, MentorshipSessionDTO } from '../src/mentors/types';

const MENTOR_ID = '11111111-1111-4111-8111-111111111111';
const PARTICIPANT_ID = '22222222-2222-4222-8222-222222222222';
const REQ_ID = '33333333-3333-4333-8333-333333333333';
const SESSION_ID = '44444444-4444-4444-8444-444444444444';

function sendJson(res: ServerResponse, statusCode: number, body: unknown) {
  res.writeHead(statusCode, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify(body));
}

function parseBody(req: IncomingMessage, maxBytes = 64 * 1024): Promise<unknown> {
  return new Promise((resolve, reject) => {
    let raw = '';
    let size = 0;
    req.on('data', (chunk) => {
      size += Buffer.byteLength(chunk);
      if (size > maxBytes) {
        reject(new Error('Request body too large'));
        return;
      }
      raw += chunk;
    });
    req.on('end', () => {
      try {
        resolve(raw ? JSON.parse(raw) : {});
      } catch {
        reject(new Error('Invalid JSON payload'));
      }
    });
    req.on('error', reject);
  });
}

function makeMentor(): MentorProfileDTO {
  return {
    id: 'mp-1',
    userId: MENTOR_ID,
    displayName: 'Sam Mentor',
    headline: 'Backend Architect',
    bio: 'API and DB systems mentor',
    technicalSkills: ['Node.js', 'PostgreSQL'],
    expertiseAreas: ['Backend Architecture'],
    domains: ['SaaS'],
    preferredTopics: ['system design'],
    experienceLevel: 'expert',
    programmingLanguages: ['TypeScript'],
    techStacks: ['MERN', 'PostgreSQL'],
    mentoringFormat: 'video_call',
    spokenLanguages: ['English'],
    timezone: 'UTC',
    availabilitySlots: [{ dayOfWeek: 1, startTime: '10:00', endTime: '14:00' }],
    maxCapacity: 3,
    activeMentorships: 1,
    remainingCapacity: 2,
    capacityStatus: 'available',
    isAcceptingRequests: true,
    isPublic: true,
    reputation: {
      reviewCount: 2,
      completedSessionsCount: 2,
      avgTechnicalRelevance: 5,
      avgCommunicationQuality: 4.5,
      avgHelpfulness: 5,
      avgPracticalRecommendations: 4.5,
      avgOverallRating: 4.8,
    },
    createdAt: '2026-12-01T00:00:00.000Z',
    updatedAt: '2026-12-01T00:00:00.000Z',
  };
}

function makeRequest(status: MentorshipRequestDTO['status'] = 'pending'): MentorshipRequestDTO {
  return {
    id: REQ_ID,
    mentorUserId: MENTOR_ID,
    mentorDisplayName: 'Sam Mentor',
    participantUserId: PARTICIPANT_ID,
    participantDisplayName: 'Pat Builder',
    requirementId: null,
    hackathonId: null,
    teamId: null,
    challengeDescription: 'Need backend architecture review',
    projectContext: null,
    preferredSlots: [{ start: '2026-12-28T11:00:00.000Z', end: '2026-12-28T12:00:00.000Z' }],
    proposedSlots: [],
    selectedSlot: null,
    format: 'video_call',
    status,
    mentorResponseNote: null,
    shareProjectContext: false,
    sessionId: null,
    respondedAt: null,
    createdAt: '2026-12-20T00:00:00.000Z',
    updatedAt: '2026-12-20T00:00:00.000Z',
  };
}

function makeSession(status: MentorshipSessionDTO['status'] = 'scheduled'): MentorshipSessionDTO {
  return {
    id: SESSION_ID,
    requestId: REQ_ID,
    mentorUserId: MENTOR_ID,
    mentorDisplayName: 'Sam Mentor',
    participantUserId: PARTICIPANT_ID,
    participantDisplayName: 'Pat Builder',
    hackathonId: null,
    teamId: null,
    title: 'Backend review',
    scheduledStart: '2026-12-28T11:00:00.000Z',
    scheduledEnd: '2026-12-28T12:00:00.000Z',
    format: 'video_call',
    status,
    meetingLink: 'https://meet.example.com/room',
    agenda: 'Schema review',
    technicalQuestions: ['How to index foreign keys?'],
    referenceLinks: [],
    mentorRecommendations: '',
    actionItems: [],
    sessionNotes: '',
    completedAt: status === 'completed' ? '2026-12-28T12:00:00.000Z' : null,
    myFeedbackSubmitted: false,
    feedbackCount: 0,
    createdAt: '2026-12-20T00:00:00.000Z',
    updatedAt: '2026-12-20T00:00:00.000Z',
  };
}

function makeDeps(overrides: Partial<MentorRouteDependencies> = {}): MentorRouteDependencies {
  return {
    getAuthUser: () => null,
    listPublicMentors: async () => [makeMentor()],
    getPublicMentorByUserId: async () => ({ mentor: makeMentor(), recentFeedback: [] }),
    getMyMentorProfile: async () => makeMentor(),
    upsertMyMentorProfile: async () => makeMentor(),
    listMyRequirements: async () => [],
    createRequirement: async () => {
      throw new Error('unused');
    },
    updateRequirement: async () => {
      throw new Error('unused');
    },
    deleteRequirement: async () => {},
    findMentorMatches: async () => ({ matches: [], excludedUnavailableCount: 0, projectContextTags: [] }),
    listMyRequests: async () => [makeRequest()],
    createMentorshipRequest: async () => makeRequest(),
    respondToMentorshipRequest: async () => ({ request: makeRequest('accepted'), sessionId: SESSION_ID }),
    listMySessions: async () => [makeSession()],
    getSessionDetail: async () => ({ session: makeSession(), feedback: [] }),
    updateSession: async () => makeSession(),
    submitSessionFeedback: async (_userId, _sessionId, input) => ({
      id: 'fb-1',
      sessionId: SESSION_ID,
      reviewerId: PARTICIPANT_ID,
      revieweeId: MENTOR_ID,
      reviewerRole: 'participant',
      ...input,
      comment: input.comment ?? null,
      createdAt: '2026-12-28T13:00:00.000Z',
    }),
    getPersonalAnalytics: async () => {
      throw new Error('unused');
    },
    getPlatformAnalyticsSummary: async () => ({
      totalPublicMentors: 1,
      acceptingMentors: 1,
      totalRequests: 2,
      completedSessions: 1,
      pendingRequests: 1,
      highDemandSkills: [{ skill: 'PostgreSQL', count: 2 }],
      commonChallenges: [{ category: 'Backend & Architecture', count: 2 }],
      satisfaction: {
        reviewCount: 2,
        avgTechnicalRelevance: 5,
        avgCommunicationQuality: 4.5,
        avgHelpfulness: 5,
        avgPracticalRecommendations: 4.5,
        avgOverallRating: 4.8,
      },
    }),
    ...overrides,
  };
}

async function withServer(deps: MentorRouteDependencies, run: (baseUrl: string) => Promise<void>) {
  const srv = createServer((req, res) => {
    const url = new URL(req.url ?? '/', 'http://127.0.0.1');
    void handleMentorRoute(req, res, url, undefined, sendJson, parseBody, deps).then((handled) => {
      if (!handled) sendJson(res, 404, { error: 'Not found' });
    });
  });
  await new Promise<void>((resolve) => srv.listen(0, '127.0.0.1', resolve));
  const address = srv.address();
  assert(address && typeof address === 'object');
  try {
    await run(`http://127.0.0.1:${address.port}`);
  } finally {
    await new Promise<void>((resolve) => srv.close(() => resolve()));
  }
}

test('GET /api/mentors is public and never leaks email fields', async () => {
  await withServer(makeDeps(), async (baseUrl) => {
    const res = await fetch(`${baseUrl}/api/mentors?format=video_call&hasCapacity=true`);
    assert.equal(res.status, 200);
    const body = (await res.json()) as { mentors: Array<Record<string, unknown>> };
    assert.equal(body.mentors.length, 1);
    assert.equal('email' in body.mentors[0], false);
  });
});

test('protected mentorship endpoints return 401 without authentication', async () => {
  await withServer(makeDeps({ getAuthUser: () => null }), async (baseUrl) => {
    const endpoints = [
      { path: '/api/mentors/me', method: 'GET' },
      { path: '/api/mentorship/requirements', method: 'GET' },
      { path: '/api/mentorship/requests', method: 'GET' },
      { path: '/api/mentorship/sessions', method: 'GET' },
      { path: '/api/mentorship/matches', method: 'POST' },
    ];
    for (const ep of endpoints) {
      const res = await fetch(`${baseUrl}${ep.path}`, {
        method: ep.method,
        headers: { 'Content-Type': 'application/json' },
        body: ep.method === 'POST' ? '{}' : undefined,
      });
      assert.equal(res.status, 401, `Expected 401 for ${ep.method} ${ep.path}`);
    }
  });
});

test('PUT /api/mentors/me validates maxCapacity and availability slots', async () => {
  await withServer(
    makeDeps({ getAuthUser: () => ({ userId: MENTOR_ID, email: 'm@example.com', exp: 9999999999 }) }),
    async (baseUrl) => {
      const badCap = await fetch(`${baseUrl}/api/mentors/me`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ displayName: 'Sam', maxCapacity: 0 }),
      });
      assert.equal(badCap.status, 400);

      const badSlot = await fetch(`${baseUrl}/api/mentors/me`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          displayName: 'Sam',
          maxCapacity: 3,
          availabilitySlots: [{ dayOfWeek: 1, startTime: '15:00', endTime: '14:00' }],
        }),
      });
      assert.equal(badSlot.status, 400);
    }
  );
});

test('POST /api/mentorship/requests forwards conflict alternatives on capacity or schedule conflict', async () => {
  await withServer(
    makeDeps({
      getAuthUser: () => ({ userId: PARTICIPANT_ID, email: 'p@example.com', exp: 9999999999 }),
      createMentorshipRequest: async () => {
        throw new MentorRequestError('This mentor has reached their declared mentorship capacity.', 409, {
          alternatives: [{ mentor: { displayName: 'Backup Mentor' }, score: 74 }],
        });
      },
    }),
    async (baseUrl) => {
      const res = await fetch(`${baseUrl}/api/mentorship/requests`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mentorUserId: MENTOR_ID,
          challengeDescription: 'Need database scaling help',
          format: 'video_call',
          preferredSlots: [],
        }),
      });
      assert.equal(res.status, 409);
      const body = (await res.json()) as { error: string; alternatives: unknown[] };
      assert.match(body.error, /capacity/i);
      assert.equal(body.alternatives.length, 1);
    }
  );
});

test('PATCH /api/mentorship/requests/:id supports mentor accept action and validates propose_alternative slots', async () => {
  await withServer(
    makeDeps({
      getAuthUser: () => ({ userId: MENTOR_ID, email: 'm@example.com', exp: 9999999999 }),
    }),
    async (baseUrl) => {
      const badPropose = await fetch(`${baseUrl}/api/mentorship/requests/${REQ_ID}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'propose_alternative', proposedSlots: [] }),
      });
      assert.equal(badPropose.status, 400);

      const accepted = await fetch(`${baseUrl}/api/mentorship/requests/${REQ_ID}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'accept',
          selectedSlot: {
            start: '2026-12-28T11:00:00.000Z',
            end: '2026-12-28T12:00:00.000Z',
          },
          meetingLink: 'https://meet.example.com/room',
        }),
      });
      assert.equal(accepted.status, 200);
      const body = (await accepted.json()) as { sessionId: string };
      assert.equal(body.sessionId, SESSION_ID);
    }
  );
});

test('POST /api/mentorship/sessions/:id/feedback enforces rating bounds and blocks spam comments', async () => {
  await withServer(
    makeDeps({
      getAuthUser: () => ({ userId: PARTICIPANT_ID, email: 'p@example.com', exp: 9999999999 }),
    }),
    async (baseUrl) => {
      const badRating = await fetch(`${baseUrl}/api/mentorship/sessions/${SESSION_ID}/feedback`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          technicalRelevance: 6,
          communicationQuality: 5,
          helpfulness: 5,
          practicalRecommendations: 5,
          overallRating: 5,
        }),
      });
      assert.equal(badRating.status, 400);

      const spamComment = await fetch(`${baseUrl}/api/mentorship/sessions/${SESSION_ID}/feedback`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          technicalRelevance: 5,
          communicationQuality: 5,
          helpfulness: 5,
          practicalRecommendations: 5,
          overallRating: 5,
          comment: 'aaaaaaaaaaaaaa spam',
        }),
      });
      assert.equal(spamComment.status, 400);

      const ok = await fetch(`${baseUrl}/api/mentorship/sessions/${SESSION_ID}/feedback`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          technicalRelevance: 5,
          communicationQuality: 4,
          helpfulness: 5,
          practicalRecommendations: 5,
          overallRating: 5,
          comment: 'Super helpful session on PostgreSQL indexing.',
        }),
      });
      assert.equal(ok.status, 201);
    }
  );
});

test('PATCH /api/mentorship/sessions/:id rejects unsafe meetingLink URLs', async () => {
  await withServer(
    makeDeps({
      getAuthUser: () => ({ userId: MENTOR_ID, email: 'm@example.com', exp: 9999999999 }),
    }),
    async (baseUrl) => {
      const res = await fetch(`${baseUrl}/api/mentorship/sessions/${SESSION_ID}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ meetingLink: 'javascript:alert(1)' }),
      });
      assert.equal(res.status, 400);
    }
  );
});
