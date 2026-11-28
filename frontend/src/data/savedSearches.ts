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

export const readSavedSearches = (): SavedSearch[] => {
  try {
    const value = localStorage.getItem(STORAGE_KEY);
    if (!value) return [];

    const parsed: unknown = JSON.parse(value);
    if (!Array.isArray(parsed)) return [];

    return parsed.filter(
      (item): item is SavedSearch =>
        typeof item === "object" &&
        item !== null &&
        typeof item.id === "string" &&
        typeof item.name === "string" &&
        typeof item.createdAt === "string" &&
        typeof item.filters === "object" &&
        item.filters !== null &&
        typeof item.filters.query === "string" &&
        typeof item.filters.mode === "string" &&
        typeof item.filters.theme === "string" &&
        typeof item.filters.status === "string" &&
        typeof item.filters.country === "string" &&
        typeof item.filters.sort === "string",
    );
  } catch {
    return [];
  }
};

export const writeSavedSearches = (searches: SavedSearch[]): void => {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(searches));
  } catch {
    // Keep the application usable when browser storage is unavailable.
  }
};
