import assert from 'node:assert/strict';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import test from 'node:test';
import { URL } from 'node:url';
import { handleTrackerRoute, type TrackerRouteDependencies } from '../src/api/trackerRoutes';
import { getParticipationSyncMode, shouldSyncParticipationForStage } from '../src/tracker/service';
import type { TrackedHackathonItem, TrackerListResponse } from '../src/tracker/types';
import { TrackerRequestError } from '../src/tracker/validation';

const USER_A = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const HACK_1 = '11111111-1111-4111-8111-111111111111';

function sendJson(res: ServerResponse, statusCode: number, body: unknown) {
  res.writeHead(statusCode, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify(body));
}

function parseBody(req: IncomingMessage, maxBytes = 32 * 1024): Promise<unknown> {
  return new Promise((resolve, reject) => {
    let raw = '';
    let size = 0;
    req.on('data', (chunk) => {
      size += Buffer.byteLength(chunk);
      if (size > maxBytes) {
        reject(new Error('Request body too large'));
        return;
      }
      raw += chunk;
    });
    req.on('end', () => {
      try {
        resolve(raw ? JSON.parse(raw) : {});
      } catch {
        reject(new Error('Invalid JSON payload'));
      }
    });
    req.on('error', reject);
  });
}

function makeTrackedItem(overrides: Partial<TrackedHackathonItem> = {}): TrackedHackathonItem {
  return {
    id: '99999999-9999-4999-8999-999999999999',
    userId: USER_A,
    hackathonId: HACK_1,
    stage: 'saved',
    priority: 'medium',
    notes: null,
    createdAt: '2026-12-01T00:00:00.000Z',
    updatedAt: '2026-12-01T00:00:00.000Z',
    hackathon: {
      id: HACK_1,
      slug: 'ai-builders-sprint',
      title: 'AI Builders Sprint',
      platform: 'Devpost',
      sourceUrl: 'https://example.com/ai-builders',
      imageUrl: null,
      organizer: 'Demo Org',
      mode: 'Online',
      status: 'open',
      eligibility: 'open',
      country: null,
      location: 'Online',
      prize: '$10,000',
      tags: ['AI'],
      registrationDeadline: '2026-12-20T18:00:00.000Z',
      submissionDeadline: '2026-12-25T18:00:00.000Z',
      startDate: '2026-12-22T09:00:00.000Z',
      eventEndDate: '2026-12-25T18:00:00.000Z',
    },
    ...overrides,
  };
}

async function withServer(
  deps: TrackerRouteDependencies,
  run: (baseUrl: string) => Promise<void>
): Promise<void> {
  const srv = createServer((req, res) => {
    const url = new URL(req.url ?? '/', 'http://127.0.0.1');
    void handleTrackerRoute(req, res, url, undefined, sendJson, parseBody, deps).then((handled) => {
      if (!handled) {
        sendJson(res, 404, { error: 'Not found' });
      }
    });
  });
  await new Promise<void>((resolve) => srv.listen(0, '127.0.0.1', resolve));
  const address = srv.address();
  const port = typeof address === 'object' && address ? address.port : 0;
  try {
    await run(`http://127.0.0.1:${port}`);
  } finally {
    await new Promise<void>((resolve) => srv.close(() => resolve()));
  }
}

test('shouldSyncParticipationForStage and getParticipationSyncMode prevent withdrawn from creating new registrations', () => {
  assert.equal(getParticipationSyncMode('saved'), 'none');
  assert.equal(getParticipationSyncMode('withdrawn'), 'update_only');
  assert.equal(getParticipationSyncMode('registered'), 'upsert');
  assert.equal(getParticipationSyncMode('participating'), 'upsert');
  assert.equal(getParticipationSyncMode('completed'), 'upsert');

  assert.equal(shouldSyncParticipationForStage('saved'), false);
  assert.equal(shouldSyncParticipationForStage('registered'), true);
  assert.equal(shouldSyncParticipationForStage('participating'), true);
  assert.equal(shouldSyncParticipationForStage('completed'), true);
  assert.equal(shouldSyncParticipationForStage('withdrawn'), true);
});

