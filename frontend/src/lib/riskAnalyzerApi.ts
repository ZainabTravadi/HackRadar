import { getApiBaseUrl } from './api';

export type RiskLevel = 'LOW' | 'MEDIUM' | 'HIGH' | 'UNKNOWN';

export interface RiskFindingDTO {
  id: string;
  title: string;
  risk: RiskLevel;
  category: 'ownership' | 'commercial' | 'license' | 'dependency';
  evidence: string | null;
  sourceReference: string | null;
  explanation: string;
  potentialImpact: string;
  recommendedAction: string;
  confidence: 'high' | 'medium' | 'low';
  evidenceStatus: 'confirmed' | 'potential' | 'unknown';
}

export interface DependencyFindingDTO {
  name: string;
  declaredLicense: string | null;
  status: 'compatible' | 'potential_concern' | 'confirmed_conflict' | 'unknown';
  reason: string;
}

export interface RiskReportDTO {
  overallRisk: RiskLevel;
  ownershipClassification: string;
  projectLicense: { spdx: string; name: string; summary: string } | null;
  findings: RiskFindingDTO[];
  dependencyFindings: DependencyFindingDTO[];
  missingInformation: string[];
  recommendedActions: string[];
  disclaimer: string;
  generatedAt: string;
}

export async function analyzeOwnershipAndLicense(payload: {
  termsText?: string;
  sourceUrl?: string;
  projectLicense?: string;
  dependencies?: Array<{ name: string; license?: string }>;
}): Promise<RiskReportDTO> {
  const baseUrl = getApiBaseUrl();
  const res = await fetch(`${baseUrl}/api/risk-analyzer/analyze`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const data = (await res.json().catch(() => ({}))) as { report?: RiskReportDTO; error?: string };
  if (!res.ok || !data.report) {
    throw new Error(data.error || `Request failed with status ${res.status}`);
  }
  return data.report;
}
