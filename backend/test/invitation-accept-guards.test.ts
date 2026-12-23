import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { PgDialect } from 'drizzle-orm/pg-core';

const TEAM_ID = '11111111-1111-4111-8111-111111111111';
const EVENT_ID = '22222222-2222-4222-8222-222222222222';
const USER_ID = '33333333-3333-4333-8333-333333333333';
const INVITATION_ID = '44444444-4444-4444-8444-444444444444';

if (!process.env.HACKRADAR_INVITATION_ACCEPT_GUARDS_TEST_CHILD) {
  execFileSync(process.execPath, ['-r', 'ts-node/register', __filename], {
    stdio: 'inherit',
    env: { ...process.env, HACKRADAR_INVITATION_ACCEPT_GUARDS_TEST_CHILD: '1' },
  });
} else {
  void run().catch((error: unknown) => {
    console.error(error);
    process.exitCode = 1;
  });
}

async function run(): Promise<void> {
  const dialect = new PgDialect();
  const dbModule = await import('../src/db');
  const schema = await import('../src/db/schema');
  const invitation = {
    id: INVITATION_ID,
    teamId: TEAM_ID,
    hackathonId: EVENT_ID,
    senderId: '55555555-5555-4555-8555-555555555555',
    recipientId: USER_ID,
    message: null,
    status: 'pending' as const,
    expiresAt: new Date(Date.now() + 60_000),
  };
  const team = { id: TEAM_ID, hackathonId: EVENT_ID, targetSize: 4, isOpen: false };
  let eligibleHackathons: string[] = [];
  let insertedMembers = 0;
  let acceptedInvitations = 0;
  let updateValues: Record<string, unknown> = {};

  const fakeDb = {
    update: (table: unknown) => ({
      set: (values: Record<string, unknown>) => {
        updateValues = values;
        return {
          where: () => ({
            returning: async () => {
              if (table === schema.teamInvitations && updateValues.status === 'accepted') {
                acceptedInvitations += 1;
                return [{ ...invitation, ...updateValues }];
              }
              return [];
            },
          }),
        };
      },
    }),
    transaction: async <T>(callback: (tx: unknown) => Promise<T>): Promise<T> => callback(fakeDb),
    select: (projection?: Record<string, unknown>) => {
      let table: unknown;
      let result: unknown[] = [];
      const builder: {
        from: (nextTable: unknown) => typeof builder;
        where: (condition: Parameters<PgDialect['sqlToQuery']>[0]) => typeof builder;
        limit: () => typeof builder;
        for: () => typeof builder;
        then: Promise<unknown[]>['then'];
      } = {
        from(nextTable) {
          table = nextTable;
          return builder;
        },
        where(condition) {
          const params = dialect.sqlToQuery(condition).params;
          if (table === schema.teamInvitations) result = String(params[0]) === INVITATION_ID ? [invitation] : [];
          if (table === schema.teams) result = String(params[0]) === TEAM_ID ? [team] : [];
          if (table === schema.hackathons) result = [{
            id: EVENT_ID,
            slug: 'restricted-event',
            title: 'Restricted Event',
            themes: [],
            mode: 'online',
            status: 'upcoming',
            eligibility: 'student_only',
            registrationDeadline: null,
            sourceUrl: 'https://example.test/event',
          }];
          if (table === schema.developerProfiles) result = [{ eligibleHackathons }];
          if (table === schema.teamMembers) {
            result = projection && 'count' in projection ? [{ count: 1 }] : [];
          }
          return builder;
        },
        limit() { return builder; },
        for() { return builder; },
        then(resolve, reject) { return Promise.resolve(result).then(resolve, reject); },
      };
      return builder;
    },
    insert: (table: unknown) => ({
      values: async () => {
        if (table === schema.teamMembers) insertedMembers += 1;
      },
    }),
  };
  Object.defineProperty(dbModule, 'db', { value: fakeDb });
  const { respondToInvitation } = await import('../src/teams/service');

  await assert.rejects(
    respondToInvitation(INVITATION_ID, USER_ID, 'accept'),
    (error: unknown) => error instanceof Error && error.message === 'This team is not accepting new members.' &&
      'statusCode' in error && error.statusCode === 409,
  );
  assert.equal(insertedMembers, 0);
  assert.equal(acceptedInvitations, 0);

  team.isOpen = true;
  await assert.rejects(
    respondToInvitation(INVITATION_ID, USER_ID, 'accept'),
    (error: unknown) => error instanceof Error &&
      error.message === 'Confirm your eligibility for this hackathon before accepting this invitation.' &&
      'statusCode' in error && error.statusCode === 403,
  );
  assert.equal(insertedMembers, 0);
  assert.equal(acceptedInvitations, 0);

  eligibleHackathons = [EVENT_ID];
  await respondToInvitation(INVITATION_ID, USER_ID, 'accept');
  assert.equal(insertedMembers, 1);
  assert.equal(acceptedInvitations, 1);

  console.log('Invitation accept team-open and eligibility guard tests passed.');
}
