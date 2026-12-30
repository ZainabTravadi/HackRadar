import type { IdeaInput, MvpFeatureItem, RiskItem, TimelineTask } from './types';

export function buildExecutionTimeline(input: IdeaInput): {
  totalEstimatedHours: number;
  availableTeamHours: number;
  fitsInDuration: boolean;
  tasks: TimelineTask[];
  estimateNote: string;
} {
  const apiHours = Math.max(0, input.externalApis.length * 2);
  const featureHours = Math.max(4, input.coreFeatures.length * 3);
  const hasAi =
    /\b(ai|ml|llm|model|rag|vision|nlp)\b/i.test(`${input.solution} ${input.preferredStack.join(' ')}`);

  const tasks: TimelineTask[] = [
    { id: 'plan', phase: 'Planning', title: 'Architecture & MVP scoping', estimatedHours: 2, dependsOn: [], criticalPath: true },
    { id: 'ui', phase: 'UI/UX', title: 'Wireframes & core frontend screens', estimatedHours: Math.max(4, Math.round(featureHours * 0.45)), dependsOn: ['plan'], criticalPath: true },
    { id: 'backend', phase: 'Backend', title: 'Core APIs & data models', estimatedHours: Math.max(4, Math.round(featureHours * 0.5)), dependsOn: ['plan'], criticalPath: true },
  ];

  if (hasAi) {
    tasks.push({ id: 'ai', phase: 'AI/ML', title: 'Model/prompt pipeline & validation', estimatedHours: 5, dependsOn: ['plan'], criticalPath: true });
  }

  if (apiHours > 0) {
    tasks.push({ id: 'integrations', phase: 'Integration', title: 'External API & service integration', estimatedHours: apiHours, dependsOn: ['backend'], criticalPath: true });
  }

  tasks.push(
    { id: 'testing', phase: 'Testing', title: 'End-to-end testing & bug fixes', estimatedHours: 3, dependsOn: ['ui', 'backend'], criticalPath: true },
    { id: 'deploy', phase: 'Deployment', title: 'Production deployment & smoke check', estimatedHours: 2, dependsOn: ['testing'], criticalPath: true },
    { id: 'demo', phase: 'Demo Prep', title: 'Pitch deck & demo rehearsal', estimatedHours: 2, dependsOn: ['deploy'], criticalPath: true }
  );

  const totalEstimatedHours = tasks.reduce((sum, t) => sum + t.estimatedHours, 0);
  const availableTeamHours = Math.round(input.durationHours * input.teamSize * 0.75);

  return {
    totalEstimatedHours,
    availableTeamHours,
    fitsInDuration: totalEstimatedHours <= availableTeamHours,
    tasks,
    estimateNote: 'Durations are deterministic planning estimates assuming 75% effective team capacity after coordination overhead.',
  };
}

export function optimizeMvpScope(features: string[], fitsInDuration: boolean): MvpFeatureItem[] {
  return features.map((feature, index) => {
    if (index < 2) {
      return { feature, tier: 'must_have', reason: 'Core capability required for a coherent MVP demo.' };
    }
    if (index < 4) {
      return {
        feature,
        tier: fitsInDuration ? 'should_have' : 'could_have',
        reason: fitsInDuration
          ? 'Adds strong value once Must Have features are stable.'
          : 'Defer until core MVP is working within the available time.',
      };
    }
    if (index < 6) {
      return { feature, tier: 'could_have', reason: 'Nice-to-have polish if extra time remains before demo prep.' };
    }
    return { feature, tier: 'out_of_scope', reason: 'Best reserved for post-hackathon roadmap to avoid scope creep.' };
  });
}

export function identifyRisks(input: IdeaInput, missingStackSkills: string[], fitsInDuration: boolean): RiskItem[] {
  const risks: RiskItem[] = [];

  if (!fitsInDuration) {
    risks.push({
      id: 'schedule-overrun',
      description: 'Estimated implementation effort exceeds effective team capacity.',
      severity: 'high',
      likelihood: 'high',
      impact: 'Core demo features may remain unfinished before submission.',
      mitigation: 'Cut Could Have / Out of Scope features immediately and focus on a thin vertical slice.',
      alternative: 'Use managed services or starter templates to save setup hours.',
    });
  }

  if (input.externalApis.length > 0) {
    risks.push({
      id: 'external-api',
      description: `Depends on ${input.externalApis.length} external API(s): ${input.externalApis.join(', ')}.`,
      severity: 'medium',
      likelihood: 'medium',
      impact: 'Rate limits, downtime, or auth setup delays could block integration.',
      mitigation: 'Verify API keys and rate limits during the first 2 hours.',
      alternative: 'Cache sample responses locally for resilient fallback during live demos.',
    });
  }

  if (missingStackSkills.length > 0) {
    risks.push({
      id: 'skill-gap',
      description: `Preferred stack includes skills not listed on the team: ${missingStackSkills.join(', ')}.`,
      severity: 'medium',
      likelihood: 'high',
      impact: 'Onboarding time will slow down core development.',
      mitigation: 'Assign familiar alternatives or keep unfamiliar components isolated.',
      alternative: 'Swap to technologies already known by the majority of the team.',
    });
  }

  if (!input.hasDatasets) {
    risks.push({
      id: 'missing-datasets',
      description: 'Required datasets are not yet confirmed.',
      severity: 'medium',
      likelihood: 'medium',
      impact: 'Testing or AI evaluation may be delayed.',
      mitigation: 'Locate a publicly available dataset during planning.',
      alternative: 'Start with a small manually curated seed set for initial prototyping.',
    });
  }

  return risks;
}
