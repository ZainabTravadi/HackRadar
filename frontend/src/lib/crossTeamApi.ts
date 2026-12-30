import { getApiBaseUrl } from './api';
import { getStoredAuthToken } from './teamApi';

export interface CrossTeamMatchDTO {
  candidateId: string;
  candidateName: string;
  score: number;
  availabilityLabel: 'strong_overlap' | 'partial_overlap' | 'potential_conflict' | 'insufficient_data';
  complementarySkills: string[];
  overlappingSkills: string[];
  complementaryRoles: string[];
  sharedInterests: string[];
  breakdown: Array<{ dimension: string; score: number; weight: number; reason: string }>;
  explanation: string;
  disclaimer: string;
}

export async function findCrossTeamMatches(payload: {
  requester: Record<string, unknown>;
  candidates: Array<Record<string, unknown>>;
}): Promise<CrossTeamMatchDTO[]> {
  const token = getStoredAuthToken();
  const baseUrl = getApiBaseUrl();
  const res = await fetch(`${baseUrl}/api/cross-team/match`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify(payload),
  });
  const data = (await res.json().catch(() => ({}))) as { matches?: CrossTeamMatchDTO[]; error?: string };
  if (!res.ok || !data.matches) {
    throw new Error(data.error || `Request failed with status ${res.status}`);
  }
  return data.matches;
}
