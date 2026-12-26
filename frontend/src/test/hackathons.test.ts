import { fireEvent, render, screen } from "@testing-library/react";
import { createElement } from "react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import { HackathonCard } from "../components/HackathonCard";
import { HackathonImage } from "../components/HackathonImage";
import {
  fetchHackathon,
  fetchHackathons,
  filterHackathons,
  getDeadlineInfo,
  getStatus,
  resolveHackathonImageUrl,
  sortHackathons,
  toPlatformSourceId,
  type Hackathon,
} from "../data/hackathons";
import { apiFetchJson } from "@/lib/api";
import { formatHackathonDate } from "@/lib/date";

vi.mock("@/lib/api", () => ({ apiFetchJson: vi.fn() }));

const sampleHackathons: Hackathon[] = [
  {
    slug: "alpha",
    title: "AI Builders",
    platform: "Devpost",
    description: "An AI-focused hackathon for builders.",
    registrationDeadline: "2030-01-01T00:00:00.000Z",
    submissionDeadline: "2030-01-10T00:00:00.000Z",
    eventEndDate: null,
    mode: "Online",
    status: "Open",
    country: "India",
    location: "Jaipur",
    prize: "$500",
    tags: ["AI", "ML"],
    organizer: "Devpost",
    url: "https://example.com/alpha",
    updatedHoursAgo: 4,
  },
  {
    slug: "beta",
    title: "Web3 Sprint",
    platform: "MLH",
    description: "A blockchain-focused sprint.",
    registrationDeadline: "2025-01-15T00:00:00.000Z",
    submissionDeadline: "2025-01-20T00:00:00.000Z",
    eventEndDate: null,
    mode: "In-person",
    status: "Ended",
    country: "USA",
    location: null,
    prize: "$1,000",
    tags: ["Web3", "Blockchain"],
    organizer: "MLH",
    url: "https://example.com/beta",
    updatedHoursAgo: 2,
  },
];

describe("hackathon API locations", () => {
  it("maps location and country independently and handles an omitted location", async () => {
    const legacyRow: Partial<Hackathon> = { ...sampleHackathons[1] };
    delete legacyRow.location;
    vi.mocked(apiFetchJson)
      .mockResolvedValueOnce([{ ...sampleHackathons[0], country: undefined }, legacyRow])
      .mockResolvedValueOnce(sampleHackathons[0]);

    const [locationOnly, countryOnly] = await fetchHackathons();
    expect(locationOnly.location).toBe("Jaipur");
    expect(locationOnly.country).toBeUndefined();
    expect(countryOnly.location).toBeNull();
    expect(countryOnly.country).toBe("USA");
    await expect(fetchHackathon("alpha")).resolves.toMatchObject({ location: "Jaipur", country: "India" });
  });
});

describe("formatHackathonDate", () => {
  it("formats a valid UTC date using the project display format", () => {
    expect(formatHackathonDate("2026-08-28T00:00:00.000Z")).toBe("Aug 28, 2026");
  });

  it("formats a date with a time component without drifting across timezone boundaries", () => {
    expect(formatHackathonDate("2026-08-28T18:45:00.000Z")).toBe("Aug 28, 2026");
  });

  it("returns a fallback for missing or empty values", () => {
    expect(formatHackathonDate(null)).toBe("Date unavailable");
    expect(formatHackathonDate(undefined)).toBe("Date unavailable");
    expect(formatHackathonDate("   ")).toBe("Date unavailable");
  });

  it("returns a fallback for invalid dates", () => {
    expect(formatHackathonDate("not-a-date")).toBe("Date unavailable");
    expect(formatHackathonDate("2026-02-30T00:00:00.000Z")).toBe("Date unavailable");
  });

  it("preserves the calendar day for UTC timestamps near timezone boundaries", () => {
    expect(formatHackathonDate("2026-12-31T23:30:00.000Z")).toBe("Dec 31, 2026");
    expect(formatHackathonDate("2026-01-01T00:30:00.000Z")).toBe("Jan 1, 2026");
  });
});

