import { getApiBaseUrl } from './api';
import { getStoredAuthToken } from './teamApi';

export interface PlannerReportDTO {
  status: 'manageable' | 'high_workload' | 'potential_overload' | 'scheduling_conflict';
  feasibilityScore: number;
  weeklyAvailableHours: number;
  totalEstimatedHours: number;
  activeCommitments: number;
  collisions: Array<{
    type: 'window_overlap' | 'deadline_proximity' | 'identical_deadline';
    hackathonAId: string;
    hackathonATitle: string;
    hackathonBId: string;
    hackathonBTitle: string;
    details: string;
  }>;
  incompleteEvents: Array<{ id: string; title: string; missingFields: string[] }>;
  recommendations: string[];
  disclaimer: string;
  generatedAt: string;
}

export async function analyzeCapacityPlan(payload: {
  hackathons: Array<{
    id: string;
    title: string;
    startDate?: string;
    endDate?: string;
    submissionDeadline?: string;
    estimatedHours: number;
  }>;
  preferences: {
    hoursPerDay: number;
    daysPerWeek: number;
    maxSimultaneousCommitments: number;
    deadlineWarningDays: number;
  };
}): Promise<PlannerReportDTO> {
  const token = getStoredAuthToken();
  const baseUrl = getApiBaseUrl();
  const res = await fetch(`${baseUrl}/api/planner/analyze`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify(payload),
  });
  const data = (await res.json().catch(() => ({}))) as { report?: PlannerReportDTO; error?: string };
  if (!res.ok || !data.report) {
    throw new Error(data.error || `Request failed with status ${res.status}`);
  }
  return data.report;
}
