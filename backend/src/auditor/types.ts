export type AuditStatus = 'draft' | 'in_progress' | 'ready' | 'incomplete';
export type RequirementCategory =
  | 'documentation'
  | 'repository'
  | 'demo_video'
  | 'pitch_deck'
  | 'deployment'
  | 'technical'
  | 'team'
  | 'additional';
export type ChecklistStatus = 'pending' | 'completed';
export type VerificationStatus = 'unverified' | 'passed' | 'failed';

export interface ReadinessInputItem {
  title: string;
  isMandatory: boolean;
  status: ChecklistStatus;
  verificationStatus: VerificationStatus;
}

export interface ReadinessSummary {
  readinessScore: number; // 0-100 deterministic score
  mandatoryTotal: number;
  mandatoryCompleted: number;
  mandatoryVerified: number;
  optionalTotal: number;
  optionalCompleted: number;
  optionalVerified: number;
  pendingCount: number;
  unverifiedCount: number;
  failedCount: number;
  explanation: string;
}

export interface GitHubAuditCheck {
  check: string;
  status: VerificationStatus;
  details: string;
}

export interface GitHubRepoAuditResult {
  repositoryUrl: string;
  owner: string;
  repo: string;
  accessible: boolean;
  checks: GitHubAuditCheck[];
}
