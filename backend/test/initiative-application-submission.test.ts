import assert from 'node:assert/strict';
import * as rateLimitModule from '../src/middleware/publicRateLimit';
import { submitWithDeps } from '../src/services/initiativeApplications';
import { CONTRIBUTOR_INITIATIVE_ID } from '../src/services/initiativeApplications';

// Neutralize the public rate limiter so this unit test only exercises the
// submission guard logic.
(rateLimitModule as any).consumePublicRateLimit = async () => ({
  limit: 100,
  remaining: 99,
  resetAt: 0,
  limited: false,
});

let insertedValues: any = null;
const currentInitiative: any = { id: CONTRIBUTOR_INITIATIVE_ID, status: 'active', concludedAt: null };

const validBody = {
  email: 'alice@example.com',
  githubUsername: 'alice',
  contributionAreas: ['engineering', 'documentation'],
  experienceLevel: 'Intermediate',
  availability: '1-3 hours/week',
  contributionTypes: ['Fix issues'],
  motivation: 'I want to help.',
  privacyAcknowledged: true,
};

async function run(): Promise<void> {
  // 1. Active initiative accepts applications.
  currentInitiative.status = 'active';
  currentInitiative.concludedAt = null;
  insertedValues = null;
  const result = await submitWithDeps(validBody, '127.0.0.1', {
    getInitiative: async () => ({ ...currentInitiative }),
    insertApplication: async (values: any) => {
      insertedValues = values;
      return { ...values, id: 'app-1', createdAt: new Date() };
    },
    sendNotification: async () => {},
  });
  assert.strictEqual(result.application.email, 'alice@example.com');
  assert.strictEqual(insertedValues.email, 'alice@example.com');
  assert.strictEqual(insertedValues.initiativeId, CONTRIBUTOR_INITIATIVE_ID);
  console.log('Active initiative accepts applications');

  // 2. Concluded initiative rejects applications without storing anything.
  currentInitiative.status = 'concluded';
  currentInitiative.concludedAt = new Date();
  insertedValues = null;
  await assert.rejects(
    submitWithDeps(validBody, '127.0.0.1', {
      getInitiative: async () => ({ ...currentInitiative }),
      insertApplication: async (values: any) => {
        insertedValues = values;
        return {} as any;
      },
      sendNotification: async () => {},
    }),
    (error: unknown) =>
      error instanceof Error &&
      error.message === 'This initiative is not accepting applications.' &&
      'statusCode' in error &&
      error.statusCode === 409,
    'concluded initiative must reject with 409',
  );
  assert.strictEqual(insertedValues, null, 'nothing is stored for a concluded initiative');
  console.log('Concluded initiative rejects applications with 409');

  // 3. Missing initiative rejects applications.
  insertedValues = null;
  await assert.rejects(
    submitWithDeps(validBody, '127.0.0.1', {
      getInitiative: async () => null,
      insertApplication: async (values: any) => {
        insertedValues = values;
        return {} as any;
      },
      sendNotification: async () => {},
    }),
    (error: unknown) =>
      error instanceof Error &&
      error.message === 'This initiative is not accepting applications.' &&
      'statusCode' in error &&
      error.statusCode === 409,
    'missing initiative must reject with 409',
  );
  assert.strictEqual(insertedValues, null, 'nothing is stored when the initiative does not exist');
  console.log('Missing initiative rejects applications with 409');

  console.log('Initiative application submission tests passed');
}

void run().catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});
