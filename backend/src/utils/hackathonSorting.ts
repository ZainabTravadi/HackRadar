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

function resolveDeadline(row: HackathonSortFields): Date | null {
  return row.registrationDeadline ??
    row.submissionDeadline ??
    row.endDate ??
    null;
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
      const comparison = b.updatedAt.getTime() - a.updatedAt.getTime();
      return comparison !== 0 ? comparison : compareSlug(a, b);
    }

    const aDeadline = resolveDeadline(a);
    const bDeadline = resolveDeadline(b);

    if (sort === 'closing') {
      const aDate = aDeadline?.getTime() ?? a.updatedAt.getTime();
      const bDate = bDeadline?.getTime() ?? b.updatedAt.getTime();
      const comparison = aDate - bDate;
      return comparison !== 0 ? comparison : compareSlug(a, b);
    }

    if (aDeadline === null && bDeadline === null) return compareSlug(a, b);
    if (aDeadline === null) return 1;
    if (bDeadline === null) return -1;

    const comparison = bDeadline.getTime() - aDeadline.getTime();
    return comparison !== 0 ? comparison : compareSlug(a, b);
  });
}
