import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import type { IncomingMessage, ServerResponse } from 'node:http';

if (!process.env.HACKRADAR_SKILL_READINESS_DECODE_TEST_CHILD) {
  execFileSync(process.execPath, ['-r', 'ts-node/register', __filename], {
    stdio: 'inherit',
    env: {
      ...process.env,
      HACKRADAR_SKILL_READINESS_DECODE_TEST_CHILD: '1',
      TEAM_AUTH_SECRET: 'skill-readiness-decode-test-secret',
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
  const teamService = await import('../src/teams/service');
  const learningService = await import('../src/learning/service');

  const refs: string[] = [];
  let foundHackathon: { id: string; slug: string; title: string; themes: string[]; sourceUrl: string } | null = {
    id: 'hack-1',
    slug: 'ai hack 2026',
    title: 'AI Hack 2026',
    themes: ['AI'],
    sourceUrl: 'https://example.com/hack',
  };

  Object.defineProperty(teamService, 'getHackathonByIdOrSlug', {
    configurable: true,
    value: async (ref: string) => {
      refs.push(ref);
      return foundHackathon;
    },
  });
  Object.defineProperty(learningService, 'listUserSkills', {
    configurable: true,
    value: async () => [],
  });

  const { handleLearningRoute } = await import('../src/api/learningRoutes');
  const token = auth.signAuthToken('00000000-0000-4000-8000-000000000001', 'learner@example.com');
  const response = { status: 0, body: undefined as unknown };
  const sendJson = (_res: ServerResponse, statusCode: number, body: unknown) => {
    response.status = statusCode;
    response.body = body;
  };
  const parseBody = async () => ({});

  // 1. Valid URL-encoded slug decodes cleanly before lookup
  await handleLearningRoute(
    { method: 'GET', headers: { authorization: `Bearer ${token}` } } as IncomingMessage,
    {} as ServerResponse,
    new URL('http://localhost/api/v1/hackathons/ai%20hack%202026/skill-readiness'),
    undefined,
    sendJson,
    parseBody,
  );
  assert.equal(response.status, 200);
  assert.deepEqual(refs, ['ai hack 2026']);

  // 2. Malformed percent-encoding returns 400
  response.status = 0;
  response.body = undefined;
  await handleLearningRoute(
    { method: 'GET', headers: { authorization: `Bearer ${token}` } } as IncomingMessage,
    {} as ServerResponse,
    new URL('http://localhost/api/v1/hackathons/%E0%A4%A/skill-readiness'),
    undefined,
    sendJson,
    parseBody,
  );
  assert.equal(response.status, 400);
  assert.deepEqual(response.body, { error: 'Malformed URL path encoding' });
  assert.equal(refs.length, 1);

  // 3. Unknown decoded ref returns 404
  foundHackathon = null;
  response.status = 0;
  response.body = undefined;
  await handleLearningRoute(
    { method: 'GET', headers: { authorization: `Bearer ${token}` } } as IncomingMessage,
    {} as ServerResponse,
    new URL('http://localhost/api/v1/hackathons/missing%20event/skill-readiness'),
    undefined,
    sendJson,
    parseBody,
  );
  assert.equal(response.status, 404);
  assert.deepEqual(refs, ['ai hack 2026', 'missing event']);
}
