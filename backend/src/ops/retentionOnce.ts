import { closeDatabasePool, getPool } from '../db';
import { resolveRetentionMode, runApplicationRetention } from '../services/retention';

async function main(): Promise<void> {
  const dryRun = resolveRetentionMode(
    process.argv.slice(2),
    process.env.RETENTION_DELETE_ENABLED,
    process.env.RETENTION_INTEGRATION_TESTS_PASSED,
    process.env.RETENTION_LEGAL_APPROVAL,
  );
  const client = await getPool().connect();
  let locked = false;
  try {
    const lock = await client.query<{ locked: boolean }>('SELECT pg_try_advisory_lock(194723891, 90) AS locked');
    locked = lock.rows[0]?.locked === true;
    const repo = {
      tryLock: async () => locked,
      unlock: async () => { if (locked) await client.query('SELECT pg_advisory_unlock(194723891, 90)'); },
      inspect: async (limit: number) => {
        const result = await client.query<{ concluded_at: Date | null; initiative_status: string | null; retention_hold: boolean }>(
          `SELECT i.concluded_at, i.status AS initiative_status, a.retention_hold
             FROM initiative_applications a
             LEFT JOIN initiatives i ON i.id = a.initiative_id
            ORDER BY CASE
                       WHEN i.status = 'concluded' AND i.concluded_at <= now() - interval '90 days'
                         AND a.retention_hold = false THEN 0 ELSE 1 END,
                     i.concluded_at ASC NULLS LAST, a.created_at ASC
            LIMIT $1`, [limit],
        );
        return result.rows.map((row) => ({ concludedAt: row.concluded_at, initiativeStatus: row.initiative_status, retentionHold: row.retention_hold }));
      },
      deleteExpired: async (limit: number, now: Date) => {
        const result = await client.query(
          `WITH expired AS (
             SELECT a.id FROM initiative_applications a
             JOIN initiatives i ON i.id = a.initiative_id
             WHERE i.status = 'concluded' AND i.concluded_at IS NOT NULL
               AND i.concluded_at + interval '90 days' <= $2
               AND a.retention_hold = false
             ORDER BY i.concluded_at, a.created_at
             FOR UPDATE OF a SKIP LOCKED LIMIT $1
           ) DELETE FROM initiative_applications a USING expired e WHERE a.id = e.id RETURNING a.id`, [limit, now],
        );
        return result.rowCount ?? 0;
      },
    };
    const summary = await runApplicationRetention(repo, { dryRun });
    console.info(JSON.stringify({ event: 'retention_run_completed', ...summary }));
    if (summary.failed) process.exitCode = 1;
  } finally {
    if (locked) await client.query('SELECT pg_advisory_unlock(194723891, 90)').catch(() => undefined);
    client.release();
    await closeDatabasePool();
  }
}

void main().catch(async () => {
  console.error(JSON.stringify({ event: 'retention_run_failed' }));
  await closeDatabasePool().catch(() => undefined);
  process.exitCode = 1;
});
