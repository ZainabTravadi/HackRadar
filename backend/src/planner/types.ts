export type CollisionType = 'window_overlap' | 'deadline_proximity' | 'identical_deadline';
export type CapacityStatus = 'manageable' | 'high_workload' | 'potential_overload' | 'scheduling_conflict';

export interface PlannedHackathonInput {
  id: string;
  title: string;
  registrationDeadline?: string | null;
  startDate?: string | null;
  endDate?: string | null;
  submissionDeadline?: string | null;
  estimatedHours: number;
}

export interface CapacityPreferences {
  hoursPerDay: number;
  daysPerWeek: number;
  maxSimultaneousCommitments: number;
  deadlineWarningDays: number;
}

export interface ScheduleCollision {
  type: CollisionType;
  hackathonAId: string;
  hackathonATitle: string;
  hackathonBId: string;
  hackathonBTitle: string;
  details: string;
}

export interface PlannerReport {
  status: CapacityStatus;
  feasibilityScore: number; // 0-100 deterministic score
  weeklyAvailableHours: number;
  totalEstimatedHours: number;
  activeCommitments: number;
  collisions: ScheduleCollision[];
  incompleteEvents: Array<{ id: string; title: string; missingFields: string[] }>;
  recommendations: string[];
  disclaimer: string;
  generatedAt: string;
}
