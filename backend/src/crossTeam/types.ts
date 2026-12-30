export type CompatibilityLabel = 'strong_overlap' | 'partial_overlap' | 'potential_conflict' | 'insufficient_data';

export interface ParticipantProfileInput {
  id: string;
  displayName: string;
  skills: string[];
  roles: string[];
  interests: string[];
  timezoneOffsetHours?: number | null; // e.g. +5.5, -5, 0
  availableDays: string[];
  collaborationMode?: 'sync' | 'async' | 'hybrid' | null;
  experienceLevel?: 'beginner' | 'intermediate' | 'advanced' | null;
}

export interface CrossTeamWeights {
  skillComplementarity: number;
  availability: number;
  sharedInterests: number;
  collaborationPreferences: number;
  experienceAlignment: number;
}

export const DEFAULT_CROSS_TEAM_WEIGHTS: CrossTeamWeights = {
  skillComplementarity: 0.35,
  availability: 0.25,
  sharedInterests: 0.20,
  collaborationPreferences: 0.10,
  experienceAlignment: 0.10,
};

export interface CrossTeamMatchResult {
  candidateId: string;
  candidateName: string;
  score: number; // 0-100
  availabilityLabel: CompatibilityLabel;
  complementarySkills: string[];
  overlappingSkills: string[];
  complementaryRoles: string[];
  sharedInterests: string[];
  breakdown: Array<{ dimension: string; score: number; weight: number; reason: string }>;
  explanation: string;
  disclaimer: string;
}
