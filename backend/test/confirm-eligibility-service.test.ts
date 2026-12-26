import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';

if (!process.env.HACKRADAR_CONFIRM_ELIGIBILITY_SERVICE_TEST_CHILD) {
  execFileSync(process.execPath, ['-r', 'ts-node/register', __filename], {
    stdio: 'inherit',
    env: { ...process.env, HACKRADAR_CONFIRM_ELIGIBILITY_SERVICE_TEST_CHILD: '1' },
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
  let profile: { userId: string; eligibleHackathons: string[] } | null = null;
  let currentEventId = '';
  let updates = 0;

  const fakeDb = {
    transaction: async <T>(callback: (tx: unknown) => Promise<T>): Promise<T> => {
      const tx = {
        select: () => ({
          from: (table: unknown) => ({
            where: () => ({
              limit: () => ({
                for: async (mode: string) => {
                  assert.equal(table, schema.developerProfiles);
                  assert.equal(mode, 'update');
                  return profile ? [{ ...profile }] : [];
                },
              }),
            }),
          }),
        }),
        update: () => ({
          set: () => ({
            where: () => ({
              returning: async () => {
                if (!profile) return [];
                updates += 1;
                profile.eligibleHackathons.push(currentEventId);
                return [{ userId: profile.userId }];
              },
            }),
          }),
        }),
      };
      return callback(tx);
    },
  };
  Object.defineProperty(dbModule, 'db', { configurable: true, value: fakeDb });
  const { confirmEligibility } = await import('../src/teams/service');

  const userId = '00000000-0000-4000-8000-000000000001';
  currentEventId = '11111111-1111-4111-8111-111111111111';
  assert.equal(await confirmEligibility(userId, currentEventId), 0, 'missing profile returns no updated rows');
  assert.equal(updates, 0, 'missing profile does not attempt an update');

  profile = { userId, eligibleHackathons: [] };
  assert.equal(await confirmEligibility(userId, currentEventId), 1, 'existing profile confirms eligibility');
  assert.equal(await confirmEligibility(userId, currentEventId), 1, 'repeat confirmation remains successful');
  assert.deepEqual(profile.eligibleHackathons, [currentEventId], 'repeat confirmation does not duplicate the event');
  assert.equal(updates, 1, 'idempotent repeat does not issue a second update');
  console.log('Eligibility confirmation service contract tests passed');
}
