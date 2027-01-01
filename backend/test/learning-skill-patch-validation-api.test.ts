import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import type { IncomingMessage, ServerResponse } from 'node:http';

if (!process.env.HACKRADAR_SKILL_PATCH_VALIDATION_TEST_CHILD) {
  execFileSync(process.execPath, ['-r', 'ts-node/register', __filename], {
    stdio: 'inherit',
    env: {
      ...process.env,
      HACKRADAR_SKILL_PATCH_VALIDATION_TEST_CHILD: '1',
      TEAM_AUTH_SECRET: 'skill-patch-validation-test-secret',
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
  const learningService = await import('../src/learning/service');

  const capturedPatches: Array<Record<string, unknown>> = [];
  Object.defineProperty(learningService, 'updateUserSkill', {
    configurable: true,
    value: async (_userId: string, skillId: string, patch: Record<string, unknown>) => {
      capturedPatches.push(patch);
      return { id: skillId, ...patch };
    },
  });

  const { handleLearningRoute } = await import('../src/api/learningRoutes');
  const token = auth.signAuthToken('00000000-0000-4000-8000-000000000001', 'learner@example.com');
  const skillUrl = new URL('http://localhost/api/v1/skills/11111111-1111-4111-8111-111111111111');
  const response = { status: 0, body: undefined as unknown };
  const sendJson = (_res: ServerResponse, statusCode: number, body: unknown) => {
    response.status = statusCode;
    response.body = body;
  };
  let nextBody: Record<string, unknown> = {};
  const parseBody = async () => nextBody;

  // 1. Invalid category -> 400
  nextBody = { category: 'nonexistent' };
  await handleLearningRoute(
    { method: 'PATCH', headers: { authorization: `Bearer ${token}` } } as IncomingMessage,
    {} as ServerResponse,
    skillUrl,
    undefined,
    sendJson,
    parseBody,
  );
  assert.equal(response.status, 400);

  // 2. Invalid proficiencyLevel -> 400
  nextBody = { proficiencyLevel: 'wizard' };
  await handleLearningRoute(
    { method: 'PATCH', headers: { authorization: `Bearer ${token}` } } as IncomingMessage,
    {} as ServerResponse,
    skillUrl,
    undefined,
    sendJson,
    parseBody,
  );
  assert.equal(response.status, 400);

  // 3. Empty update or unknown fields only -> 400
  nextBody = {};
  await handleLearningRoute(
    { method: 'PATCH', headers: { authorization: `Bearer ${token}` } } as IncomingMessage,
    {} as ServerResponse,
    skillUrl,
    undefined,
    sendJson,
    parseBody,
  );
  assert.equal(response.status, 400);

  nextBody = { unknownField: 'ignored' };
  await handleLearningRoute(
    { method: 'PATCH', headers: { authorization: `Bearer ${token}` } } as IncomingMessage,
    {} as ServerResponse,
    skillUrl,
    undefined,
    sendJson,
    parseBody,
  );
  assert.equal(response.status, 400);
  assert.equal(capturedPatches.length, 0);

  // 4. Valid partial update succeeds -> 200
  nextBody = { proficiencyLevel: 'advanced' };
  await handleLearningRoute(
    { method: 'PATCH', headers: { authorization: `Bearer ${token}` } } as IncomingMessage,
    {} as ServerResponse,
    skillUrl,
    undefined,
    sendJson,
    parseBody,
  );
  assert.equal(response.status, 200);
  assert.deepEqual(capturedPatches, [{ proficiencyLevel: 'advanced' }]);
}
