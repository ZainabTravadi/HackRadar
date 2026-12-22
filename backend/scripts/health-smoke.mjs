import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';

const port = 3107;
const server = spawn(process.execPath, ['dist/server.js'], {
  env: {
    ...process.env,
    NODE_ENV: 'production',
    PORT: String(port),
    DATABASE_URL: '',
    FRONTEND_URL: 'https://frontend.example',
  },
  stdio: 'ignore',
});

try {
  const base = `http://127.0.0.1:${port}`;
  let healthResponse;
  for (let attempt = 0; attempt < 50; attempt += 1) {
    if (server.exitCode !== null) throw new Error(`Backend exited with code ${server.exitCode}`);
    try {
      healthResponse = await fetch(`${base}/health`);
      break;
    } catch {
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
  }

  assert.ok(healthResponse, 'server should start and answer health checks');
  assert.equal(healthResponse.status, 200);
  assert.equal((await healthResponse.json()).status, 'healthy');

  const allowedOrigin = await fetch(`${base}/api/hackathons`, {
    method: 'OPTIONS',
    headers: { Origin: 'https://frontend.example' },
  });
  assert.equal(allowedOrigin.status, 204);
  assert.equal(allowedOrigin.headers.get('access-control-allow-origin'), 'https://frontend.example');
  const blockedOrigin = await fetch(`${base}/api/hackathons`, {
    method: 'OPTIONS',
    headers: { Origin: 'https://unexpected.example' },
  });
  assert.equal(blockedOrigin.status, 403);

  const readiness = await fetch(`${base}/health/ready`);
  assert.equal(readiness.status, 503, 'database readiness must fail safely when no database URL is configured');
  assert.deepEqual(await readiness.json(), { status: 'not_ready', database: 'unavailable' });
  const protectedRoute = await fetch(`${base}/internal/crawl`, { method: 'POST' });
  assert.equal(protectedRoute.status, 401);
  for (const path of ['/crawler/status', '/crawler/history', '/crawler/metrics', '/crawler/queue', '/crawler/cache']) {
    const crawlerRoute = await fetch(`${base}${path}`);
    assert.equal(crawlerRoute.status, 401, `${path} must reject unauthenticated production requests`);
  }
  console.log('Production startup smoke checks passed');
} finally {
  server.kill('SIGTERM');
}
