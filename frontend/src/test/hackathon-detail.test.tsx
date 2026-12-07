import { act, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { ApiError } from "../lib/api";
import HackathonDetail from "../pages/HackathonDetail";

const mockHackathon = {
  slug: "ai-builders",
  title: "AI Builders",
  platform: "Devpost",
  description: "An AI-focused hackathon for builders.",
  imageUrl: null,
  registrationDeadline: "2030-01-01T00:00:00.000Z",
  submissionDeadline: "2030-01-10T00:00:00.000Z",
  eventEndDate: null,
  mode: "Online" as const,
  status: "Open" as const,
  country: "India",
  location: "Jaipur",
  prize: "$500",
  tags: ["AI"],
  organizer: "Devpost",
  url: "https://devpost.com/hackathons/ai-builders",
  updatedHoursAgo: 4,
};

const { mockUseHackathon } = vi.hoisted(() => ({ mockUseHackathon: vi.fn() }));

vi.mock("../data/hackathons", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../data/hackathons")>();
  return {
    ...actual,
    useHackathon: mockUseHackathon,
  };
});

describe("HackathonDetail copy link action", () => {
  beforeEach(() => {
    mockUseHackathon.mockReturnValue({
      data: mockHackathon,
      isLoading: false,
      isFetching: false,
      error: null,
      refetch: vi.fn(),
    });
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    window.history.replaceState({}, "", "/");
  });

  it("copies the current HackRadar URL and shows success feedback", async () => {
    window.history.replaceState({}, "", "/h/ai-builders");
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText } });

    render(
      <MemoryRouter initialEntries={["/h/ai-builders"]}>
        <HackathonDetail />
      </MemoryRouter>,
    );

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Copy Link" }));
    });

    expect(writeText).toHaveBeenCalledWith("http://localhost:3000/h/ai-builders");
    expect(await screen.findByRole("button", { name: "Link Copied" })).toBeInTheDocument();
    expect(screen.getByText("HackRadar link copied to your clipboard.")).toBeInTheDocument();
  });

  it("shows an accessible failure message when clipboard writing fails", async () => {
    const writeText = vi.fn().mockRejectedValue(new Error("Clipboard unavailable"));
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText } });

    render(
      <MemoryRouter initialEntries={["/h/ai-builders"]}>
        <HackathonDetail />
      </MemoryRouter>,
    );

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Copy Link" }));
    });

    expect(await screen.findByRole("button", { name: "Copy Failed" })).toBeInTheDocument();
    expect(screen.getByText("Unable to copy the link. Please copy the page address manually.")).toBeInTheDocument();
  });

  it.each([true, false])("resets feedback after two seconds (success: %s)", async (success) => {
    vi.useFakeTimers();
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText: success ? vi.fn().mockResolvedValue(undefined) : vi.fn().mockRejectedValue(new Error("denied")) } });
    render(<MemoryRouter><HackathonDetail /></MemoryRouter>);
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Copy Link" })); });
    act(() => { vi.advanceTimersByTime(1999); });
    expect(screen.getByRole("button", { name: success ? "Link Copied" : "Copy Failed" })).toBeInTheDocument();
    act(() => { vi.advanceTimersByTime(1); });
    expect(screen.getByRole("button", { name: "Copy Link" })).toBeInTheDocument();
  });

  it("restarts the timer on repeated clicks and cleans up on unmount", async () => {
    vi.useFakeTimers();
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText: vi.fn().mockResolvedValue(undefined) } });
    const { unmount } = render(<MemoryRouter><HackathonDetail /></MemoryRouter>);
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Copy Link" })); });
    act(() => { vi.advanceTimersByTime(1500); });
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Link Copied" })); });
    act(() => { vi.advanceTimersByTime(500); });
    expect(screen.getByRole("button", { name: "Link Copied" })).toBeInTheDocument();
    unmount();
    expect(vi.getTimerCount()).toBe(0);
  });

  it("ignores older clipboard results", async () => {
    let resolveFirst!: () => void;
    const writeText = vi.fn().mockImplementationOnce(() => new Promise<void>((resolve) => { resolveFirst = resolve; })).mockRejectedValueOnce(new Error("denied"));
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText } });
    render(<MemoryRouter><HackathonDetail /></MemoryRouter>);
    fireEvent.click(screen.getByRole("button", { name: "Copy Link" }));
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Copy Link" })); });
    await act(async () => { resolveFirst(); });
    expect(screen.getByRole("button", { name: "Copy Failed" })).toBeInTheDocument();
  });

  it("resets when the clipboard API is unavailable", () => {
    vi.useFakeTimers();
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: undefined });
    render(<MemoryRouter><HackathonDetail /></MemoryRouter>);
    fireEvent.click(screen.getByRole("button", { name: "Copy Link" }));
    expect(screen.getByRole("button", { name: "Copy Failed" })).toBeInTheDocument();
    act(() => { vi.advanceTimersByTime(2000); });
    expect(screen.getByRole("button", { name: "Copy Link" })).toBeInTheDocument();
  });

  it("keeps the official source link separate from the copied HackRadar link", () => {
    render(
      <MemoryRouter initialEntries={["/h/ai-builders"]}>
        <HackathonDetail />
      </MemoryRouter>,
    );

    expect(screen.getByRole("link", { name: /Visit Official Site/i })).toHaveAttribute("href", mockHackathon.url);
    expect(screen.getByText("Jaipur")).toBeInTheDocument();
    expect(screen.getByText("India")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Copy Link" })).toHaveAttribute("aria-describedby", "copy-link-status");
  });

  it("shows Upcoming consistently when deadline data is missing", () => {
    const previous = { ...mockHackathon };
    Object.assign(mockHackathon, {
      registrationDeadline: null,
      submissionDeadline: null,
      eventEndDate: null,
    });

    try {
      render(
        <MemoryRouter initialEntries={["/h/ai-builders"]}>
          <HackathonDetail />
        </MemoryRouter>,
      );

      expect(screen.getAllByText("Upcoming")).toHaveLength(2);
      expect(screen.getByText("Deadline TBA")).toBeInTheDocument();
    } finally {
      Object.assign(mockHackathon, previous);
    }
  });

  it("uses real line breaks and URL-encodes fields in the data issue report link", () => {
    const originalTitle = mockHackathon.title;
    const originalUrl = mockHackathon.url;
    const originalPlatform = mockHackathon.platform;
    const originalSlug = mockHackathon.slug;
    mockHackathon.title = "AI & Builders + 100% #1 Café";
    mockHackathon.platform = "Devpost & partners + 100%";
    mockHackathon.slug = "ai+builders%20&friends";
    mockHackathon.url = "https://devpost.com/hackathons/ai-builders?ref=radar%20team&tab=C%2B%2B#top";

    try {
      render(
        <MemoryRouter initialEntries={["/h/ai-builders"]}>
          <HackathonDetail />
        </MemoryRouter>,
      );

      const reportLink = screen.getByRole("link", { name: "Report incorrect information" });
      const href = reportLink.getAttribute("href");
      expect(href).toBeTruthy();

      const parsed = new URL(href!);
      expect(parsed.origin + parsed.pathname).toBe("https://github.com/ZainabTravadi/HackRadar/issues/new");
      expect(parsed.searchParams.get("title")).toBe("[Data Issue] AI & Builders + 100% #1 Café");
      expect([...parsed.searchParams.keys()]).toEqual(["title", "body"]);

      const body = parsed.searchParams.get("body") ?? "";
      expect(body).not.toContain("\\n");
      expect(body).toContain(
        [
          "I found a possible data issue with the following listing:",
          "",
          "- Title: AI & Builders + 100% #1 Café",
          "- Source: Devpost & partners + 100%",
          "- Source URL: https://devpost.com/hackathons/ai-builders?ref=radar%20team&tab=C%2B%2B#top",
          "- Site slug: ai+builders%20&friends",
          "",
          "Please describe the problem and any supporting links or screenshots here.",
        ].join("\n"),
      );
    } finally {
      mockHackathon.title = originalTitle;
      mockHackathon.url = originalUrl;
      mockHackathon.platform = originalPlatform;
      mockHackathon.slug = originalSlug;
    }
  });
});


