export type ExperienceLevel = 'beginner' | 'intermediate' | 'advanced' | 'expert';
export type ParticipationMode = 'online' | 'in_person' | 'hybrid' | 'flexible';
export type Availability = 'full_time' | 'part_time' | 'weekends' | 'flexible';
export type InvitationStatus = 'pending' | 'accepted' | 'declined' | 'cancelled' | 'expired';

export interface ScoringWeights {
  skillOverlap: number;
  complementaryExpertise: number;
  hackathonInterest: number;
  roleCompatibility: number;
  experienceCompatibility: number;
  availabilityCompatibility: number;
}

export const DEFAULT_SCORING_WEIGHTS: ScoringWeights = {
  skillOverlap: 0.30,
  complementaryExpertise: 0.25,
  hackathonInterest: 0.15,
  roleCompatibility: 0.10,
  experienceCompatibility: 0.10,
  availabilityCompatibility: 0.10,
};

export interface PublicDeveloperProfile {
  id: string;
  userId: string;
  displayName: string;
  bio: string | null;
  avatarUrl: string | null;
  languages: string[];
  frameworks: string[];
  databases: string[];
  tools: string[];
  domains: string[];
  experienceLevel: ExperienceLevel;
  preferredRoles: string[];
  collaborationStyle: string | null;
  availability: Availability;
  participationMode: ParticipationMode;
  githubUsername: string | null;
  githubUrl: string | null;
  githubSummary: string | null;
  isPublic: boolean;
  openToMatching: boolean;
  updatedAt: string;
}

export interface ScoringFactorBreakdown {
  key: keyof ScoringWeights;
  label: string;
  weight: number;
  rawScore: number; // 0-100
  weightedScore: number; // contribution to final 0-100
}

export interface CompatibilityResult {
  candidate: PublicDeveloperProfile;
  score: number; // 0-100
  factors: ScoringFactorBreakdown[];
  sharedSkills: string[];
  complementarySkills: string[];
  missingSkills: string[];
  collaborationStrengths: string[];
  explanation: string[];
}

export interface SkillGapAnalysis {
  coveragePercentage: number;
  requiredSkills: string[];
  coveredSkills: string[];
  partiallyCoveredSkills: string[];
  missingSkills: string[];
  coveredRoles: string[];
  missingRoles: string[];
  suggestedRolesToRecruit: string[];
}

export interface TeamSuggestion {
  alternatives: PublicDeveloperProfile[];
  members: PublicDeveloperProfile[];
  averageCompatibility: number;
  skillCoveragePercentage: number;
  balanceScore: number;
  coveredRoles: string[];
  missingRoles: string[];
  coveredSkills: string[];
  missingSkills: string[];
  explanation: string[];
}

export interface GitHubAnalysisPreview {
  username: string;
  profileUrl: string;
  displayName: string | null;
  avatarUrl: string | null;
  bio: string | null;
  publicReposCount: number;
  suggestedLanguages: string[];
  suggestedTopics: string[];
  notableProjects: Array<{
    name: string;
    description: string | null;
    language: string | null;
    stars: number;
    url: string;
    topics: string[];
  }>;
  summary: string;
  note: string;
}
