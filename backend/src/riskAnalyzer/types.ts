export type RiskLevel = 'LOW' | 'MEDIUM' | 'HIGH' | 'UNKNOWN';
export type FindingCategory = 'ownership' | 'commercial' | 'license' | 'dependency';
export type EvidenceStatus = 'confirmed' | 'potential' | 'unknown';
export type ConfidenceLevel = 'high' | 'medium' | 'low';

export type OwnershipClassification =
  | 'ownership_retained'
  | 'shared_or_conditional'
  | 'ownership_transfer'
  | 'unclear'
  | 'unavailable';

export interface RiskFinding {
  id: string;
  title: string;
  risk: RiskLevel;
  category: FindingCategory;
  evidence: string | null;
  sourceReference: string | null;
  explanation: string;
  potentialImpact: string;
  recommendedAction: string;
  confidence: ConfidenceLevel;
  evidenceStatus: EvidenceStatus;
}

export interface LicenseInfo {
  spdx: string;
  name: string;
  copyleft: 'none' | 'weak' | 'strong' | 'network';
  commercialUse: boolean;
  attributionRequired: boolean;
  summary: string;
}

export interface DependencyLicenseFinding {
  name: string;
  declaredLicense: string | null;
  status: 'compatible' | 'potential_concern' | 'confirmed_conflict' | 'unknown';
  reason: string;
}

export interface RiskReport {
  overallRisk: RiskLevel;
  ownershipClassification: OwnershipClassification;
  projectLicense: LicenseInfo | null;
  findings: RiskFinding[];
  dependencyFindings: DependencyLicenseFinding[];
  missingInformation: string[];
  recommendedActions: string[];
  disclaimer: string;
  generatedAt: string;
}
