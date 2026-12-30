import { getApiBaseUrl } from './api';
import { getStoredAuthToken } from './teamApi';

export interface FeasibilityInput {
  title: string;
  problemStatement: string;
  solution: string;
  coreFeatures: string[];
  durationHours: number;
  teamSize: number;
  teamSkills: string[];
  preferredStack: string[];
  externalApis: string[];
  hasDatasets: boolean;
  budgetUsd: number;
}

export interface FeasibilityReportDTO {
  title: string;
  identifiedRequirements: string[];
  dependencies: string[];
  overallScore: number;
  verdict: 'high' | 'moderate' | 'challenging';
  dimensions: Array<{ dimension: string; score: number; weight: number; reason: string }>;
  timeline: {
    totalEstimatedHours: number;
    availableTeamHours: number;
    fitsInDuration: boolean;
    tasks: Array<{
      id: string;
      phase: string;
      title: string;
      estimatedHours: number;
      dependsOn: string[];
      criticalPath: boolean;
    }>;
    estimateNote: string;
  };
  mvpScope: Array<{ feature: string; tier: string; reason: string }>;
  teamCapability: {
    availableSkills: string[];
    missingStackSkills: string[];
    bottleneckWarning: string | null;
  };
  risks: Array<{
    id: string;
    description: string;
    severity: string;
    likelihood: string;
    impact: string;
    mitigation: string;
    alternative: string;
  }>;
  assumptions: string[];
  generatedAt: string;
}

export async function runFeasibilitySimulation(payload: FeasibilityInput): Promise<FeasibilityReportDTO> {
  const baseUrl = getApiBaseUrl();
  const res = await fetch(`${baseUrl}/api/feasibility/simulate`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const data = (await res.json().catch(() => ({}))) as { report?: FeasibilityReportDTO; error?: string };
  if (!res.ok || !data.report) {
    throw new Error(data.error || `Request failed with status ${res.status}`);
  }
  return data.report;
}

export interface SavedFeasibilityReport {
  id: string;
  title: string;
  input: FeasibilityInput;
  report: FeasibilityReportDTO;
  createdAt: string;
  updatedAt: string;
}

async function requestSavedReports(path: string, init?: RequestInit) {
  const token = getStoredAuthToken();
  const res = await fetch(`${getApiBaseUrl()}${path}`, {
    ...init,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(init?.headers ?? {}) },
  });
  const data = (await res.json().catch(() => ({}))) as { reports?: SavedFeasibilityReport[]; report?: SavedFeasibilityReport; error?: string };
  if (!res.ok) throw new Error(data.error || `Request failed with status ${res.status}`);
  return data;
}

export async function saveFeasibilityReport(input: FeasibilityInput): Promise<SavedFeasibilityReport> {
  const data = await requestSavedReports('/api/feasibility/reports', { method: 'POST', body: JSON.stringify({ input }) });
  if (!data.report) throw new Error('The saved report response was incomplete.');
  return data.report;
}

export async function fetchFeasibilityReports(): Promise<SavedFeasibilityReport[]> {
  const data = await requestSavedReports('/api/feasibility/reports');
  return data.reports ?? [];
}
