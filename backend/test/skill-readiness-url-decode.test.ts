import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import type { IncomingMessage, ServerResponse } from 'node:http';

// Run in a child process so module-level mocks are isolated.
if (!process.env.HACKRADAR_SKILL_READINESS_URL_DECODE_TEST_CHILD) {
  execFileSync(process.execPath, ['-r', 'ts-node/register', __filename], {
    stdio: 'inherit',
    env: {
      ...process.env,
      HACKRADAR_SKILL_READINESS_URL_DECODE_TEST_CHILD: '1',
    },
  });
} else {
  void run().catch((error: unknown) => {
    console.error(error);
    process.exitCode = 1;
  });
}

async function run(): Promise<void> {
  const auth = await import('../src/teams/auth');
  const teamsService = await import('../src/teams/service');
  const learningService = await import('../src/learning/service');
  const { handleLearningRoute } = await import('../src/api/learningRoutes');

  const userId = '00000000-0000-4000-8000-000000000099';
  const hackathon = {
    id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
    slug: 'ai/ml-hackathon',
    title: 'AI/ML Hackathon',
    themes: ['AI', 'ML'],
    sourceUrl: 'https://example.com',
  };

  // Stub getHackathonByIdOrSlug to resolve the hackathon only by its decoded slug.
  Object.defineProperty(teamsService, 'getHackathonByIdOrSlug', {
    configurable: true,
    value: async (ref: string) => (ref === hackathon.slug ? hackathon : null),
  });

  Object.defineProperty(learningService, 'listUserSkills', {
    configurable: true,
    value: async () => [],
  });

  const token = auth.signAuthToken(userId, 'learner@example.com');

  const get = async (rawPath: string) => {
    const response: { status: number; body: unknown } = { status: 0, body: undefined };
    const handled = await handleLearningRoute(
      { method: 'GET', headers: { authorization: `Bearer ${token}` } } as IncomingMessage,
      {} as ServerResponse,
      new URL(`http://localhost${rawPath}`),
      undefined,
      (_res, statusCode, payload) => {
        response.status = statusCode;
        response.body = payload;
      },
      async () => ({}),
    );
    assert.equal(handled, true, `route did not handle ${rawPath}`);
    return response;
  };

  // 1. URL-encoded slug resolves correctly (200)
  const encodedSlug = encodeURIComponent(hackathon.slug); // 'ai%2Fml-hackathon'
  const encoded = await get(`/api/v1/hackathons/${encodedSlug}/skill-readiness`);
  assert.equal(encoded.status, 200, `URL-encoded slug should return 200, got ${encoded.status}`);

  // 2. Malformed percent-encoding returns 400
  const malformed = await get('/api/v1/hackathons/%E0%A4%A/skill-readiness');
  assert.equal(malformed.status, 400, `Malformed encoding should return 400, got ${malformed.status}`);
  assert.equal(
    (malformed.body as { error: string }).error,
    'Malformed URL path encoding.',
  );

  // 3. Non-existent decoded ref returns 404
  const missing = await get('/api/v1/hackathons/no-such-hackathon/skill-readiness');
  assert.equal(missing.status, 404, `Unknown ref should return 404, got ${missing.status}`);

  console.log('skill-readiness URL decode tests passed');
}
