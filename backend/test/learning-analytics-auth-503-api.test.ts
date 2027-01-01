import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import type { IncomingMessage, ServerResponse } from 'node:http';

if (!process.env.HACKRADAR_AUTH_503_TEST_CHILD) {
  execFileSync(process.execPath, ['-r', 'ts-node/register', __filename], {
    stdio: 'inherit',
    env: {
      ...process.env,
      HACKRADAR_AUTH_503_TEST_CHILD: '1',
    },
  });
} else {
  void run().catch((error: unknown) => {
    console.error(error);
    process.exitCode = 1;
  });
}

async function run(): Promise<void> {
  const { handleLearningRoute } = await import('../src/api/learningRoutes');
  const { handleAnalyticsRoute } = await import('../src/api/analyticsRoutes');

  const prevEnv = process.env.NODE_ENV;
  const prevSecret = process.env.TEAM_AUTH_SECRET;
  const response = { status: 0, body: undefined as unknown };
  const sendJson = (_res: ServerResponse, statusCode: number, body: unknown) => {
    response.status = statusCode;
    response.body = body;
  };
  const parseBody = async () => ({});

  const learningPaths = [
    '/api/v1/skills',
    '/api/v1/skill-gap',
    '/api/v1/learning-roadmaps',
    '/api/v1/hackathons/hackradar-sample/skill-readiness',
  ];

  try {
    // 1. Missing secret in production -> 503 even when Bearer header is supplied
    process.env.NODE_ENV = 'production';
    delete process.env.TEAM_AUTH_SECRET;

    for (const path of learningPaths) {
      response.status = 0;
      response.body = undefined;
      const handled = await handleLearningRoute(
        { method: 'GET', headers: { authorization: 'Bearer forged.token' } } as IncomingMessage,
        {} as ServerResponse,
        new URL(`http://localhost${path}`),
        undefined,
        sendJson,
        parseBody,
      );
      assert.equal(handled, true);
      assert.equal(response.status, 503, `${path} should return 503 when TEAM_AUTH_SECRET is missing`);
      assert.deepEqual(response.body, { error: 'Team authentication is unavailable.' });
    }

    response.status = 0;
    response.body = undefined;
    const analyticsMissing = await handleAnalyticsRoute(
      { method: 'GET', headers: { authorization: 'Bearer forged.token' } } as IncomingMessage,
      {} as ServerResponse,
      new URL('http://localhost/api/analytics/personal'),
      undefined,
      sendJson,
    );
    assert.equal(analyticsMissing, true);
    assert.equal(response.status, 503);
    assert.deepEqual(response.body, { success: false, error: 'Team authentication is unavailable.' });

    // 2. Short (<16 chars) secret in production -> 503
    process.env.TEAM_AUTH_SECRET = 'too-short';

    response.status = 0;
    response.body = undefined;
    await handleLearningRoute(
      { method: 'GET', headers: { authorization: 'Bearer forged.token' } } as IncomingMessage,
      {} as ServerResponse,
      new URL('http://localhost/api/v1/skills'),
      undefined,
      sendJson,
      parseBody,
    );
    assert.equal(response.status, 503);

    response.status = 0;
    response.body = undefined;
    await handleAnalyticsRoute(
      { method: 'GET', headers: { authorization: 'Bearer forged.token' } } as IncomingMessage,
      {} as ServerResponse,
      new URL('http://localhost/api/analytics/personal'),
      undefined,
      sendJson,
    );
    assert.equal(response.status, 503);

    // 3. Unrelated route still returns false without blocking
    const unrelatedHandled = await handleLearningRoute(
      { method: 'GET', headers: {} } as IncomingMessage,
      {} as ServerResponse,
      new URL('http://localhost/api/hackathons'),
      undefined,
      sendJson,
      parseBody,
    );
    assert.equal(unrelatedHandled, false);

    // 4. Configured secret (>=16 chars) in production passes readiness gate -> normal 401 when unauthenticated
    process.env.TEAM_AUTH_SECRET = 'configured-secret-at-least-16-chars';
    response.status = 0;
    await handleLearningRoute(
      { method: 'GET', headers: {} } as IncomingMessage,
      {} as ServerResponse,
      new URL('http://localhost/api/v1/skills'),
      undefined,
      sendJson,
      parseBody,
    );
    assert.equal(response.status, 401);

    response.status = 0;
    await handleAnalyticsRoute(
      { method: 'GET', headers: {} } as IncomingMessage,
      {} as ServerResponse,
      new URL('http://localhost/api/analytics/personal'),
      undefined,
      sendJson,
    );
    assert.equal(response.status, 401);

    // 5. Non-production mode works without TEAM_AUTH_SECRET -> normal 401 when unauthenticated
    process.env.NODE_ENV = 'test';
    delete process.env.TEAM_AUTH_SECRET;
    response.status = 0;
    await handleLearningRoute(
      { method: 'GET', headers: {} } as IncomingMessage,
      {} as ServerResponse,
      new URL('http://localhost/api/v1/skills'),
      undefined,
      sendJson,
      parseBody,
    );
    assert.equal(response.status, 401);

    response.status = 0;
    await handleAnalyticsRoute(
      { method: 'GET', headers: {} } as IncomingMessage,
      {} as ServerResponse,
      new URL('http://localhost/api/analytics/personal'),
      undefined,
      sendJson,
    );
    assert.equal(response.status, 401);
  } finally {
    if (prevEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = prevEnv;
    if (prevSecret === undefined) delete process.env.TEAM_AUTH_SECRET;
    else process.env.TEAM_AUTH_SECRET = prevSecret;
  }
}
