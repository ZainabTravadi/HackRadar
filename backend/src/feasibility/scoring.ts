import type { DimensionScore, IdeaInput } from './types';

function clamp(n: number, min = 0, max = 100): number {
  return Math.max(min, Math.min(max, Math.round(n)));
}

export function scoreFeasibility(input: IdeaInput, totalEstimatedHours: number): {
  overallScore: number;
  verdict: 'high' | 'moderate' | 'challenging';
  dimensions: DimensionScore[];
  missingStackSkills: string[];
} {
  const stackLower = input.preferredStack.map((s) => s.trim().toLowerCase()).filter(Boolean);
  const skillsSet = new Set(input.teamSkills.map((s) => s.trim().toLowerCase()).filter(Boolean));
  const missingStackSkills = input.preferredStack.filter(
    (s) => s.trim() && !skillsSet.has(s.trim().toLowerCase())
  );

  // 1. Technical complexity (fewer features & integrations => higher feasibility)
  const featurePenalty = Math.max(0, input.coreFeatures.length - 3) * 8;
  const apiPenalty = input.externalApis.length * 6;
  const technicalComplexity = clamp(92 - featurePenalty - apiPenalty);

  // 2. Time feasibility (team-hours adjusted for coordination overhead)
  const effectiveHours = input.durationHours * input.teamSize * 0.75;
  const ratio = effectiveHours > 0 ? totalEstimatedHours / effectiveHours : 2;
  const timeFeasibility = clamp(ratio <= 0.7 ? 95 : ratio <= 1.0 ? 80 : ratio <= 1.3 ? 55 : 30);

  // 3. Team capability compatibility
  const matchedStack = stackLower.filter((s) => skillsSet.has(s)).length;
  const teamCapability =
    stackLower.length === 0
      ? 65
      : clamp((matchedStack / stackLower.length) * 100);

  // 4. Resource availability (datasets & budget)
  const resourceAvailability = clamp(
    (input.hasDatasets ? 80 : 50) + (input.budgetUsd >= 50 ? 20 : 10)
  );

  // 5. Integration complexity
  const integrationScore = clamp(100 - input.externalApis.length * 14);

  // 6. MVP demonstration feasibility
  const mvpDemo = clamp(input.durationHours >= 24 ? 85 : 65 - (input.coreFeatures.length > 5 ? 15 : 0));

  const dimensions: DimensionScore[] = [
    {
      dimension: 'Technical Complexity',
      score: technicalComplexity,
      weight: 0.2,
      reason: `Based on ${input.coreFeatures.length} core feature(s) and ${input.externalApis.length} external integration(s).`,
    },
    {
      dimension: 'Time Feasibility',
      score: timeFeasibility,
      weight: 0.25,
      reason: `Estimated ${totalEstimatedHours}h of work vs ~${Math.round(effectiveHours)} effective team-hours (75% factor for coordination).`,
    },
    {
      dimension: 'Team Capability',
      score: teamCapability,
      weight: 0.2,
      reason:
        stackLower.length === 0
          ? 'No preferred stack specified; assuming baseline adaptability.'
          : `${matchedStack}/${stackLower.length} preferred stack technologies match declared team skills.`,
    },
    {
      dimension: 'Resource Availability',
      score: resourceAvailability,
      weight: 0.1,
      reason: `${input.hasDatasets ? 'Datasets available' : 'Datasets not confirmed'}; budget \$${input.budgetUsd}.`,
    },
    {
      dimension: 'Integration Complexity',
      score: integrationScore,
      weight: 0.1,
      reason: `${input.externalApis.length} external API dependency(ies) specified.`,
    },
    {
      dimension: 'MVP Demo Feasibility',
      score: mvpDemo,
      weight: 0.15,
      reason: `Evaluated for a ${input.durationHours}h hackathon window.`,
    },
  ];

  const overallScore = clamp(
    dimensions.reduce((sum, d) => sum + d.score * d.weight, 0)
  );

  const verdict = overallScore >= 75 ? 'high' : overallScore >= 50 ? 'moderate' : 'challenging';

  return { overallScore, verdict, dimensions, missingStackSkills };
}
