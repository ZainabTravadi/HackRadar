import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import type { SQL } from 'drizzle-orm';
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
  };

  type LeaseValues = Omit<LockRow, 'expiresAt'> & { expiresAt: SQL };
  let row: LockRow | null = null;
  let queue: Promise<void> = Promise.resolve();
  let databaseNow = new Date('2026-12-01T00:00:00Z');
  let databaseUnavailable = false;

  function resolveExpiration(expression: SQL) {
    const query = dialect.sqlToQuery(expression);
    assert.match(query.sql, /clock_timestamp\(\) \+ \$1 \* interval '1 millisecond'/);
    return new Date(databaseNow.getTime() + Number(query.params[0]));
  }

  const fakeDb = {
    insert: () => ({
      values: (value: LeaseValues) => ({
        onConflictDoUpdate: (config: {
          target: typeof distributedLock.lockKey;
          set: Omit<LeaseValues, 'lockKey'>;
          setWhere: SQL;
        }) => ({
          returning: async () => {
            if (databaseUnavailable) throw new Error('database unavailable');
            let unlock!: () => void;
            const previous = queue;
            queue = new Promise<void>((resolve) => { unlock = resolve; });
            await previous;

            try {
              assert.equal(config.target, distributedLock.lockKey);
              const condition = dialect.sqlToQuery(config.setWhere);
              assert.match(condition.sql, /"expires_at" <= clock_timestamp\(\)/);
              assert.match(condition.sql, /"lock_type" = \$1/);
              assert.deepEqual(condition.params, [value.lockType]);

              if (!row) {
                row = { ...value, expiresAt: resolveExpiration(value.expiresAt) };
              } else if (row.lockType === value.lockType && row.expiresAt <= databaseNow) {
                row = { ...row, ...config.set, expiresAt: resolveExpiration(config.set.expiresAt) };
              } else {
                return [];
              }

              return [{ id: row.id, expiresAt: row.expiresAt }];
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
      set: (value: { expiresAt: SQL }) => ({
        where: async (condition: Parameters<PgDialect['sqlToQuery']>[0]) => {
          const { sql, params } = dialect.sqlToQuery(condition);
          if (sql.includes('clock_timestamp()') && row && row.expiresAt <= databaseNow) {
            return { rowCount: 0 };
          }
          if (row && params.includes(row.lockType) &&
              params.includes(row.lockKey) && params.includes(row.ownerId) &&
              (!sql.includes('"id"') || params.includes(row.id))) {
            row = { ...row, expiresAt: resolveExpiration(value.expiresAt) };
            return { rowCount: 1 };
          }
          return { rowCount: 0 };
        },
      }),
    }),
    delete: () => ({
      where: async (condition: Parameters<PgDialect['sqlToQuery']>[0]) => {
        const { sql, params } = dialect.sqlToQuery(condition);
        if (row && params.includes(row.lockType) &&
            params.includes(row.lockKey) && params.includes(row.ownerId) &&
            (!sql.includes('"id"') || params.includes(row.id))) {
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

  row = {
    id: 'expired-lock',
    lockType: 'scheduler',
    lockKey: 'scheduler_run',
    ownerId: 'previous-owner',
    expiresAt: databaseNow,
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
  assert.equal(winner.expiresAt?.getTime(), databaseNow.getTime() + 300_000);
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
  assert.equal(await ownerService.extend('scheduler_run', 'scheduler', 300_000, winner.lockId), true);

  const locked = await ownerService.isLocked('scheduler_run');
  assert.equal(locked.locked, true);
  assert.equal(locked.ownerId, owner);

  databaseNow = row!.expiresAt;
  assert.equal((await otherService.acquire('scheduler_run', 'crawl')).acquired, false);
  assert.equal(await ownerService.extend('scheduler_run', 'scheduler', 300_000, winner.lockId), false);
  const renewedLease = await ownerService.acquire('scheduler_run');
  assert.ok(renewedLease.acquired);
  assert.notEqual(renewedLease.lockId, winner.lockId);
  assert.equal(await ownerService.extend('scheduler_run', 'scheduler', 300_000, winner.lockId), false);
  assert.equal(await ownerService.release('scheduler_run', 'scheduler', winner.lockId), false);
  assert.equal(await ownerService.release('scheduler_run', 'scheduler', renewedLease.lockId), true);
  assert.equal(row, null);

  databaseUnavailable = true;
  assert.deepEqual(await contenderA.acquire('scheduler_run'), { acquired: false, error: 'database unavailable' });

  console.log('✔ only the current lease can renew and release the lock');
  console.log('Distributed lock behavior tests passed');
}
