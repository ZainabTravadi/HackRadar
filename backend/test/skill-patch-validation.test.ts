import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { URL } from 'node:url';

if (!process.env.HACKRADAR_SKILL_PATCH_TEST_CHILD) {
  execFileSync(process.execPath, ['-r', 'ts-node/register', __filename], {
    stdio: 'inherit',
    env: { ...process.env, HACKRADAR_SKILL_PATCH_TEST_CHILD: '1' },
  });
} else {
  void run().catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });
}

async function run() {
  const dbModule = await import('../src/db');
  let updateCalls = 0;

  const fakeDb = {
    update: () => ({
      set: (patch: Record<string, unknown>) => ({
        where: () => ({
          returning: async () => {
            updateCalls += 1;
            return [{ id: '11111111-1111-1111-1111-111111111111', ...patch }];
          },
        }),
      }),
    }),
  };
  Object.defineProperty(dbModule, 'db', { value: fakeDb });

  const { signAuthToken } = await import('../src/teams/auth');
  const { handleLearningRoute } = await import('../src/api/learningRoutes');

  const token = signAuthToken('22222222-2222-2222-2222-222222222222', 'test@example.com');
  const url = new URL('http://localhost/api/v1/skills/11111111-1111-1111-1111-111111111111');
  const req = { method: 'PATCH', headers: { authorization: `Bearer ${token}` } } as IncomingMessage;

  const invoke = async (payload: unknown) => {
    let statusCode = 0;
    let body: unknown = null;
    const res = {} as ServerResponse;
    await handleLearningRoute(
      req,
      res,
      url,
      undefined,
      (_r, code, data) => {
        statusCode = code;
        body = data;
      },
      async () => payload,
    );
    return { statusCode, body };
  };

  // 1. Invalid category returns 400 without hitting DB
  const badCat = await invoke({ category: 'bogus' });
  assert.equal(badCat.statusCode, 400);
  assert.equal(updateCalls, 0);

  // 2. Invalid proficiencyLevel returns 400 without hitting DB
  const badProf = await invoke({ proficiencyLevel: 'expert_plus' });
  assert.equal(badProf.statusCode, 400);
  assert.equal(updateCalls, 0);

  // 3. Empty patch returns 400 without hitting DB
  const emptyRes = await invoke({});
  assert.equal(emptyRes.statusCode, 400);
  assert.equal(updateCalls, 0);

  // 4. Valid partial update succeeds with 200
  const okRes = await invoke({ proficiencyLevel: 'advanced' });
  assert.equal(okRes.statusCode, 200);
  assert.equal(updateCalls, 1);

  console.log('Skill PATCH validation tests passed');
}
