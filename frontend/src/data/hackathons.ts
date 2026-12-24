import { useQuery } from "@tanstack/react-query";

import { apiFetchJson } from "@/lib/api";
import { formatHackathonDate } from "@/lib/date";
import {
  computeHackathonStatus,
  resolveHackathonDeadline,
  resolveNextLifecycleMilestone,
} from "@/lib/hackathonStatus";

export type Platform = string;
export type Mode = "Online" | "In-person" | "Hybrid" | "Unknown";
export type Status = "Open" | "Closing Soon" | "Ended" | "Upcoming";

const PLATFORM_LABEL_TO_SOURCE: Record<string, string> = {
  devpost: "devpost",
  mlh: "mlh",
  devfolio: "devfolio",
  unstop: "unstop",
  dorahacks: "dorahacks",
  taikai: "taikai",
  hackerearth: "hackerearth",
  hack2skill: "hack2skill",
  reskilll: "reskilll",
  "lablab.ai": "lablab",
  lablab: "lablab",
  ethglobal: "ethglobal",
  angelhack: "angelhack",
  "hack club": "hackclub",
  hackclub: "hackclub",
  university: "university",
  eventbrite: "eventbrite",
  luma: "luma",
  meetup: "meetup",
  "github events": "github",
  github: "github",
  reddit: "reddit",
  discord: "discord",
  telegram: "telegram",
  linkedin: "linkedin",
  x: "twitter",
  twitter: "twitter",
  facebook: "facebook",
  "google events": "google",
  google: "google",
  manual: "manual",
};

export function toPlatformSourceId(platform: string): string {
  const normalized = platform.trim().toLowerCase();
  return Object.hasOwn(PLATFORM_LABEL_TO_SOURCE, normalized)
    ? PLATFORM_LABEL_TO_SOURCE[normalized]
    : normalized;
}

export type Eligibility = "open" | "student_only" | "invite_only" | "regional" | "unknown";

export function formatEligibility(value: unknown): string {
  switch (value) {
    case "open": return "Open to everyone";
    case "student_only": return "Students only";
    case "invite_only": return "Invitation only";
    case "regional": return "Regional restrictions";
    default: return "Eligibility not specified";
  }
}

export interface Hackathon {
  slug: string;
  title: string;
  platform: Platform;
  description: string;
  imageUrl?: string | null;
  registrationDeadline: string | null;
  submissionDeadline: string | null;
  startDate?: string | null;
  eventEndDate: string | null;
  mode: Mode;
  status: Status;
  country?: string;
  location: string | null;
  prize?: string;
  tags: string[];
  organizer: string;
  url: string;
  eligibility?: Eligibility;
  updatedHoursAgo: number;
}

type ApiHackathon = {
  slug: string;
  title: string;
  platform: string;
  description: string;
  imageUrl?: string | null;
  registrationDeadline: string | null;
  submissionDeadline: string | null;
  startDate?: string | null;
  eventEndDate: string | null;
  mode: Mode;
  status: "open" | "closing-soon" | "ended" | "upcoming";
  country?: string;
  location: string | null;
  prize?: string;
  tags: string[];
  organizer: string;
  url: string;
  eligibility?: Eligibility;
  updatedHoursAgo: number;
};

type DeadlineFields = Pick<Hackathon, "registrationDeadline" | "submissionDeadline" | "startDate" | "eventEndDate">;

export const getDaysUntil = (iso: string | null | undefined) => {
  if (!iso) return null;
  const ms = new Date(iso).getTime() - Date.now();
  if (Number.isNaN(ms)) return null;
  return Math.max(0, Math.ceil(ms / (1000 * 60 * 60 * 24)));
};

export const getDeadlineInfo = (h: DeadlineFields) => {
  const deadline = resolveNextLifecycleMilestone({
    registrationDeadline: h.registrationDeadline,
    submissionDeadline: h.submissionDeadline,
    startDate: h.startDate,
    eventEndDate: h.eventEndDate,
  });
  const status = computeDisplayStatus(h);

  if (!deadline) {
    if (status === "Ended") {
      return {
        deadline: null as Date | null,
        days: null as number | null,
        status,
        label: "Ended",
      };
    }
    return {
      deadline: null as Date | null,
      days: null as number | null,
      status,
      label: "Deadline TBA",
    };
  }

  const days = Math.max(0, Math.ceil((deadline.getTime() - Date.now()) / (1000 * 60 * 60 * 24)));
  return {
    deadline,
    days,
    status,
    label: status === "Ended" ? "Ended" : `Closes in ${days}d`,
  };
};

