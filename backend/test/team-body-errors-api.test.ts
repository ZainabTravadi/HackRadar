import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import type { IncomingMessage, ServerResponse } from 'node:http';

if (!process.env.HACKRADAR_TEAM_BODY_ERRORS_TEST_CHILD) {
  execFileSync(process.execPath, ['-r', 'ts-node/register', __filename], {
    stdio: 'inherit',
    env: {
      ...process.env,
      HACKRADAR_TEAM_BODY_ERRORS_TEST_CHILD: '1',
      TEAM_AUTH_SECRET: 'team-body-errors-test-secret',
    },
  });
} else {
  void run().catch((error: unknown) => {
    console.error(error);
    process.exitCode = 1;
  });
}

async function run(): Promise<void> {
  const { signAuthToken } = await import('../src/teams/auth');
  const { handleTeamRoute } = await import('../src/api/teamRoutes');
  const token = signAuthToken('00000000-0000-4000-8000-000000000001', 'member@example.com');

  const response = { status: 0, body: undefined as unknown };
  const sendJson = (_res: ServerResponse, statusCode: number, body: unknown) => {
    response.status = statusCode;
    response.body = body;
  };

  const makeReq = (method: string, headers: Record<string, string> = {}) =>
    ({ method, headers }) as IncomingMessage;

  const rejectWith = (err: Error) => async () => {
    throw err;
  };

  // 1. Auth route: malformed JSON (Error('Invalid JSON payload')) -> 400
  await handleTeamRoute(
    makeReq('POST'),
    {} as ServerResponse,
    new URL('http://localhost/api/auth/register'),
    undefined,
    sendJson,
    rejectWith(new Error('Invalid JSON payload')),
  );
  assert.equal(response.status, 400);
  assert.deepEqual(response.body, { error: 'Invalid JSON payload.' });

  // 2. Auth route: oversized body -> 413
  await handleTeamRoute(
    makeReq('POST'),
    {} as ServerResponse,
    new URL('http://localhost/api/auth/login'),
    undefined,
    sendJson,
    rejectWith(new Error('Request body too large')),
  );
  assert.equal(response.status, 413);
  assert.deepEqual(response.body, { error: 'Request body too large.' });

  // 3. Profile route: malformed JSON & oversized body -> 400 / 413
  await handleTeamRoute(
    makeReq('PUT', { authorization: `Bearer ${token}` }),
    {} as ServerResponse,
    new URL('http://localhost/api/profiles/me'),
    undefined,
    sendJson,
    rejectWith(new Error('Invalid JSON payload')),
  );
  assert.equal(response.status, 400);

  await handleTeamRoute(
    makeReq('POST', { authorization: `Bearer ${token}` }),
    {} as ServerResponse,
    new URL('http://localhost/api/profiles/github-analyze'),
    undefined,
    sendJson,
    rejectWith(new Error('Request body too large')),
  );
  assert.equal(response.status, 413);

  // 4. Teams & invitations routes with parseBody error -> 400 / 413
  await handleTeamRoute(
    makeReq('POST', { authorization: `Bearer ${token}` }),
    {} as ServerResponse,
    new URL('http://localhost/api/invitations'),
    undefined,
    sendJson,
    rejectWith(new Error('Request body too large')),
  );
  assert.equal(response.status, 413);

  await handleTeamRoute(
    makeReq('POST', { authorization: `Bearer ${token}` }),
    {} as ServerResponse,
    new URL('http://localhost/api/teams'),
    undefined,
    sendJson,
    rejectWith(new Error('Invalid JSON payload')),
    {
      getProfileByUserId: async () => ({ id: 'p1', userId: '00000000-0000-4000-8000-000000000001' }) as never,
    } as never,
  );
  assert.equal(response.status, 400);

  // 5. Unexpected internal error still maps to 500 without leaking details
  await handleTeamRoute(
    makeReq('POST'),
    {} as ServerResponse,
    new URL('http://localhost/api/auth/register'),
    undefined,
    sendJson,
    rejectWith(new Error('database connection string leaked')),
  );
  assert.equal(response.status, 500);
  assert.deepEqual(response.body, { error: 'Unexpected server error.' });

  // 6. SyntaxError still maps to 400
  await handleTeamRoute(
    makeReq('POST'),
    {} as ServerResponse,
    new URL('http://localhost/api/auth/register'),
    undefined,
    sendJson,
    rejectWith(new SyntaxError('Unexpected token')),
  );
  assert.equal(response.status, 400);
  assert.deepEqual(response.body, { error: 'Invalid request body.' });
}
