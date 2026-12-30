import { getApiBaseUrl } from './api';
import { getStoredAuthToken } from './teamApi';

export interface LifecycleSummaryDTO {
  overview: {
    totalTracked: number;
    active: number;
    registered: number;
    inDevelopment: number;
    submitted: number;
    finalOutcomes: number;
    withdrawn: number;
  };
  stageCounts: Record<string, number>;
  conversionRates: {
    registrationRate: number;
    submissionRate: number;
  };
  opportunities: Array<{
    id: string;
    title: string;
    stage: string;
    category: 'active' | 'completed' | 'withdrawn';
    milestoneProgressPercentage: number;
    completedMilestones: number;
    totalMilestones: number;
  }>;
  generatedAt: string;
}

export async function fetchLifecycleSummary(
  opportunities: Array<{
    id: string;
    hackathonId: string;
    title: string;
    stage: string;
    milestones: Array<{ id: string; title: string; completed: boolean }>;
  }>
): Promise<LifecycleSummaryDTO> {
  const token = getStoredAuthToken();
  const baseUrl = getApiBaseUrl();
  const res = await fetch(`${baseUrl}/api/lifecycle/summary`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify({ opportunities }),
  });
  const data = (await res.json().catch(() => ({}))) as { summary?: LifecycleSummaryDTO; error?: string };
  if (!res.ok || !data.summary) {
    throw new Error(data.error || `Request failed with status ${res.status}`);
  }
  return data.summary;
}