describe("HackathonDetail request error handling", () => {
  it("shows not found for a 404 response", () => {
    mockUseHackathon.mockReturnValue({
      data: undefined,
      isLoading: false,
      isFetching: false,
      error: new ApiError("Hackathon not found", 404),
      refetch: vi.fn(),
    });

    render(<MemoryRouter initialEntries={["/h/missing-hackathon"]}><HackathonDetail /></MemoryRouter>);

    expect(screen.getByText("Hackathon not found")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Retry" })).not.toBeInTheDocument();
  });

  it("shows a retryable error for a failed request", () => {
    const refetch = vi.fn();

    mockUseHackathon.mockReturnValue({
      data: undefined,
      isLoading: false,
      isFetching: false,
      error: new Error("Network error"),
      refetch,
    });

    render(<MemoryRouter initialEntries={["/h/ai-builders"]}><HackathonDetail /></MemoryRouter>);

    expect(screen.getByText("Unable to load this hackathon")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(refetch).toHaveBeenCalledTimes(1);
  });

  it("shows a retryable state for server errors and avoids a not-found page title", () => {
    mockUseHackathon.mockReturnValue({
      data: undefined,
      isLoading: false,
      isFetching: true,
      error: new ApiError("Service unavailable", 503),
      refetch: vi.fn(),
    });

    render(<MemoryRouter initialEntries={["/h/ai-builders"]}><HackathonDetail /></MemoryRouter>);

    expect(screen.getByText("Unable to load this hackathon")).toBeInTheDocument();
    expect(screen.getByRole("alert")).toHaveTextContent("Please try again.");
    expect(screen.getByRole("button", { name: "Retrying..." })).toBeDisabled();
    expect(document.title).toBe("Unable to load hackathon | HackRadar");
  });

  it("keeps the existing loading state before the first response", () => {
    mockUseHackathon.mockReturnValue({
      data: undefined,
      isLoading: true,
      isFetching: true,
      error: null,
      refetch: vi.fn(),
    });

    render(<MemoryRouter initialEntries={["/h/ai-builders"]}><HackathonDetail /></MemoryRouter>);

    expect(screen.getByText("Loading hackathon...")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Retry" })).not.toBeInTheDocument();
    expect(document.title).toBe("Loading hackathon | HackRadar");
  });

  it("displays the hackathon after a successful retry", () => {
    const refetch = vi.fn();

    mockUseHackathon.mockReturnValue({
      data: undefined,
      isLoading: false,
      isFetching: false,
      error: new Error("Network error"),
      refetch,
    });

    const { rerender } = render(
      <MemoryRouter initialEntries={["/h/ai-builders"]}><HackathonDetail /></MemoryRouter>,
    );

    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(refetch).toHaveBeenCalledTimes(1);

    mockUseHackathon.mockReturnValue({
      data: mockHackathon,
      isLoading: false,
      isFetching: false,
      error: null,
      refetch,
    });

    rerender(
      <MemoryRouter initialEntries={["/h/ai-builders"]}><HackathonDetail /></MemoryRouter>,
    );

    expect(screen.getByText("AI Builders")).toBeInTheDocument();
  });

  it("keeps previously loaded detail data visible with a retryable notice when a background refresh fails", () => {
    const refetch = vi.fn();

    mockUseHackathon.mockReturnValue({
      data: mockHackathon,
      isLoading: false,
      isFetching: false,
      error: new Error("Background refresh failed"),
      refetch,
    });

    render(
      <MemoryRouter initialEntries={["/h/ai-builders"]}><HackathonDetail /></MemoryRouter>,
    );

    expect(screen.getByText("AI Builders")).toBeInTheDocument();
    expect(document.title).toBe("AI Builders | HackRadar");
    expect(screen.getByRole("alert")).toHaveTextContent("Could not refresh this hackathon. Showing previously loaded details.");
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(refetch).toHaveBeenCalledTimes(1);
    expect(screen.queryByText("Unable to load this hackathon")).not.toBeInTheDocument();
  });
});


describe("HackathonDetail eligibility", () => {
  it.each([
    ["student_only", "Students only"],
    ["unknown", "Eligibility not specified"],
    [undefined, "Eligibility not specified"],
  ])("renders eligibility %s", (eligibility, label) => {
    mockUseHackathon.mockReturnValue({
      data: { ...mockHackathon, eligibility },
      isLoading: false,
      isFetching: false,
      error: null,
      refetch: vi.fn(),
    });
    render(<MemoryRouter><HackathonDetail /></MemoryRouter>);
    expect(screen.getByText("Eligibility", { exact: true })).toBeInTheDocument();
    expect(screen.getByText(label!)).toBeInTheDocument();
  });
});
