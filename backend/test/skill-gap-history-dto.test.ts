import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';

if (!process.env.HACKRADAR_SKILL_GAP_HISTORY_TEST_CHILD) {
  execFileSync(process.execPath, ['-r', 'ts-node/register', __filename], {
    stdio: 'inherit',
    env: { ...process.env, HACKRADAR_SKILL_GAP_HISTORY_TEST_CHILD: '1' },
  });
} else {
  void run().catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });
}

async function run() {
  const dbModule = await import('../src/db');

  const sampleRows = [
    {
      id: 'row-1',
      userId: 'user-1',
      targetType: 'hackathon',
      targetId: 'hack-1',
      targetLabel: 'AI Hack',
      matchedSkills: JSON.stringify(['TypeScript']),
      missingSkills: JSON.stringify([{ name: 'PyTorch', priority: 'high' }]),
      partialSkills: JSON.stringify([{ name: 'Docker', priority: 'medium' }]),
      analysisMetadata: JSON.stringify({
        requirementsIncomplete: false,
        incompleteReason: null,
        summary: { readinessScore: 50 },
      }),
      createdAt: new Date('2026-02-01T00:00:00Z'),
    },
    {
      id: 'row-2',
      userId: 'user-1',
      targetType: 'goal',
      targetId: null,
      targetLabel: 'Broken JSON fallback',
      matchedSkills: '{not-valid-json',
      missingSkills: null as unknown as string,
      partialSkills: '123',
      analysisMetadata: 'not-an-object',
      createdAt: new Date('2026-01-01T00:00:00Z'),
    },
  ];

  const fakeDb = {
    select: () => ({
      from: () => ({
        where: () => ({
          orderBy: () => ({
            limit: async () => sampleRows,
          }),
        }),
      }),
    }),
  };
  Object.defineProperty(dbModule, 'db', { value: fakeDb });

  const { listSkillGapHistory } = await import('../src/learning/service');
  const history = await listSkillGapHistory('user-1');

  assert.equal(history.length, 2);
  assert.deepEqual(history[0].matchedSkills, ['TypeScript']);
  assert.deepEqual(history[0].missingSkills, [{ name: 'PyTorch', priority: 'high' }]);
  assert.deepEqual(history[0].partialSkills, [{ name: 'Docker', priority: 'medium' }]);
  assert.deepEqual(history[0].analysisMetadata, {
    requirementsIncomplete: false,
    incompleteReason: null,
    summary: { readinessScore: 50 },
  });

  // Malformed/null fallbacks
  assert.deepEqual(history[1].matchedSkills, []);
  assert.deepEqual(history[1].missingSkills, []);
  assert.deepEqual(history[1].partialSkills, []);
  assert.deepEqual(history[1].analysisMetadata, {});

  console.log('Skill gap history DTO tests passed');
}
