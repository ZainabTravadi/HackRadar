export type SkillCategory =
  | 'language'
  | 'framework'
  | 'database'
  | 'cloud'
  | 'ai_ml'
  | 'devops'
  | 'tool'
  | 'other';

export type SkillProficiency = 'beginner' | 'intermediate' | 'advanced';
export type SkillEvidenceSource = 'declared' | 'project_verified' | 'github_imported';
export type SkillGapPriority = 'High' | 'Medium' | 'Low';
export type SkillGapTargetType = 'hackathon' | 'category' | 'goal' | 'role';
export type MilestoneStatus = 'not_started' | 'in_progress' | 'completed';
export type RoadmapStatus = 'active' | 'completed' | 'archived';

export interface LearningResource {
  title: string;
  description: string;
  category: 'documentation' | 'tutorial' | 'course' | 'repository' | 'practice';
  provider: string;
  url: string;
  relatedSkill: string;
  cost: 'free' | 'paid' | 'unknown';
}

export interface GapSkillItem {
  skill: string;
  priority: SkillGapPriority;
  reason: string;
  foundational: boolean;
}

export interface SkillGapResult {
  targetType: SkillGapTargetType;
  targetId: string | null;
  targetLabel: string;
  requirementsIncomplete: boolean;
  incompleteReason: string | null;
  matchedSkills: string[];
  partialSkills: GapSkillItem[];
  missingSkills: GapSkillItem[];
  summary: string;
}

export interface GeneratedMilestone {
  title: string;
  description: string;
  phase: 'Phase 1 – Foundations' | 'Phase 2 – Core Technologies' | 'Phase 3 – Practical Application' | 'Phase 4 – Hackathon Preparation';
  topics: string[];
  exercises: string[];
  estimatedDuration: string;
  orderIndex: number;
  resources: LearningResource[];
  completionCriteria: string;
}

export interface GeneratedRoadmap {
  title: string;
  /** Missing/partial target skills not covered due to milestone caps, if any. */
  truncatedSkills?: string[];
  description: string;
  targetGoal: string;
  generationMode: 'deterministic_fallback';
  milestones: GeneratedMilestone[];
}
