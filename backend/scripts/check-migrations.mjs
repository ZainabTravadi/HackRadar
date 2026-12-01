import { readFileSync, readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

// Static checks only: this does not connect to PostgreSQL or execute SQL.
export function validateMigrationDirectory(directory) {
  const readJson = (path) => {
    try { return JSON.parse(readFileSync(path, 'utf8')); }
    catch (error) { throw new Error(`Cannot read valid JSON from ${path}: ${error.message}`); }
  };
  const journal = readJson(join(directory, 'meta', '_journal.json'));
  if (journal.version !== '7' || journal.dialect !== 'postgresql' || !Array.isArray(journal.entries) || !journal.entries.length) {
    throw new Error('Migration journal must contain PostgreSQL version 7 entries.');
  }
  const tags = new Set();
  let previousTime = -1;
  for (const [index, entry] of journal.entries.entries()) {
    if (entry.idx !== index || entry.version !== '7' || !Number.isSafeInteger(entry.when) || entry.when <= previousTime ||
        typeof entry.tag !== 'string' || !/^\d{4}_[a-z0-9_]+$/.test(entry.tag) ||
        Number(entry.tag.slice(0, 4)) !== index || typeof entry.breakpoints !== 'boolean' || tags.has(entry.tag)) {
      throw new Error(`Invalid, duplicated, or out-of-order journal entry at index ${index}.`);
    }
    tags.add(entry.tag);
    previousTime = entry.when;
    const sqlPath = join(directory, `${entry.tag}.sql`);
    try {
      if (!readFileSync(sqlPath, 'utf8').trim()) throw new Error('empty file');
    } catch (error) { throw new Error(`Missing or unreadable migration ${sqlPath}: ${error.message}`); }
  }
  const sqlFiles = readdirSync(directory).filter((name) => name.endsWith('.sql'));
  for (const name of sqlFiles) {
    if (!tags.has(name.slice(0, -4))) throw new Error(`Unjournaled SQL file in active migration directory: ${name}`);
  }
  const snapshotFiles = readdirSync(join(directory, 'meta')).filter((name) => /^\d{4}_snapshot\.json$/.test(name)).sort();
  if (!snapshotFiles.length || snapshotFiles[0] !== '0000_snapshot.json' ||
      Number(snapshotFiles.at(-1).slice(0, 4)) !== journal.entries.length - 1) {
    throw new Error('Snapshot chain must include the baseline and latest journal entry.');
  }
  const seenIds = new Set();
  let previousId = '00000000-0000-0000-0000-000000000000';
  for (const name of snapshotFiles) {
    const index = Number(name.slice(0, 4));
    if (!journal.entries[index]) throw new Error(`Snapshot has no journal entry: ${name}`);
    const snapshot = readJson(join(directory, 'meta', name));
    if (snapshot.version !== '7' || snapshot.dialect !== 'postgresql' || typeof snapshot.id !== 'string' ||
        !snapshot.id || seenIds.has(snapshot.id) || snapshot.prevId !== previousId) {
      throw new Error(`Invalid or disconnected snapshot: ${name}`);
    }
    seenIds.add(snapshot.id);
    previousId = snapshot.id;
  }
  return { migrations: tags.size, snapshots: snapshotFiles.length };
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  try {
    const result = validateMigrationDirectory(resolve('src/db/migrations'));
    console.log(`Static migration checks passed: ${result.migrations} journal entries, ${result.snapshots} linked snapshots.`);
  } catch (error) {
    console.error(`Migration check failed: ${error.message}`);
    process.exitCode = 1;
  }
}
