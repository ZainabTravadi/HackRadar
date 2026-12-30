export type LifecycleStage =
  | 'discovered'
  | 'interested'
  | 'registration_started'
  | 'registered'
  | 'team_formation'
  | 'preparation'
  | 'development'
  | 'submitted'
  | 'shortlisted'
  | 'finalist'
  | 'winner'
  | 'not_selected'
  | 'withdrawn';

export const ALL_LIFECYCLE_STAGES: LifecycleStage[] = [
  'discovered',
  'interested',
  'registration_started',
  'registered',
  'team_formation',
  'preparation',
  'development',
  'submitted',
  'shortlisted',
  'finalist',
  'winner',
  'not_selected',
  'withdrawn',
];

export interface MilestoneItem {
  id: string;
  title: string;
  completed: boolean;
  dueDate?: string | null;
}

export interface TrackedOpportunityInput {
  id: string;
  hackathonId: string;
  title: string;
  stage: LifecycleStage;
  registrationDeadline?: string | null;
  submissionDeadline?: string | null;
  milestones: MilestoneItem[];
}

export interface LifecycleSummaryReport {
  overview: {
    totalTracked: number;
    active: number;
    registered: number;
    inDevelopment: number;
    submitted: number;
    finalOutcomes: number;
    withdrawn: number;
  };
  stageCounts: Record<LifecycleStage, number>;
  conversionRates: {
    registrationRate: number;
    submissionRate: number;
  };
  opportunities: Array<{
    id: string;
    title: string;
    stage: LifecycleStage;
    category: 'active' | 'completed' | 'withdrawn';
    milestoneProgressPercentage: number;
    completedMilestones: number;
    totalMilestones: number;
  }>;
  generatedAt: string;
}
