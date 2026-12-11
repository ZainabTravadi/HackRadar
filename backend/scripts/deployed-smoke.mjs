import assert from 'node:assert/strict';

const args = new Map();
for (let index = 2; index < process.argv.length; index += 2) {
  const key = process.argv[index];
  const value = process.argv[index + 1];
  if (!key?.startsWith('--') || !value) {
    throw new Error('Usage: npm run smoke:deployed -- --api-url <url> --frontend-url <url>');
  }
  args.set(key.slice(2), value);
}

const apiUrl = (args.get('api-url') || process.env.HACKRADAR_DEPLOYED_API_BASE_URL)?.replace(/\/$/, '');
const frontendUrl = (args.get('frontend-url') || process.env.HACKRADAR_DEPLOYED_FRONTEND_URL)?.replace(/\/$/, '');

if (!apiUrl || !frontendUrl) {
  throw new Error('Set --api-url and --frontend-url or HACKRADAR_DEPLOYED_API_BASE_URL and HACKRADAR_DEPLOYED_FRONTEND_URL.');
}

for (const [name, value] of [['API', apiUrl], ['frontend', frontendUrl]]) {
  const parsed = new URL(value);
  assert.equal(parsed.protocol, 'https:', `${name} URL must use HTTPS`);
}

async function fetchJson(path, expectedStatus = 200) {
  const response = await fetch(`${apiUrl}${path}`);
  assert.equal(response.status, expectedStatus, `${path} should return ${expectedStatus}`);
  assert.match(response.headers.get('content-type') || '', /^application\/json\b/i, `${path} should return JSON`);
  return response.json();
}

assert.equal((await fetchJson('/health')).status, 'healthy');
assert.equal((await fetchJson('/health/ready')).status, 'ready');

const hackathons = await fetchJson('/api/hackathons');
assert.ok(Array.isArray(hackathons), 'hackathon list should be an array');
assert.ok(hackathons.length > 0, 'hackathon list should contain an event for image smoke checks');

const event = hackathons.find((item) => typeof item?.slug === 'string' && item.slug.length > 0);
assert.ok(event, 'hackathon list should contain a slug');

const detail = await fetchJson(`/api/hackathons/${encodeURIComponent(event.slug)}`);
assert.equal(detail.imageUrl, event.imageUrl, 'list and detail responses must serialize imageUrl consistently');

const { chromium } = await import('playwright');
const browser = await chromium.launch({ headless: true });

const validImageUrl = 'https://images.example.test/valid.png';
const brokenImageUrl = 'https://images.example.test/broken.png';
const validPng = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
  'base64',
);

function smokeEvent(imageUrl) {
  return {
    ...event,
    slug: 'deployed-image-smoke',
    title: 'Deployed image smoke',
    description: 'Synthetic event used only by the browser smoke check.',
    imageUrl,
    url: 'https://example.test/event',
  };
}

async function openWithApiResponse(imageUrl, { failApi = false } = {}) {
  const context = await browser.newContext();
  const page = await context.newPage();

  await page.route(`${apiUrl}/api/hackathons**`, async (route) => {
    const url = new URL(route.request().url());
    if (failApi) {
      await route.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ error: 'Service unavailable' }) });
      return;
    }
    if (url.pathname === '/api/hackathons/options') {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ themes: [], countries: [], platforms: [] }),
      });
      return;
    }
    if (url.pathname === '/api/hackathons/deployed-image-smoke') {
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(smokeEvent(imageUrl)) });
      return;
    }
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([smokeEvent(imageUrl)]) });
  });

  return { context, page };
}

try {
  {
    const { context, page } = await openWithApiResponse(validImageUrl);
    await page.route(validImageUrl, (route) => route.fulfill({
      status: 200,
      contentType: 'image/png',
      body: validPng,
    }));
    await page.goto(`${frontendUrl}/hackathons`);
    await page.getByRole('img', { name: 'Deployed image smoke promotional image' }).waitFor();
    await page.goto(`${frontendUrl}/h/deployed-image-smoke`);
    await page.getByRole('img', { name: 'Deployed image smoke promotional image' }).waitFor();
    await context.close();
  }

  {
    const { context, page } = await openWithApiResponse(null);
    await page.goto(`${frontendUrl}/hackathons`);
    await page.getByRole('img', { name: 'Hackathon image unavailable' }).waitFor();
    await page.goto(`${frontendUrl}/h/deployed-image-smoke`);
    await page.getByRole('img', { name: 'Hackathon image unavailable' }).waitFor();
    await context.close();
  }

  {
    const { context, page } = await openWithApiResponse(brokenImageUrl);
    await page.route(brokenImageUrl, (route) => route.abort('failed'));
    await page.goto(`${frontendUrl}/hackathons`);
    await page.getByRole('img', { name: 'Hackathon image unavailable' }).waitFor();
    await page.goto(`${frontendUrl}/h/deployed-image-smoke`);
    await page.getByRole('img', { name: 'Hackathon image unavailable' }).waitFor();
    await context.close();
  }

  {
    const { context, page } = await openWithApiResponse(null, { failApi: true });
    await page.goto(`${frontendUrl}/hackathons`);
    await page.getByRole('alert').filter({ hasText: 'Failed to load live hackathons.' }).waitFor();
    await context.close();
  }

  console.info('Deployed API and image smoke checks passed.');
} finally {
  await browser.close();
}
