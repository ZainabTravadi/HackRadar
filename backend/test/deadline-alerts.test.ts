import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import test from 'node:test';
import type { DeadlineAlertFilters, DeadlineAlertSubscriptionTestDependencies } from '../src/services/deadlineAlerts';
import { formatDeadlineAlert, mapAlertStatusToDbStatus, NotificationRequestError, processDeadlineAlertMatches, subscribeToDeadlineAlertsForTest } from '../src/services/deadlineAlerts';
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
    filters: { query: `  ${'x'.repeat(130)}`, mode: 'Hybrid', status: 'Ended', platform: 'Devpost' },
  }, dependencies);

  assert.equal(saved?.email, 'person@example.com');
  assert.equal(saved?.daysBefore, 7);
  assert.equal(saved?.filters.query?.length, 120);
  assert.equal(saved?.filters.mode, 'Hybrid');
  assert.equal(saved?.filters.status, 'Ended');
  assert.equal(saved?.filters.platform, 'devpost', 'platform label is stored as its canonical source id (#318)');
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

test('deadline emails name each milestone that occurs at the delivery time', () => {
  assert.equal(formatDeadlineAlert('Expo', 'registration').subject, 'Registration deadline approaching: Expo');
  assert.equal(formatDeadlineAlert('Expo', 'submission').subject, 'Submission deadline approaching: Expo');
  assert.deepEqual(formatDeadlineAlert('Expo', 'event_end'), {
    subject: 'Event end approaching: Expo',
    intro: 'The event end for Expo is approaching.',
  });
  assert.deepEqual(formatDeadlineAlert('Expo', 'event_end,registration,submission'), {
    subject: 'Registration deadline, submission deadline, and event end approaching: Expo',
    intro: 'The registration deadline, submission deadline, and event end for Expo are approaching.',
  });
});

test('processes every deadline match beyond 100 in bounded, deterministic batches', async () => {
  const matches = Array.from({ length: 237 }, (_, index) => ({
    id: `event-${String(Math.floor(index / 2)).padStart(3, '0')}`,
    title: `Event ${index}`,
    source_url: `https://example.test/events/${index}`,
    deadline_at: new Date(Date.UTC(2027, 0, 1) + Math.floor(index / 2) * 60_000),
    deadline_kind: index % 2 === 0 ? 'registration' : 'submission',
  })).sort((a, b) =>
    a.deadline_at.getTime() - b.deadline_at.getTime()
    || a.id.localeCompare(b.id)
    || a.deadline_kind.localeCompare(b.deadline_kind),
  );
  const processed: string[] = [];
  const pageSizes: number[] = [];
  let fetchCalls = 0;

  await processDeadlineAlertMatches(async (cursor, limit) => {
    fetchCalls++;
    const remaining = cursor
      ? matches.filter((match) =>
        match.deadline_at.getTime() > cursor.deadline_at.getTime()
        || (match.deadline_at.getTime() === cursor.deadline_at.getTime() && match.id > cursor.id)
        || (match.deadline_at.getTime() === cursor.deadline_at.getTime()
          && match.id === cursor.id && match.deadline_kind > cursor.deadline_kind))
      : matches;
    const page = remaining.slice(0, limit);
    pageSizes.push(page.length);
    return page;
  }, async (match) => {
    processed.push(`${match.id}:${match.deadline_kind}`);
  });

  assert.deepEqual(pageSizes, [100, 100, 37]);
  assert.equal(fetchCalls, 3);
  assert.equal(processed.length, 237);
  assert.equal(new Set(processed).size, 237);
  assert.deepEqual(processed, matches.map((match) => `${match.id}:${match.deadline_kind}`));
});

test('preserves Upcoming status in subscriptions, rejects unknown status, and maps alert statuses cleanly', async () => {
  let savedFilters: DeadlineAlertFilters | undefined;
  const dependencies = createDependencies(async (_email, filters) => {
    savedFilters = filters;
    return true;
  });

  await subscribeToDeadlineAlertsForTest({
    email: 'upcoming@example.com',
    daysBefore: 3,
    filters: { status: 'Upcoming' },
  }, dependencies);

  assert.equal(savedFilters?.status, 'Upcoming');
  assert.equal(mapAlertStatusToDbStatus(savedFilters?.status), 'upcoming');
  assert.equal(mapAlertStatusToDbStatus('Open'), 'open');
  assert.equal(mapAlertStatusToDbStatus('Closing Soon'), 'closing_soon');
  assert.equal(mapAlertStatusToDbStatus('Ended'), 'ended');
  assert.equal(mapAlertStatusToDbStatus('all'), null);

  for (const invalidStatus of ['InvalidStatus', '__proto__', 123]) {
    await assert.rejects(
      subscribeToDeadlineAlertsForTest({
        email: 'upcoming@example.com',
        daysBefore: 3,
        filters: { status: invalidStatus as string },
      }, dependencies),
      (error: unknown) => error instanceof NotificationRequestError && error.statusCode === 400,
    );
  }

  await assert.rejects(
    subscribeToDeadlineAlertsForTest({
      email: 'upcoming@example.com',
      daysBefore: 3,
      filters: { platform: 'not-a-platform' },
    }, dependencies),
    (error: unknown) => error instanceof NotificationRequestError && error.statusCode === 400,
  );

  const invalidBeforeConfig = createDependencies(async () => true);
  invalidBeforeConfig.validateTokenSecret = () => {
    throw new Error('Configuration should not be checked for invalid input.');
  };
  await assert.rejects(
    subscribeToDeadlineAlertsForTest({
      email: 'upcoming@example.com',
      daysBefore: 3,
      filters: { status: 'InvalidStatus' },
    }, invalidBeforeConfig),
    (error: unknown) => error instanceof NotificationRequestError && error.statusCode === 400,
  );
});
