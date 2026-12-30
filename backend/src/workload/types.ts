export type TaskStatus = 'backlog' | 'todo' | 'in_progress' | 'in_review' | 'completed' | 'blocked';
export type TaskPriority = 'low' | 'medium' | 'high' | 'critical';
export type ImbalanceSeverity = 'low' | 'medium' | 'high';

export interface WorkloadMemberInput {
  id: string;
  name: string;
  availableHours: number;
  skills: string[];
}

export interface WorkloadTaskInput {
  id: string;
  title: string;
  status: TaskStatus;
  priority: TaskPriority;
  estimatedHours: number;
  assigneeId: string | null;
  requiredSkills: string[];
  dependsOn: string[];
  deadline?: string | null;
  progress?: number;
  blocker?: string | null;
  selfReportedHours?: number | null;
  reviewApproved?: boolean;
}

export interface MemberWorkloadSummary {
  memberId: string;
  name: string;
  availableHours: number;
  assignedEstimatedHours: number;
  remainingEstimatedHours: number;
  completedEstimatedHours: number;
  utilizationPercentage: number;
  highPriorityHours: number;
  taskCount: number;
}

export interface ImbalanceAlert {
  id: string;
  severity: ImbalanceSeverity;
  description: string;
  affectedId: string;
  supportingData: string;
  suggestedAction: string;
}

export interface AllocationRecommendation {
  taskId: string;
  taskTitle: string;
  recommendedMemberId: string;
  recommendedMemberName: string;
  reason: string;
}

export interface WorkloadReport {
  teamSummary: {
    totalEstimatedHours: number;
    totalAvailableHours: number;
    overallUtilizationPercentage: number;
    unassignedTasks: number;
    blockedTasks: number;
    overdueTasks: number;
    averageSelfReportedHours: number;
  };
  members: MemberWorkloadSummary[];
  imbalances: ImbalanceAlert[];
  allocations: AllocationRecommendation[];
  methodologyNote: string;
  generatedAt: string;
}
