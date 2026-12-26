import { getApiBaseUrl } from './api';
import { getStoredAuthToken } from './teamApi';

export type AnalyticsPeriod = 'monthly' | 'yearly' | 'all';

export interface PersonalAnalyticsDTO {
  availableYears: number[];
  overview: {
    registered: number;
    participated: number;
    completed: number;
    ongoing: number;
    submissions: number;
    awards: number;
    finalistPositions: number;
    participationRate: number;
    submissionRate: number;
  };
  participation: {
    monthly: Array<{ period: string; count: number }>;
    yearly: Array<{ period: string; count: number }>;
    statusDistribution: Array<{ name: string; count: number }>;
    timeline: Array<{
      id: string;
      type: 'registration' | 'participation' | 'submission' | 'finalist' | 'award';
      title: string;
      hackathonTitle: string;
      date: string;
      verified: boolean;
    }>;
  };
  projects: Array<{
    id: string;
    title: string;
    hackathonId: string;
    hackathonTitle: string;
    status: string;
    submittedAt: string;
    technologies: string[];
    languages: string[];
    frameworks: string[];
    repoUrl: string | null;
    liveUrl: string | null;
    awardTitle: string | null;
    isFinalist: boolean;
    isVerified: boolean;
  }>;
  technologies: {
    languages: Array<{ name: string; count: number }>;
    frameworks: Array<{ name: string; count: number }>;
    mostUsed: Array<{ name: string; count: number }>;
  };
  achievements: Array<{
    id: string;
    title: string;
    description: string;
    earnedAt: string;
    verified: boolean;
    category: string;
  }>;
  categories: Array<{ name: string; count: number }>;
  lastUpdated: string;
}

export async function fetchPersonalAnalytics(
  params: { period: AnalyticsPeriod; year?: number; month?: number },
  signal?: AbortSignal
): Promise<PersonalAnalyticsDTO> {
  const token = getStoredAuthToken();
  const baseUrl = getApiBaseUrl();
  const query = new URLSearchParams({ period: params.period });
  if (params.year) query.set('year', String(params.year));
  if (params.period === 'monthly' && params.month) query.set('month', String(params.month));

  const res = await fetch(`${baseUrl}/api/analytics/personal?${query.toString()}`, {
    signal,
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });

  const payload = (await res.json().catch(() => ({}))) as {
    success?: boolean;
    data?: PersonalAnalyticsDTO;
    error?: string;
  };

  if (!res.ok || !payload.data) {
    throw new Error(payload.error || `Request failed with status ${res.status}`);
  }
  return payload.data;
}
