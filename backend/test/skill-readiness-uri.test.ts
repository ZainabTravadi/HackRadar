import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { URL } from 'node:url';

if (!process.env.HACKRADAR_READINESS_URI_TEST_CHILD) {
  execFileSync(process.execPath, ['-r', 'ts-node/register', __filename], {
    stdio: 'inherit',
    env: { ...process.env, HACKRADAR_READINESS_URI_TEST_CHILD: '1' },
  });
} else {
  void run().catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });
}

async function run() {
  const dbModule = await import('../src/db');
  const lookedUpRefs: string[] = [];

  const fakeHackathon = {
    id: '11111111-1111-1111-1111-111111111111',
    slug: 'ai hack 2026',
    title: 'AI Hack 2026',
    themes: ['AI'],
    sourceUrl: 'https://example.com/ai-hack',
  };

  const fakeDb = {
    select: () => ({
      from: () => ({
        where: () => ({
          limit: async () => {
            return lookedUpRefs.at(-1) === 'ai hack 2026' ? [fakeHackathon] : [];
          },
          orderBy: async () => [],
        }),
      }),
    }),
  };
  Object.defineProperty(dbModule, 'db', { value: fakeDb });

  const teamsService = await import('../src/teams/service');
  Object.defineProperty(teamsService, 'getHackathonByIdOrSlug', {
    value: async (ref: string) => {
      lookedUpRefs.push(ref);
      return ref === 'ai hack 2026' ? fakeHackathon : null;
    },
  });

  const { signAuthToken } = await import('../src/teams/auth');
  const { handleLearningRoute } = await import('../src/api/learningRoutes');

  const token = signAuthToken('22222222-2222-2222-2222-222222222222', 'test@example.com');
  const req = { method: 'GET', headers: { authorization: `Bearer ${token}` } } as IncomingMessage;

  const invoke = async (pathname: string) => {
    let statusCode = 0;
    let body: unknown = null;
    const res = {} as ServerResponse;
    await handleLearningRoute(
      req,
      res,
      new URL(`http://localhost${pathname}`),
      undefined,
      (_r, code, data) => {
        statusCode = code;
        body = data;
      },
      async () => ({}),
    );
    return { statusCode, body };
  };

  // 1. Malformed percent-encoding returns 400
  const malformed = await invoke('/api/v1/hackathons/%E0%A4%A/skill-readiness');
  assert.equal(malformed.statusCode, 400);

  // 2. URL-encoded ref is decoded and resolved (200)
  const encoded = await invoke('/api/v1/hackathons/ai%20hack%202026/skill-readiness');
  assert.equal(encoded.statusCode, 200);
  assert.equal(lookedUpRefs.at(-1), 'ai hack 2026');

  // 3. Unknown decoded ref returns 404
  const missing = await invoke('/api/v1/hackathons/non%20existent/skill-readiness');
  assert.equal(missing.statusCode, 404);
  assert.equal(lookedUpRefs.at(-1), 'non existent');

  console.log('Skill readiness URI decoding tests passed');
}
