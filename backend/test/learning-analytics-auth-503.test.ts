import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { URL } from 'node:url';

if (!process.env.HACKRADAR_LEARNING_AUTH_503_TEST_CHILD) {
  execFileSync(process.execPath, ['-r', 'ts-node/register', __filename], {
    stdio: 'inherit',
    env: { ...process.env, HACKRADAR_LEARNING_AUTH_503_TEST_CHILD: '1' },
  });
} else {
  void run().catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });
}

function createMockRes() {
  let statusCode = 0;
  let body: unknown = null;
  const res = {} as ServerResponse;
  const sendJson = (_r: ServerResponse, code: number, payload: unknown) => {
    statusCode = code;
    body = payload;
  };
  return { res, sendJson, getResult: () => ({ statusCode, body }) };
}

async function run() {
  const { handleLearningRoute } = await import('../src/api/learningRoutes');
  const { handleAnalyticsRoute } = await import('../src/api/analyticsRoutes');
  const prevNodeEnv = process.env.NODE_ENV;
  const prevSecret = process.env.TEAM_AUTH_SECRET;

  try {
    process.env.NODE_ENV = 'production';
    delete process.env.TEAM_AUTH_SECRET;

    const req = { method: 'GET', headers: { authorization: 'Bearer some.fake.token' } } as IncomingMessage;
    const parseBody = async () => ({});

    // 1. Learning route returns 503 instead of throwing 500
    for (const path of ['/api/v1/skills', '/api/v1/skill-gap/history', '/api/v1/learning-roadmaps', '/api/v1/hackathons/test/skill-readiness']) {
      const mock = createMockRes();
      const handled = await handleLearningRoute(req, mock.res, new URL(`http://localhost${path}`), undefined, mock.sendJson, parseBody);
      assert.equal(handled, true);
      assert.equal(mock.getResult().statusCode, 503);
    }

    // 2. Analytics route returns 503 instead of throwing 500
    {
      const mock = createMockRes();
      const handled = await handleAnalyticsRoute(req, mock.res, new URL('http://localhost/api/analytics/personal'), undefined, mock.sendJson);
      assert.equal(handled, true);
      assert.equal(mock.getResult().statusCode, 503);
    }

    // 3. With valid TEAM_AUTH_SECRET in production, unauthenticated token returns 401 (not 503)
    process.env.TEAM_AUTH_SECRET = 'a-very-long-production-secret-1234';
    {
      const mock = createMockRes();
      const handled = await handleLearningRoute(req, mock.res, new URL('http://localhost/api/v1/skills'), undefined, mock.sendJson, parseBody);
      assert.equal(handled, true);
      assert.equal(mock.getResult().statusCode, 401);
    }
    {
      const mock = createMockRes();
      const handled = await handleAnalyticsRoute(req, mock.res, new URL('http://localhost/api/analytics/personal'), undefined, mock.sendJson);
      assert.equal(handled, true);
      assert.equal(mock.getResult().statusCode, 401);
    }

    console.log('Learning and analytics auth 503 tests passed');
  } finally {
    process.env.NODE_ENV = prevNodeEnv;
    if (prevSecret === undefined) delete process.env.TEAM_AUTH_SECRET;
    else process.env.TEAM_AUTH_SECRET = prevSecret;
  }
}