export const getStatus = (h: DeadlineFields): Status => getDeadlineInfo(h).status;

export const formatDate = (iso: string | null | undefined) => formatHackathonDate(iso);

export const DISCOVERY_PAGE_SIZE = 24;

export interface HackathonFilters {
  query: string;
  mode: string;
  theme: string;
  status: string;
  country: string;
  platform?: string;
  sort: string;
  limit?: number;
  offset?: number;
}

export interface HackathonFilterOptions {
  themes: string[];
  countries: string[];
  platforms: string[];
}

export type HackathonSort = "closing" | "newest" | "deadline-latest" | "name-asc" | "name-desc";

function matchesSearchQuery(value: string, query: string): boolean {
  const normalizedQuery = query.trim().toLowerCase();
  if (!normalizedQuery) return true;

  const terms = normalizedQuery.split(/\s+/).filter(Boolean);
  const normalizedValue = value.toLowerCase();

  return terms.every((term) => {
    const escapedTerm = term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    return new RegExp(`(^|[^a-z0-9])${escapedTerm}([^a-z0-9]|$)`, "i").test(normalizedValue);
  });
}

export function filterHackathons(hackathons: Hackathon[], filters: HackathonFilters): Hackathon[] {
  const list = hackathons.filter((h) => {
    const matchesQuery = [
      h.title,
      h.description,
      h.organizer,
      ...(h.tags ?? []),
    ].some((value) => matchesSearchQuery(value, filters.query));

    if (!matchesQuery) {
      return false;
    }

    if (filters.mode !== "all" && h.mode !== filters.mode) return false;
    if (filters.theme !== "all" && !h.tags.some((tag) => tag.toLowerCase() === filters.theme.toLowerCase())) return false;
    if (filters.country !== "all" && h.country !== filters.country) return false;
    if (filters.platform && filters.platform !== "all" && toPlatformSourceId(h.platform) !== toPlatformSourceId(filters.platform)) return false;
    if (filters.status !== "all" && getStatus(h) !== filters.status) return false;

    return true;
  });

  return sortHackathons(list, filters.sort);
}

export function sortHackathons(hackathons: Hackathon[], sort: string): Hackathon[] {
  if (sort !== "closing" && sort !== "newest" && sort !== "deadline-latest" && sort !== "name-asc" && sort !== "name-desc") {
    return hackathons;
  }

  const sorted = [...hackathons];

  if (sort === "name-asc" || sort === "name-desc") {
    sorted.sort((a, b) => {
      const titleComparison = a.title.toLowerCase().localeCompare(b.title.toLowerCase());
      if (titleComparison !== 0) return sort === "name-asc" ? titleComparison : -titleComparison;

      return a.slug.localeCompare(b.slug);
    });
    return sorted;
  }

  if (sort === "newest") {
    sorted.sort((a, b) => a.updatedHoursAgo - b.updatedHoursAgo || a.slug.localeCompare(b.slug));
    return sorted;
  }

  sorted.sort((a, b) => {
    const aDeadline = resolveNextLifecycleMilestone(a)?.getTime()
      ?? resolveHackathonDeadline(a)?.getTime();
    const bDeadline = resolveNextLifecycleMilestone(b)?.getTime()
      ?? resolveHackathonDeadline(b)?.getTime();
    if (aDeadline === undefined && bDeadline === undefined) return a.slug.localeCompare(b.slug);
    if (aDeadline === undefined) return 1;
    if (bDeadline === undefined) return -1;

    const deadlineComparison = aDeadline - bDeadline;
    if (deadlineComparison !== 0) return sort === "closing" ? deadlineComparison : -deadlineComparison;

    return a.slug.localeCompare(b.slug);
  });

  return sorted;
}

