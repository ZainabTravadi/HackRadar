import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { BookmarkPlus, FolderOpen, Pencil, RefreshCw, Search, SlidersHorizontal, Trash2 } from "lucide-react";
import { useSearchParams } from "react-router-dom";

import { Layout } from "@/components/Layout";
import { HackathonCard } from "@/components/HackathonCard";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Sheet, SheetClose, SheetContent, SheetFooter, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import {
  DISCOVERY_PAGE_SIZE,
  useHackathons,
  useHackathonFilterOptions,
  type Hackathon,
} from "@/data/hackathons";
import {
  readSavedSearches,
  commitSavedSearches,
  type SavedSearch,
  type SavedSearchFilters,
} from "@/data/savedSearches";
import FilterChip from "@/components/ui/FilterChip";
import { DeadlineAlertsForm } from "@/components/DeadlineAlertsForm";

type Props = {
  presetTitle?: string;
  presetSubtitle?: string;
  presetMode?: string;
  presetTheme?: string;
  presetStatus?: string;
  presetCountry?: string;
  presetPlatform?: string;
};

const Hackathons = ({
  presetTitle = "All Hackathons",
  presetSubtitle = "Sorted by closing soonest.",
  presetMode = "all",
  presetTheme = "all",
  presetStatus = "all",
  presetCountry = "all",
  presetPlatform = "all",
}: Props) => {
  const [searchParams, setSearchParams] = useSearchParams();
  const [query, setQuery] = useState(searchParams.get("q") ?? "");
  const previousUrlQuery = useRef(searchParams.get("q") ?? "");
  const [mode, setMode] = useState(searchParams.get("mode") ?? presetMode);
  const [theme, setTheme] = useState(searchParams.get("theme") ?? presetTheme);
  const [status, setStatus] = useState(searchParams.get("status") ?? presetStatus);
  const [country, setCountry] = useState(searchParams.get("country") ?? presetCountry);
  const [platform, setPlatform] = useState(searchParams.get("platform") ?? searchParams.get("source") ?? presetPlatform);
  const [sort, setSort] = useState(searchParams.get("sort") ?? "closing");
  const [debouncedQuery, setDebouncedQuery] = useState(query);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [tempMode, setTempMode] = useState(mode);
  const [tempTheme, setTempTheme] = useState(theme);
  const [tempStatus, setTempStatus] = useState(status);
  const [tempCountry, setTempCountry] = useState(country);
  const [tempPlatform, setTempPlatform] = useState(platform);
  const [savedSearches, setSavedSearches] = useState<SavedSearch[]>([]);
  const savedSearchesRef = useRef<SavedSearch[]>([]);
  const [savedSearchError, setSavedSearchError] = useState("");
  const [storageBlocked, setStorageBlocked] = useState(false);
  const [offset, setOffset] = useState(0);
  const [pages, setPages] = useState<Record<number, Hackathon[]>>({});
  const [pageFilterKey, setPageFilterKey] = useState("");

  useEffect(() => {
    const result = readSavedSearches();
    savedSearchesRef.current = result.searches;
    setSavedSearches(result.searches);
    if (result.error) {
      setStorageBlocked(true);
      setSavedSearchError("Saved searches could not be read safely. Existing browser data has been preserved; changes are disabled.");
    }
  }, []);

  useEffect(() => {
    const handleStorage = (event: StorageEvent) => {
      if (event.key !== "hackradar:saved-searches" && event.key !== null) return;
      const result = readSavedSearches();
      if (result.error) {
        setStorageBlocked(true);
        setSavedSearchError("Saved searches changed in another tab, but the stored data is invalid. Changes are disabled to protect your data.");
        return;
      }
      savedSearchesRef.current = result.searches;
      setSavedSearches(result.searches);
      setStorageBlocked(false);
      setSavedSearchError("");
    };
    window.addEventListener("storage", handleStorage);
    return () => window.removeEventListener("storage", handleStorage);
  }, []);

  const updateSavedSearches = (next: SavedSearch[]) => {
    if (storageBlocked) return;
    const result = commitSavedSearches(savedSearchesRef.current, next);
    if (result.error) {
      setSavedSearchError("Could not save changes safely. Browser storage may be unavailable or contain invalid data; your existing searches were preserved.");
      return;
    }
    savedSearchesRef.current = result.searches;
    setSavedSearches(result.searches);
    setSavedSearchError(
      result.conflict
        ? "Another tab changed this saved search. Independent changes were combined and the latest value was kept for conflicting fields; review your saved searches."
        : "",
    );
  };

  const currentFilters: SavedSearchFilters = {
    query,
    mode,
    theme,
    status,
    country,
    platform,
    sort,
  };

  const saveCurrentSearch = () => {
    const name = window.prompt("Give this search a name:");
    if (name === null) return;
    if (!name.trim()) { setSavedSearchError("Enter a name for the saved search."); return; }

    const saved: SavedSearch = {
      id: crypto.randomUUID(),
      name: name.trim(),
      filters: { ...currentFilters },
      createdAt: new Date().toISOString(),
    };

    updateSavedSearches([...savedSearches, saved]);
  };

  const applySavedSearch = (saved: SavedSearch) => {
    setQuery(saved.filters.query);
    setDebouncedQuery(saved.filters.query);
    setMode(saved.filters.mode);
    setTheme(saved.filters.theme);
    const nextPlatform = saved.filters.platform ?? "all";
    setStatus(saved.filters.status);
    setCountry(saved.filters.country);
    setPlatform(nextPlatform);
    setSort(saved.filters.sort);
    const params = new URLSearchParams();
    if (saved.filters.query) params.set("q", saved.filters.query);
    if (saved.filters.mode !== "all" || presetMode !== "all") params.set("mode", saved.filters.mode);
    if (saved.filters.theme !== "all" || presetTheme !== "all") params.set("theme", saved.filters.theme);
    if (saved.filters.status !== "all" || presetStatus !== "all") params.set("status", saved.filters.status);
    if (saved.filters.country !== "all" || presetCountry !== "all") params.set("country", saved.filters.country);
    if (nextPlatform !== "all" || presetPlatform !== "all") params.set("platform", nextPlatform);
    if (saved.filters.sort !== "closing") params.set("sort", saved.filters.sort);
    setSearchParams(params, { replace: true });
  };

  const renameSavedSearch = (saved: SavedSearch) => {
    const name = window.prompt("Rename saved search:", saved.name);
    if (name === null) return;
    if (!name.trim()) { setSavedSearchError("Enter a name for the saved search."); return; }

    updateSavedSearches(
      savedSearches.map((item) =>
        item.id === saved.id ? { ...item, name: name.trim() } : item,
      ),
    );
  };

  const removeSavedSearch = (id: string) => {
    if (!window.confirm("Delete this saved search?")) return;
    updateSavedSearches(savedSearches.filter((item) => item.id !== id));
  };

  // Backend owns ordering (#315): send the selected sort so pagination walks
  // the globally sorted result set. Unknown URL values fall back to closing.
  const apiSort = ["closing", "newest", "deadline-latest", "name-asc", "name-desc"].includes(sort) ? sort : "closing";
  const baseApiFilters = {
    query: searchParams.get("q")?.trim() ? searchParams.get("q")! : "",
    mode: searchParams.get("mode") ?? presetMode,
    theme: searchParams.get("theme") ?? presetTheme,
    status: searchParams.get("status") ?? presetStatus,
    country: searchParams.get("country") ?? presetCountry,
    platform: searchParams.get("platform") ?? searchParams.get("source") ?? presetPlatform,
    sort: apiSort,
  };

  const currentFilterKey = JSON.stringify([
    baseApiFilters.query,
    baseApiFilters.mode,
    baseApiFilters.theme,
    baseApiFilters.status,
    baseApiFilters.country,
    baseApiFilters.platform,
    sort,
  ]);

  const activeOffset = pageFilterKey && pageFilterKey !== currentFilterKey ? 0 : offset;

  useEffect(() => {
    if (pageFilterKey !== currentFilterKey) {
      setPageFilterKey(currentFilterKey);
      setOffset(0);
      setPages({});
    }
  }, [currentFilterKey, pageFilterKey]);

  const apiFilters = {
    ...baseApiFilters,
    limit: DISCOVERY_PAGE_SIZE,
    offset: activeOffset,
  };

  const { data, isLoading, isFetching, error, refetch } = useHackathons(apiFilters);

  useEffect(() => {
    if (data !== undefined && pageFilterKey === currentFilterKey) {
      setPages((prev) => {
        const existing = prev[activeOffset];
        if (
          existing &&
          existing.length === data.length &&
          existing.every((item, idx) => item.slug === data[idx]?.slug)
        ) {
          return prev;
        }
        return { ...prev, [activeOffset]: data };
      });
    }
  }, [activeOffset, currentFilterKey, data, pageFilterKey]);

  const hackathons = useMemo(() => {
    const basePages = pageFilterKey === currentFilterKey ? pages : {};
    const mergedPages = data !== undefined ? { ...basePages, [activeOffset]: data } : basePages;
    const seen = new Set<string>();
    const combined: Hackathon[] = [];
    for (const pageOffset of Object.keys(mergedPages).map(Number).sort((a, b) => a - b)) {
      for (const item of mergedPages[pageOffset] ?? []) {
        if (!seen.has(item.slug)) {
          seen.add(item.slug);
          combined.push(item);
        }
      }
    }
    return combined;
  }, [activeOffset, currentFilterKey, data, pageFilterKey, pages]);

  const hasLoadedAnyPage = hackathons.length > 0 || data !== undefined;
  const hasMore = data !== undefined && data.length >= DISCOVERY_PAGE_SIZE;

  const filterOptionsFilters = {
    query: baseApiFilters.query,
    mode: baseApiFilters.mode,
    status: baseApiFilters.status,
  };
  const { data: filterOptions = { themes: [], countries: [], platforms: [] } } =
    useHackathonFilterOptions(filterOptionsFilters);

  const displayedHackathons = hackathons;
  const filtersMatchQuery = query === (searchParams.get("q") ?? "") &&
    mode === baseApiFilters.mode && theme === baseApiFilters.theme &&
    status === baseApiFilters.status && country === baseApiFilters.country &&
    platform === baseApiFilters.platform;
  const showResultCount = data !== undefined && !isLoading && !error && filtersMatchQuery;

  useEffect(() => {
    const qp = searchParams.get("q") ?? "";
    const m = searchParams.get("mode") ?? presetMode;
    const th = searchParams.get("theme") ?? presetTheme;
    const st = searchParams.get("status") ?? presetStatus;
    const c = searchParams.get("country") ?? presetCountry;
    const pl = searchParams.get("platform") ?? searchParams.get("source") ?? presetPlatform;
    const s = searchParams.get("sort") ?? "closing";

    if (qp !== previousUrlQuery.current) {
      previousUrlQuery.current = qp;
      setQuery(qp);
      setDebouncedQuery(qp);
    }
    setMode(m);
    setTheme(th);
    setStatus(st);
    setCountry(c);
    setPlatform(pl);
    setSort(s);
  }, [searchParams, presetMode, presetTheme, presetStatus, presetCountry, presetPlatform]);

  useEffect(() => {
    const id = setTimeout(() => setDebouncedQuery(query), 350);
    return () => clearTimeout(id);
  }, [query]);

  useEffect(() => {
    const nextParams = new URLSearchParams();
    if (debouncedQuery) nextParams.set("q", debouncedQuery);
    if (mode !== "all" || presetMode !== "all") nextParams.set("mode", mode);
    if (theme !== "all" || presetTheme !== "all") nextParams.set("theme", theme);
    if (status !== "all" || presetStatus !== "all") nextParams.set("status", status);
    if (country !== "all" || presetCountry !== "all") nextParams.set("country", country);
    if (platform !== "all" || presetPlatform !== "all") nextParams.set("platform", platform);
    if (sort !== "closing") nextParams.set("sort", sort);
    setSearchParams(nextParams, { replace: true });
  }, [country, mode, debouncedQuery, platform, setSearchParams, sort, status, theme, presetMode, presetTheme, presetStatus, presetCountry, presetPlatform]);

  const themes = useMemo(() => {
    const values = new Set(filterOptions.themes);
    if (theme !== "all") values.add(theme);
    if (sheetOpen && tempTheme !== "all") values.add(tempTheme);
    return Array.from(values).sort();
  }, [filterOptions.themes, theme, sheetOpen, tempTheme]);

  const countries = useMemo(() => {
    const values = new Set(filterOptions.countries);
    if (country !== "all") values.add(country);
    if (sheetOpen && tempCountry !== "all") values.add(tempCountry);
    return Array.from(values).sort();
  }, [filterOptions.countries, country, sheetOpen, tempCountry]);

  const platforms = useMemo(() => {
    const values = new Set(filterOptions.platforms);
    if (platform !== "all") values.add(platform);
    if (sheetOpen && tempPlatform !== "all") values.add(tempPlatform);
    return Array.from(values).sort();
  }, [filterOptions.platforms, platform, sheetOpen, tempPlatform]);

  const activeFilters = [query.trim(), mode !== "all", theme !== "all", status !== "all", country !== "all", platform !== "all"].filter(Boolean).length;

  const resetFilters = () => {
    setQuery("");
    setDebouncedQuery("");
    setMode("all");
    setTheme("all");
    setStatus("all");
    setCountry("all");
    setPlatform("all");
    setSort("closing");
    setSearchParams(new URLSearchParams(), { replace: true });
  };

  const applySheetFilters = () => {
    setMode(tempMode);
    setTheme(tempTheme);
    setStatus(tempStatus);
    setCountry(tempCountry);
    setPlatform(tempPlatform);
    setSheetOpen(false);
  };

  const quickModes = ["all", "Online", "In-person", "Hybrid"];
  const quickStatuses = ["all", "Open", "Closing Soon", "Ended", "Upcoming"];

  return (
    <Layout>
      <section className="section-surface relative overflow-hidden pb-10 pt-12 md:pb-14">
        <div className="absolute inset-0 bg-hero-gradient" aria-hidden />
        <div className="absolute inset-0 radar-grid opacity-[0.24]" aria-hidden />
        <div className="absolute left-1/2 top-10 h-64 w-64 -translate-x-1/2 rounded-full bg-primary/10 blur-3xl" aria-hidden />
        <div className="container relative">
          <div className="mx-auto max-w-5xl">
            <div className="max-w-2xl">
              <div className="inline-flex items-center gap-2 rounded-full border border-border/70 bg-card/80 px-4 py-2 text-xs font-semibold uppercase tracking-[0.26em] text-muted-foreground backdrop-blur">
                <span className="h-2 w-2 rounded-full bg-success motion-safe:animate-pulse-soft" />
                Radar discovery mode
              </div>
              <h1 className="mt-4 font-display text-4xl font-bold tracking-tight md:text-5xl">
                Your next opportunity is somewhere in this radar.
              </h1>
              <p className="mt-4 max-w-2xl text-pretty text-base leading-7 text-muted-foreground md:text-lg">
                {presetTitle} is a live, community-curated view of hackathons. Search fast, filter cleanly, and keep an eye on the ones that are closing soon.
              </p>
              <p className="mt-3 text-sm font-medium text-muted-foreground">{presetSubtitle}</p>
            </div>

            <div className="mt-8 grid gap-3 md:grid-cols-[minmax(0,1fr)_auto_auto] md:items-center">
              <div className="relative min-w-0">
                <Search className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  aria-label="Search hackathons"
                  placeholder="Search by title, theme, organizer, or keyword..."
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  className="h-14 rounded-full border-border/70 bg-card/80 pl-11 pr-4 shadow-sm backdrop-blur focus-visible:ring-primary"
                />
              </div>

              <Select value={sort} onValueChange={setSort}>
                <SelectTrigger aria-label="Sort by" className="h-14 w-full min-w-[180px] rounded-full border-border/70 bg-card/80 backdrop-blur md:w-[180px]">
                  <SelectValue placeholder="Sort" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="closing">Deadline: Soonest first</SelectItem>
                  <SelectItem value="deadline-latest">Deadline: Latest first</SelectItem>
                  <SelectItem value="newest">Newest</SelectItem>
                  <SelectItem value="name-asc">Name: A-Z</SelectItem>
                  <SelectItem value="name-desc">Name: Z-A</SelectItem>
                </SelectContent>
              </Select>

              <div className="grid grid-cols-2 gap-3 md:flex md:flex-nowrap md:items-center">
                <Button variant="outline" size="sm" onClick={resetFilters} className="h-14 rounded-full border-border/70 bg-card/80 px-4 backdrop-blur">
                  Reset
                </Button>
                <Button variant="outline" size="sm" onClick={() => void refetch()} className="h-14 rounded-full border-border/70 bg-card/80 px-4 backdrop-blur">
                  <RefreshCw className="mr-2 h-4 w-4" />
                  Refresh
                </Button>
              </div>
            </div>

            <div className="mt-5 flex flex-wrap items-center gap-2">
              {quickModes.map((item) => (
                <FilterChip key={item} active={mode === item} onClick={() => setMode(item)}>
                  {item === "all" ? "All modes" : item}
                </FilterChip>
              ))}
              {quickStatuses.map((item) => (
                <FilterChip key={item} active={status === item} onClick={() => setStatus(item)}>
                  {item === "all" ? "All status" : item}
                </FilterChip>
              ))}
              <Select value={platform} onValueChange={setPlatform}>
                <SelectTrigger aria-label="Platform" className="h-9 w-auto min-w-[150px] rounded-full border-border/70 bg-card/80 backdrop-blur">
                  <SelectValue placeholder="Platform" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All platforms</SelectItem>
                  {platforms.map((item) => (
                    <SelectItem key={item} value={item}>
                      {item}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {showResultCount ? (
              <div className="mt-4 flex items-center gap-2">
                <span className="text-sm text-muted-foreground">Showing</span>
                <span className="inline-flex items-center rounded-full border border-border/70 bg-card/80 px-3 py-1.5 text-sm font-semibold backdrop-blur">
                  {hackathons.length} hackathons
                </span>
                {activeFilters > 0 ? <span className="text-sm text-muted-foreground">({activeFilters} active filters)</span> : null}
              </div>
            ) : null}

            <div className="mt-5 flex flex-wrap items-center gap-3">
              <Button
                type="button"
                variant="outline"
                className="rounded-full"
                onClick={saveCurrentSearch}
                disabled={storageBlocked}
              >
                <BookmarkPlus className="mr-2 h-4 w-4" />
                Save current search
              </Button>

              {savedSearches.length > 0 && (
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-sm text-muted-foreground">
                    <FolderOpen className="mr-1 inline h-4 w-4" />
                    Saved searches:
                  </span>

                  {savedSearches.map((saved) => (
                    <div
                      key={saved.id}
                      className="flex items-center gap-1 rounded-full border border-border/70 bg-card/80 px-2 py-1"
                    >
                      <button
                        type="button"
                        onClick={() => applySavedSearch(saved)}
                        className="px-2 text-sm font-medium hover:text-primary"
                        aria-label={`Apply ${saved.name}`}
                      >
                        {saved.name}
                      </button>

                      <button
                        type="button"
                        onClick={() => renameSavedSearch(saved)}
                        disabled={storageBlocked}
                        className="rounded-full p-1 text-muted-foreground hover:text-foreground"
                        aria-label={`Rename ${saved.name}`}
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </button>

                      <button
                        type="button"
                        onClick={() => removeSavedSearch(saved.id)}
                        disabled={storageBlocked}
                        className="rounded-full p-1 text-muted-foreground hover:text-destructive"
                        aria-label={`Delete ${saved.name}`}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
            {savedSearches.length === 0 && !savedSearchError && <p className="mt-2 text-sm text-muted-foreground">No saved searches yet. Searches are stored in this browser.</p>}
            <p className="mt-2 text-sm text-muted-foreground">Saved searches stay in this browser and do not send alerts or sync across devices.</p>
            <DeadlineAlertsForm filters={{ query, mode, theme, country, status, platform }} />
            {savedSearchError && <p role="alert" className="mt-2 text-sm text-destructive">{savedSearchError}</p>}

            <div className="mt-4 md:hidden">
              <Sheet open={sheetOpen} onOpenChange={(open) => {
                if (open) { setTempMode(mode); setTempTheme(theme); setTempStatus(status); setTempCountry(country); setTempPlatform(platform); }
                setSheetOpen(open);
              }}>
                <div className="flex items-center gap-2">
                  <SheetTrigger asChild>
                    <Button size="sm" className="w-full rounded-full bg-primary-gradient">
                      <SlidersHorizontal className="mr-2 h-4 w-4" />
                      More filters
                    </Button>
                  </SheetTrigger>
                  <Button size="sm" variant="outline" onClick={resetFilters} className="rounded-full">
                    Clear
                  </Button>
                </div>

                <SheetContent side="bottom" className="rounded-t-[1.5rem] border-border/70 bg-background/98 backdrop-blur-xl">
                  <SheetHeader>
                    <SheetTitle>Filter the radar</SheetTitle>
                  </SheetHeader>
                  <div className="mt-5 space-y-4">
                    <FilterGroup label="Mode">
                      <Select value={tempMode} onValueChange={setTempMode}>
                        <SelectTrigger aria-label="Mode" className="w-full rounded-full">
                          <SelectValue placeholder="Mode" />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="all">All modes</SelectItem>
                          <SelectItem value="Online">Online</SelectItem>
                          <SelectItem value="In-person">In-person</SelectItem>
                          <SelectItem value="Hybrid">Hybrid</SelectItem>
                        </SelectContent>
                      </Select>
                    </FilterGroup>

                    <FilterGroup label="Theme">
                      <Select value={tempTheme} onValueChange={setTempTheme}>
                        <SelectTrigger aria-label="Theme" className="w-full rounded-full">
                          <SelectValue placeholder="Theme" />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="all">All themes</SelectItem>
                          {themes.map((item) => (
                            <SelectItem key={item} value={item}>
                              {item}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </FilterGroup>

                    <FilterGroup label="Status">
                      <Select value={tempStatus} onValueChange={setTempStatus}>
                        <SelectTrigger aria-label="Status" className="w-full rounded-full">
                          <SelectValue placeholder="Status" />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="all">All status</SelectItem>
                          <SelectItem value="Open">Open</SelectItem>
                          <SelectItem value="Closing Soon">Closing Soon</SelectItem>
                          <SelectItem value="Ended">Ended</SelectItem>
                          <SelectItem value="Upcoming">Upcoming</SelectItem>
                        </SelectContent>
                      </Select>
                    </FilterGroup>

                    <FilterGroup label="Country">
                      <Select value={tempCountry} onValueChange={setTempCountry}>
                        <SelectTrigger aria-label="Country" className="w-full rounded-full">
                          <SelectValue placeholder="Country" />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="all">All countries</SelectItem>
                          {countries.map((item) => (
                            <SelectItem key={item} value={item}>
                              {item}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </FilterGroup>

                    <FilterGroup label="Platform">
                      <Select value={tempPlatform} onValueChange={setTempPlatform}>
                        <SelectTrigger aria-label="Filter by platform" className="w-full rounded-full">
                          <SelectValue placeholder="Platform" />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="all">All platforms</SelectItem>
                          {platforms.map((item) => (
                            <SelectItem key={item} value={item}>
                              {item}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </FilterGroup>
                  </div>

                  <SheetFooter>
                    <div className="flex w-full gap-2">
                      <SheetClose asChild>
                        <Button
                          variant="outline"
                          className="w-1/2 rounded-full"
                          onClick={() => {
                            setTempMode(mode);
                            setTempTheme(theme);
                            setTempStatus(status);
                            setTempCountry(country);
                            setTempPlatform(platform);
                          }}
                        >
                          Cancel
                        </Button>
                      </SheetClose>
                      <SheetClose asChild>
                        <Button className="w-1/2 rounded-full bg-primary-gradient" onClick={applySheetFilters}>
                          Apply
                        </Button>
                      </SheetClose>
                    </div>
                  </SheetFooter>
                </SheetContent>
              </Sheet>
            </div>
          </div>
        </div>
      </section>

      <section className="py-10">
        <div className="container">
          <div className="mt-5 flex flex-wrap items-center gap-2">
            {query.trim() ? (
              <button
                type="button"
                onClick={() => setQuery("")}
                className="rounded-full border border-border/70 bg-card/80 px-3.5 py-1.5 text-sm text-muted-foreground backdrop-blur transition-colors hover:text-foreground"
              >
                {query} x
              </button>
            ) : null}
            {mode !== "all" ? (
              <button type="button" onClick={() => setMode("all")} className="rounded-full border border-border/70 bg-card/80 px-3.5 py-1.5 text-sm text-muted-foreground backdrop-blur">
                {mode} x
              </button>
            ) : null}
            {theme !== "all" ? (
              <button type="button" onClick={() => setTheme("all")} className="rounded-full border border-border/70 bg-card/80 px-3.5 py-1.5 text-sm text-muted-foreground backdrop-blur">
                {theme} x
              </button>
            ) : null}
            {status !== "all" ? (
              <button type="button" onClick={() => setStatus("all")} className="rounded-full border border-border/70 bg-card/80 px-3.5 py-1.5 text-sm text-muted-foreground backdrop-blur">
                {status} x
              </button>
            ) : null}
            {country !== "all" ? (
              <button type="button" onClick={() => setCountry("all")} className="rounded-full border border-border/70 bg-card/80 px-3.5 py-1.5 text-sm text-muted-foreground backdrop-blur">
                {country} x
              </button>
            ) : null}
            {platform !== "all" ? (
              <button type="button" onClick={() => setPlatform("all")} className="rounded-full border border-border/70 bg-card/80 px-3.5 py-1.5 text-sm text-muted-foreground backdrop-blur">
                {platform} x
              </button>
            ) : null}
          </div>

          <div className="mt-8">
            {showResultCount ? (
              <p className="mb-5 text-sm text-muted-foreground">
                Showing <span className="font-semibold text-foreground">{hackathons.length}</span> hackathons
              </p>
            ) : null}

            {isLoading || (!hasLoadedAnyPage && !error) ? (
              <div className="rounded-[1.5rem] border border-dashed border-border/70 bg-card/70 p-16 text-center text-muted-foreground">
                Loading live hackathons...
              </div>
            ) : error && !hasLoadedAnyPage ? (
              <div className="rounded-[1.5rem] border border-dashed border-border/70 bg-card/70 p-16 text-center text-muted-foreground">
                <p role="alert">Failed to load live hackathons.</p>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => void refetch()}
                  disabled={isFetching}
                  className="mt-4 rounded-full"
                >
                  {isFetching ? "Retrying..." : "Retry"}
                </Button>
              </div>
            ) : (
              <>
                {error ? (
                  <div
                    role="alert"
                    className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-sm text-foreground"
                  >
                    <span>
                      {activeOffset === 0
                        ? "Could not refresh live hackathons. Showing previously loaded results."
                        : "Could not load more hackathons. Previously loaded results are still shown."}
                    </span>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => void refetch()}
                      disabled={isFetching}
                      className="rounded-full"
                    >
                      {isFetching ? "Retrying..." : "Retry"}
                    </Button>
                  </div>
                ) : null}
                {hackathons.length === 0 ? (
                  <div className="rounded-[1.5rem] border border-dashed border-border/70 bg-card/70 p-16 text-center">
                    <h2 className="font-display text-2xl font-bold tracking-tight">No hackathons found</h2>
                    <p className="mx-auto mt-3 max-w-md text-muted-foreground">
                      No hackathons matched your current search or filters. Try changing your search or filters to find more opportunities.
                    </p>
                    <Button type="button" variant="outline" onClick={resetFilters} className="mt-6 rounded-full" aria-label="Clear search and filters">
                      Clear search and filters
                    </Button>
                  </div>
                ) : (
                  <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
                    {displayedHackathons.map((item) => (
                      <HackathonCard key={item.slug} h={item} />
                    ))}
                  </div>
                )}
                {!error && (hasMore || (isFetching && activeOffset > 0)) ? (
                  <div className="mt-8 flex justify-center">
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => setOffset(activeOffset + DISCOVERY_PAGE_SIZE)}
                      disabled={isFetching}
                      className="rounded-full"
                    >
                      {isFetching ? "Loading more..." : "Load more"}
                    </Button>
                  </div>
                ) : null}
              </>
            )}
          </div>
        </div>
      </section>
    </Layout>
  );
};

const FilterGroup = ({ label, children }: { label: string; children: ReactNode }) => (
  <div>
    <div className="mb-2 text-sm font-medium text-muted-foreground">{label}</div>
    {children}
  </div>
);

export default Hackathons;
