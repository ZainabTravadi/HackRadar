import { getApiBaseUrl } from './api';
import { getStoredAuthToken } from './teamApi';

async function auditorRequest<T>(path: string, options: RequestInit = {}): Promise<T> {
  const token = getStoredAuthToken();
  const baseUrl = getApiBaseUrl();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(options.headers as Record<string, string> | undefined),
  };
  if (token) headers.Authorization = `Bearer ${token}`;

  const res = await fetch(`${baseUrl}${path}`, { ...options, headers });
  const data = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) throw new Error(data.error || `Request failed with status ${res.status}`);
  return data;
}

export interface SubmissionAuditDTO {
  id: string;
  hackathonId: string;
  hackathonTitle?: string | null;
  projectName: string;
  repositoryUrl: string | null;
  status: 'draft' | 'in_progress' | 'ready' | 'incomplete';
  readinessScore: number;
  createdAt: string;
  updatedAt: string;
}

export interface ReadinessDTO {
  readinessScore: number;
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

export interface ChecklistItemDTO {
  checklistItemId: string;
  requirementId: string;
  title: string;
  description: string | null;
  category: string;
  isMandatory: boolean;
  sourceUrl: string | null;
  sourceExcerpt: string | null;
  extractionStatus: string;
  status: 'pending' | 'completed';
  verificationStatus: 'unverified' | 'passed' | 'failed';
  evidence: Array<{
    id: string;
    evidenceType: string;
    evidenceUrl: string;
    verificationStatus: string;
  }>;
}

export interface GitHubAuditCheckDTO {
  check: string;
  status: 'unverified' | 'passed' | 'failed';
  details: string;
}

export interface AuditReportDTO {
  audit: SubmissionAuditDTO;
  hackathon: { title: string; submissionDeadline?: string | null; sourceUrl?: string | null } | null;
  readiness: ReadinessDTO;
  checklist: ChecklistItemDTO[];
  recommendations: string[];
  generatedAt: string;
}

export const auditorApi = {
  listAudits: () => auditorRequest<{ audits: SubmissionAuditDTO[] }>('/api/submission-audits'),
  createAudit: (payload: { hackathonSlug: string; projectName: string; repositoryUrl?: string }) =>
    auditorRequest<{ audit: SubmissionAuditDTO }>('/api/submission-audits', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  getAuditDetail: (id: string) =>
    auditorRequest<{
      audit: SubmissionAuditDTO;
      items: ChecklistItemDTO[];
      readiness: ReadinessDTO;
    }>(`/api/submission-audits/${id}`),
  analyzeAudit: (id: string) =>
    auditorRequest<{ note: string; readiness: ReadinessDTO }>(`/api/submission-audits/${id}/analyze`, {
      method: 'POST',
    }),
  addRequirement: (id: string, payload: { title: string; category: string; isMandatory: boolean; description?: string }) =>
    auditorRequest<{ readiness: ReadinessDTO }>(`/api/submission-audits/${id}/checklist`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  updateChecklistItem: (auditId: string, itemId: string, payload: { status?: 'pending' | 'completed'; verificationStatus?: 'unverified' | 'passed' | 'failed'; title?: string; description?: string; isMandatory?: boolean; sourceUrl?: string | null }) =>
    auditorRequest<{ readiness: ReadinessDTO }>(`/api/submission-audits/${auditId}/checklist/${itemId}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
  addEvidence: (auditId: string, payload: { checklistItemId: string; evidenceType: string; evidenceUrl: string }) =>
    auditorRequest<{ evidence: ChecklistItemDTO['evidence'][number] }>(`/api/submission-audits/${auditId}/evidence`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  verifyRepository: (auditId: string) =>
    auditorRequest<{
      githubAudit: { accessible: boolean; checks: GitHubAuditCheckDTO[] };
      readiness: ReadinessDTO;
    }>(`/api/submission-audits/${auditId}/verify`, { method: 'POST' }),
  getReport: (auditId: string) => auditorRequest<AuditReportDTO>(`/api/submission-audits/${auditId}/report`),
  deleteAudit: (auditId: string) =>
    auditorRequest<{ deletedId: string }>(`/api/submission-audits/${auditId}`, { method: 'DELETE' }),
};
