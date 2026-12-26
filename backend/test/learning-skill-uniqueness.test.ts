import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { PgDialect } from 'drizzle-orm/pg-core';

if (!process.env.HACKRADAR_SKILL_UNIQUENESS_TEST_CHILD) {
  execFileSync(process.execPath, ['-r', 'ts-node/register', __filename], {
    stdio: 'inherit',
    env: { ...process.env, HACKRADAR_SKILL_UNIQUENESS_TEST_CHILD: '1' },
  });
} else {
  void run().catch((error: unknown) => {
    console.error(error);
    process.exitCode = 1;
  });
}

async function run(): Promise<void> {
  const dbModule = await import('../src/db');
  const schema = await import('../src/db/schema');
  const service = await import('../src/learning/service');
  const { analyzeSkillGaps } = await import('../src/learning/analyzer');
  const dialect = new PgDialect();
  const userId = '00000000-0000-4000-8000-000000000001';
  const stored: Array<Record<string, unknown> & { userId: string; skillName: string }> = [];
  let lockCalls = 0;
  let serial: Promise<void> = Promise.resolve();

  const mockDb = {
    transaction: async <T>(callback: (tx: unknown) => Promise<T>): Promise<T> => {
      const previous = serial;
      let release = () => {};
      serial = new Promise<void>((resolve) => { release = resolve; });
      await previous;
      const tx = {
        select: () => ({
          from: (table: unknown) => ({
            where: (condition: Parameters<PgDialect['sqlToQuery']>[0]) => {
              const params = dialect.sqlToQuery(condition).params;
              if (table === schema.users) {
                return {
                  for: async (mode: string) => {
                    assert.equal(mode, 'update');
                    lockCalls += 1;
                    return [{ id: userId }];
                  },
                };
              }
              assert.equal(table, schema.userSkills);
              assert.deepEqual(params, [userId]);
              return stored.filter((skill) => skill.userId === userId).map((skill) => ({ skillName: skill.skillName }));
            },
          }),
        }),
        insert: () => ({
          values: (input: Record<string, unknown> & { userId: string; skillName: string }) => ({
            returning: async () => {
              const created = { id: `skill-${stored.length + 1}`, ...input };
              stored.push(created);
              return [created];
            },
          }),
        }),
      };
      try {
        return await callback(tx);
      } finally {
        release();
      }
    },
  };
  Object.defineProperty(dbModule, 'db', { configurable: true, value: mockDb });

  const add = (skillName: string, proficiencyLevel: 'beginner' | 'intermediate' | 'advanced') =>
    service.addUserSkill({
      userId,
      skillName,
      category: 'framework',
      proficiencyLevel,
      evidenceSource: 'declared',
    });

  const concurrent = await Promise.allSettled([
    add('React', 'advanced'),
    add('react', 'beginner'),
  ]);
  assert.equal(concurrent.filter((result) => result.status === 'fulfilled').length, 1);
  assert.equal(concurrent.filter((result) => result.status === 'rejected').length, 1);
  assert.match(String((concurrent.find((result) => result.status === 'rejected') as PromiseRejectedResult).reason), /unique/i);
  assert.equal(lockCalls, 2, 'each insert attempt serializes on the owning user row');
  assert.equal(stored.length, 1, 'case variants cannot race into storage');

  const analysis = analyzeSkillGaps(stored as never, {
    targetType: 'goal',
    targetLabel: 'Frontend development',
    requiredSkills: ['react'],
  });
  assert.deepEqual(analysis.matchedSkills, ['react'], 'analysis matches the stored display-cased skill by canonical identity');

  const legacyVariants = [
    { skillName: 'React', category: 'framework', proficiencyLevel: 'beginner' as const, evidenceSource: 'declared' },
    { skillName: 'react', category: 'framework', proficiencyLevel: 'advanced' as const, evidenceSource: 'declared' },
  ];
  const analyzeLegacyVariants = (skills: typeof legacyVariants) => analyzeSkillGaps(skills, {
    targetType: 'goal',
    targetLabel: 'Frontend development',
    requiredSkills: ['React'],
  });
  const forwardLegacyAnalysis = analyzeLegacyVariants(legacyVariants);
  const reverseLegacyAnalysis = analyzeLegacyVariants([...legacyVariants].reverse());
  assert.deepEqual(forwardLegacyAnalysis, reverseLegacyAnalysis, 'legacy case variants analyze independently of row order');
  assert.deepEqual(forwardLegacyAnalysis.matchedSkills, ['React'], 'legacy duplicates use the strongest proficiency');
  console.log('Case-insensitive skill uniqueness and analyzer identity tests passed');
}
