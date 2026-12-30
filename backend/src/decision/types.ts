export type RecommendationCategory =
  | 'strong_match'
  | 'potential_match'
  | 'needs_verification'
  | 'low_compatibility';

export type EligibilityStatus =
  | 'confirmed_compatible'
  | 'potential_mismatch'
  | 'requires_verification'
  | 'insufficient_information';

export interface DecisionProfileInput {
  skills: string[];
  domains: string[];
  experienceLevel?: 'beginner' | 'intermediate' | 'advanced' | null;
  preferredFormat?: 'online' | 'in_person' | 'hybrid' | 'any' | null;
  isStudent?: boolean | null;
  countryCode?: string | null;
  availableHours?: number | null;
}

export interface DecisionHackathonInput {
  id: string;
  title: string;
  themes: string[];
  requiredSkills: string[];
  format?: 'online' | 'in_person' | 'hybrid' | 'unknown' | null;
  eligibility?: 'open' | 'student_only' | 'invite_only' | 'regional' | 'unknown' | null;
  experienceLevel?: 'beginner' | 'intermediate' | 'advanced' | 'open' | null;
  countryCode?: string | null;
  estimatedHours?: number | null;
}

export interface DecisionWeights {
  interest: number;
  skills: number;
  eligibility: number;
  experience: number;
  schedule: number;
  format: number;
  location: number;
}

export const DEFAULT_DECISION_WEIGHTS: DecisionWeights = {
  interest: 0.20,
  skills: 0.20,
  eligibility: 0.20,
  experience: 0.15,
  schedule: 0.10,
  format: 0.10,
  location: 0.05,
};

export interface EvaluatedOpportunity {
  hackathonId: string;
  title: string;
  suitabilityScore: number; // 0-100
  dataCoveragePercentage: number; // separate from score
  category: RecommendationCategory;
  eligibilityStatus: EligibilityStatus;
  dimensions: Array<{ dimension: string; score: number; weight: number; reason: string }>;
  positiveFactors: string[];
  concerns: string[];
  missingInformation: string[];
  methodologyVersion: string;
  evaluatedAt: string;
}
