import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { isApplicationExpired, resolveRetentionMode, runApplicationRetention } from '../src/services/retention';

const conclusion = new Date('2026-01-01T00:00:00.000Z');
const atDays = (days: number) => new Date(conclusion.getTime() + days * 86_400_000);

const active = { initiativeStatus: 'active', retentionHold: false };
const concluded = { initiativeStatus: 'concluded', retentionHold: false };
assert.equal(isApplicationExpired({ concludedAt: conclusion, ...concluded }, atDays(89)), false);
assert.equal(isApplicationExpired({ concludedAt: conclusion, ...concluded }, atDays(90)), true);
assert.equal(isApplicationExpired({ concludedAt: conclusion, ...concluded }, atDays(91)), true);
assert.equal(isApplicationExpired({ concludedAt: null, ...concluded }, atDays(400)), false);
assert.equal(isApplicationExpired({ concludedAt: new Date(Number.NaN), ...concluded }, atDays(400)), false);
assert.equal(isApplicationExpired({ concludedAt: conclusion, initiativeStatus: 'concluded', retentionHold: true }, atDays(100)), false);
assert.equal(isApplicationExpired({ concludedAt: conclusion, ...active }, atDays(100)), false);
assert.equal(resolveRetentionMode([], undefined, undefined, undefined), true);
assert.throws(() => resolveRetentionMode(['--apply'], undefined, undefined, undefined), /approval gates/);
assert.throws(() => resolveRetentionMode(['--apply'], 'true', 'true', undefined), /approval gates/);
assert.equal(resolveRetentionMode(['--apply'], 'true', 'true', 'true'), false);
assert.throws(() => resolveRetentionMode(['--apply', '--dry-run'], 'true', 'true', 'true'), /Choose either/);
const retentionMigration = readFileSync(join(process.cwd(), 'src/db/migrations/0006_retention_foundation.sql'), 'utf8');
const retentionConstraints = readFileSync(join(process.cwd(), 'src/db/migrations/0007_retention_constraints.sql'), 'utf8');
const fellowshipMigration = readFileSync(join(process.cwd(), 'src/db/migrations/0002_fellowship_contributions.sql'), 'utf8');
assert.match(retentionMigration, /initiative_applications_initiative_id_initiatives_id_fk[\s\S]*ON DELETE restrict/i);
assert.match(retentionMigration, /SET "initiative_id"/);
assert.match(retentionConstraints, /initiative_id" SET NOT NULL/);
assert.match(retentionConstraints, /initiatives_conclusion_check/);
assert.match(fellowshipMigration, /application_id[\s\S]*ON DELETE CASCADE/i);

async function run(): Promise<void> {
  let deletes = 0;
  let locked = true;
  const repo = {
    tryLock: async () => { if (!locked) return false; locked = false; return true; },
    unlock: async () => { locked = true; },
    inspect: async () => [
      { concludedAt: conclusion, ...concluded },
      { concludedAt: null, ...concluded },
      { concludedAt: conclusion, initiativeStatus: 'concluded', retentionHold: true },
    ],
    deleteExpired: async () => {
      deletes += 1;
      if (deletes === 1) throw new Error('transient');
      return deletes === 2 ? 1 : 0;
    },
  };
  const dryRun = await runApplicationRetention(repo, { now: atDays(90), dryRun: true });
  assert.deepEqual({ examined: dryRun.examined, eligible: dryRun.eligible, deleted: dryRun.deleted, skipped: dryRun.skipped },
    { examined: 3, eligible: 1, deleted: 0, skipped: 2 });
  assert.equal(deletes, 0);
  const applied = await runApplicationRetention(repo, { now: atDays(90), dryRun: false, retries: 2 });
  assert.equal(applied.deleted, 1);
  assert.equal(applied.failed, 0);
  assert.equal(deletes, 3);
  locked = false;
  const duplicate = await runApplicationRetention(repo, { now: atDays(90), dryRun: false });
  assert.equal(duplicate.skipped, 1);
  assert.equal(deletes, 3);
  let enterInspect!: () => void;
  let continueInspect!: () => void;
  const inspectEntered = new Promise<void>((resolve) => { enterInspect = resolve; });
  const inspectBarrier = new Promise<void>((resolve) => { continueInspect = resolve; });
  let concurrencyLock = false;
  const concurrentRepo = {
    tryLock: async () => { if (concurrencyLock) return false; concurrencyLock = true; return true; },
    unlock: async () => { concurrencyLock = false; },
    inspect: async () => { enterInspect(); await inspectBarrier; return []; },
    deleteExpired: async () => 0,
  };
  const firstRun = runApplicationRetention(concurrentRepo, { now: atDays(90), dryRun: true });
  await inspectEntered;
  const overlappingRun = await runApplicationRetention(concurrentRepo, { now: atDays(90), dryRun: true });
  assert.equal(overlappingRun.skipped, 1);
  continueInspect();
  await firstRun;
  console.log('Retention policy and runner tests passed');
}

void run();