describe("hackathon image URLs", () => {
  it("uses the original image from a source's relative Next.js optimizer URL", () => {
    expect(resolveHackathonImageUrl(
      "/_next/image?url=https%3A%2F%2Fstorage.example.com%2Fbanner.jpg&w=3840&q=75",
      "https://lablab.ai/ai-hackathons/example",
    )).toBe("https://storage.example.com/banner.jpg");
  });

  it("resolves relative images against the source and preserves absolute images", () => {
    expect(resolveHackathonImageUrl("/banner.jpg", "https://example.com/event")).toBe("https://example.com/banner.jpg");
    expect(resolveHackathonImageUrl("https://cdn.example.com/banner.jpg", "https://example.com/event")).toBe("https://cdn.example.com/banner.jpg");
  });

  it("rejects unsafe, malformed and missing image URLs", () => {
    expect(resolveHackathonImageUrl("javascript:alert(1)", "https://example.com")).toBeNull();
    expect(resolveHackathonImageUrl("/_next/image?url=javascript%3Aalert(1)", "https://example.com")).toBeNull();
    expect(resolveHackathonImageUrl(null, "https://example.com")).toBeNull();
    expect(resolveHackathonImageUrl("/image.jpg", "not a URL")).toBeNull();
  });
});

describe("hackathon image fallback", () => {
  it("renders a valid image url normally with accessible alt text", () => {
    render(createElement(HackathonImage, { src: "https://example.com/hackathon.png", alt: "AI Builders promotional image" }));

    expect(screen.getByRole("img", { name: /AI Builders promotional image/i })).toBeInTheDocument();
  });

  it("replaces broken image URLs with the fallback state", () => {
    render(createElement(HackathonImage, { src: "https://example.com/broken.png", alt: "AI Builders promotional image" }));

    const image = screen.getByRole("img", { name: /AI Builders promotional image/i });
    fireEvent.error(image);

    expect(screen.getByRole("img", { name: /Hackathon image unavailable/i })).toBeInTheDocument();
  });

  it("shows the fallback when the image URL is missing or empty", () => {
    const { rerender } = render(createElement(HackathonImage, { src: null, alt: "AI Builders promotional image" }));
    expect(screen.getByRole("img", { name: /Hackathon image unavailable/i })).toBeInTheDocument();

    rerender(createElement(HackathonImage, { src: "", alt: "AI Builders promotional image" }));
    expect(screen.getByRole("img", { name: /Hackathon image unavailable/i })).toBeInTheDocument();
  });

  it("uses the same fallback in the hackathon card layout", () => {
    render(
      createElement(
        MemoryRouter,
        null,
        createElement(HackathonCard, {
          h: {
            slug: "alpha",
            title: "AI Builders",
            platform: "Devpost",
            description: "An AI-focused hackathon for builders.",
            registrationDeadline: "2030-01-01T00:00:00.000Z",
            submissionDeadline: "2030-01-10T00:00:00.000Z",
            eventEndDate: null,
            mode: "Online",
            status: "Open",
            country: "India",
            location: null,
            prize: "$500",
            tags: ["AI"],
            organizer: "Devpost",
            url: "https://example.com/alpha",
            updatedHoursAgo: 4,
            imageUrl: null,
          },
        }),
      ),
    );

    expect(screen.getByRole("img", { name: /Hackathon image unavailable/i })).toBeInTheDocument();
  });
});

describe("hackathon card accessibility", () => {
  it("provides a named keyboard-reachable card link, image alt text, and visible focus styles", () => {
    render(
      createElement(
        MemoryRouter,
        null,
        createElement(HackathonCard, {
          h: {
            ...sampleHackathons[0],
            imageUrl: "https://example.com/ai-builders.png",
          },
        }),
      ),
    );

    const cardLink = screen.getByRole("link", { name: "View AI Builders hackathon details" });
    expect(cardLink).toHaveAttribute("href", "/h/alpha");
    expect(cardLink).toHaveClass("focus-visible:outline-none", "focus-visible:ring-2");
    expect(screen.getByRole("img", { name: "AI Builders promotional image" })).toBeInTheDocument();
    expect(screen.getByText("Online / Jaipur / India")).toBeInTheDocument();
  });
});

