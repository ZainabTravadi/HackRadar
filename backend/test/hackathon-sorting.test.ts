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
  ['alpha', 'beta', 'gamma', 'delta'],
);

const missingDeadlineWithRecentUpdate: HackathonSortFields = {
  ...rows[0],
  slug: 'undated-recent',
  updatedAt: date('2026-01-10'),
  registrationDeadline: null,
  submissionDeadline: null,
  endDate: null,
};

const datedWithOlderUpdate: HackathonSortFields = {
  ...rows[0],
  slug: 'dated',
  updatedAt: date('2026-01-01'),
  registrationDeadline: date('2026-02-01'),
};

assert.deepEqual(
  sortHackathons([missingDeadlineWithRecentUpdate, datedWithOlderUpdate], 'closing').map((row) => row.slug),
  ['dated', 'undated-recent'],
);
const reversed = [...rows].reverse();
assert.deepEqual(
  sortHackathons(rows, 'name-asc').map((row) => row.slug),
  sortHackathons(reversed, 'name-asc').map((row) => row.slug),
);

// Invalid dates must not turn a comparator result into NaN; ties use slug.
const invalid = date('invalid');
const ties: HackathonSortFields[] = [
  { ...rows[0], slug: 'z', title: 'ALPHA', updatedAt: invalid, registrationDeadline: invalid, submissionDeadline: date('2026-02-01') },
  { ...rows[0], slug: 'a', title: 'alpha', updatedAt: invalid, registrationDeadline: date('2026-02-01') },
];
for (const option of ['closing', 'newest', 'deadline-latest', 'name-asc', 'name-desc'] as const) {
  assert.deepEqual(sortHackathons(ties, option).map((row) => row.slug), ['a', 'z']);
  assert.deepEqual(sortHackathons([...ties].reverse(), option).map((row) => row.slug), ['a', 'z']);
}
assert.deepEqual(ties.map((row) => row.slug), ['z', 'a']);

const equalTimes = ties.map((row) => ({ ...row, updatedAt: date('2026-01-10') }));
assert.deepEqual(sortHackathons(equalTimes, 'newest').map((row) => row.slug), ['a', 'z']);
const missingTime = { ...rows[0], slug: 'missing', updatedAt: null as unknown as Date, registrationDeadline: null, submissionDeadline: null, endDate: null };
assert.equal(sortHackathons([missingTime, rows[0]], 'closing')[1].slug, 'missing');
assert.equal(sortHackathons([missingTime, rows[0]], 'newest')[1].slug, 'missing');
console.log('Hackathon sorting tests passed');