test('trackHackathon maps PostgreSQL 23503 foreign-key race to 404 Hackathon not found', async () => {
  const deps: TrackerRouteDependencies = {
    getAuthUser: () => ({ userId: USER_A, email: 'builder@example.com', exp: Math.floor(Date.now() / 1000) + 3600 }),
    listTrackedHackathons: async () => { throw new Error('unused'); },
    getTrackedConflicts: async () => { throw new Error('unused'); },
    trackHackathon: async () => {
      throw new TrackerRequestError('Hackathon not found.', 404);
    },
    updateTrackedHackathon: async () => { throw new Error('unused'); },
    untrackHackathon: async () => { throw new Error('unused'); },
    getHackathonForIcs: async () => null,
  };

  await withServer(deps, async (baseUrl) => {
    const res = await fetch(`${baseUrl}/api/tracker`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ slug: 'deleted-during-save', stage: 'withdrawn' }),
    });
    assert.equal(res.status, 404);
    const body = (await res.json()) as { error: string };
    assert.equal(body.error, 'Hackathon not found.');
  });
});

test('tracker API enforces 401 auth, 503 missing prod secret, validation, duplicate 409, and public .ics export', async () => {
  let authedUser: { userId: string; email: string; exp: number } | null = null;
  const savedSet = new Set<string>();
  const capturedUpdates: Array<{ userId: string; hackathonId: string; patch: unknown }> = [];

  const deps: TrackerRouteDependencies = {
    getAuthUser: () => authedUser,
    listTrackedHackathons: async (userId, options): Promise<TrackerListResponse> => ({
      items: [makeTrackedItem({ userId })],
      summary: {
        total: 1,
        byStage: { saved: 1, registered: 0, participating: 0, completed: 0, withdrawn: 0 },
        activeCount: 1,
        upcomingDeadlinesCount: 1,
        conflictCount: 0,
      },
      conflicts: {
        proximityWindowHours: options?.proximityWindowHours ?? 48,
        analyzedActiveCount: 1,
        excludedInactiveCount: 0,
        conflicts: [],
        incompleteEvents: [],
      },
    }),
    getTrackedConflicts: async (_userId, windowHours) => ({
      proximityWindowHours: windowHours ?? 48,
      analyzedActiveCount: 0,
      excludedInactiveCount: 0,
      conflicts: [],
      incompleteEvents: [],
    }),
    trackHackathon: async (userId, input) => {
      if (savedSet.has(`${userId}:${input.hackathonRef}`)) {
        throw new TrackerRequestError('Already tracked', 409);
      }
      savedSet.add(`${userId}:${input.hackathonRef}`);
      return makeTrackedItem({ userId, stage: input.stage, priority: input.priority, notes: input.notes });
    },
    updateTrackedHackathon: async (userId, hackathonId, patch) => {
      capturedUpdates.push({ userId, hackathonId, patch });
      return makeTrackedItem({
        userId,
        hackathonId,
        stage: patch.stage ?? 'saved',
        priority: patch.priority ?? 'medium',
        notes: patch.notes ?? null,
      });
    },
    untrackHackathon: async () => undefined,
    getHackathonForIcs: async (slug) =>
      slug === 'ai-builders-sprint'
        ? {
            id: HACK_1,
            slug,
            title: 'AI Builders Sprint',
            sourceUrl: 'https://example.com/ai-builders',
            registrationDeadline: '2026-12-20T18:00:00Z',
          }
        : null,
  };

  await withServer(deps, async (baseUrl) => {
    // 1. Public .ics export works without authentication
    const icsRes = await fetch(`${baseUrl}/api/hackathons/ai-builders-sprint/calendar.ics`);
    assert.equal(icsRes.status, 200);
    assert.match(icsRes.headers.get('content-type') ?? '', /^text\/calendar/i);
    assert.match(
      icsRes.headers.get('content-disposition') ?? '',
      /^attachment; filename="ai-builders-sprint-schedule\.ics"$/
    );
    assert.equal(icsRes.headers.get('x-content-type-options'), 'nosniff');
    const icsBody = await icsRes.text();
    assert.match(icsBody, /BEGIN:VCALENDAR\r\n/);
    assert.match(icsBody, /END:VCALENDAR\r\n$/);

    // Malformed path encoding -> 400
    const badSlugRes = await fetch(`${baseUrl}/api/hackathons/%E0%A4%A/calendar.ics`);
    assert.equal(badSlugRes.status, 400);

    // 2. Protected routes reject unauthenticated users with 401
    const unauthRes = await fetch(`${baseUrl}/api/tracker`);
    assert.equal(unauthRes.status, 401);

    // 3. Production guard returns 503 when TEAM_AUTH_SECRET is missing
    const prevEnv = process.env.NODE_ENV;
    const prevSecret = process.env.TEAM_AUTH_SECRET;
    process.env.NODE_ENV = 'production';
    delete process.env.TEAM_AUTH_SECRET;
    try {
      const guardRes = await fetch(`${baseUrl}/api/tracker`);
      assert.equal(guardRes.status, 503);
    } finally {
      process.env.NODE_ENV = prevEnv;
      if (prevSecret !== undefined) process.env.TEAM_AUTH_SECRET = prevSecret;
    }

    // 4. Authenticate as User A
    authedUser = { userId: USER_A, email: 'builder@example.com', exp: Math.floor(Date.now() / 1000) + 3600 };

    // Create + duplicate 409 check
    const createRes = await fetch(`${baseUrl}/api/tracker`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ slug: 'ai-builders-sprint', priority: 'high', notes: 'Form team early' }),
    });
    assert.equal(createRes.status, 201);

    const dupRes = await fetch(`${baseUrl}/api/tracker`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ slug: 'ai-builders-sprint' }),
    });
    assert.equal(dupRes.status, 409);

    // Invalid JSON -> 400 (never 500!)
    const badJsonRes = await fetch(`${baseUrl}/api/tracker`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{invalid json',
    });
    assert.equal(badJsonRes.status, 400);

    // Oversized body -> 413 (never 500!)
    const hugeRes = await fetch(`${baseUrl}/api/tracker`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ slug: 'ai-builders-sprint', notes: 'x'.repeat(40_000) }),
    });
    assert.equal(hugeRes.status, 413);

    // Empty PATCH -> 400
    const emptyPatch = await fetch(`${baseUrl}/api/tracker/${HACK_1}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    });
    assert.equal(emptyPatch.status, 400);

    // Invalid stage PATCH -> 400
    const badStagePatch = await fetch(`${baseUrl}/api/tracker/${HACK_1}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ stage: 'winner' }),
    });
    assert.equal(badStagePatch.status, 400);

    // Valid PATCH -> 200 scoped to User A
    const validPatch = await fetch(`${baseUrl}/api/tracker/${HACK_1}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ stage: 'registered', priority: 'high', notes: 'Registered!' }),
    });
    assert.equal(validPatch.status, 200);
    assert.equal(capturedUpdates.length, 1);
    assert.equal(capturedUpdates[0].userId, USER_A);

    // Invalid windowHours -> 400
    const badWindowRes = await fetch(`${baseUrl}/api/tracker/conflicts?windowHours=9999`);
    assert.equal(badWindowRes.status, 400);

    // Delete -> 200
    const delRes = await fetch(`${baseUrl}/api/tracker/${HACK_1}`, { method: 'DELETE' });
    assert.equal(delRes.status, 200);

    // Invalid UUID -> 400
    const badIdRes = await fetch(`${baseUrl}/api/tracker/not-a-uuid`, { method: 'DELETE' });
    assert.equal(badIdRes.status, 400);
  });
});
