import assert from 'node:assert/strict';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { URL } from 'node:url';
import { handleTeamRoute } from '../src/api/teamRoutes';

async function run() {
  const req = { method: 'POST', headers: {} } as IncomingMessage;
  const url = new URL('http://localhost/api/auth/register');

  const invoke = async (parseBody: () => Promise<unknown>) => {
    let statusCode = 0;
    let body: unknown = null;
    const res = {} as ServerResponse;
    await handleTeamRoute(
      req,
      res,
      url,
      undefined,
      (_r, code, data) => {
        statusCode = code;
        body = data;
      },
      parseBody,
    );
    return { statusCode, body: body as { error?: string } };
  };

  // 1. Invalid JSON payload maps to 400
  const invalidJson = await invoke(async () => {
    throw new Error('Invalid JSON payload');
  });
  assert.equal(invalidJson.statusCode, 400);
  assert.equal(invalidJson.body.error, 'Invalid JSON payload.');

  // 2. Oversized request body maps to 413
  const tooLarge = await invoke(async () => {
    throw new Error('Request body too large');
  });
  assert.equal(tooLarge.statusCode, 413);
  assert.equal(tooLarge.body.error, 'Request body too large.');

  // 3. Unexpected internal errors still map to 500 without leaking details
  const internalErr = await invoke(async () => {
    throw new Error('Sensitive DB password leaked');
  });
  assert.equal(internalErr.statusCode, 500);
  assert.equal(internalErr.body.error, 'Unexpected server error.');

  console.log('Team routes body error mapping tests passed');
}

void run().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
