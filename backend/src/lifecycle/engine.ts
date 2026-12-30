import {
  ALL_LIFECYCLE_STAGES,
  type LifecycleStage,
  type LifecycleSummaryReport,
  type TrackedOpportunityInput,
} from './types';

const COMPLETED_STAGES: Set<LifecycleStage> = new Set([
  'submitted',
  'shortlisted',
  'finalist',
  'winner',
  'not_selected',
]);

const REGISTERED_OR_BEYOND: Set<LifecycleStage> = new Set([
  'registered',
  'team_formation',
  'preparation',
  'development',
  'submitted',
  'shortlisted',
  'finalist',
  'winner',
  'not_selected',
]);

const SUBMITTED_OR_BEYOND: Set<LifecycleStage> = new Set([
  'submitted',
  'shortlisted',
  'finalist',
  'winner',
  'not_selected',
]);

function safePercent(part: number, total: number): number {
  if (total <= 0) return 0;
  return Math.round((part / total) * 100);
}

export function classifyStageCategory(stage: LifecycleStage): 'active' | 'completed' | 'withdrawn' {
  if (stage === 'withdrawn') return 'withdrawn';
  if (COMPLETED_STAGES.has(stage)) return 'completed';
  return 'active';
}

export function isValidLifecycleStage(stage: unknown): stage is LifecycleStage {
  return typeof stage === 'string' && ALL_LIFECYCLE_STAGES.includes(stage as LifecycleStage);
}

export function buildLifecycleSummary(opportunities: TrackedOpportunityInput[]): LifecycleSummaryReport {
  const stageCounts = ALL_LIFECYCLE_STAGES.reduce((acc, s) => {
    acc[s] = 0;
    return acc;
  }, {} as Record<LifecycleStage, number>);

  let active = 0;
  let registered = 0;
  let inDevelopment = 0;
  let submitted = 0;
  let finalOutcomes = 0;
  let withdrawn = 0;

  const enriched = opportunities.map((op) => {
    stageCounts[op.stage] = (stageCounts[op.stage] ?? 0) + 1;
    const category = classifyStageCategory(op.stage);
    if (category === 'active') active++;
    if (category === 'withdrawn') withdrawn++;
    if (REGISTERED_OR_BEYOND.has(op.stage)) registered++;
    if (op.stage === 'development') inDevelopment++;
    if (SUBMITTED_OR_BEYOND.has(op.stage)) submitted++;
    if (op.stage === 'finalist' || op.stage === 'winner' || op.stage === 'not_selected') {
      finalOutcomes++;
    }

    const totalMilestones = op.milestones.length;
    const completedMilestones = op.milestones.filter((m) => m.completed).length;

    return {
      id: op.id,
      title: op.title,
      stage: op.stage,
      category,
      milestoneProgressPercentage: safePercent(completedMilestones, totalMilestones),
      completedMilestones,
      totalMilestones,
    };
  });

  return {
    overview: {
      totalTracked: opportunities.length,
      active,
      registered,
      inDevelopment,
      submitted,
      finalOutcomes,
      withdrawn,
    },
    stageCounts,
    conversionRates: {
      registrationRate: safePercent(registered, opportunities.length),
      submissionRate: safePercent(submitted, registered),
    },
    opportunities: enriched,
    generatedAt: new Date().toISOString(),
  };
}
