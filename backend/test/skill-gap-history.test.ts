import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { desc, eq } from 'drizzle-orm';
import { skillGapAnalyses } from '../src/db/schema';

if (!process.env.HACKRADAR_HISTORY_TEST_CHILD) {
  execFileSync(process.execPath, ['-r', 'ts-node/register', __filename], {
    stdio: 'inherit',
    env: { ...process.env, HACKRADAR_HISTORY_TEST_CHILD: '1' },
  });
} else {
  void run().catch((error: unknown) => {
    console.error(error);
    process.exitCode = 1;
  });
}

async function run() {
  const dbModule = await import('../src/db');
  const { signAuthToken } = await import('../src/teams/auth');
  const { handleLearningRoute } = await import('../src/api/learningRoutes');

  const userId = '00000000-0000-4000-8000-000000000001';
  const matched = ['TypeScript'];
  const missing = [{ skill: 'SQL', priority: 'High', reason: 'Required', foundational: true }];
  const partial = [{ skill: 'Go', priority: 'Low', reason: 'Optional', foundational: false }];
  const metadata = { requirementsIncomplete: false, incompleteReason: null, summary: 'One match' };
  const newest = { id: 'new', userId, targetLabel: 'Backend', createdAt: new Date('2026-12-20') };
  const older = { id: 'old', userId, targetLabel: 'Web', createdAt: new Date('2026-12-19') };
  const rows = [
    {
      ...newest,
      matchedSkills: JSON.stringify(matched),
      missingSkills: JSON.stringify(missing),
      partialSkills: JSON.stringify(partial),
      analysisMetadata: JSON.stringify(metadata),
    },
    { ...older, matchedSkills: '{', missingSkills: null, partialSkills: '{}', analysisMetadata: 'broken' },
    { id: 'oldest', matchedSkills: 'null', missingSkills: '[]', partialSkills: null, analysisMetadata: null },
  ];

  const query = {
    from(table: unknown) { assert.equal(table, skillGapAnalyses); return this; },
    where(filter: unknown) { assert.deepEqual(filter, eq(skillGapAnalyses.userId, userId)); return this; },
    orderBy(order: unknown) { assert.deepEqual(order, desc(skillGapAnalyses.createdAt)); return this; },
    async limit(count: number) { assert.equal(count, 20); return rows; },
  };
  Object.defineProperty(dbModule, 'db', { value: { select: () => query } });

  const token = signAuthToken(userId, 'learner@example.com');
  let response: unknown;
  await handleLearningRoute(
    { method: 'GET', headers: { authorization: `Bearer ${token}` } } as IncomingMessage,
    {} as ServerResponse,
    new URL('http://localhost/api/v1/skill-gap/history'),
    undefined,
    (_res, status, body) => {
      assert.equal(status, 200);
      response = body;
    },
    async () => ({}),
  );

  const empty = { matchedSkills: [], missingSkills: [], partialSkills: [], analysisMetadata: {} };
  assert.deepEqual(response, {
    history: [
      { ...newest, matchedSkills: matched, missingSkills: missing, partialSkills: partial, analysisMetadata: metadata },
      { ...older, ...empty },
      { id: 'oldest', ...empty },
    ],
  });
  console.log('Skill gap history API tests passed');
}
