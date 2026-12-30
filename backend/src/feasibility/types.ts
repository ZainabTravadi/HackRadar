export type RiskSeverity = 'low' | 'medium' | 'high';
export type MvpTier = 'must_have' | 'should_have' | 'could_have' | 'out_of_scope';

export interface IdeaInput {
  title: string;
  problemStatement: string;
  solution: string;
  coreFeatures: string[];
  durationHours: number;
  teamSize: number;
  teamSkills: string[];
  preferredStack: string[];
  externalApis: string[];
  hasDatasets: boolean;
  budgetUsd: number;
}

export interface DimensionScore {
  dimension: string;
  score: number; // 0-100
  weight: number;
  reason: string;
}

export interface TimelineTask {
  id: string;
  phase: string;
  title: string;
  estimatedHours: number;
  dependsOn: string[];
  criticalPath: boolean;
}

export interface MvpFeatureItem {
  feature: string;
  tier: MvpTier;
  reason: string;
}

export interface RiskItem {
  id: string;
  description: string;
  severity: RiskSeverity;
  likelihood: RiskSeverity;
  impact: string;
  mitigation: string;
  alternative: string;
}

export interface FeasibilityReport {
  title: string;
  identifiedRequirements: string[];
  dependencies: string[];
  overallScore: number; // 0-100
  verdict: 'high' | 'moderate' | 'challenging';
  dimensions: DimensionScore[];
  timeline: {
    totalEstimatedHours: number;
    availableTeamHours: number;
    fitsInDuration: boolean;
    tasks: TimelineTask[];
    estimateNote: string;
  };
  mvpScope: MvpFeatureItem[];
  teamCapability: {
    availableSkills: string[];
    missingStackSkills: string[];
    bottleneckWarning: string | null;
  };
  risks: RiskItem[];
  assumptions: string[];
  generatedAt: string;
}
