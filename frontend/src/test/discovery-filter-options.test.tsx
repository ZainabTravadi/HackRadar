import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import Hackathons from "../pages/Hackathons";

const api = vi.hoisted(() => vi.fn());
vi.mock("../lib/api", () => ({ apiFetchJson: api }));
const rows = [
  { slug: "alpha", title: "Alpha Hackathon", tags: ["AI"], country: "India", platform: "Devpost" },
  { slug: "beta", title: "Beta Hackathon", tags: ["Web"], country: "USA", platform: "MLH" },
].map((row) => ({ ...row, description: "A hackathon", imageUrl: null,
  registrationDeadline: "2099-01-01T00:00:00Z", submissionDeadline: null, eventEndDate: null,
  mode: "Online", status: "open", organizer: row.platform, url: "https://example.com", updatedHoursAgo: 1 }));

function renderPage(path = "/hackathons") {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(<QueryClientProvider client={client}><MemoryRouter initialEntries={[path]}><Hackathons /></MemoryRouter></QueryClientProvider>);
  return client;
}
async function openFilters() {
  fireEvent.click(screen.getByRole("button", { name: /more filters/i }));
  await screen.findByRole("dialog");
}
async function selectOption(label: string, option: string) {
  fireEvent.click(screen.getByRole("combobox", { name: label }));
  fireEvent.click(await screen.findByRole("option", { name: option }));
}

