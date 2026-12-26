import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import type { IncomingMessage, ServerResponse } from 'node:http';

if (!process.env.HACKRADAR_LEARNING_PROGRESS_TEST_CHILD) {
  execFileSync(process.execPath, ['-r', 'ts-node/register', __filename], {
    stdio: 'inherit',
    env: { ...process.env, HACKRADAR_LEARNING_PROGRESS_TEST_CHILD: '1' },
  });
} else {
  void run().catch((error: unknown) => {
    console.error(error);
    process.exitCode = 1;
  });
}

async function run(): Promise<void> {
  const dbModule = await import('../src/db');
  const auth = await import('../src/teams/auth');
  const service = await import('../src/learning/service');
  const { handleLearningRoute } = await import('../src/api/learningRoutes');

  const userId = '00000000-0000-4000-8000-000000000001';
  const roadmapId = '11111111-1111-4111-8111-111111111111';
  const milestoneId = '22222222-2222-4222-8222-222222222222';
  const sampleResources = [
    {
      title: 'TypeScript Handbook',
      description: 'Official TypeScript documentation',
      category: 'documentation',
      provider: 'Microsoft',
      url: 'https://www.typescriptlang.org/docs/',
      relatedSkill: 'TypeScript',
      cost: 'free',
    },
  ];
  const rawMilestoneRow = {
    id: milestoneId,
    roadmapId,
    title: 'Master TypeScript Types',
    description: 'Deep dive into narrowing and generics',
    phase: 'Phase 1 – Foundations',
    topics: ['Generics', 'Narrowing'],
    exercises: ['Type a generic repository'],
    estimatedDuration: '3 hours',
    orderIndex: 0,
    status: 'completed' as const,
    resources: JSON.stringify(sampleResources),
    completionCriteria: 'Pass typechecks without any casts',
    createdAt: new Date('2026-01-01T00:00:00.000Z'),
    updatedAt: new Date('2026-01-02T00:00:00.000Z'),
  };

  let selectCall = 0;
  const mockDb = {
    transaction: async <T>(cb: (tx: unknown) => Promise<T>) => {
      selectCall = 0;
      const tx = {
        select: () => ({
          from: () => ({
            where: () => {
              selectCall += 1;
              if (selectCall === 1) {
                return { limit: async () => [{ id: roadmapId }] };
              }
              return Promise.resolve([{ status: 'completed' }]);
            },
          }),
        }),
        update: () => ({
          set: () => ({
            where: () => ({
              returning: async () => [rawMilestoneRow],
            }),
          }),
        }),
      };
      return cb(tx);
    },
  };

  Object.defineProperty(dbModule, 'db', {
    configurable: true,
    value: mockDb,
  });

  // Service unit verification: raw DB JSON string is normalized to LearningResource[] array.
  const serviceResult = await service.updateMilestoneProgress(userId, roadmapId, milestoneId, 'completed');
  assert.ok(serviceResult);
  assert.equal(Array.isArray(serviceResult.milestone.resources), true);
  assert.deepEqual(serviceResult.milestone.resources, sampleResources);
  assert.deepEqual(serviceResult.progress, {
    total: 1,
    completed: 1,
    inProgress: 0,
    remaining: 0,
    completionPercentage: 100,
  });

  // Malformed or missing resource strings degrade safely to [].
  assert.deepEqual(service.parseMilestoneResources(null), []);
  assert.deepEqual(service.parseMilestoneResources('{not-json'), []);
  assert.deepEqual(service.parseMilestoneResources('{"not":"array"}'), []);

  // Route integration verification through PATCH progress endpoint.
  const response = { status: 0, body: undefined as unknown };
  const sendJson = (_res: ServerResponse, statusCode: number, body: unknown) => {
    response.status = statusCode;
    response.body = body;
  };
  const token = auth.signAuthToken(userId, 'learner@example.com');
  const url = new URL(`http://localhost/api/v1/learning-roadmaps/${roadmapId}/milestones/${milestoneId}/progress`);

  await handleLearningRoute(
    { method: 'PATCH', headers: { authorization: `Bearer ${token}` } } as IncomingMessage,
    {} as ServerResponse,
    url,
    undefined,
    sendJson,
    async () => ({ status: 'completed' }),
  );

  assert.equal(response.status, 200);
  const payload = response.body as {
    milestone: { resources: unknown };
    progress: { completed: number };
    roadmapStatus: string;
  };
  assert.equal(Array.isArray(payload.milestone.resources), true);
  assert.deepEqual(payload.milestone.resources, sampleResources);
  assert.equal(payload.progress.completed, 1);
  assert.equal(payload.roadmapStatus, 'completed');
  console.log('Learning roadmap milestone progress contract tests passed');
}
