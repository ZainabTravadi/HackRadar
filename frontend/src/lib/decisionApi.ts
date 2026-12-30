import { getApiBaseUrl } from './api';
import { getStoredAuthToken } from './teamApi';

export interface EvaluatedOpportunityDTO {
  hackathonId: string;
  title: string;
  suitabilityScore: number;
  dataCoveragePercentage: number;
  category: 'strong_match' | 'potential_match' | 'needs_verification' | 'low_compatibility';
  eligibilityStatus: string;
  dimensions: Array<{ dimension: string; score: number; weight: number; reason: string }>;
  positiveFactors: string[];
  concerns: string[];
  missingInformation: string[];
  methodologyVersion: string;
  evaluatedAt: string;
}

export async function evaluateHackathonDecisions(payload: {
  profile: Record<string, unknown>;
  hackathons: Array<Record<string, unknown>>;
}): Promise<EvaluatedOpportunityDTO[]> {
  const token = getStoredAuthToken();
  const baseUrl = getApiBaseUrl();
  const res = await fetch(`${baseUrl}/api/decision/evaluate`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify(payload),
  });
  const data = (await res.json().catch(() => ({}))) as { evaluations?: EvaluatedOpportunityDTO[]; error?: string };
  if (!res.ok || !data.evaluations) {
    throw new Error(data.error || `Request failed with status ${res.status}`);
  }
  return data.evaluations;
}
