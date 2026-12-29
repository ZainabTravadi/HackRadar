import { getApiBaseUrl } from './api';
import { getStoredAuthToken } from './teamApi';

export type PolicySeverity = 'critical' | 'high' | 'medium' | 'low';

export interface PolicyChangeDTO {
  id: string;
  hackathonId: string;
  snapshotId: string;
  category: string;
  changeType: 'added' | 'removed' | 'modified';
  severity: PolicySeverity;
  fieldKey: string;
  previousValue: string | null;
  updatedValue: string | null;
  sourceUrl: string;
  detectedAt: string;
}

export async function fetchPolicyChanges(hackathonIdOrSlug?: string): Promise<PolicyChangeDTO[]> {
  const baseUrl = getApiBaseUrl();
  const path = hackathonIdOrSlug
    ? `/api/v1/hackathons/${encodeURIComponent(hackathonIdOrSlug)}/policy-changes`
    : '/api/v1/policy-changes';
  const res = await fetch(`${baseUrl}${path}`);
  const data = (await res.json().catch(() => ({}))) as { changes?: PolicyChangeDTO[]; error?: string };
  if (!res.ok) throw new Error(data.error || `Request failed with status ${res.status}`);
  return data.changes ?? [];
}

export async function subscribeToPolicyChanges(hackathonIdOrSlug: string, minSeverity: PolicySeverity) {
  const token = getStoredAuthToken();
  const baseUrl = getApiBaseUrl();
  const res = await fetch(`${baseUrl}/api/v1/hackathons/${encodeURIComponent(hackathonIdOrSlug)}/monitoring/subscribe`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify({ minSeverity }),
  });
  const data = (await res.json().catch(() => ({}))) as { error?: string };
  if (!res.ok) throw new Error(data.error || `Request failed with status ${res.status}`);
  return data;
}
