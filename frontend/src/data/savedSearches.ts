export type SavedSearchFilters = {
  query: string;
  mode: string;
  theme: string;
  status: string;
  country: string;
  sort: string;
};

export type SavedSearch = {
  id: string;
  name: string;
  filters: SavedSearchFilters;
  createdAt: string;
};

const STORAGE_KEY = "hackradar:saved-searches";
const defaults: SavedSearchFilters = { query: "", mode: "all", theme: "all", status: "all", country: "all", sort: "closing" };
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
      if (invalid || !modes.includes(filters.mode) || !statuses.includes(filters.status) || !sorts.includes(filters.sort) || !filters.theme || !filters.country) {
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
