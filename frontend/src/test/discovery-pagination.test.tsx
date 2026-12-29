import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { DISCOVERY_PAGE_SIZE } from "../data/hackathons";
import Hackathons from "../pages/Hackathons";

const api = vi.hoisted(() => vi.fn());
vi.mock("../lib/api", () => ({ apiFetchJson: api }));

const allRows = Array.from({ length: DISCOVERY_PAGE_SIZE + 6 }, (_, index) => ({
  slug: `hack-${index + 1}`,
  title: `Hackathon ${String(index + 1).padStart(2, "0")}`,
  platform: index % 2 === 0 ? "Devpost" : "MLH",
  description: "Paginated hackathon",
  imageUrl: null,
  registrationDeadline: new Date(Date.UTC(2030, 0, index + 1)).toISOString(),
  submissionDeadline: null,
  eventEndDate: null,
  mode: index % 2 === 0 ? "Online" : "Hybrid",
  status: "open",
  country: "India",
  location: "Remote",
  tags: ["AI"],
  organizer: "Devpost",
  url: `https://example.com/hack-${index + 1}`,
  updatedHoursAgo: index + 1,
}));

function renderPage(path = "/hackathons") {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[path]}>
        <Hackathons />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe("Hackathons discovery pagination", () => {
  beforeEach(() => {
    Element.prototype.scrollIntoView = vi.fn();
  });

  afterEach(() => {
    api.mockReset();
    localStorage.clear();
  });

  it("loads bounded pages via limit and offset without duplicates or missing entries, and resets on filter/sort changes", async () => {
    api.mockImplementation(async (path: string) => {
      const params = new URL(path, "https://example.com").searchParams;
      if (new URL(path, "https://example.com").pathname === "/api/hackathons/options") {
        return { themes: ["AI"], countries: ["IN"], platforms: ["Devpost", "MLH"] };
      }
      const mode = params.get("mode");
      const platform = params.get("platform")?.toLowerCase();
      const limit = Number(params.get("limit") ?? DISCOVERY_PAGE_SIZE);
      const offset = Number(params.get("offset") ?? 0);
      const filtered = allRows.filter((row) =>
        (!mode || row.mode === mode) &&
        (!platform || row.platform.toLowerCase() === platform),
      );
      return filtered.slice(offset, offset + limit);
    });

    renderPage();

    await screen.findByRole("link", { name: /view hackathon 01/i });
    expect(screen.queryByRole("link", { name: new RegExp(`view hackathon ${DISCOVERY_PAGE_SIZE + 1}`, "i") })).not.toBeInTheDocument();
    expect(api.mock.calls.some(([path]) => path.includes(`limit=${DISCOVERY_PAGE_SIZE}`) && path.includes("offset=0"))).toBe(true);

    const loadMore = screen.getByRole("button", { name: "Load more" });
    fireEvent.click(loadMore);

    await screen.findByRole("link", { name: new RegExp(`view hackathon ${DISCOVERY_PAGE_SIZE + 6}`, "i") });
    expect(api.mock.calls.some(([path]) => path.includes(`limit=${DISCOVERY_PAGE_SIZE}`) && path.includes(`offset=${DISCOVERY_PAGE_SIZE}`))).toBe(true);

    const cards = screen.getAllByRole("link", { name: /^view hackathon \d+ hackathon details$/i });
    expect(cards).toHaveLength(DISCOVERY_PAGE_SIZE + 6);
    const hrefs = cards.map((card) => card.getAttribute("href"));
    expect(new Set(hrefs).size).toBe(DISCOVERY_PAGE_SIZE + 6);
    expect(screen.queryByRole("button", { name: "Load more" })).not.toBeInTheDocument();

    // Changing a filter resets pagination back to offset=0
    fireEvent.click(screen.getByRole("button", { name: "Online" }));
    await waitFor(() => {
      expect(api.mock.calls.some(([path]) => path.includes("mode=Online") && path.includes("offset=0"))).toBe(true);
    });
    expect(screen.queryByRole("link", { name: /view hackathon 02/i })).not.toBeInTheDocument();
  });

  it("sends the selected sort to the API and resets to the first sorted page", async () => {
    api.mockImplementation(async (path: string) => {
      const url = new URL(path, "https://example.com");
      if (url.pathname === "/api/hackathons/options") {
        return { themes: ["AI"], countries: ["IN"], platforms: ["Devpost", "MLH"] };
      }
      const params = url.searchParams;
      const limit = Number(params.get("limit") ?? DISCOVERY_PAGE_SIZE);
      const offset = Number(params.get("offset") ?? 0);
      const sorted = [...allRows].sort((a, b) =>
        params.get("sort") === "name-desc"
          ? b.title.localeCompare(a.title)
          : a.title.localeCompare(b.title),
      );
      return sorted.slice(offset, offset + limit);
    });

    renderPage();
    await screen.findByRole("link", { name: /view hackathon 01/i });

    fireEvent.click(screen.getByRole("combobox", { name: "Sort by" }));
    fireEvent.click(await screen.findByRole("option", { name: "Name: Z-A" }));

    await waitFor(() => {
      expect(api.mock.calls.some(([path]) =>
        path.includes("sort=name-desc") && path.includes("offset=0"),
      )).toBe(true);
    });
    const firstCard = (await screen.findAllByRole("link", { name: /^view hackathon \d+ hackathon details$/i }))[0];
    expect(firstCard).toHaveAccessibleName(new RegExp(`view hackathon ${DISCOVERY_PAGE_SIZE + 6}`, "i"));
  });

  it("keeps loaded first-page entries visible when loading the next page fails and allows retrying", async () => {
    let failSecondPage = true;
    api.mockImplementation(async (path: string) => {
      const params = new URL(path, "https://example.com").searchParams;
      if (new URL(path, "https://example.com").pathname === "/api/hackathons/options") {
        return { themes: ["AI"], countries: ["IN"], platforms: ["Devpost"] };
      }
      const limit = Number(params.get("limit") ?? DISCOVERY_PAGE_SIZE);
      const offset = Number(params.get("offset") ?? 0);
      if (offset > 0 && failSecondPage) {
        throw new Error("Page 2 failed");
      }
      return allRows.slice(offset, offset + limit);
    });

    renderPage();
    await screen.findByRole("link", { name: /view hackathon 01/i });

    fireEvent.click(screen.getByRole("button", { name: "Load more" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Could not load more hackathons.");
    expect(screen.getByRole("link", { name: /view hackathon 01/i })).toBeInTheDocument();

    failSecondPage = false;
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    await screen.findByRole("link", { name: new RegExp(`view hackathon ${DISCOVERY_PAGE_SIZE + 6}`, "i") });
    const cards = screen.getAllByRole("link", { name: /^view hackathon \d+ hackathon details$/i });
    expect(cards).toHaveLength(DISCOVERY_PAGE_SIZE + 6);
  });

  it("resets the page offset when the platform filter changes", async () => {
    api.mockImplementation(async (path: string) => {
      const url = new URL(path, "https://example.com");
      if (url.pathname === "/api/hackathons/options") {
        return { themes: ["AI"], countries: ["IN"], platforms: ["Devpost", "MLH"] };
      }
      const params = url.searchParams;
      const platform = params.get("platform")?.toLowerCase();
      const limit = Number(params.get("limit") ?? DISCOVERY_PAGE_SIZE);
      const offset = Number(params.get("offset") ?? 0);
      const filtered = platform
        ? allRows.filter((row) => row.platform.toLowerCase() === platform)
        : allRows;
      return filtered.slice(offset, offset + limit);
    });

    renderPage();
    await screen.findByRole("link", { name: /view hackathon 01/i });
    fireEvent.click(screen.getByRole("button", { name: "Load more" }));
    await screen.findByRole("link", { name: /view hackathon 30/i });

    fireEvent.click(screen.getByRole("combobox", { name: "Platform" }));
    fireEvent.click(await screen.findByRole("option", { name: "MLH" }));

    await waitFor(() => {
      expect(api.mock.calls.some(([path]) =>
        path.includes("platform=mlh") && path.includes("limit=24") && path.includes("offset=0"),
      )).toBe(true);
    });
    expect(screen.queryByRole("link", { name: /view hackathon 01/i })).not.toBeInTheDocument();
    expect(await screen.findAllByRole("link", { name: /^view hackathon \d+ hackathon details$/i })).toHaveLength(15);
  });
});
