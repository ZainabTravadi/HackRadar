import { getApiBaseUrl } from './api';

export interface FeasibilityReportDTO {
  title: string;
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

export async function runFeasibilitySimulation(payload: {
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
}): Promise<FeasibilityReportDTO> {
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
