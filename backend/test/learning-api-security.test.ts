import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import type { IncomingMessage, ServerResponse } from 'node:http';

if (!process.env.HACKRADAR_LEARNING_API_SECURITY_TEST_CHILD) {
  execFileSync(process.execPath, ['-r', 'ts-node/register', __filename], {
    stdio: 'inherit',
    env: { ...process.env, HACKRADAR_LEARNING_API_SECURITY_TEST_CHILD: '1' },
  });
} else {
  void run().catch((error: unknown) => {
    console.error(error);
    process.exitCode = 1;
  });
}

async function run(): Promise<void> {
  const auth = await import('../src/teams/auth');
  const service = await import('../src/learning/service');
  const captured: { input: Record<string, unknown> | null } = { input: null };
  let existingSkills: Array<{ skillName: string }> = [];
  let requestBody: Record<string, unknown> = {
    skillName: 'TypeScript',
    category: 'language',
    proficiencyLevel: 'advanced',
    evidenceSource: 'project_verified',
  };
  Object.defineProperty(service, 'listUserSkills', {
    configurable: true,
    value: async () => existingSkills,
  });
  Object.defineProperty(service, 'addUserSkill', {
    configurable: true,
    value: async (input: Record<string, unknown>) => {
      captured.input = input;
      return { ...input, id: 'skill-1' };
    },
  });

  const { handleLearningRoute } = await import('../src/api/learningRoutes');
  const response = { status: 0, body: undefined as unknown };
  const sendJson = (_res: ServerResponse, statusCode: number, body: unknown) => {
    response.status = statusCode;
    response.body = body;
  };
  const parseBody = async () => requestBody;
  const url = new URL('http://localhost/api/v1/skills');

  await handleLearningRoute(
    { method: 'POST', headers: {} } as IncomingMessage,
    {} as ServerResponse,
    url,
    undefined,
    sendJson,
    parseBody,
  );
  assert.equal(response.status, 401, 'skill changes require authentication');

  const token = auth.signAuthToken('00000000-0000-4000-8000-000000000001', 'learner@example.com');
  await handleLearningRoute(
    { method: 'POST', headers: { authorization: `Bearer ${token}` } } as IncomingMessage,
    {} as ServerResponse,
    url,
    undefined,
    sendJson,
    parseBody,
  );

  assert.equal(response.status, 201);
  assert.equal(captured.input?.evidenceSource, 'declared', 'clients cannot self-assert verified evidence');

  existingSkills = [{ skillName: 'React' }];
  requestBody = { skillName: 'react', category: 'framework', proficiencyLevel: 'beginner' };
  await handleLearningRoute(
    { method: 'POST', headers: { authorization: `Bearer ${token}` } } as IncomingMessage,
    {} as ServerResponse,
    url,
    undefined,
    sendJson,
    parseBody,
  );
  assert.equal(response.status, 409, 'case-insensitive duplicates return conflict');
  assert.match((response.body as { error: string }).error, /case-insensitive/i);
  assert.equal(captured.input?.skillName, 'TypeScript', 'duplicate requests do not insert a second skill');
  console.log('Learning API evidence and auth tests passed');
}
