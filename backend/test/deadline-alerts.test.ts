import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import test from 'node:test';
import type { DeadlineAlertFilters, DeadlineAlertSubscriptionTestDependencies } from '../src/services/deadlineAlerts';
import { NotificationRequestError, subscribeToDeadlineAlertsForTest } from '../src/services/deadlineAlerts';
import { handleNotificationRoute } from '../src/notificationRoutes';

function createDependencies(
  savePending: DeadlineAlertSubscriptionTestDependencies['savePendingSubscription'],
  sendConfirmation: DeadlineAlertSubscriptionTestDependencies['sendConfirmation'] = async () => {},
  releaseCooldown: DeadlineAlertSubscriptionTestDependencies['releaseConfirmationCooldown'] = async () => {},
): DeadlineAlertSubscriptionTestDependencies {
  return {
    getApiPublicBase: () => 'https://api.example.test',
    validateTokenSecret: () => {},
    savePendingSubscription: savePending,
    sendConfirmation,
    releaseConfirmationCooldown: releaseCooldown,
  };
}

test('does not send confirmation mail when an active or throttled subscription is unchanged', async () => {
  let sent = false;
  const dependencies = createDependencies(async () => false, async () => { sent = true; });

  await subscribeToDeadlineAlertsForTest({ email: 'person@example.com', daysBefore: 3 }, dependencies);

  assert.equal(sent, false);
});

test('sends a confirmation only after an eligible pending subscription is saved', async () => {
  let saved: { email: string; filters: DeadlineAlertFilters; daysBefore: number; tokenHash: string } | undefined;
  let confirmation: { email: string; url: string } | undefined;
  const dependencies = createDependencies(
    async (email, filters, daysBefore, tokenHash) => {
      saved = { email, filters, daysBefore, tokenHash };
      return true;
    },
    async (email, url) => { confirmation = { email, url }; },
  );

  await subscribeToDeadlineAlertsForTest({
    email: ' Person@Example.com ',
    daysBefore: 7,
    filters: { query: `  ${'x'.repeat(130)}`, mode: 'Hybrid', status: 'Ended' },
  }, dependencies);

  assert.equal(saved?.email, 'person@example.com');
  assert.equal(saved?.daysBefore, 7);
  assert.equal(saved?.filters.query?.length, 120);
  assert.equal(saved?.filters.mode, 'Hybrid');
  assert.equal(saved?.filters.status, 'Ended');
  assert.match(saved?.tokenHash || '', /^[a-f0-9]{64}$/);
  assert.equal(confirmation?.email, 'person@example.com');
  assert.match(confirmation?.url || '', /^https:\/\/api\.example\.test\/api\/notifications\/confirm\?token=[a-f0-9]{64}$/);
});

test('releases the confirmation cooldown when SMTP rejects a saved confirmation', async () => {
  let released: { email: string; tokenHash: string } | undefined;
  const dependencies = createDependencies(
    async () => true,
    async () => { throw new Error('SMTP unavailable'); },
    async (email, tokenHash) => { released = { email, tokenHash }; },
  );

  await assert.rejects(
    subscribeToDeadlineAlertsForTest({ email: 'person@example.com' }, dependencies),
    /SMTP unavailable/,
  );
  assert.equal(released?.email, 'person@example.com');
  assert.match(released?.tokenHash || '', /^[a-f0-9]{64}$/);
});

test('rejects invalid subscription input before checking service configuration', async () => {
  const dependencies = createDependencies(async () => {
    throw new Error('Database should not be reached');
  });
  dependencies.validateTokenSecret = () => { throw new Error('Configuration should not be checked'); };

  await assert.rejects(
    subscribeToDeadlineAlertsForTest({ email: 'invalid' }, dependencies),
    (error: unknown) => error instanceof NotificationRequestError && error.statusCode === 400,
  );
  for (const daysBefore of [true, '3', 2, 1.5]) {
    await assert.rejects(
      subscribeToDeadlineAlertsForTest({ email: 'person@example.com', daysBefore }, dependencies),
      (error: unknown) => error instanceof NotificationRequestError && error.statusCode === 400,
    );
  }
});

test('confirmation and unsubscribe GET links require a user POST action', async (t) => {
  const server = createServer((req, res) => {
    const url = new URL(req.url || '/', 'http://127.0.0.1');
    void handleNotificationRoute(req, res, url).then((handled) => {
      if (!handled) {
        res.writeHead(404);
        res.end();
      }
    }).catch(() => {
      res.writeHead(500);
      res.end();
    });
  });
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  t.after(() => new Promise<void>((resolve) => {
    server.close(() => resolve());
    server.closeAllConnections();
  }));
  const address = server.address();
  assert.ok(address && typeof address !== 'string');
  const base = `http://127.0.0.1:${address.port}`;

  for (const [path, action] of [
    ['/api/notifications/confirm?token=deadbeef', '/api/notifications/confirm'],
    ['/api/notifications/unsubscribe?token=deadbeef', '/api/notifications/unsubscribe'],
  ]) {
    const response = await fetch(`${base}${path}`);
    const page = await response.text();
    assert.equal(response.status, 200);
    assert.match(response.headers.get('content-type') || '', /text\/html/);
    assert.match(page, new RegExp(`<form method="post" action="${action}">`));
    assert.match(response.headers.get('content-security-policy') || '', /form-action 'self'/);
  }

  const confirmation = await fetch(`${base}/api/notifications/confirm`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: 'token=invalid',
  });
  assert.equal(confirmation.status, 400);
  assert.match(await confirmation.text(), /Confirmation link invalid or expired/);

  const unsubscribe = await fetch(`${base}/api/notifications/unsubscribe`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: 'token=invalid',
  });
  assert.equal(unsubscribe.status, 400);
  assert.match(await unsubscribe.text(), /Unsubscribe link invalid/);
});
