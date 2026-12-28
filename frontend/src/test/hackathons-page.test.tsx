import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, useLocation } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";

import Hackathons from "../pages/Hackathons";
import { reconcileSavedSearches, type SavedSearch } from "../data/savedSearches";

const mockState = vi.hoisted(() => ({ empty: false, isLoading: false, isFetching: false, noData: false, error: null as Error | null, retainData: false, multiple: false, query: "", refetch: vi.fn() }));

vi.mock("../data/hackathons", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../data/hackathons")>();
  return {
    ...actual,
    useHackathonFilterOptions: () => ({
      data: { themes: ["AI"], countries: ["India"], platforms: ["Devpost"] },
    }),
    useHackathons: (filters: { query: string; sort?: string }) => {
      mockState.query = filters.query;
      const rows = [
        {
          slug: "alpha",
          title: "Alpha Hackathon",
          platform: "Devpost",
          description: "A test hackathon.",
          imageUrl: null,
          registrationDeadline: "2030-01-01T00:00:00.000Z",
          submissionDeadline: null,
          eventEndDate: null,
          mode: "Online" as const,
          status: "Open" as const,
          tags: ["AI"],
          organizer: "Devpost",
          url: "https://example.com/alpha",
          updatedHoursAgo: 1,
        },
        ...(mockState.multiple ? [{
          slug: "beta",
          title: "Beta Hackathon",
          platform: "Devpost",
          description: "Another test hackathon.",
          imageUrl: null,
          registrationDeadline: "2029-01-01T00:00:00.000Z",
          submissionDeadline: null,
          eventEndDate: null,
          mode: "Online" as const,
          status: "Open" as const,
          tags: ["AI"],
          organizer: "Devpost",
          url: "https://example.com/beta",
          updatedHoursAgo: 12,
        }] : []),
      ];
      // Honor the sort param like the real backend (#315): the page no
      // longer re-sorts client-side, it displays backend order.
      const sorted = filters.sort === "newest"
        ? [...rows].sort((a, b) => a.updatedHoursAgo - b.updatedHoursAgo)
        : [...rows].sort((a, b) => a.registrationDeadline.localeCompare(b.registrationDeadline));
      return {
        data: mockState.isLoading || mockState.noData || (mockState.error && !mockState.retainData) ? undefined : mockState.empty ? [] : sorted,
        isLoading: mockState.isLoading,
        isFetching: mockState.isFetching,
        error: mockState.error,
        refetch: mockState.refetch,
      };
    },
  };
});

