import { getApiBaseUrl } from './api';
import { getStoredAuthToken } from './teamApi';

export interface AccessibilityReportDTO {
  completenessPercentage: number;
  categoryCompleteness: Record<string, number>;
  matches: Array<{
    requirement: string;
    status:
      | 'confirmed_available'
      | 'potentially_available'
      | 'requires_confirmation'
      | 'confirmed_unavailable'
      | 'information_missing';
    explanation: string;
    source: string | null;
  }>;
  disclaimer: string;
  evaluatedAt: string;
}

export async function matchAccessibilityRequirements(payload: {
  requirements: string[];
  claims: Array<{
    key: string;
    label: string;
    category: string;
    available: boolean | null;
    verificationStatus: string;
    source?: string;
  }>;
}): Promise<AccessibilityReportDTO> {
  const token = getStoredAuthToken();
  const baseUrl = getApiBaseUrl();
  const res = await fetch(`${baseUrl}/api/accessibility/match`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify(payload),
  });
  const data = (await res.json().catch(() => ({}))) as { report?: AccessibilityReportDTO; error?: string };
  if (!res.ok || !data.report) {
    throw new Error(data.error || `Request failed with status ${res.status}`);
  }
  return data.report;
}