describe("filterHackathons", () => {
  it("filters and sorts live hackathon data correctly", () => {
    const result = filterHackathons(sampleHackathons, {
      query: "ai",
      mode: "all",
      theme: "all",
      status: "all",
      country: "all",
      sort: "closing",
    });

    expect(result).toHaveLength(1);
    expect(result[0].slug).toBe("alpha");
  });

  it("returns the newest hackathons when newest sorting is requested", () => {
    const result = filterHackathons(sampleHackathons, {
      query: "",
      mode: "all",
      theme: "all",
      status: "all",
      country: "all",
      sort: "newest",
    });

    expect(result[0].slug).toBe("beta");
  });

  it("filters listings without usable deadlines as Upcoming", () => {
    const unknownDeadline = {
      ...sampleHackathons[0],
      slug: "unknown-deadline",
      registrationDeadline: null,
      submissionDeadline: null,
      eventEndDate: null,
      status: "Upcoming" as const,
    };

    const result = filterHackathons([unknownDeadline, ...sampleHackathons], {
      query: "",
      mode: "all",
      theme: "all",
      status: "Upcoming",
      country: "all",
      sort: "closing",
    });

    expect(result.map((hackathon) => hackathon.slug)).toEqual(["unknown-deadline"]);
  });
});

describe("hackathon deadline status", () => {
  const statusForDeadline = (registrationDeadline: string | null) => getDeadlineInfo({
    registrationDeadline,
    submissionDeadline: null,
    eventEndDate: null,
  });

  it.each([
    ["missing", null],
    ["invalid", "not-a-date"],
  ])("labels %s deadline data as Upcoming", (_description, registrationDeadline) => {
    expect(statusForDeadline(registrationDeadline)).toMatchObject({
      deadline: null,
      status: "Upcoming",
      label: "Deadline TBA",
    });
  });

  it("exposes missing deadlines as Upcoming through the status helper", () => {
    expect(getStatus({
      registrationDeadline: null,
      submissionDeadline: null,
      eventEndDate: null,
    })).toBe("Upcoming");
  });

  it("preserves open and closing-soon deadline statuses and ends events on their end date", () => {
    const day = 24 * 60 * 60 * 1000;
    const open = statusForDeadline(new Date(Date.now() + 10 * day).toISOString());
    const closingSoon = statusForDeadline(new Date(Date.now() + day).toISOString());
    const ended = getDeadlineInfo({
      registrationDeadline: null,
      submissionDeadline: null,
      eventEndDate: new Date(Date.now() - day).toISOString(),
    });
    const registrationClosed = statusForDeadline(new Date(Date.now() - day).toISOString());

    expect(open.status).toBe("Open");
    expect(closingSoon.status).toBe("Closing Soon");
    expect(ended.status).toBe("Ended");
    expect(ended.label).toBe("Ended");
    expect(registrationClosed.status).not.toBe("Ended");
  });
});

describe("hackathon card status", () => {
  it("shows Upcoming instead of Open for listings without usable deadlines", () => {
    render(
      createElement(
        MemoryRouter,
        null,
        createElement(HackathonCard, {
          h: {
            ...sampleHackathons[0],
            registrationDeadline: null,
            submissionDeadline: null,
            eventEndDate: null,
            status: "Upcoming",
          },
        }),
      ),
    );

    expect(screen.getByText("Upcoming")).toBeInTheDocument();
    expect(screen.queryByText("Deadline TBA")).not.toBeInTheDocument();
  });
});