describe("Hackathons sorting control", () => {
  afterEach(() => {
    mockState.empty = false;
    mockState.isLoading = false;
    mockState.isFetching = false;
    mockState.noData = false;
    mockState.error = null;
    mockState.retainData = false;
    mockState.refetch.mockReset();
    mockState.multiple = false;
    localStorage.clear();
    vi.restoreAllMocks();
  });

  const makeSavedSearch = (id: string, name: string): SavedSearch => ({
    id,
    name,
    createdAt: "2026-01-01T00:00:00.000Z",
    filters: { query: "", mode: "all", theme: "all", status: "all", country: "all", platform: "all", sort: "closing" },
  });

  it("merges independent searches created in two tabs", () => {
    const first = makeSavedSearch("first", "First");
    const second = makeSavedSearch("second", "Second");
    const result = reconcileSavedSearches([], [first], [second]);
    expect(result.conflict).toBe(false);
    expect(result.searches).toEqual([second, first]);
  });

  it("preserves a remote rename when a stale tab also renames the same search", () => {
    const original = makeSavedSearch("shared", "Original");
    const local = { ...original, name: "Local rename" };
    const remote = { ...original, name: "Remote rename" };
    const result = reconcileSavedSearches([original], [local], [remote]);
    expect(result.conflict).toBe(true);
    expect(result.searches).toEqual([remote]);
  });

  it("merges independent rename and filter edits to the same search", () => {
    const original = makeSavedSearch("shared", "Original");
    const local = { ...original, name: "Local rename" };
    const remote = { ...original, filters: { ...original.filters, query: "Rust" } };
    const result = reconcileSavedSearches([original], [local], [remote]);
    expect(result.conflict).toBe(false);
    expect(result.searches).toEqual([
      { ...remote, name: "Local rename" },
    ]);
  });

  it("preserves a remote edit when a stale tab tries to delete it", () => {
    const original = makeSavedSearch("shared", "Original");
    const remote = { ...original, name: "Renamed elsewhere" };
    const result = reconcileSavedSearches([original], [], [remote]);
    expect(result.conflict).toBe(true);
    expect(result.searches).toEqual([remote]);
  });

  it("preserves a remote deletion when a stale tab edits the search", () => {
    const original = makeSavedSearch("shared", "Original");
    const local = { ...original, name: "Stale rename" };
    const result = reconcileSavedSearches([original], [local], []);
    expect(result.conflict).toBe(true);
    expect(result.searches).toEqual([]);
  });

  it("updates saved searches in both views after a cross-tab storage event", async () => {
    const firstView = render(
      <MemoryRouter>
        <Hackathons />
      </MemoryRouter>,
    );
    const secondView = render(
      <MemoryRouter>
        <Hackathons />
      </MemoryRouter>,
    );

    const remoteSearch = makeSavedSearch("remote", "Remote search");
    const newValue = JSON.stringify([remoteSearch]);
    localStorage.setItem("hackradar:saved-searches", newValue);

    fireEvent(
      window,
      new StorageEvent("storage", {
        key: "hackradar:saved-searches",
        newValue,
      }),
    );

    await waitFor(() => {
      expect(screen.getAllByRole("button", { name: "Apply Remote search" })).toHaveLength(2);
    });

    firstView.unmount();
    secondView.unmount();
  });

  it("reports a conflict and preserves the latest value when a stale tab renames a search", () => {
    const original = makeSavedSearch("shared", "Original");
    const remote = { ...original, name: "Remote rename" };
    localStorage.setItem("hackradar:saved-searches", JSON.stringify([original]));
    vi.spyOn(window, "prompt").mockReturnValueOnce("Local rename");
    render(<MemoryRouter><Hackathons /></MemoryRouter>);

    localStorage.setItem("hackradar:saved-searches", JSON.stringify([remote]));
    fireEvent.click(screen.getByRole("button", { name: "Rename Original" }));

    expect(screen.getByRole("button", { name: "Apply Remote rename" })).toBeInTheDocument();
    expect(screen.getByRole("alert")).toHaveTextContent(/latest value was kept/i);
    expect(JSON.parse(localStorage.getItem("hackradar:saved-searches") ?? "[]")).toEqual([remote]);
  });

  it("saves, reapplies, renames and removes a search", async () => {
    vi.spyOn(window, "prompt").mockReturnValueOnce("  AI search  ").mockReturnValueOnce("Renamed");
    vi.spyOn(window, "confirm").mockReturnValue(true);
    const Location = () => <output data-testid="location">{useLocation().search}</output>;
    render(<MemoryRouter initialEntries={["/hackathons?q=AI&mode=Online&theme=AI&status=Open&country=India&sort=name-asc"]}><Hackathons /><Location /></MemoryRouter>);
    fireEvent.click(screen.getByRole("button", { name: "Save current search" }));
    expect(screen.getByRole("button", { name: "Apply AI search" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Reset" }));
    fireEvent.click(screen.getByRole("button", { name: "Apply AI search" }));
    await waitFor(() => expect(screen.getByTestId("location").textContent).toContain("q=AI"));
    const params = new URLSearchParams(screen.getByTestId("location").textContent || "");
    expect(Object.fromEntries(params)).toEqual({ q: "AI", mode: "Online", theme: "AI", status: "Open", country: "India", sort: "name-asc" });
    expect(mockState.query).toBe("AI");
    fireEvent.click(screen.getByRole("button", { name: "Rename AI search" }));
    expect(screen.getByRole("button", { name: "Apply Renamed" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Delete Renamed" }));
    expect(screen.queryByRole("button", { name: "Apply Renamed" })).not.toBeInTheDocument();
  });

  it("does not overwrite malformed saved data on mount", () => {
    localStorage.setItem("hackradar:saved-searches", "{broken");
    render(<MemoryRouter><Hackathons /></MemoryRouter>);
    expect(screen.getByRole("alert")).toHaveTextContent(/preserved/i);
    expect(localStorage.getItem("hackradar:saved-searches")).toBe("{broken");
    expect(screen.getByRole("button", { name: "Save current search" })).toBeDisabled();
  });

  it("reports a storage failure without claiming the search was saved", () => {
    vi.spyOn(window, "prompt").mockReturnValue("Example");
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => { throw new Error("quota"); });
    render(<MemoryRouter><Hackathons /></MemoryRouter>);
    fireEvent.click(screen.getByRole("button", { name: "Save current search" }));
    expect(screen.getByRole("alert")).toHaveTextContent(/could not save/i);
    expect(screen.queryByRole("button", { name: "Apply Example" })).not.toBeInTheDocument();
  });

  it("restores all modes on a page with a preset mode", async () => {
    localStorage.setItem("hackradar:saved-searches", JSON.stringify([{ id: "all", name: "All modes", createdAt: "2026-01-01", filters: { query: "", mode: "all", theme: "all", status: "all", country: "all", sort: "closing" } }]));
    const Location = () => <output data-testid="location">{useLocation().search}</output>;
    render(<MemoryRouter><Hackathons presetMode="Online" /><Location /></MemoryRouter>);
    fireEvent.click(screen.getByRole("button", { name: "Apply All modes" }));
    await waitFor(() => expect(screen.getByTestId("location")).toHaveTextContent("mode=all"));
    expect(screen.queryByRole("button", { name: "Online x" })).not.toBeInTheDocument();
  });

  it("exposes all supported sorting options with an accessible label", () => {
    render(
      <MemoryRouter>
        <Hackathons />
      </MemoryRouter>,
    );

    const sortControl = screen.getByRole("combobox", { name: "Sort by" });
    expect(sortControl).toBeInTheDocument();

    fireEvent.click(sortControl);

    expect(screen.getByRole("option", { name: "Deadline: Soonest first" })).toBeInTheDocument();
    expect(screen.getByRole("option", { name: "Deadline: Latest first" })).toBeInTheDocument();
    expect(screen.getByRole("option", { name: "Newest" })).toBeInTheDocument();
    expect(screen.getByRole("option", { name: "Name: A-Z" })).toBeInTheDocument();
    expect(screen.getByRole("option", { name: "Name: Z-A" })).toBeInTheDocument();
  });

  const resultTitles = () =>
    screen
      .getAllByRole("link", { name: /^View .* hackathon details$/ })
      .map((link) => link.getAttribute("aria-label"));

  it("applies the newest sort when it is selected and reflects it in the URL", async () => {
    mockState.multiple = true;
    const Location = () => <output data-testid="location">{useLocation().search}</output>;
    render(<MemoryRouter><Hackathons /><Location /></MemoryRouter>);

    expect(resultTitles()).toEqual(["View Beta Hackathon hackathon details", "View Alpha Hackathon hackathon details"]);

    fireEvent.click(screen.getByRole("combobox", { name: "Sort by" }));
    fireEvent.click(screen.getByRole("option", { name: "Newest" }));

    await waitFor(() => expect(screen.getByTestId("location")).toHaveTextContent("sort=newest"));
    expect(screen.getByRole("combobox", { name: "Sort by" })).toHaveTextContent("Newest");
    expect(resultTitles()).toEqual(["View Alpha Hackathon hackathon details", "View Beta Hackathon hackathon details"]);
  });

  it("restores the newest sort from the URL on reload", () => {
    mockState.multiple = true;
    const Location = () => <output data-testid="location">{useLocation().search}</output>;
    render(<MemoryRouter initialEntries={["/hackathons?sort=newest"]}><Hackathons /><Location /></MemoryRouter>);

    expect(screen.getByRole("combobox", { name: "Sort by" })).toHaveTextContent("Newest");
    expect(screen.getByTestId("location")).toHaveTextContent("sort=newest");
    expect(resultTitles()).toEqual(["View Alpha Hackathon hackathon details", "View Beta Hackathon hackathon details"]);
  });

  it("stores and restores the newest sort in a saved search", async () => {
    mockState.multiple = true;
    vi.spyOn(window, "prompt").mockReturnValueOnce("Fresh events");
    const Location = () => <output data-testid="location">{useLocation().search}</output>;
    render(<MemoryRouter initialEntries={["/hackathons?sort=newest"]}><Hackathons /><Location /></MemoryRouter>);

    fireEvent.click(screen.getByRole("button", { name: "Save current search" }));
    const stored = JSON.parse(localStorage.getItem("hackradar:saved-searches") ?? "[]") as SavedSearch[];
    expect(stored).toHaveLength(1);
    expect(stored[0].filters.sort).toBe("newest");

    fireEvent.click(screen.getByRole("button", { name: "Reset" }));
    await waitFor(() => expect(screen.getByTestId("location")).not.toHaveTextContent("sort=newest"));
    expect(screen.getByRole("combobox", { name: "Sort by" })).toHaveTextContent("Deadline: Soonest first");

    fireEvent.click(screen.getByRole("button", { name: "Apply Fresh events" }));
    await waitFor(() => expect(screen.getByTestId("location")).toHaveTextContent("sort=newest"));
    expect(screen.getByRole("combobox", { name: "Sort by" })).toHaveTextContent("Newest");
    expect(resultTitles()).toEqual(["View Alpha Hackathon hackathon details", "View Beta Hackathon hackathon details"]);
  });

  it("shows normal results when hackathons are available", () => {
    render(
      <MemoryRouter>
        <Hackathons />
      </MemoryRouter>,
    );

    expect(screen.getByRole("link", { name: "View Alpha Hackathon hackathon details" })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "No hackathons found" })).not.toBeInTheDocument();
  });

  it("clears the active search and filters from the empty state", async () => {
    mockState.empty = true;
    render(
      <MemoryRouter initialEntries={["/hackathons?q=missing"]}>
        <Hackathons />
      </MemoryRouter>,
    );

    const search = screen.getByPlaceholderText("Search by title, theme, organizer, or keyword...");
    fireEvent.change(search, { target: { value: "missing" } });
    expect(search).toHaveValue("missing");
    mockState.empty = false;
    fireEvent.click(screen.getByRole("button", { name: "Clear search and filters" }));

    await waitFor(() => {
      expect(search).toHaveValue("");
      expect(screen.getByRole("link", { name: "View Alpha Hackathon hackathon details" })).toBeInTheDocument();
    });
  });

  it("shows and clears the search chip alongside another filter", async () => {
    render(<MemoryRouter initialEntries={["/hackathons?mode=Online"]}><Hackathons /></MemoryRouter>);
    const search = screen.getByPlaceholderText("Search by title, theme, organizer, or keyword...");
    fireEvent.change(search, { target: { value: "AI builders" } });
    expect(search).toHaveValue("AI builders");
    fireEvent.click(screen.getByRole("button", { name: "AI builders x" }));
    await waitFor(() => expect(search).toHaveValue(""));
    expect(screen.queryByRole("button", { name: "AI builders x" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Online x" })).toBeInTheDocument();
  });

  it("debounces the URL query and retains other filters when clearing", async () => {
    const Location = () => <output data-testid="location">{useLocation().search}</output>;
    render(<MemoryRouter initialEntries={["/hackathons?mode=Online"]}><Hackathons /><Location /></MemoryRouter>);
    const search = screen.getByPlaceholderText("Search by title, theme, organizer, or keyword...");
    fireEvent.change(search, { target: { value: "AI builders" } });
    await waitFor(() => expect(screen.getByTestId("location")).toHaveTextContent("q=AI+builders"));
    expect(mockState.query).toBe("AI builders");
    fireEvent.click(screen.getByRole("button", { name: "AI builders x" }));
    await waitFor(() => expect(screen.getByTestId("location")).toHaveTextContent("?mode=Online"));
    expect(mockState.query).toBe("");
  });

  it("does not show a search chip for whitespace alone", () => {
    render(<MemoryRouter initialEntries={["/hackathons?q=%20%20"]}><Hackathons /></MemoryRouter>);
    expect(screen.queryByText(/active filters/)).not.toBeInTheDocument();
    expect(mockState.query).toBe("");
  });

  it("shows the empty state for a search result with no matches", () => {
    mockState.empty = true;
    render(
      <MemoryRouter initialEntries={["/hackathons?q=missing"]}>
        <Hackathons />
      </MemoryRouter>,
    );

    expect(screen.getByRole("heading", { name: "No hackathons found" })).toBeInTheDocument();
    expect(screen.getByText(/No hackathons matched your current search or filters/i)).toBeInTheDocument();
  });

  it("shows the empty state for a filter result with no matches", () => {
    mockState.empty = true;
    render(
      <MemoryRouter initialEntries={["/hackathons?mode=In-person"]}>
        <Hackathons />
      </MemoryRouter>,
    );

    expect(screen.getByRole("heading", { name: "No hackathons found" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Clear search and filters" })).toBeInTheDocument();
  });

  it("exposes pressed state on quick-filter chips and updates it on selection", () => {
    render(
      <MemoryRouter>
        <Hackathons />
      </MemoryRouter>,
    );

    const allModes = screen.getByRole("button", { name: "All modes" });
    const online = screen.getByRole("button", { name: "Online" });
    const allStatus = screen.getByRole("button", { name: "All status" });
    const open = screen.getByRole("button", { name: "Open" });
    const upcoming = screen.getByRole("button", { name: "Upcoming" });

    expect(allModes).toHaveAttribute("aria-pressed", "true");
    expect(online).toHaveAttribute("aria-pressed", "false");
    expect(allStatus).toHaveAttribute("aria-pressed", "true");
    expect(open).toHaveAttribute("aria-pressed", "false");
    expect(upcoming).toHaveAttribute("aria-pressed", "false");

    fireEvent.click(online);
    expect(online).toHaveAttribute("aria-pressed", "true");
    expect(allModes).toHaveAttribute("aria-pressed", "false");

    fireEvent.click(open);
    expect(open).toHaveAttribute("aria-pressed", "true");
    expect(allStatus).toHaveAttribute("aria-pressed", "false");
    expect(online).toHaveAttribute("aria-pressed", "true");

    fireEvent.click(allModes);
    expect(allModes).toHaveAttribute("aria-pressed", "true");
    expect(online).toHaveAttribute("aria-pressed", "false");
    expect(open).toHaveAttribute("aria-pressed", "true");

    fireEvent.click(allStatus);
    expect(allStatus).toHaveAttribute("aria-pressed", "true");
    expect(open).toHaveAttribute("aria-pressed", "false");

    fireEvent.click(upcoming);
    expect(upcoming).toHaveAttribute("aria-pressed", "true");
    expect(allStatus).toHaveAttribute("aria-pressed", "false");
  });

  it("provides distinct accessible names for discovery search and mobile filter selects", () => {
    render(
      <MemoryRouter>
        <Hackathons />
      </MemoryRouter>,
    );

    const searchInput = screen.getByRole("textbox", { name: "Search hackathons" });
    expect(searchInput).toHaveAttribute("placeholder", "Search by title, theme, organizer, or keyword...");

    fireEvent.click(screen.getByRole("button", { name: "More filters" }));

    expect(screen.getByRole("combobox", { name: "Mode" })).toBeInTheDocument();
    expect(screen.getByRole("combobox", { name: "Theme" })).toBeInTheDocument();
    const status = screen.getByRole("combobox", { name: "Status" });
    expect(status).toBeInTheDocument();
    expect(screen.getByRole("combobox", { name: "Country" })).toBeInTheDocument();
    fireEvent.click(status);
    expect(screen.getByRole("option", { name: "Upcoming" })).toBeInTheDocument();
  });

  it("hides the result count while loading", () => {
    mockState.isLoading = true;
    render(<MemoryRouter><Hackathons /></MemoryRouter>);
    expect(screen.getByText("Loading live hackathons...")).toBeInTheDocument();
    expect(screen.queryByText(/0\s*hackathons/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/^Showing$/i)).not.toBeInTheDocument();
  });

  it("hides the result count when the request fails", () => {
    mockState.error = new Error("Request failed");
    render(<MemoryRouter><Hackathons /></MemoryRouter>);
    expect(screen.getByText("Failed to load live hackathons.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(mockState.refetch).toHaveBeenCalledTimes(1);
    expect(screen.queryByText(/0\s*hackathons/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/^Showing$/i)).not.toBeInTheDocument();
  });

  it("does not show a count when a query has no data and is not fetching", () => {
    mockState.noData = true;
    render(<MemoryRouter><Hackathons /></MemoryRouter>);
    expect(screen.getByText("Loading live hackathons...")).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "No hackathons found" })).not.toBeInTheDocument();
    expect(screen.queryByText("0 hackathons")).not.toBeInTheDocument();
    expect(screen.queryByText((_, element) => element?.tagName === "P" && element.textContent === "Showing 0 hackathons")).not.toBeInTheDocument();
  });

  it("keeps cached results visible and shows a retryable notice when a background refresh fails", () => {
    mockState.error = new Error("Request failed");
    mockState.retainData = true;
    render(<MemoryRouter><Hackathons /></MemoryRouter>);
    expect(screen.getByText("Alpha Hackathon")).toBeInTheDocument();
    expect(screen.getByRole("alert")).toHaveTextContent("Could not refresh live hackathons. Showing previously loaded results.");
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(mockState.refetch).toHaveBeenCalledTimes(1);
    expect(screen.queryByText("Failed to load live hackathons.")).not.toBeInTheDocument();
    expect(screen.queryByText("1 hackathons")).not.toBeInTheDocument();
    expect(screen.queryByText((_, element) => element?.tagName === "P" && element.textContent === "Showing 1 hackathons")).not.toBeInTheDocument();
  });

  it("hides the previous count while a changed search is being debounced", async () => {
    mockState.empty = true;
    render(<MemoryRouter><Hackathons /></MemoryRouter>);
    expect(screen.getByText("0 hackathons")).toBeInTheDocument();
    fireEvent.change(screen.getByPlaceholderText("Search by title, theme, organizer, or keyword..."), { target: { value: "AI" } });
    expect(screen.queryByText("0 hackathons")).not.toBeInTheDocument();
    expect(screen.queryByText((_, element) => element?.tagName === "P" && element.textContent === "Showing 0 hackathons")).not.toBeInTheDocument();
    await waitFor(() => expect(mockState.query).toBe("AI"));
    expect(await screen.findByText("0 hackathons")).toBeInTheDocument();
  });

  it("shows the zero result count when a query succeeds with no matches", () => {
    mockState.empty = true;
    render(<MemoryRouter><Hackathons /></MemoryRouter>);
    expect(screen.getByRole("heading", { name: "No hackathons found" })).toBeInTheDocument();
    expect(screen.getAllByText(/0\s*hackathons/i)).toHaveLength(1);
    expect(screen.getByText((_, element) => element?.tagName === "P" && element.textContent === "Showing 0 hackathons")).toBeInTheDocument();
  });

  it("shows the non-zero result count when a query succeeds with results", () => {
    render(<MemoryRouter><Hackathons /></MemoryRouter>);
    expect(screen.getByText("1 hackathons")).toBeInTheDocument();
    expect(screen.getByText((_, element) => element?.tagName === "P" && element.textContent === "Showing 1 hackathons")).toBeInTheDocument();
  });
});
