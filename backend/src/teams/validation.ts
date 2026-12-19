import type { Availability, ExperienceLevel, ParticipationMode, ScoringWeights } from './types';

const ALLOWED_EXPERIENCE: ExperienceLevel[] = ['beginner', 'intermediate', 'advanced', 'expert'];
const ALLOWED_AVAILABILITY: Availability[] = ['full_time', 'part_time', 'weekends', 'flexible'];
const ALLOWED_MODES: ParticipationMode[] = ['online', 'in_person', 'hybrid', 'flexible'];

export function sanitizeString(value: unknown, maxLength = 200): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.replace(/\0/g, '').trim();
  if (!trimmed) return null;
  return trimmed.slice(0, maxLength);
}

export function sanitizeStringArray(value: unknown, maxItems = 30, maxItemLength = 60): string[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  const result: string[] = [];
  for (const item of value) {
    if (typeof item !== 'string') continue;
    const cleaned = item.replace(/\0/g, '').trim().slice(0, maxItemLength);
    if (!cleaned) continue;
    const key = cleaned.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(cleaned);
    if (result.length >= maxItems) break;
  }
  return result;
}

export function sanitizeUrl(value: unknown): string | null {
  const str = sanitizeString(value, 500);
  if (!str) return null;
  try {
    const parsed = new URL(str);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
    if (parsed.username || parsed.password) return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

export function extractGitHubUsername(input: string): string | null {
  const trimmed = input.trim();
  if (!trimmed) return null;
  if (/^[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,37}[a-zA-Z0-9])?$/.test(trimmed)) {
    return trimmed;
  }
  try {
    const url = new URL(trimmed);
    if (url.hostname !== 'github.com' && url.hostname !== 'www.github.com') return null;
    const segments = url.pathname.split('/').filter(Boolean);
    const candidate = segments[0];
    if (candidate && /^[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,37}[a-zA-Z0-9])?$/.test(candidate)) {
      return candidate;
    }
  } catch {
    return null;
  }
  return null;
}

export function validateEmail(value: unknown): string | null {
  const str = sanitizeString(value, 254)?.toLowerCase();
  if (!str) return null;
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(str)) return null;
  return str;
}

export interface ProfileInput {
  displayName: string;
  bio: string | null;
  avatarUrl: string | null;
  languages: string[];
  frameworks: string[];
  databases: string[];
  tools: string[];
  domains: string[];
  experienceLevel: ExperienceLevel;
  preferredRoles: string[];
  collaborationStyle: string | null;
  availability: Availability;
  participationMode: ParticipationMode;
  githubUsername: string | null;
  githubUrl: string | null;
  githubSummary: string | null;
  isPublic: boolean;
  openToMatching: boolean;
}

export function validateProfileInput(body: Record<string, unknown>): { data?: ProfileInput; error?: string } {
  const displayName = sanitizeString(body.displayName, 100);
  if (!displayName || displayName.length < 2) {
    return { error: 'Display name must be at least 2 characters.' };
  }

  const experienceRaw = typeof body.experienceLevel === 'string' ? body.experienceLevel : 'intermediate';
  const experienceLevel: ExperienceLevel = ALLOWED_EXPERIENCE.includes(experienceRaw as ExperienceLevel)
    ? (experienceRaw as ExperienceLevel)
    : 'intermediate';

  const availabilityRaw = typeof body.availability === 'string' ? body.availability : 'flexible';
  const availability: Availability = ALLOWED_AVAILABILITY.includes(availabilityRaw as Availability)
    ? (availabilityRaw as Availability)
    : 'flexible';

  const modeRaw = typeof body.participationMode === 'string' ? body.participationMode : 'flexible';
  const participationMode: ParticipationMode = ALLOWED_MODES.includes(modeRaw as ParticipationMode)
    ? (modeRaw as ParticipationMode)
    : 'flexible';

  const githubRaw = typeof body.githubUrl === 'string' ? body.githubUrl : (typeof body.githubUsername === 'string' ? body.githubUsername : '');
  const githubUsername = githubRaw ? extractGitHubUsername(githubRaw) : null;
  if (githubRaw && !githubUsername) {
    return { error: 'Please provide a valid GitHub username or public github.com profile URL.' };
  }

  return {
    data: {
      displayName,
      bio: sanitizeString(body.bio, 1000),
      avatarUrl: sanitizeUrl(body.avatarUrl),
      languages: sanitizeStringArray(body.languages, 25, 40),
      frameworks: sanitizeStringArray(body.frameworks, 25, 50),
      databases: sanitizeStringArray(body.databases, 20, 40),
      tools: sanitizeStringArray(body.tools, 25, 50),
      domains: sanitizeStringArray(body.domains, 20, 50),
      experienceLevel,
      preferredRoles: sanitizeStringArray(body.preferredRoles, 10, 50),
      collaborationStyle: sanitizeString(body.collaborationStyle, 200),
      availability,
      participationMode,
      githubUsername,
      githubUrl: githubUsername ? `https://github.com/${githubUsername}` : null,
      githubSummary: githubUsername ? sanitizeString(body.githubSummary, 1500) : null,
      isPublic: typeof body.isPublic === 'boolean' ? body.isPublic : false,
      openToMatching: typeof body.openToMatching === 'boolean' ? body.openToMatching : false,
    },
  };
}

export function normalizeWeights(input?: Partial<ScoringWeights>): ScoringWeights {
  const base: ScoringWeights = {
    skillOverlap: Number.isFinite(input?.skillOverlap) ? Math.max(0, Number(input!.skillOverlap)) : 0.30,
    complementaryExpertise: Number.isFinite(input?.complementaryExpertise) ? Math.max(0, Number(input!.complementaryExpertise)) : 0.25,
    hackathonInterest: Number.isFinite(input?.hackathonInterest) ? Math.max(0, Number(input!.hackathonInterest)) : 0.15,
    roleCompatibility: Number.isFinite(input?.roleCompatibility) ? Math.max(0, Number(input!.roleCompatibility)) : 0.10,
    experienceCompatibility: Number.isFinite(input?.experienceCompatibility) ? Math.max(0, Number(input!.experienceCompatibility)) : 0.10,
    availabilityCompatibility: Number.isFinite(input?.availabilityCompatibility) ? Math.max(0, Number(input!.availabilityCompatibility)) : 0.10,
  };
  const sum =
    base.skillOverlap +
    base.complementaryExpertise +
    base.hackathonInterest +
    base.roleCompatibility +
    base.experienceCompatibility +
    base.availabilityCompatibility;

  if (sum <= 0) {
    return {
      skillOverlap: 0.30,
      complementaryExpertise: 0.25,
      hackathonInterest: 0.15,
      roleCompatibility: 0.10,
      experienceCompatibility: 0.10,
      availabilityCompatibility: 0.10,
    };
  }

  return {
    skillOverlap: base.skillOverlap / sum,
    complementaryExpertise: base.complementaryExpertise / sum,
    hackathonInterest: base.hackathonInterest / sum,
    roleCompatibility: base.roleCompatibility / sum,
    experienceCompatibility: base.experienceCompatibility / sum,
    availabilityCompatibility: base.availabilityCompatibility / sum,
  };
}
