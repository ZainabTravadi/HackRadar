import { getApiBaseUrl } from './api';

const TOKEN_STORAGE_KEY = 'hackradar_team_auth_token';

export function getStoredAuthToken(): string | null {
  try {
    return window.localStorage.getItem(TOKEN_STORAGE_KEY);
  } catch {
    return null;
  }
}

export function setStoredAuthToken(token: string | null): void {
  try {
    if (token) {
      window.localStorage.setItem(TOKEN_STORAGE_KEY, token);
    } else {
      window.localStorage.removeItem(TOKEN_STORAGE_KEY);
    }
  } catch {
    // Ignore storage errors
  }
}

async function teamRequest<T>(path: string, options: RequestInit = {}): Promise<T> {
  const token = getStoredAuthToken();
  const baseUrl = getApiBaseUrl();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(options.headers as Record<string, string> | undefined),
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const res = await fetch(`${baseUrl}${path}`, {
    ...options,
    headers,
  });

  const data = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) {
    throw Object.assign(new Error(data.error || `Request failed with status ${res.status}`), { status: res.status });
  }
  return data;
}

export interface DeveloperProfileDTO {
  id: string;
  userId: string;
  displayName: string;
  bio: string | null;
  avatarUrl: string | null;
  languages: string[];
  frameworks: string[];
  databases: string[];
  tools: string[];
  domains: string[];
  experienceLevel: 'beginner' | 'intermediate' | 'advanced' | 'expert';
  preferredRoles: string[];
  collaborationStyle: string | null;
  availability: 'full_time' | 'part_time' | 'weekends' | 'flexible';
  participationMode: 'online' | 'in_person' | 'hybrid' | 'flexible';
  githubUsername: string | null;
  githubUrl: string | null;
  githubSummary: string | null;
  isPublic: boolean;
  openToMatching: boolean;
  updatedAt: string;
}

export interface ScoringFactor {
  key: string;
  label: string;
  weight: number;
  rawScore: number;
  weightedScore: number;
}

export interface CompatibilityRecommendation {
  candidate: DeveloperProfileDTO;
  score: number;
  factors: ScoringFactor[];
  sharedSkills: string[];
  complementarySkills: string[];
  missingSkills: string[];
  collaborationStrengths: string[];
  explanation: string[];
}

export interface SkillGapAnalysisDTO {
  coveragePercentage: number;
  requiredSkills: string[];
  coveredSkills: string[];
  partiallyCoveredSkills: string[];
  missingSkills: string[];
  coveredRoles: string[];
  missingRoles: string[];
  suggestedRolesToRecruit: string[];
}

export interface TeamDTO {
  id: string;
  hackathonId: string;
  ownerId: string;
  name: string;
  description: string | null;
  objectives: string | null;
  targetSize: number;
  requiredRoles: string[];
  requiredSkills: string[];
  isOpen: boolean;
}

export interface TeamSuggestionDTO {
  alternatives: DeveloperProfileDTO[];
  members: DeveloperProfileDTO[];
  averageCompatibility: number;
  skillCoveragePercentage: number;
  balanceScore: number;
  coveredRoles: string[];
  missingRoles: string[];
  coveredSkills: string[];
  missingSkills: string[];
  explanation: string[];
}

export interface GitHubPreviewDTO {
  username: string;
  profileUrl: string;
  displayName: string | null;
  avatarUrl: string | null;
  bio: string | null;
  publicReposCount: number;
  notableProjects: Array<{ name: string; language: string | null }>;
  suggestedLanguages: string[];
  suggestedTopics: string[];
  summary: string;
  note: string;
}

export interface InvitationDTO {
  id: string;
  teamId: string;
  hackathonId: string;
  senderId: string;
  recipientId: string;
  message: string | null;
  status: 'pending' | 'accepted' | 'declined' | 'cancelled' | 'expired';
  expiresAt: string;
  createdAt: string;
  teamName?: string;
  senderName?: string | null;
  recipientName?: string | null;
}

export const teamApi = {
  register: (payload: { email: string; password: string; displayName: string }) =>
    teamRequest<{ token: string; user: { id: string; email: string; displayName: string } }>('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  login: (payload: { email: string; password: string }) =>
    teamRequest<{ token: string; user: { id: string; email: string; displayName: string } }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  me: () =>
    teamRequest<{ user: { id: string; email: string }; profile: DeveloperProfileDTO | null }>('/api/auth/me'),
  saveProfile: (payload: Record<string, unknown>) =>
    teamRequest<{ profile: DeveloperProfileDTO }>('/api/profiles/me', {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),
  analyzeGitHub: (username: string) =>
    teamRequest<{ preview: GitHubPreviewDTO }>('/api/profiles/github-analyze', {
      method: 'POST',
      body: JSON.stringify({ username }),
    }),
  confirmEligibility: (id: string) =>
    teamRequest(`/api/matching/eligibility?hackathon=${encodeURIComponent(id)}`, { method: 'POST' }),
  getRecommendations: (params: Record<string, string>) => {
    const query = new URLSearchParams();
    for (const [k, v] of Object.entries(params)) {
      if (v.trim()) query.set(k, v.trim());
    }
    const qs = query.toString();
    return teamRequest<{
      hackathon: { id: string; slug: string; title: string; themes: string[]; mode: string; eligibility: string; needsConfirmation: boolean } | null;
      recommendations: CompatibilityRecommendation[];
    }>(`/api/matching/recommendations${qs ? `?${qs}` : ''}`);
  },
  getMyTeams: () => teamRequest<{ teams: TeamDTO[] }>('/api/teams'),
  getTeamDetail: (teamId: string) =>
    teamRequest<{
      team: TeamDTO;
      members: Array<{ role: string; joinedAt: string; profile: DeveloperProfileDTO }>;
      pendingInvitations: InvitationDTO[];
      skillGap: SkillGapAnalysisDTO;
    }>(`/api/teams/${teamId}`),
  createTeam: (payload: Record<string, unknown>) =>
    teamRequest<{ team: TeamDTO }>('/api/teams', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  suggestTeams: (payload: Record<string, unknown>) =>
    teamRequest<{ suggestions: TeamSuggestionDTO[] }>('/api/teams/suggest', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  getInvitations: () => teamRequest<{ received: InvitationDTO[]; sent: InvitationDTO[] }>('/api/invitations'),
  sendInvitation: (payload: { teamId: string; recipientId: string; message?: string }) =>
    teamRequest<{ invitation: InvitationDTO }>('/api/invitations', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  respondInvitation: (id: string, action: 'accept' | 'decline' | 'cancel') =>
    teamRequest<{ invitation: InvitationDTO }>(`/api/invitations/${id}/${action}`, {
      method: 'POST',
    }),
};
