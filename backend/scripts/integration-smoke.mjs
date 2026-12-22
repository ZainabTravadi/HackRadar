import assert from 'node:assert/strict';

if (process.env.HACKRADAR_TEST_ENVIRONMENT !== 'staging') {
  throw new Error('Refusing integration checks unless HACKRADAR_TEST_ENVIRONMENT=staging.');
}

const baseUrl = process.env.HACKRADAR_TEST_API_BASE_URL?.replace(/\/$/, '');
const frontendOrigin = process.env.HACKRADAR_TEST_FRONTEND_ORIGIN;
const rateLimit = Number(process.env.HACKRADAR_TEST_RATE_LIMIT_MAX);
if (!baseUrl || !frontendOrigin || !Number.isSafeInteger(rateLimit) || rateLimit < 1) {
  throw new Error('Set HACKRADAR_TEST_API_BASE_URL, HACKRADAR_TEST_FRONTEND_ORIGIN, and HACKRADAR_TEST_RATE_LIMIT_MAX.');
}

async function getJson(path, expectedStatus = 200) {
  const response = await fetch(`${baseUrl}${path}`);
  assert.equal(response.status, expectedStatus, `${path} should return ${expectedStatus}`);
  return response.json();
}

assert.equal((await getJson('/health')).status, 'healthy');
assert.equal((await getJson('/health/ready')).status, 'ready');

const hackathons = await getJson('/api/hackathons');
assert.ok(Array.isArray(hackathons), 'hackathon list should be an array');
assert.ok(Array.isArray(await getJson('/api/hackathons?q=developer&mode=online&sort=closing')));
const invalidFilter = await fetch(`${baseUrl}/api/hackathons?platform=not-a-real-platform`);
assert.equal(invalidFilter.status, 400, 'invalid filters return a client error');

const contributorsResponse = await getJson('/api/contributors');
assert.ok(Array.isArray(contributorsResponse.contributors));
const leaderboardResponse = await getJson('/api/fellowship/leaderboard');
assert.ok(Array.isArray(leaderboardResponse.leaderboard));
const profileName = contributorsResponse.contributors[0]?.githubUsername || 'hackradar-integration-profile-missing';
const profile = await getJson(`/api/fellowship/contributors/${encodeURIComponent(profileName)}`,
  contributorsResponse.contributors.length ? 200 : 404);
if (contributorsResponse.contributors.length) assert.equal(profile.contributor.githubUsername, profileName);

const invalidApplication = await fetch(`${baseUrl}/api/initiative/applications`, {
  method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}',
});
assert.equal(invalidApplication.status, 400, 'invalid application payload should be rejected');

const cors = await fetch(`${baseUrl}/api/hackathons`, {
  method: 'OPTIONS', headers: { Origin: frontendOrigin },
});
assert.equal(cors.status, 204);
assert.equal(cors.headers.get('access-control-allow-origin'), frontendOrigin);

const unauthorizedCrawl = await fetch(`${baseUrl}/internal/crawl`, { method: 'POST' });
assert.equal(unauthorizedCrawl.status, 401);
const unauthorizedContribution = await fetch(`${baseUrl}/internal/fellowship/contributions`, {
  method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}',
});
assert.equal(unauthorizedContribution.status, 401);

for (const path of ['/crawler/status', '/crawler/history', '/crawler/metrics', '/crawler/queue', '/crawler/cache']) {
  const unauthorizedCrawler = await fetch(`${baseUrl}${path}`);
  assert.equal(unauthorizedCrawler.status, 401, `${path} should reject unauthenticated requests`);
}

const firstRateCheck = await fetch(`${baseUrl}/api/hackathons?limit=0`);
assert.ok([400, 429].includes(firstRateCheck.status));
assert.ok(firstRateCheck.headers.has('ratelimit-limit'));
assert.equal(Number(firstRateCheck.headers.get('ratelimit-limit')), rateLimit);
const remaining = Number(firstRateCheck.headers.get('ratelimit-remaining'));
assert.ok(Number.isSafeInteger(remaining) && remaining >= 0 && remaining <= rateLimit);
if (firstRateCheck.status !== 429) assert.equal(firstRateCheck.status, 400);
for (let request = 0; request < remaining; request += 1) {
  const response = await fetch(`${baseUrl}/api/hackathons?limit=0`);
  assert.equal(response.status, 400, 'bounded invalid query should return 400 before listing hackathons');
}
const overLimit = await fetch(`${baseUrl}/api/hackathons?limit=0`);
assert.equal(overLimit.status, 429);
assert.ok(overLimit.headers.has('retry-after'));

console.info('Staging integration smoke checks passed.');
