export type SignalSeverity = 'low' | 'medium' | 'high';
export type EvidenceClass = 'verified' | 'organizer_claimed' | 'unverified' | 'missing';

export interface TrustAssessmentInput {
  eventTitle: string;
  organizerName?: string | null;
  organizerWebsite?: string | null;
  contactEmail?: string | null;
  registrationUrl?: string | null;
  hasPublishedRules: boolean;
  hasPrizeDetails: boolean;
  hasEligibility: boolean;
  hasFeeDisclosure: boolean;
  hasSponsorEvidence: boolean;
}

export interface TrustSignal {
  id: string;
  category: string;
  severity: SignalSeverity;
  description: string;
  evidenceClass: EvidenceClass;
  evidence: string;
  recommendedAction: string;
  detectedAt: string;
}

export interface TrustDimension {
  dimension: string;
  score: number; // 0-100
  weight: number;
  evidenceClass: EvidenceClass;
  reason: string;
}

export interface UrlSafetyResult {
  valid: boolean;
  usesHttps: boolean;
  hostname: string | null;
  isBlockedIpOrHost: boolean;
  warnings: string[];
}

export interface TrustAssessmentReport {
  eventTitle: string;
  assessmentLabel: 'strong_transparency' | 'moderate_transparency' | 'limited_evidence';
  transparencyScore: number; // 0-100
  confidenceNote: string;
  dimensions: TrustDimension[];
  urlSafety: UrlSafetyResult | null;
  signals: TrustSignal[];
  missingEvidence: string[];
  disclaimer: string;
  assessedAt: string;
}
