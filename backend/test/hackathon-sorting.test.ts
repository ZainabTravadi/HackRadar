import assert from 'node:assert/strict';
import { parseHackathonSort, sortHackathons, type HackathonSortFields } from '../src/utils/hackathonSorting';

const date = (value: string) => new Date(value);

const rows: HackathonSortFields[] = [
  {
    slug: 'beta',
    title: 'Beta',
    updatedAt: date('2026-01-03'),
    registrationDeadline: date('2026-02-01'),
    submissionDeadline: null,
    endDate: null,
  },
  {
    slug: 'alpha',
    title: 'Alpha',
    updatedAt: date('2026-01-02'),
    registrationDeadline: date('2026-02-01'),
    submissionDeadline: null,
    endDate: null,
  },
  {
    slug: 'gamma',
    title: 'Gamma',
    updatedAt: date('2026-01-04'),
    registrationDeadline: null,
    submissionDeadline: date('2026-03-01'),
    endDate: null,
  },
  {
    slug: 'delta',
    title: 'Delta',
    updatedAt: date('2026-01-01'),
    registrationDeadline: null,
    submissionDeadline: null,
    endDate: null,
  },
];

assert.equal(parseHackathonSort(null), 'closing');
assert.equal(parseHackathonSort(''), 'closing');

for (const value of ['closing', 'newest', 'deadline-latest', 'name-asc', 'name-desc']) {
  assert.equal(parseHackathonSort(value), value);
}

assert.equal(parseHackathonSort('invalid'), null);

assert.deepEqual(
  sortHackathons(rows, 'name-asc').map((row) => row.slug),
  ['alpha', 'beta', 'delta', 'gamma'],
);

assert.deepEqual(
  sortHackathons(rows, 'name-desc').map((row) => row.slug),
  ['gamma', 'delta', 'beta', 'alpha'],
);

assert.deepEqual(
  sortHackathons(rows, 'newest').map((row) => row.slug),
  ['gamma', 'beta', 'alpha', 'delta'],
);

assert.deepEqual(
  sortHackathons(rows, 'deadline-latest').map((row) => row.slug),
  ['gamma', 'alpha', 'beta', 'delta'],
);

assert.deepEqual(
  sortHackathons(rows, 'closing').map((row) => row.slug),
  ['delta', 'alpha', 'beta', 'gamma'],
);

const reversed = [...rows].reverse();
assert.deepEqual(
  sortHackathons(rows, 'name-asc').map((row) => row.slug),
  sortHackathons(reversed, 'name-asc').map((row) => row.slug),
);

console.log('Hackathon sorting tests passed');

