import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import type { IncomingMessage, ServerResponse } from 'node:http';

if (!process.env.HACKRADAR_LEARNING_HACKATHON_TARGET_TEST_CHILD) {
  execFileSync(process.execPath, ['-r', 'ts-node/register', __filename], {
    stdio: 'inherit',
    env: { ...process.env, HACKRADAR_LEARNING_HACKATHON_TARGET_TEST_CHILD: '1' },
  });
} else {
  void run().catch((error: unknown) => {
    console.error(error);
    process.exitCode = 1;
  });
}

async function run(): Promise<void> {
  const auth = await import('../src/teams/auth');
  const teamsService = await import('../src/teams/service');
  const learningService = await import('../src/learning/service');
  const { handleLearningRoute } = await import('../src/api/learningRoutes');

  const userId = '00000000-0000-4000-8000-000000000001';
  const hackathon = {
    id: '11111111-1111-4111-8111-111111111111',
    slug: 'valid-hackathon',
    title: 'Valid Hackathon',
    themes: ['AI'],
  };
  const lookups: string[] = [];
  const savedTargets: Array<{ targetType: string; targetId: string | null }> = [];
  Object.defineProperty(teamsService, 'getHackathonByIdOrSlug', {
    configurable: true,
    value: async (ref: string) => {
      lookups.push(ref);
      return ref === hackathon.id || ref === hackathon.slug ? hackathon : null;
    },
  });
  Object.defineProperty(learningService, 'listUserSkills', {
    configurable: true,
    value: async () => [],
  });
  Object.defineProperty(learningService, 'saveSkillGapAnalysis', {
    configurable: true,
    value: async (_user: string, analysis: { targetType: string; targetId: string | null }) => {
      savedTargets.push({ targetType: analysis.targetType, targetId: analysis.targetId });
      return { id: `analysis-${savedTargets.length}` };
    },
  });
  Object.defineProperty(learningService, 'createRoadmapWithMilestones', {
    configurable: true,
    value: async () => ({
      roadmap: {
        id: 'roadmap-1',
        title: 'Valid Hackathon roadmap',
        description: null,
        targetGoal: 'Prepare for a hackathon',
        status: 'active',
        createdAt: new Date(),
      },
      milestones: [],
    }),
  });

  const token = auth.signAuthToken(userId, 'learner@example.com');
  const call = async (path: string, body: Record<string, unknown>) => {
    const response: { status: number; body: unknown } = { status: 0, body: undefined };
    const handled = await handleLearningRoute(
      { method: 'POST', headers: { authorization: `Bearer ${token}` } } as IncomingMessage,
      {} as ServerResponse,
      new URL(`http://localhost${path}`),
      undefined,
      (_res, statusCode, payload) => {
        response.status = statusCode;
        response.body = payload;
      },
      async () => body,
    );
    assert.equal(handled, true);
    return response;
  };

  const analyze = '/api/v1/skill-gap/analyze';
  const generate = '/api/v1/learning-roadmaps/generate';
  const hackathonBody = { targetType: 'hackathon', targetLabel: 'Hackathon', requiredSkills: ['TypeScript'] };

  assert.equal((await call(analyze, hackathonBody)).status, 400, 'analysis rejects a missing target ID');
  assert.equal((await call(generate, hackathonBody)).status, 400, 'roadmap generation rejects a missing target ID');
  assert.equal((await call(analyze, { ...hackathonBody, targetId: 'unknown-hackathon' })).status, 400);
  assert.equal((await call(generate, { ...hackathonBody, targetId: 'unknown-hackathon' })).status, 400);
  assert.equal(savedTargets.length, 0, 'invalid hackathon references must not be persisted');

  const validAnalysis = await call(analyze, { ...hackathonBody, targetId: hackathon.slug });
  assert.equal(validAnalysis.status, 200, 'a valid slug still works for skill-gap analysis');
  assert.equal((validAnalysis.body as { analysis: { targetId: string } }).analysis.targetId, hackathon.id);

  const validRoadmap = await call(generate, { ...hackathonBody, targetId: hackathon.id });
  assert.equal(validRoadmap.status, 201, 'a valid ID still works for roadmap generation');
  assert.equal((validRoadmap.body as { analysis: { targetId: string } }).analysis.targetId, hackathon.id);
  // #364: truncation is reported in the response
  const sixRoadmap = await call(generate, { targetType: 'goal', targetLabel: 'Systems', requiredSkills: ['Rust', 'Go', 'Kubernetes', 'Terraform', 'Kafka', 'Redis'] });
  assert.equal(sixRoadmap.status, 201, 'six missing skills still generate');
  assert.ok((sixRoadmap.body as { truncatedSkills?: string[] }).truncatedSkills?.includes('Redis'), 'truncation is reported');

  const lookupsBeforeGoals = lookups.length;
  assert.equal((await call(analyze, { targetType: 'goal', targetLabel: 'Learn Rust' })).status, 200);
  // #362: generation with no resolvable target skills must not persist a
  // zero-milestone roadmap — it is rejected instead of returning 201.
  const savedBeforeEmptyGenerate = savedTargets.length;
  assert.equal((await call(generate, { targetType: 'goal', targetLabel: 'Learn Rust' })).status, 400, 'empty-requirements generation is rejected');
  assert.equal(savedTargets.length, savedBeforeEmptyGenerate, 'empty generation persists nothing');
  assert.equal((await call(generate, { targetType: 'goal', targetLabel: 'Learn Rust', requiredSkills: ['Rust'] })).status, 201);
  assert.equal(lookups.length, lookupsBeforeGoals, 'non-hackathon targets must not perform hackathon lookup');
  assert.equal(savedTargets.at(-1)?.targetType, 'goal');
  console.log('Learning hackathon target API tests passed');
}
