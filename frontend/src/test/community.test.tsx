import { beforeEach, describe, expect, it, vi } from "vitest";
import { MemoryRouter } from "react-router-dom";
import { fireEvent, render, screen, within } from "@testing-library/react";
import type { ReactElement } from "react";

import Leaderboard from "@/pages/Leaderboard";
import Contributors from "@/pages/Contributors";
import type {
  FellowshipLeaderboardEntry,
  PublicContributor,
} from "@/data/community";

const leaderboardState = vi.hoisted(() => ({
  data: [] as FellowshipLeaderboardEntry[],
  isLoading: false,
  isError: false,
  refetch: vi.fn(),
}));
const contributorsState = vi.hoisted(() => ({
  data: [] as PublicContributor[],
  partial: false,
  isLoading: false,
  isError: false,
  refetch: vi.fn(),
}));

vi.mock("@/data/community", () => ({
  useLeaderboard: () => leaderboardState,
  useContributors: () => ({
    ...contributorsState,
    data: { contributors: contributorsState.data, partial: contributorsState.partial },
  }),
}));

function renderWithRouter(node: ReactElement) {
  return render(<MemoryRouter>{node}</MemoryRouter>);
}

describe("community pages", () => {
  beforeEach(() => {
    leaderboardState.data = [];
    leaderboardState.isLoading = false;
    leaderboardState.isError = false;
    leaderboardState.refetch = vi.fn();
    contributorsState.data = [];
    contributorsState.partial = false;
    contributorsState.isLoading = false;
    contributorsState.isError = false;
    contributorsState.refetch = vi.fn();
  });

  it("renders leaderboard podium and scoring explainer", () => {
    leaderboardState.data = [
      {
        rank: 1,
        githubUsername: "alpha",
        displayName: "Alpha Example",
        avatarUrl: "https://example.com/a.png",
        profileUrl: "https://github.com/alpha",
        points: 320,
        mergedPrs: 12,
        easy: 2,
        medium: 3,
        hard: 4,
        expert: 1,
        additions: 1200,
        deletions: 240,
        loc: 1440,
        contributionAreas: ["frontend"],
        firstAwardedAt: "2026-08-01T00:00:00.000Z",
        lastAwardedAt: "2026-08-12T00:00:00.000Z",
      },
      {
        rank: 2,
        githubUsername: "beta",
        displayName: "Beta Example",
        avatarUrl: "https://example.com/b.png",
        profileUrl: "https://github.com/beta",
        points: 285,
        mergedPrs: 10,
        easy: 1,
        medium: 3,
        hard: 3,
        expert: 1,
        additions: 900,
        deletions: 200,
        loc: 1100,
        contributionAreas: ["backend"],
        firstAwardedAt: "2026-08-03T00:00:00.000Z",
        lastAwardedAt: "2026-08-12T00:00:00.000Z",
      },
      {
        rank: 3,
        githubUsername: "gamma",
        displayName: "Gamma Example",
        avatarUrl: "https://example.com/c.png",
        profileUrl: "https://github.com/gamma",
        points: 240,
        mergedPrs: 8,
        easy: 4,
        medium: 2,
        hard: 1,
        expert: 0,
        additions: 700,
        deletions: 120,
        loc: 820,
        contributionAreas: ["documentation"],
        firstAwardedAt: "2026-08-05T00:00:00.000Z",
        lastAwardedAt: "2026-08-11T00:00:00.000Z",
      },
    ];

    renderWithRouter(<Leaderboard />);

    expect(screen.getByText(/Fellowship leaderboard/i)).toBeInTheDocument();
    expect(screen.getAllByText("#1", { exact: true }).length).toBeGreaterThan(
      0,
    );
    expect(
      screen.getAllByRole("link", { name: /@alpha/i }).length,
    ).toBeGreaterThan(0);
    ["+5", "+15", "+30", "+50"].forEach((points) => {
      expect(screen.getByText(points, { selector: "div" })).toBeInTheDocument();
    });
    const podium = screen.getByText("Top 3 podium").closest(".rounded-\\[1\\.75rem\\]");
    expect(podium).not.toBeNull();
    expect(
      within(podium as HTMLElement)
        .getAllByRole("link")
        .map((link) => link.textContent),
    ).toEqual(["@beta", "@alpha", "@gamma"]);
    expect(
      screen.getByText(/Points are awarded for merged upstream pull requests/i),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/Every verified human contributor/i),
    ).toBeInTheDocument();
    expect(screen.queryByText(/could not be loaded/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/No Fellowship points yet/i)).not.toBeInTheDocument();
  });

  it("left-aligns the Fellowship leaderboard introduction", () => {
    renderWithRouter(<Leaderboard />);

    const label = screen.getByText("HackRadar Fellowship", {
      selector: "div",
    });
    const intro = label.parentElement as HTMLElement;

    expect(intro).toHaveClass("text-left");
    expect(intro).not.toHaveClass("text-center");
    expect(intro).not.toHaveClass("mx-auto");
    expect(
      within(intro).getByRole("heading", { name: "Fellowship leaderboard" }),
    ).toBeInTheDocument();
  });

  it("renders empty leaderboard state", () => {
    renderWithRouter(<Leaderboard />);

    expect(screen.getByText(/No Fellowship points yet/i)).toBeInTheDocument();
    expect(screen.queryByText(/could not be loaded/i)).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Try again" }),
    ).not.toBeInTheDocument();
  });

  it("renders leaderboard error state in the podium and full leaderboard", () => {
    leaderboardState.isError = true;
    renderWithRouter(<Leaderboard />);

    expect(
      screen.getByText("The top 3 podium could not be loaded right now."),
    ).toBeInTheDocument();
    expect(
      screen.getByText("The leaderboard could not be loaded right now."),
    ).toBeInTheDocument();
    expect(screen.queryByText(/No Fellowship points yet/i)).not.toBeInTheDocument();
  });

  it("retries the leaderboard request from the podium error state", () => {
    leaderboardState.isError = true;
    renderWithRouter(<Leaderboard />);

    // The podium renders before the full leaderboard.
    const [podiumRetry, fullRetry] = screen.getAllByRole("button", {
      name: "Try again",
    });

    fireEvent.click(podiumRetry);
    expect(leaderboardState.refetch).toHaveBeenCalledTimes(1);

    fireEvent.click(fullRetry);
    expect(leaderboardState.refetch).toHaveBeenCalledTimes(2);
  });

  it("renders leaderboard loading state", () => {
    leaderboardState.isLoading = true;
    renderWithRouter(<Leaderboard />);

    expect(screen.getByText(/Fellowship leaderboard/i)).toBeInTheDocument();
    expect(screen.queryByText(/No Fellowship points yet/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/could not be loaded/i)).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Try again" }),
    ).not.toBeInTheDocument();
    const podium = screen.getByRole("status", {
      name: "Loading leaderboard podium",
    });

    expect(podium.children).toHaveLength(3);
    expect(podium.querySelectorAll(".animate-pulse").length).toBeGreaterThan(0);
  });

  it("renders contributor cards and fellowship badge", () => {
    contributorsState.data = [
      {
        githubUsername: "alpha",
        displayName: "Alpha Example",
        avatarUrl: "https://example.com/a.png",
        profileUrl: "https://github.com/alpha",
        contributions: 42,
        mergedPrs: 5,
        isFellowshipMember: true,
        contributionAreas: ["frontend", "testing"],
        points: 85,
        rank: 1,
      },
      {
        githubUsername: "bob",
        displayName: "Bob Builder",
        avatarUrl: "https://example.com/b.png",
        profileUrl: "https://github.com/bob",
        contributions: 7,
        mergedPrs: 1,
        isFellowshipMember: false,
        contributionAreas: [],
      },
    ];

    renderWithRouter(<Contributors />);

    expect(
      screen.getByRole("heading", {
        name: /The HackRadar contributor directory/i,
      }),
    ).toBeInTheDocument();
    expect(
      screen.getAllByText("HackRadar Contributor", { exact: true }).length,
    ).toBeGreaterThan(0);
    expect(
      screen.getByText("HackRadar Fellowship", { selector: "div" }),
    ).toBeInTheDocument();
    expect(
      screen.getAllByRole("link", { name: /@alpha/i }).length,
    ).toBeGreaterThan(0);
    expect(
      screen.getAllByRole("link", { name: /@bob/i }).length,
    ).toBeGreaterThan(0);

    const alphaCard = screen.getByRole("link", { name: /@alpha/i });
    const alphaChildren = Array.from(alphaCard.children);
    const areasIndex = alphaChildren.findIndex((child) =>
      child.textContent?.includes("frontend"),
    );
    const statsIndex = alphaChildren.findIndex((child) =>
      child.classList.contains("mt-auto"),
    );

    expect(areasIndex).toBeGreaterThanOrEqual(0);
    expect(statsIndex).toBeGreaterThan(areasIndex);
  });

  it("shows a warning when contributor results are partial", () => {
    contributorsState.data = [{
      githubUsername: "alpha",
      displayName: "Alpha Example",
      avatarUrl: "https://example.com/a.png",
      profileUrl: "https://github.com/alpha",
      contributions: 4,
      mergedPrs: 1,
      isFellowshipMember: false,
      contributionAreas: [],
    }];
    contributorsState.partial = true;

    renderWithRouter(<Contributors />);

    expect(screen.getByRole("status")).toHaveTextContent(/Some contributor pages could not be loaded/i);
    expect(screen.getByRole("link", { name: /@alpha/i })).toBeInTheDocument();
  });

  it("renders contributor empty and error states", () => {
    const emptyRender = renderWithRouter(<Contributors />);
    expect(screen.getByText(/No contributors found yet/i)).toBeInTheDocument();
    emptyRender.unmount();

    contributorsState.isError = true;
    renderWithRouter(<Contributors />);
    expect(screen.getByText(/could not be loaded/i)).toBeInTheDocument();
    expect(screen.queryByText(/No contributors found yet/i)).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Try again/i })).toBeInTheDocument();
    expect(screen.getAllByText("Unavailable", { exact: true })).toHaveLength(2);
    expect(screen.queryByText("0", { exact: true })).not.toBeInTheDocument();
  });

  it("does not show contributor counts while loading", () => {
    contributorsState.isLoading = true;
    renderWithRouter(<Contributors />);

    expect(screen.getAllByText("—", { exact: true })).toHaveLength(2);
    expect(screen.queryByText("0", { exact: true })).not.toBeInTheDocument();
    expect(
      screen.queryByText(/Fellowship member(?:s)?$/i),
    ).not.toBeInTheDocument();
  });

  it("retries contributor fetches and renders data after recovery", () => {
    contributorsState.isError = true;
    const refetch = vi.fn();
    contributorsState.refetch = refetch;
    const view = renderWithRouter(<Contributors />);

    fireEvent.click(screen.getByRole("button", { name: /Try again/i }));
    expect(refetch).toHaveBeenCalledTimes(1);

    contributorsState.isError = false;
    contributorsState.data = [{
      githubUsername: "recovered",
      displayName: "Recovered Contributor",
      avatarUrl: "https://example.com/recovered.png",
      profileUrl: "https://github.com/recovered",
      contributions: 1,
      mergedPrs: 1,
      isFellowshipMember: false,
      contributionAreas: [],
    }];
    view.rerender(
      <MemoryRouter>
        <Contributors />
      </MemoryRouter>,
    );

    expect(screen.getByRole("link", { name: /@recovered/i })).toBeInTheDocument();
  });
});
