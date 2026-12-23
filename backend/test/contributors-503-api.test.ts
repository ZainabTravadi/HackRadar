import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { once } from 'node:events';
import type { AddressInfo } from 'node:net';
import type { PublicContributorsResult } from '../src/services/fellowship';

if (!process.env.HACKRADAR_CONTRIBUTORS_503_TEST_CHILD) {
  execFileSync(process.execPath, ['-r', 'ts-node/register', __filename], {
    stdio: 'inherit',
    env: { ...process.env, HACKRADAR_CONTRIBUTORS_503_TEST_CHILD: '1', PORT: '0', LOCAL_SCHEDULER: 'false' },
  });
} else {
  void run().catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });
}

async function run() {
  const rateLimit = await import('../src/middleware/publicRateLimit');
  Object.defineProperty(rateLimit, 'consumePublicRateLimit', {
    value: async () => ({ limit: 100, remaining: 99, resetAt: 0, limited: false }),
  });

  const fellowship = await import('../src/services/fellowship');
  let mode: 'fail' | 'empty' | 'partial' = 'fail';

  Object.defineProperty(fellowship, 'getPublicContributorsResult', {
    value: async (): Promise<PublicContributorsResult> => {
      if (mode === 'fail') {
        throw new Error('secret-token-leak-should-not-surface');
      }
      if (mode === 'empty') {
        return { contributors: [], partial: false };
      }
      return {
        contributors: [
          {
            githubUsername: 'octocat',
            displayName: 'octocat',
            avatarUrl: 'https://example.com/a.png',
            profileUrl: 'https://github.com/octocat',
            contributions: 10,
            mergedPrs: 2,
            isFellowshipMember: false,
            contributionAreas: ['backend'],
          },
        ],
        partial: true,
      };
    },
  });

  const { server } = await import('../src/server');
  if (!server.listening) await once(server, 'listening');

  try {
    const baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;

    // 1. Total retrieval failure returns HTTP 503 with generic error
    mode = 'fail';
    const failRes = await fetch(`${baseUrl}/api/contributors`);
    assert.equal(failRes.status, 503);
    const failBody = (await failRes.json()) as { error?: string };
    assert.equal(failBody.error, 'Contributor directory is temporarily unavailable.');
    assert.ok(!JSON.stringify(failBody).includes('secret-token'));

    // 2. Empty directory returns HTTP 200 with partial: false
    mode = 'empty';
    const emptyRes = await fetch(`${baseUrl}/api/contributors`);
    assert.equal(emptyRes.status, 200);
    const emptyBody = (await emptyRes.json()) as { contributors: unknown[]; partial: boolean };
    assert.deepEqual(emptyBody.contributors, []);
    assert.equal(emptyBody.partial, false);

    // 3. Partial result returns HTTP 200 with partial: true
    mode = 'partial';
    const partialRes = await fetch(`${baseUrl}/api/contributors`);
    assert.equal(partialRes.status, 200);
    const partialBody = (await partialRes.json()) as { contributors: unknown[]; partial: boolean };
    assert.equal(partialBody.contributors.length, 1);
    assert.equal(partialBody.partial, true);

    console.log('Contributors 503 API tests passed');
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
}
