import { getApiBaseUrl } from './api';

export interface TrustAssessmentReportDTO {
  eventTitle: string;
  assessmentLabel: 'strong_transparency' | 'moderate_transparency' | 'limited_evidence';
  transparencyScore: number;
  confidenceNote: string;
  dimensions: Array<{
    dimension: string;
    score: number;
    weight: number;
    evidenceClass: string;
    reason: string;
  }>;
  urlSafety: {
    valid: boolean;
    usesHttps: boolean;
    hostname: string | null;
    isBlockedIpOrHost: boolean;
    warnings: string[];
  } | null;
  signals: Array<{
    id: string;
    category: string;
    severity: 'low' | 'medium' | 'high';
    description: string;
    evidenceClass: string;
    evidence: string;
    recommendedAction: string;
    detectedAt: string;
  }>;
  missingEvidence: string[];
  disclaimer: string;
  assessedAt: string;
}

export async function assessHackathonTrust(payload: {
  eventTitle: string;
  organizerName?: string;
  organizerWebsite?: string;
  contactEmail?: string;
  registrationUrl?: string;
  hasPublishedRules: boolean;
  hasPrizeDetails: boolean;
  hasEligibility: boolean;
  hasFeeDisclosure: boolean;
  hasSponsorEvidence: boolean;
}): Promise<TrustAssessmentReportDTO> {
  const baseUrl = getApiBaseUrl();
  const res = await fetch(`${baseUrl}/api/trust/assess`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const data = (await res.json().catch(() => ({}))) as { report?: TrustAssessmentReportDTO; error?: string };
  if (!res.ok || !data.report) {
    throw new Error(data.error || `Request failed with status ${res.status}`);
  }
  return data.report;
}
