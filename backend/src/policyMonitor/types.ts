export type PolicySeverity = 'critical' | 'high' | 'medium' | 'low';
export type PolicyChangeType = 'added' | 'removed' | 'modified';
export type PolicyCategory =
  | 'registration_deadline'
  | 'submission_deadline'
  | 'eligibility'
  | 'team_size'
  | 'deliverables'
  | 'judging_criteria'
  | 'prize_distribution'
  | 'schedule'
  | 'participation_rules'
  | 'general';

export type PolicySnapshotFields = Partial<Record<PolicyCategory, string | null>>;

export interface DetectedPolicyChange {
  category: PolicyCategory;
  fieldKey: string;
  changeType: PolicyChangeType;
  severity: PolicySeverity;
  previousValue: string | null;
  updatedValue: string | null;
}

export const DEFAULT_SEVERITY_BY_CATEGORY: Record<PolicyCategory, PolicySeverity> = {
  submission_deadline: 'critical',
  eligibility: 'critical',
  registration_deadline: 'high',
  team_size: 'high',
  deliverables: 'high',
  judging_criteria: 'high',
  prize_distribution: 'medium',
  participation_rules: 'medium',
  schedule: 'medium',
  general: 'low',
};