describe("sortHackathons", () => {
  const items = [
    { ...sampleHackathons[0], slug: "zeta", title: "zeta", registrationDeadline: "2030-03-01T00:00:00.000Z" },
    { ...sampleHackathons[1], slug: "alpha", title: "Alpha", registrationDeadline: "2030-01-01T00:00:00.000Z" },
    { ...sampleHackathons[0], slug: "missing", title: "middle", description: "A different event.", tags: ["Other"], registrationDeadline: null, submissionDeadline: null },
  ];

  it("sorts deadlines soonest first and leaves missing deadlines last", () => {
    expect(sortHackathons(items, "closing").map((item) => item.slug)).toEqual(["alpha", "zeta", "missing"]);
  });

  it("matches the API order for equal, later, and missing deadlines", () => {
    const matchingRows = [
      { ...sampleHackathons[0], slug: "beta", title: "Beta", registrationDeadline: "2026-02-01T00:00:00.000Z", submissionDeadline: null, updatedHoursAgo: 48 },
      { ...sampleHackathons[0], slug: "alpha", title: "Alpha", registrationDeadline: "2026-02-01T00:00:00.000Z", submissionDeadline: null, updatedHoursAgo: 72 },
      { ...sampleHackathons[0], slug: "gamma", title: "Gamma", registrationDeadline: null, submissionDeadline: "2026-03-01T00:00:00.000Z", updatedHoursAgo: 24 },
      { ...sampleHackathons[0], slug: "delta", title: "Delta", registrationDeadline: null, submissionDeadline: null, updatedHoursAgo: 120 },
    ];
    const expected = ["alpha", "beta", "gamma", "delta"];

    expect(sortHackathons(matchingRows, "closing").map((item) => item.slug)).toEqual(expected);
    expect(sortHackathons([...matchingRows].reverse(), "closing").map((item) => item.slug)).toEqual(expected);
  });

  it("keeps missing deadlines last even when recently updated", () => {
    const recentlyUpdatedWithoutDeadline = {
      ...sampleHackathons[0],
      slug: "undated-recent",
      registrationDeadline: null,
      submissionDeadline: null,
      eventEndDate: null,
      updatedHoursAgo: 0,
    };

    const olderUpdatedWithDeadline = {
      ...sampleHackathons[0],
      slug: "dated",
      registrationDeadline: "2030-02-01T00:00:00.000Z",
      submissionDeadline: null,
      eventEndDate: null,
      updatedHoursAgo: 100,
    };

    expect(
      sortHackathons(
        [recentlyUpdatedWithoutDeadline, olderUpdatedWithDeadline],
        "closing",
      ).map((item) => item.slug),
    ).toEqual(["dated", "undated-recent"]);
  });
  it("sorts deadlines latest first", () => {
    expect(sortHackathons(items, "deadline-latest").map((item) => item.slug)).toEqual(["zeta", "alpha", "missing"]);
  });

  it("sorts names case-insensitively in both directions", () => {
    expect(sortHackathons(items, "name-asc").map((item) => item.slug)).toEqual(["alpha", "missing", "zeta"]);
    expect(sortHackathons(items, "name-desc").map((item) => item.slug)).toEqual(["zeta", "missing", "alpha"]);
  });

  it("preserves default ordering and does not mutate the input array", () => {
    const original = [...items];
    expect(sortHackathons(items, "")).toBe(items);
    expect(items).toEqual(original);
    expect(sortHackathons(items, "name-asc")).not.toBe(items);
    expect(items).toEqual(original);
  });

  it("applies filtering before sorting", () => {
    const result = filterHackathons(items, {
      query: "AI",
      mode: "all",
      theme: "all",
      status: "all",
      country: "all",
      sort: "name-asc",
    });

    expect(result.map((item) => item.slug)).toEqual(["zeta"]);
  });

  it("maps platform display labels to canonical source IDs for API queries and filtering", async () => {
    expect(toPlatformSourceId("lablab.ai")).toBe("lablab");
    expect(toPlatformSourceId("X")).toBe("twitter");
    expect(toPlatformSourceId("GitHub Events")).toBe("github");
    expect(toPlatformSourceId("Google Events")).toBe("google");
    expect(toPlatformSourceId("Hack Club")).toBe("hackclub");

    vi.mocked(apiFetchJson).mockResolvedValueOnce([]);
    await fetchHackathons({ platform: "lablab.ai" });
    expect(vi.mocked(apiFetchJson)).toHaveBeenLastCalledWith("/api/hackathons?platform=lablab");

    vi.mocked(apiFetchJson).mockResolvedValueOnce([]);
    await fetchHackathons({ platform: "X" });
    expect(vi.mocked(apiFetchJson)).toHaveBeenLastCalledWith("/api/hackathons?platform=twitter");

    const xHackathon: Hackathon = {
      ...sampleHackathons[0],
      slug: "x-jam",
      platform: "X",
    };
    expect(
      filterHackathons([sampleHackathons[0], xHackathon], {
        query: "",
        mode: "all",
        theme: "all",
        status: "all",
        country: "all",
        platform: "twitter",
        sort: "closing",
      }).map((item) => item.slug),
    ).toEqual(["x-jam"]);
  });
});
