import { resolveHackathonDeadline } from '../pipeline/status';

export const HACKATHON_SORT_OPTIONS = [
  'closing',
  'newest',
  'deadline-latest',
  'name-asc',
  'name-desc',
] as const;

export type HackathonSort = (typeof HACKATHON_SORT_OPTIONS)[number];

export interface HackathonSortFields {
  slug: string;
  title: string;
  updatedAt: Date;
  registrationDeadline: Date | null;
  submissionDeadline: Date | null;
  endDate: Date | null;
}

export function parseHackathonSort(value: string | null): HackathonSort | null {
  if (value === null || value === '') return 'closing';

  return HACKATHON_SORT_OPTIONS.includes(value as HackathonSort)
    ? (value as HackathonSort)
    : null;
}

function validTime(value: Date | null | undefined): number | null {
  if (!(value instanceof Date)) return null;
  const timestamp = value.getTime();
  return Number.isNaN(timestamp) ? null : timestamp;
}

function compareTimes(a: number | null, b: number | null, descending = false): number {
  if (a === null && b === null) return 0;
  if (a === null) return 1;
  if (b === null) return -1;
  return descending ? b - a : a - b;
}

function compareSlug(a: HackathonSortFields, b: HackathonSortFields): number {
  return a.slug.localeCompare(b.slug);
}

export function sortHackathons<T extends HackathonSortFields>(
  rows: T[],
  sort: HackathonSort,
): T[] {
  return [...rows].sort((a, b) => {
    if (sort === 'name-asc' || sort === 'name-desc') {
      const comparison = a.title.toLowerCase().localeCompare(b.title.toLowerCase());
      if (comparison !== 0) {
        return sort === 'name-asc' ? comparison : -comparison;
      }
      return compareSlug(a, b);
    }

    if (sort === 'newest') {
      const comparison = compareTimes(validTime(a.updatedAt), validTime(b.updatedAt), true);
      return comparison !== 0 ? comparison : compareSlug(a, b);
    }

    const aDeadline = validTime(resolveHackathonDeadline(a));
    const bDeadline = validTime(resolveHackathonDeadline(b));

    if (sort === 'closing') {
      const aDate = aDeadline ?? validTime(a.updatedAt);
      const bDate = bDeadline ?? validTime(b.updatedAt);
      const comparison = compareTimes(aDate, bDate);
      return comparison !== 0 ? comparison : compareSlug(a, b);
    }

    const comparison = compareTimes(aDeadline, bDeadline, true);
    return comparison !== 0 ? comparison : compareSlug(a, b);
  });
}
