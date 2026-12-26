import assert from 'node:assert/strict';
import { cpSync, mkdtempSync, readFileSync, rmSync, unlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve, sep } from 'node:path';
import test from 'node:test';
import { validateMigrationDirectory } from '../scripts/check-migrations.mjs';

function fixture(t) {
  const root = mkdtempSync(join(tmpdir(), 'hackradar-migration-check-'));
  const copy = join(root, 'migrations');
  cpSync(resolve('src/db/migrations'), copy, { recursive: true });
  t.after(() => {
    if (!resolve(root).startsWith(resolve(tmpdir()) + sep)) throw new Error('Refusing to remove a non-temporary fixture');
    rmSync(root, { recursive: true, force: true });
  });
  return copy;
}
function changeJournal(dir, change) {
  const file = join(dir, 'meta', '_journal.json');
  const journal = JSON.parse(readFileSync(file, 'utf8'));
  change(journal);
  writeFileSync(file, JSON.stringify(journal));
}

test('accepts the checked-in journal and linked snapshots', (t) => {
  assert.deepEqual(validateMigrationDirectory(fixture(t)), { migrations: 15, snapshots: 13 });
});
test('rejects a missing journaled SQL file', (t) => {
  const dir = fixture(t); unlinkSync(join(dir, '0005_persist_privacy_consent.sql'));
  assert.throws(() => validateMigrationDirectory(dir), /Missing or unreadable migration/);
});
test('rejects an unjournaled SQL file', (t) => {
  const dir = fixture(t); writeFileSync(join(dir, '9999_extra.sql'), 'SELECT 1;');
  assert.throws(() => validateMigrationDirectory(dir), /Unjournaled SQL/);
});
test('rejects missing, duplicate, and reordered journal entries', (t) => {
  const dir = fixture(t); changeJournal(dir, (j) => { j.entries.splice(3, 1); });
  assert.throws(() => validateMigrationDirectory(dir), /out-of-order/);
  const duplicate = fixture(t); changeJournal(duplicate, (j) => { j.entries[3].tag = j.entries[2].tag; });
  assert.throws(() => validateMigrationDirectory(duplicate), /duplicated/);
  const time = fixture(t); changeJournal(time, (j) => { j.entries[4].when = j.entries[3].when; });
  assert.throws(() => validateMigrationDirectory(time), /out-of-order/);
});
test('rejects malformed metadata and broken snapshot chains', (t) => {
  const malformed = fixture(t); writeFileSync(join(malformed, 'meta', '_journal.json'), '{');
  assert.throws(() => validateMigrationDirectory(malformed), /valid JSON/);
  const missing = fixture(t); unlinkSync(join(missing, 'meta', '0014_snapshot.json'));
  assert.throws(() => validateMigrationDirectory(missing), /latest journal entry/);
  const broken = fixture(t); const path = join(broken, 'meta', '0014_snapshot.json');
  const snapshot = JSON.parse(readFileSync(path, 'utf8')); snapshot.prevId = 'not-the-previous-id'; writeFileSync(path, JSON.stringify(snapshot));
  assert.throws(() => validateMigrationDirectory(broken), /disconnected snapshot/);
});
