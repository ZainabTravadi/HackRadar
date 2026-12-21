import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { once } from 'node:events';
import type { AddressInfo } from 'node:net';

if (!process.env.HACKRADAR_CRAWLER_OPS_AUTH_TEST_CHILD) {
  execFileSync(process.execPath, ['-r', 'ts-node/register', __filename], {
    stdio: 'inherit',
    env: {
      ...process.env,
      HACKRADAR_CRAWLER_OPS_AUTH_TEST_CHILD: '1',
      HACKRADAR_INTERNAL_SECRET: 'route-test-secret',
      HACKRADAR_MAINTAINER_SECRET: 'route-maintainer-secret',
      LOCAL_SCHEDULER: 'false',
      PORT: '0',
    },
  });
} else {
  void run().catch((error: unknown) => {
    console.error(error);
    process.exitCode = 1;
  });
}

async function run(): Promise<void> {
  const rateLimit = await import('../src/middleware/publicRateLimit');
  Object.defineProperty(rateLimit, 'consumePublicRateLimit', {
    value: async () => ({ limit: 100, remaining: 99, resetAt: 0, limited: false }),
  });

  const { server } = await import('../src/server');
  if (!server.listening) await once(server, 'listening');
  const base = 'http://127.0.0.1:' + (server.address() as AddressInfo).port;
  try {
    for (const path of ['/crawler/history', '/crawler/metrics', '/crawler/queue', '/crawler/cache']) {
      const res = await fetch(base + path);
      assert.equal(res.status, 401, `${path} should require internal auth`);
      assert.deepEqual(await res.json(), { error: 'Unauthorized' });
    }
  } finally {
    await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
  }
  console.log('Crawler ops auth tests passed.');
}
