import assert from 'node:assert/strict';
import { getMissingRequiredSchemaColumns } from '../src/api/healthRoutes';

const required = [
  ['fellowship_contributions', 'application_id', 'YES'],
  ['fellowship_contributions', 'issue_number', 'YES'],
  ['fellowship_contributions', 'difficulty', 'YES'],
  ['initiative_applications', 'privacy_consent_at', 'YES'],
  ['initiative_applications', 'privacy_policy_version', 'YES'],
  ['initiative_applications', 'initiative_id', 'NO'],
  ['initiative_applications', 'retention_hold', 'NO'],
  ['initiatives', 'id', 'NO'],
  ['initiatives', 'slug', 'NO'],
  ['initiatives', 'status', 'NO'],
  ['initiatives', 'concluded_at', 'YES'],
  ['initiatives', 'created_at', 'NO'],
  ['initiatives', 'updated_at', 'NO'],
];

const rows = required.map(([table_name, column_name, is_nullable]) => ({
  table_name,
  column_name,
  is_nullable,
}));

assert.deepEqual(getMissingRequiredSchemaColumns(rows), []);
assert.deepEqual(
  getMissingRequiredSchemaColumns(rows.slice(1)),
  ['fellowship_contributions.application_id'],
);

assert.equal(
  getMissingRequiredSchemaColumns(
    rows.filter(
      (row) =>
        !(row.table_name === 'initiatives' && row.column_name === 'slug'),
    ),
  ).includes('initiatives.slug'),
  true,
);

assert.equal(
  getMissingRequiredSchemaColumns(
    rows.map((row) =>
      row.table_name === 'fellowship_contributions' &&
      row.column_name === 'difficulty'
        ? { ...row, is_nullable: 'NO' }
        : row,
    ),
  ).includes('fellowship_contributions.difficulty (nullable)'),
  true,
);

console.log('Health readiness schema tests passed.');
