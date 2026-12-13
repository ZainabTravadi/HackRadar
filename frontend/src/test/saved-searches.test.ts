import { afterEach, describe, expect, it, vi } from "vitest";
import { readSavedSearches, writeSavedSearches, type SavedSearch } from "../data/savedSearches";

const key = "hackradar:saved-searches";
const saved: SavedSearch = { id: "one", name: "AI", createdAt: "2026-01-01", filters: { query: "AI", mode: "Online", theme: "AI", status: "Open", country: "India", platform: "Devpost", sort: "name-asc" } };

describe("saved searches storage", () => {
  afterEach(() => { vi.restoreAllMocks(); localStorage.clear(); });

  it("persists and reloads multiple searches", () => {
    expect(writeSavedSearches([saved, { ...saved, id: "two", name: "Other" }])).toBe(true);
    expect(readSavedSearches()).toEqual({ searches: [saved, { ...saved, id: "two", name: "Other" }], error: false });
  });

  it("preserves Upcoming status filters in saved searches", () => {
    const upcoming = { ...saved, filters: { ...saved.filters, status: "Upcoming" } };
    expect(writeSavedSearches([upcoming])).toBe(true);
    expect(readSavedSearches()).toEqual({ searches: [upcoming], error: false });
  });

  it("defaults missing legacy filters and ignores unknown fields", () => {
    localStorage.setItem(key, JSON.stringify([{ ...saved, filters: { query: "old", extra: "ignored" } }]));
    expect(readSavedSearches()).toEqual({ searches: [{ ...saved, filters: { query: "old", mode: "all", theme: "all", status: "all", country: "all", platform: "all", sort: "closing" } }], error: false });
  });

  it("retains recoverable records and flags invalid records and duplicate IDs", () => {
    const raw = JSON.stringify([saved, null, saved, { ...saved, id: "bad", filters: { ...saved.filters, mode: "bad" } }]);
    localStorage.setItem(key, raw);
    expect(readSavedSearches()).toEqual({ searches: [saved], error: true });
    expect(localStorage.getItem(key)).toBe(raw);
  });

  it("preserves malformed data and reports storage errors", () => {
    localStorage.setItem(key, "{broken");
    expect(readSavedSearches()).toEqual({ searches: [], error: true });
    expect(localStorage.getItem(key)).toBe("{broken");
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => { throw new Error("quota"); });
    expect(writeSavedSearches([saved])).toBe(false);
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => { throw new Error("denied"); });
    expect(readSavedSearches().error).toBe(true);
  });
});
