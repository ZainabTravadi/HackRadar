export type SavedSearchFilters = {
  query: string;
  mode: string;
  theme: string;
  status: string;
  country: string;
  platform?: string;
  sort: string;
};

export type SavedSearch = {
  id: string;
  name: string;
  filters: SavedSearchFilters;
  createdAt: string;
};

const STORAGE_KEY = "hackradar:saved-searches";
const defaults: SavedSearchFilters = { query: "", mode: "all", theme: "all", status: "all", country: "all", platform: "all", sort: "closing" };
const modes = ["all", "Online", "In-person", "Hybrid"];
const statuses = ["all", "Open", "Closing Soon", "Ended", "Upcoming"];
const sorts = ["closing", "newest", "deadline-latest", "name-asc", "name-desc"];

// Invalid records are never silently overwritten: valid records remain readable,
// but edits are disabled until the stored data can be recovered externally.
export function readSavedSearches(): { searches: SavedSearch[]; error: boolean } {
  try {
    const value = localStorage.getItem(STORAGE_KEY);
    if (!value) return { searches: [], error: false };
    const parsed: unknown = JSON.parse(value);
    if (!Array.isArray(parsed)) return { searches: [], error: true };
    const searches: SavedSearch[] = [];
    const ids = new Set<string>();
    let error = false;
    for (const item of parsed) {
      if (!item || typeof item !== "object" || typeof item.id !== "string" || !item.id.trim() || ids.has(item.id) || typeof item.name !== "string" || !item.name.trim() || typeof item.createdAt !== "string" || !item.filters || typeof item.filters !== "object" || Array.isArray(item.filters)) {
        error = true;
        continue;
      }
      const filters = { ...defaults };
      let invalid = false;
      for (const key of Object.keys(defaults) as Array<keyof SavedSearchFilters>) {
        const value = item.filters[key];
        if (value === undefined) continue;
        if (typeof value !== "string") { invalid = true; break; }
        filters[key] = value;
      }
      if (invalid || !modes.includes(filters.mode) || !statuses.includes(filters.status) || !sorts.includes(filters.sort) || !filters.theme || !filters.country || !filters.platform) {
        error = true;
        continue;
      }
      ids.add(item.id);
      searches.push({ id: item.id, name: item.name, createdAt: item.createdAt, filters });
    }
    return { searches, error };
  } catch {
    return { searches: [], error: true };
  }
}

export function writeSavedSearches(searches: SavedSearch[]): boolean {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(searches));
    return true;
  } catch {
    return false;
  }
}


function sameSearch(a: SavedSearch | undefined, b: SavedSearch | undefined): boolean {
  if (!a || !b) return a === b;

  return (
    a.id === b.id &&
    a.name === b.name &&
    a.createdAt === b.createdAt &&
    a.filters.query === b.filters.query &&
    a.filters.mode === b.filters.mode &&
    a.filters.theme === b.filters.theme &&
    a.filters.status === b.filters.status &&
    a.filters.country === b.filters.country &&
    (a.filters.platform ?? "all") === (b.filters.platform ?? "all") &&
    a.filters.sort === b.filters.sort
  );
}

function reconcileField<T>(
  base: T,
  proposed: T,
  latest: T,
): { value: T; conflict: boolean } {
  if (Object.is(proposed, base)) return { value: latest, conflict: false };
  if (Object.is(latest, base) || Object.is(proposed, latest)) {
    return { value: proposed, conflict: false };
  }
  return { value: latest, conflict: true };
}

export function reconcileSavedSearches(
  base: SavedSearch[],
  proposed: SavedSearch[],
  latest: SavedSearch[],
): { searches: SavedSearch[]; conflict: boolean } {
  const baseMap = new Map(base.map((item) => [item.id, item]));
  const proposedMap = new Map(proposed.map((item) => [item.id, item]));
  const latestMap = new Map(latest.map((item) => [item.id, item]));
  const ids = new Set([...baseMap.keys(), ...proposedMap.keys(), ...latestMap.keys()]);
  const merged = new Map<string, SavedSearch>();
  let conflict = false;

  for (const id of ids) {
    const original = baseMap.get(id);
    const local = proposedMap.get(id);
    const remote = latestMap.get(id);

    if (!original) {
      if (local && remote && !sameSearch(local, remote)) {
        merged.set(id, remote);
        conflict = true;
      } else if (local || remote) {
        merged.set(id, remote ?? local!);
      }
      continue;
    }

    if (!local && !remote) continue;

    if (!local) {
      if (!sameSearch(remote, original)) {
        merged.set(id, remote!);
        conflict = true;
      }
      continue;
    }

    if (!remote) {
      if (!sameSearch(local, original)) conflict = true;
      continue;
    }

    const name = reconcileField(original.name, local.name, remote.name);
    const createdAt = reconcileField(original.createdAt, local.createdAt, remote.createdAt);
    const filterKeys: (keyof SavedSearchFilters)[] = [
      "query",
      "mode",
      "theme",
      "status",
      "country",
      "platform",
      "sort",
    ];
    const filters = { ...remote.filters };
    let hasFieldConflict = name.conflict || createdAt.conflict;

    for (const key of filterKeys) {
      const field = reconcileField(original.filters[key], local.filters[key], remote.filters[key]);
      filters[key] = field.value;
      hasFieldConflict ||= field.conflict;
    }

    merged.set(id, { ...remote, name: name.value, createdAt: createdAt.value, filters });
    conflict ||= hasFieldConflict;
  }

  const orderedIds = [
    ...latest.map((item) => item.id),
    ...proposed.map((item) => item.id),
  ];
  const seen = new Set<string>();
  const searches: SavedSearch[] = [];

  for (const id of orderedIds) {
    const item = merged.get(id);
    if (item && !seen.has(id)) {
      searches.push(item);
      seen.add(id);
    }
  }

  return { searches, conflict };
}

export function commitSavedSearches(
  base: SavedSearch[],
  proposed: SavedSearch[],
): { searches: SavedSearch[]; conflict: boolean; error: boolean } {
  const latest = readSavedSearches();
  if (latest.error) {
    return { searches: latest.searches, conflict: false, error: true };
  }

  const result = reconcileSavedSearches(base, proposed, latest.searches);
  if (!writeSavedSearches(result.searches)) {
    return { searches: latest.searches, conflict: false, error: true };
  }

  return { ...result, error: false };
}