describe("discovery filter options", () => {
  beforeEach(() => {
    Element.prototype.scrollIntoView = vi.fn();
    api.mockImplementation(async (path: string) => {
      const url = new URL(path, "https://example.com");
      if (url.pathname === "/api/hackathons/options") {
        return {
          themes: [...new Set(rows.flatMap((row) => row.tags))],
          countries: [...new Set(rows.map((row) => row.country))],
          platforms: [...new Set(rows.map((row) => row.platform))],
        };
      }
      const p = url.searchParams;
      return rows.filter((row) => (!p.get("theme") || row.tags.includes(p.get("theme")!)) &&
        (!p.get("country") || row.country === p.get("country")) &&
        (!p.get("platform") || row.platform.toLowerCase() === p.get("platform")!.toLowerCase()) &&
        (!p.get("mode") || row.mode === p.get("mode")));
    });
  });
  afterEach(() => { api.mockReset(); localStorage.clear(); });

  it("keeps options for combined filters with no results and resets", async () => {
    renderPage();
    await screen.findByRole("link", { name: /view alpha hackathon/i });
    expect(api.mock.calls.some(([path]) => new URL(path, "https://example.com").pathname === "/api/hackathons/options")).toBe(true);
    await openFilters();
    await selectOption("Theme", "AI");
    await selectOption("Country", "USA");
    fireEvent.click(screen.getByRole("button", { name: "Apply" }));
    await screen.findByText("No hackathons found");
    expect(api.mock.calls.some(([path]) => path.includes("theme=AI") && path.includes("country=USA"))).toBe(true);
    await openFilters();
    expect(screen.getByRole("combobox", { name: "Theme" })).toHaveTextContent("AI");
    expect(screen.getByRole("combobox", { name: "Country" })).toHaveTextContent("USA");
    fireEvent.click(screen.getByRole("combobox", { name: "Theme" }));
    expect(screen.getByRole("option", { name: "Web" })).toBeInTheDocument();
    fireEvent.keyDown(screen.getByRole("option", { name: "Web" }), { key: "Escape" });
    fireEvent.click(screen.getByRole("combobox", { name: "Country" }));
    expect(screen.getByRole("option", { name: "India" })).toBeInTheDocument();
    fireEvent.keyDown(screen.getByRole("option", { name: "India" }), { key: "Escape" });
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    fireEvent.click(screen.getByRole("button", { name: "Reset" }));
    await screen.findByRole("link", { name: /view beta hackathon/i });
    expect(screen.getByRole("link", { name: /view alpha hackathon/i })).toBeInTheDocument();
    expect(api.mock.calls.filter(([path]) => new URL(path, "https://example.com").pathname === "/api/hackathons").length).toBeGreaterThan(0);
  }, 15000);

  it("retains absent selections and applies other filters to the options request", async () => {
    renderPage("/hackathons?theme=Legacy&country=Atlantis&mode=Online");
    await screen.findByText("No hackathons found");
    await waitFor(() => expect(api.mock.calls.some(([path]) =>
      new URL(path, "https://example.com").pathname === "/api/hackathons/options",
    )).toBe(true));
    const paths = api.mock.calls.map(([path]) => new URL(path, "https://example.com").searchParams);
    expect(paths.some((p) => p.get("mode") === "Online" && !p.has("theme") && !p.has("country"))).toBe(true);
    await openFilters();
    expect(screen.getByRole("combobox", { name: "Theme" })).toHaveTextContent("Legacy");
    expect(screen.getByRole("combobox", { name: "Country" })).toHaveTextContent("Atlantis");
    fireEvent.click(screen.getByRole("combobox", { name: "Theme" }));
    expect(screen.getByRole("option", { name: "Legacy" })).toBeInTheDocument();
    expect(screen.getByRole("option", { name: "AI" })).toBeInTheDocument();
  }, 15000);

  it("retains draft selections when options refresh before applying", async () => {
    const client = renderPage();
    await screen.findByRole("link", { name: /view alpha hackathon/i });
    await openFilters();
    await selectOption("Theme", "AI");
    await selectOption("Country", "USA");
    act(() => { client.setQueriesData({ queryKey: ["hackathons"] }, []); });
    await waitFor(() => expect(screen.getByRole("combobox", { name: "Theme" })).toHaveTextContent("AI"));
    expect(screen.getByRole("combobox", { name: "Country" })).toHaveTextContent("USA");
    fireEvent.click(screen.getByRole("combobox", { name: "Theme" }));
    expect(screen.getByRole("option", { name: "AI" })).toBeInTheDocument();
  }, 15000);

  it("applies, clears, reloads, and restores saved platform filters", async () => {
    renderPage();
    await screen.findByRole("link", { name: /view alpha hackathon/i });
    expect(screen.getByRole("link", { name: /view beta hackathon/i })).toBeInTheDocument();

    await selectOption("Platform", "MLH");
    await waitFor(() => expect(screen.queryByRole("link", { name: /view alpha hackathon/i })).not.toBeInTheDocument());
    expect(screen.getByRole("link", { name: /view beta hackathon/i })).toBeInTheDocument();
    expect(api.mock.calls.some(([path]) => path.includes("platform=mlh"))).toBe(true);

    vi.spyOn(window, "prompt").mockReturnValue("MLH Only");
    fireEvent.click(screen.getByRole("button", { name: /save current search/i }));
    expect(await screen.findByRole("button", { name: "Apply MLH Only" })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Reset" }));
    await screen.findByRole("link", { name: /view alpha hackathon/i });
    expect(screen.getByRole("link", { name: /view beta hackathon/i })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Apply MLH Only" }));
    await waitFor(() => expect(screen.queryByRole("link", { name: /view alpha hackathon/i })).not.toBeInTheDocument());
    expect(screen.getByRole("link", { name: /view beta hackathon/i })).toBeInTheDocument();

    renderPage("/hackathons?platform=Devpost");
    await waitFor(() => {
      const matches = api.mock.calls.filter(([path]) => path.includes("platform=devpost"));
      expect(matches.length).toBeGreaterThan(0);
    });
    expect((await screen.findAllByRole("link", { name: /view alpha hackathon/i })).length).toBeGreaterThan(0);
  }, 15000);

  it("maps label-mismatched platform options to canonical source IDs on selection", async () => {
    const labelRows = [
      { ...rows[0], slug: "lablab-1", title: "LabLab Agents", platform: "lablab.ai" },
      { ...rows[1], slug: "x-1", title: "X Builder Jam", platform: "X" },
    ];
    const labelToId: Record<string, string> = { "lablab.ai": "lablab", x: "twitter" };
    api.mockImplementation(async (path: string) => {
      const url = new URL(path, "https://example.com");
      if (url.pathname === "/api/hackathons/options") {
        return { themes: ["AI"], countries: ["India"], platforms: ["lablab.ai", "X"] };
      }
      const p = url.searchParams.get("platform");
      return labelRows.filter((r) => !p || labelToId[r.platform.toLowerCase()] === p);
    });

    renderPage();
    await screen.findByRole("link", { name: /view lablab agents/i });

    await selectOption("Platform", "lablab.ai");
    await waitFor(() => expect(screen.queryByRole("link", { name: /view x builder jam/i })).not.toBeInTheDocument());
    expect(screen.getByRole("link", { name: /view lablab agents/i })).toBeInTheDocument();
    expect(api.mock.calls.some(([path]) => new URL(path, "https://example.com").searchParams.get("platform") === "lablab")).toBe(true);
  }, 15000);
});