export async function fetchHackathons(filters?: Partial<HackathonFilters>): Promise<Hackathon[]> {
  const qs = new URLSearchParams();
  if (filters) {
    if (filters.query) qs.set("q", filters.query);
    if (filters.mode && filters.mode !== "all") qs.set("mode", filters.mode);
    if (filters.theme && filters.theme !== "all") qs.set("theme", filters.theme);
    if (filters.status && filters.status !== "all") qs.set("status", filters.status);
    if (filters.country && filters.country !== "all") qs.set("country", filters.country);
    if (filters.platform && filters.platform !== "all") qs.set("platform", toPlatformSourceId(filters.platform));
    if (filters.sort) qs.set("sort", filters.sort);
    if (typeof filters.limit === "number") qs.set("limit", String(filters.limit));
    if (typeof filters.offset === "number") qs.set("offset", String(filters.offset));
  }

  const path = `/api/hackathons${qs.toString() ? `?${qs.toString()}` : ""}`;
  const rows = await apiFetchJson<ApiHackathon[]>(path);
  return rows.map(toHackathon);
}

export async function fetchHackathonFilterOptions(
  filters?: Pick<HackathonFilters, "query" | "mode" | "status">,
): Promise<HackathonFilterOptions> {
  const qs = new URLSearchParams();
  if (filters) {
    if (filters.query) qs.set("q", filters.query);
    if (filters.mode && filters.mode !== "all") qs.set("mode", filters.mode);
    if (filters.status && filters.status !== "all") qs.set("status", filters.status);
  }

  const path = `/api/hackathons/options${qs.toString() ? `?${qs.toString()}` : ""}`;
  return apiFetchJson<HackathonFilterOptions>(path);
}

export async function fetchHackathon(slug: string): Promise<Hackathon | null> {
  const row = await apiFetchJson<ApiHackathon>(`/api/hackathons/${encodeURIComponent(slug)}`);
  return row ? toHackathon(row) : null;
}

export function useHackathons(filters?: Partial<HackathonFilters>) {
  return useQuery({
    queryKey: ["hackathons", filters ?? {}],
    queryFn: () => fetchHackathons(filters),
    staleTime: 60_000,
  });
}

export function useHackathonFilterOptions(
  filters?: Pick<HackathonFilters, "query" | "mode" | "status">,
) {
  return useQuery({
    queryKey: ["hackathon-filter-options", filters ?? {}],
    queryFn: () => fetchHackathonFilterOptions(filters),
    staleTime: 60_000,
  });
}

export function useHackathon(slug?: string) {
  return useQuery({
    queryKey: ["hackathon", slug],
    queryFn: async () => (slug ? fetchHackathon(slug) : null),
    enabled: Boolean(slug),
    staleTime: 60_000,
  });
}

export function resolveHackathonImageUrl(imageUrl: string | null | undefined, sourceUrl: string): string | null {
  if (!imageUrl?.trim()) return null;
  try {
    const resolved = new URL(imageUrl.trim(), sourceUrl);
    if (resolved.protocol !== "http:" && resolved.protocol !== "https:") return null;
    // Some source listings store a Next.js optimizer path. Use its original
    // image, since that path belongs to the source site, not HackRadar.
    if (resolved.pathname === "/_next/image") {
      const original = resolved.searchParams.get("url");
      if (original) {
        const image = new URL(original, resolved.origin);
        return image.protocol === "http:" || image.protocol === "https:" ? image.href : null;
      }
    }
    return resolved.href;
  } catch {
    return null;
  }
}

function toHackathon(row: ApiHackathon): Hackathon {
  const status = computeDisplayStatus({
    registrationDeadline: row.registrationDeadline,
    submissionDeadline: row.submissionDeadline,
    startDate: row.startDate,
    eventEndDate: row.eventEndDate,
  });

  return {
    slug: row.slug,
    title: row.title,
    platform: row.platform,
    description: row.description,
    imageUrl: resolveHackathonImageUrl(row.imageUrl, row.url),
    registrationDeadline: row.registrationDeadline,
    submissionDeadline: row.submissionDeadline,
    startDate: row.startDate,
    eventEndDate: row.eventEndDate,
    mode: row.mode,
    status,
    country: row.country,
    location: row.location ?? null,
    prize: row.prize,
    tags: row.tags ?? [],
    organizer: row.organizer,
    url: row.url,
    eligibility: row.eligibility ?? "unknown",
    updatedHoursAgo: row.updatedHoursAgo,
  };
}

function computeDisplayStatus(dates: DeadlineFields): Status {
  const status = computeHackathonStatus({
    registrationDeadline: dates.registrationDeadline,
    submissionDeadline: dates.submissionDeadline,
    startDate: dates.startDate,
    eventEndDate: dates.eventEndDate,
  });

  if (status === "ended") return "Ended";
  if (status === "closing_soon") return "Closing Soon";
  if (status === "upcoming") return "Upcoming";
  return "Open";
}
