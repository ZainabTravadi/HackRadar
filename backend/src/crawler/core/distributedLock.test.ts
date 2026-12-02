import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { PgDialect } from 'drizzle-orm/pg-core';

if (!process.env.HACKRADAR_LOCK_TEST_CHILD) {
  execFileSync(process.execPath, ['-r', 'ts-node/register', __filename], {
    stdio: 'inherit',
    env: { ...process.env, HACKRADAR_LOCK_TEST_CHILD: '1' },
  });
} else {
  void run().catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });
}

async function run() {
  const database = await import('../../db');
  const { distributedLock } = await import('../../db/schema');
  const dialect = new PgDialect();

  type LockRow = {
    id: string;
    lockType: 'scheduler' | 'crawl';
    lockKey: string;
    ownerId: string;
    expiresAt: Date;
    metadata: string | null;
  };

  let row: LockRow | null = null;
  let queue: Promise<void> = Promise.resolve();

  const fakeDb = {
    insert: () => ({
      values: (value: LockRow) => ({
        onConflictDoUpdate: (config: {
          set: Partial<LockRow>;
          setWhere: Parameters<PgDialect['sqlToQuery']>[0];
        }) => ({
          returning: async () => {
            let unlock!: () => void;
            const previous = queue;
            queue = new Promise<void>((resolve) => { unlock = resolve; });
            await previous;

            try {
              if (!row) {
                row = { ...value };
                return [{ id: row.id }];
              }

              const condition = dialect.sqlToQuery(config.setWhere);
              const cutoff = new Date(condition.params[0] as string);

              if (row.expiresAt < cutoff) {
                row = { ...row, ...config.set };
                return [{ id: row.id }];
              }

              return [];
            } finally {
              unlock();
            }
          },
        }),
      }),
    }),
    select: () => ({
      from: () => ({
        where: () => ({
          limit: async () => row ? [{ ...row }] : [],
        }),
      }),
    }),
    update: () => ({
      set: (value: Partial<LockRow>) => ({
        where: async (condition: Parameters<PgDialect['sqlToQuery']>[0]) => {
          const params = dialect.sqlToQuery(condition).params;
          if (row && params.includes(row.lockType) &&
              params.includes(row.lockKey) && params.includes(row.ownerId)) {
            row = { ...row, ...value };
            return { rowCount: 1 };
          }
          return { rowCount: 0 };
        },
      }),
    }),
    delete: () => ({
      where: async (condition: Parameters<PgDialect['sqlToQuery']>[0]) => {
        const params = dialect.sqlToQuery(condition).params;
        if (row && params.includes(row.lockType) &&
            params.includes(row.lockKey) && params.includes(row.ownerId)) {
          row = null;
          return { rowCount: 1 };
        }
        return { rowCount: 0 };
      },
    }),
  };

  Object.defineProperty(database, 'db', {
    value: fakeDb,
    configurable: true,
  });

  const { DistributedLockService } = await import('./distributedLock');

  const expiredAt = new Date(Date.now() - 60_000);
  row = {
    id: 'expired-lock',
    lockType: 'scheduler',
    lockKey: 'scheduler_run',
    ownerId: 'previous-owner',
    expiresAt: expiredAt,
    metadata: null,
  };

  const contenderA = new DistributedLockService('contender-a', 300_000);
  const contenderB = new DistributedLockService('contender-b', 300_000);

  const [resultA, resultB] = await Promise.all([
    contenderA.acquire('scheduler_run'),
    contenderB.acquire('scheduler_run'),
  ]);

  assert.equal(Number(resultA.acquired) + Number(resultB.acquired), 1);
  const winner = resultA.acquired ? resultA : resultB;
  const loser = resultA.acquired ? resultB : resultA;
  assert.equal(loser.acquired, false);
  assert.ok(loser.error);
  assert.equal(row?.id, winner.lockId);
  assert.ok(row?.ownerId === 'contender-a' || row?.ownerId === 'contender-b');

  console.log('✔ concurrent expired-lock takeover has one winner');

  const activeRow = { ...row! };
  const blocked = await new DistributedLockService('third-owner')
    .acquire('scheduler_run');

  assert.equal(blocked.acquired, false);
  assert.ok(blocked.error?.includes(activeRow.ownerId));
  assert.deepEqual(row, activeRow);

  console.log('✔ unexpired lock remains protected');

  const owner = row!.ownerId;
  const ownerService = owner === 'contender-a' ? contenderA : contenderB;
  const otherService = owner === 'contender-a' ? contenderB : contenderA;

  assert.equal(await otherService.extend('scheduler_run'), false);
  assert.equal(await otherService.release('scheduler_run'), false);
  assert.equal(await ownerService.extend('scheduler_run'), true);

  const locked = await ownerService.isLocked('scheduler_run');
  assert.equal(locked.locked, true);
  assert.equal(locked.ownerId, owner);

  assert.equal(await ownerService.release('scheduler_run', 'scheduler', winner.lockId), true);
  assert.equal(row, null);

  console.log('✔ only current owner can renew and release the lock');
  console.log('Distributed lock behavior tests passed');
}

