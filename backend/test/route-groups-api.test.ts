import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { once } from 'node:events';
import type { AddressInfo } from 'node:net';

if (!process.env.HACKRADAR_ROUTE_GROUP_TEST_CHILD) {
  execFileSync(process.execPath, ['-r', 'ts-node/register', __filename], {
    stdio: 'inherit',
    env: { ...process.env, HACKRADAR_ROUTE_GROUP_TEST_CHILD: '1',
      HACKRADAR_INTERNAL_SECRET: 'route-test-secret', HACKRADAR_MAINTAINER_SECRET: 'route-maintainer-secret',
      LOCAL_SCHEDULER: 'false', PORT: '0' },
  });
} else {
  void run().catch((error: unknown) => { console.error(error); process.exitCode = 1; });
}

async function run(): Promise<void> {
  const { server } = await import('../src/server');
  if (!server.listening) await once(server, 'listening');
  const base = 'http://127.0.0.1:' + (server.address() as AddressInfo).port;
  try {
    const health = await fetch(base + '/health', { headers: { origin: 'http://localhost:3000' } });
    assert.equal(health.status, 200);
    assert.equal((await health.json()).status, 'healthy');
    assert.equal(health.headers.get('access-control-allow-origin'), 'http://localhost:3000');
    assert.equal(health.headers.get('cache-control'), 'no-store');
    for (const [path, method] of [
      ['/internal/crawl', 'POST'], ['/internal/lock/status', 'GET'],
      ['/internal/lock/release', 'POST'], ['/internal/intervals', 'GET'],
      ['/internal/queue/stats', 'GET'], ['/internal/fellowship/contributions', 'POST'],
      ['/internal/initiatives/community-contributors/conclude', 'POST'],
    ]) {
      const response = await fetch(base + path, { method });
      assert.equal(response.status, 401, path);
      assert.deepEqual(await response.json(), { error: 'Unauthorized' });
    }
    const denied = await fetch(base + '/health', { method: 'OPTIONS', headers: { origin: 'https://untrusted.example' } });
    assert.equal(denied.status, 403);
    const unsupported = await fetch(base + '/health', { method: 'POST' });
    assert.equal(unsupported.status, 405);
    const missing = await fetch(base + '/missing-route');
    assert.equal(missing.status, 404);
    assert.deepEqual(await missing.json(), { error: 'Not found' });
  } finally {
    await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
  }
  console.log('Route group regression tests passed.');
}
