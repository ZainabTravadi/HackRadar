import { getApiBaseUrl } from './api';
import { getStoredAuthToken } from './teamApi';

export interface WorkloadReportDTO {
  teamSummary: {
    totalEstimatedHours: number;
    totalAvailableHours: number;
    overallUtilizationPercentage: number;
    unassignedTasks: number;
    blockedTasks: number;
  };
  members: Array<{
    memberId: string;
    name: string;
    availableHours: number;
    assignedEstimatedHours: number;
    remainingEstimatedHours: number;
    completedEstimatedHours: number;
    utilizationPercentage: number;
    highPriorityHours: number;
    taskCount: number;
  }>;
  imbalances: Array<{
    id: string;
    severity: 'low' | 'medium' | 'high';
    description: string;
    affectedId: string;
    supportingData: string;
    suggestedAction: string;
  }>;
  allocations: Array<{
    taskId: string;
    taskTitle: string;
    recommendedMemberId: string;
    recommendedMemberName: string;
    reason: string;
  }>;
  methodologyNote: string;
  generatedAt: string;
}

export async function analyzeWorkload(payload: {
  members: Array<{ id: string; name: string; availableHours: number; skills: string[] }>;
  tasks: Array<{
    id: string;
    title: string;
    status: string;
    priority: string;
    estimatedHours: number;
    assigneeId: string | null;
    requiredSkills: string[];
    dependsOn: string[];
  }>;
}): Promise<WorkloadReportDTO> {
  const token = getStoredAuthToken();
  const baseUrl = getApiBaseUrl();
  const res = await fetch(`${baseUrl}/api/workload/analyze`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify(payload),
  });
  const data = (await res.json().catch(() => ({}))) as { report?: WorkloadReportDTO; error?: string };
  if (!res.ok || !data.report) {
    throw new Error(data.error || `Request failed with status ${res.status}`);
  }
  return data.report;
}
