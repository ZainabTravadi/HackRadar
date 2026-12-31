import { getApiBaseUrl } from './api';
import { getStoredAuthToken } from './teamApi';

async function learningRequest<T>(path: string, options: RequestInit = {}): Promise<T> {
  const token = getStoredAuthToken();
  const baseUrl = getApiBaseUrl();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(options.headers as Record<string, string> | undefined),
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  const res = await fetch(`${baseUrl}${path}`, { ...options, headers });
  const data = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) {
    throw new Error(data.error || `Request failed with status ${res.status}`);
  }
  return data;
}

export interface UserSkillDTO {
  id: string;
  skillName: string;
  category: 'language' | 'framework' | 'database' | 'cloud' | 'ai_ml' | 'devops' | 'tool' | 'other';
  proficiencyLevel: 'beginner' | 'intermediate' | 'advanced';
  evidenceSource: 'declared' | 'project_verified' | 'github_imported';
}

export interface GapSkillItemDTO {
  skill: string;
  priority: 'High' | 'Medium' | 'Low';
  reason: string;
  foundational: boolean;
}

export interface SkillGapResultDTO {
  targetType: 'hackathon' | 'category' | 'goal' | 'role';
  targetId: string | null;
  targetLabel: string;
  requirementsIncomplete: boolean;
  incompleteReason: string | null;
  matchedSkills: string[];
  partialSkills: GapSkillItemDTO[];
  missingSkills: GapSkillItemDTO[];
  summary: string;
}

export interface LearningResourceDTO {
  title: string;
  description: string;
  category: string;
  provider: string;
  url: string;
  relatedSkill: string;
  cost: 'free' | 'paid' | 'unknown';
}

export interface RoadmapMilestoneDTO {
  id: string;
  roadmapId: string;
  title: string;
  description: string | null;
  phase: string;
  topics: string[];
  exercises: string[];
  estimatedDuration: string;
  orderIndex: number;
  status: 'not_started' | 'in_progress' | 'completed';
  resources: LearningResourceDTO[];
  completionCriteria: string | null;
}

export interface RoadmapDTO {
  id: string;
  title: string;
  description: string | null;
  targetGoal: string;
  status: 'active' | 'completed' | 'archived';
  createdAt: string;
}

export interface RoadmapProgressDTO {
  total: number;
  completed: number;
  inProgress: number;
  remaining: number;
  completionPercentage: number;
}

export const learningApi = {
  listSkills: () => learningRequest<{ skills: UserSkillDTO[] }>('/api/v1/skills'),
  addSkill: (payload: {
    skillName: string;
    category: UserSkillDTO['category'];
    proficiencyLevel: UserSkillDTO['proficiencyLevel'];
  }) =>
    learningRequest<{ skill: UserSkillDTO }>('/api/v1/skills', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  deleteRoadmap: (roadmapId: string) =>
    learningRequest<{ deletedId: string }>(`/api/v1/learning-roadmaps/${roadmapId}`, {
      method: 'DELETE',
    }),
  updateSkill: (skillId: string, patch: { proficiencyLevel: UserSkillDTO['proficiencyLevel'] }) =>
    learningRequest<{ skill: UserSkillDTO }>(`/api/v1/skills/${skillId}`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    }),
  deleteSkill: (skillId: string) =>
    learningRequest<{ deletedId: string }>(`/api/v1/skills/${skillId}`, {
      method: 'DELETE',
    }),
  analyzeGap: (payload: {
    targetType: 'hackathon' | 'category' | 'goal' | 'role';
    targetId?: string;
    targetLabel: string;
    requiredSkills: string[];
  }) =>
    learningRequest<{ analysisId: string; analysis: SkillGapResultDTO }>('/api/v1/skill-gap/analyze', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  getHackathonReadiness: (hackathonIdOrSlug: string) =>
    learningRequest<{
      hackathon: { id: string; slug: string; title: string; themes: string[]; sourceUrl: string };
      readiness: SkillGapResultDTO;
    }>(`/api/v1/hackathons/${encodeURIComponent(hackathonIdOrSlug)}/skill-readiness`),
  generateRoadmap: (payload: {
    targetType: 'hackathon' | 'category' | 'goal' | 'role';
    targetId?: string;
    targetLabel: string;
    requiredSkills: string[];
  }) =>
    learningRequest<{
      roadmap: RoadmapDTO;
      milestones: RoadmapMilestoneDTO[];
      analysis: SkillGapResultDTO;
      truncatedSkills?: string[];
    }>('/api/v1/learning-roadmaps/generate', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  listRoadmaps: () => learningRequest<{ roadmaps: RoadmapDTO[] }>('/api/v1/learning-roadmaps'),
  getRoadmapDetail: (roadmapId: string) =>
    learningRequest<{
      roadmap: RoadmapDTO;
      milestones: RoadmapMilestoneDTO[];
      progress: RoadmapProgressDTO;
    }>(`/api/v1/learning-roadmaps/${roadmapId}`),
  updateMilestoneProgress: (
    roadmapId: string,
    milestoneId: string,
    status: 'not_started' | 'in_progress' | 'completed'
  ) =>
    learningRequest<{
      milestone: RoadmapMilestoneDTO;
      progress: RoadmapProgressDTO;
    }>(`/api/v1/learning-roadmaps/${roadmapId}/milestones/${milestoneId}/progress`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    }),
};
