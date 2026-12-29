import { scoreFeasibility } from './scoring';
import { buildExecutionTimeline, identifyRisks, optimizeMvpScope } from './timeline';
import type { FeasibilityReport, IdeaInput } from './types';

export function simulateIdeaFeasibility(input: IdeaInput): FeasibilityReport {
  const timeline = buildExecutionTimeline(input);
  const { overallScore, verdict, dimensions, missingStackSkills } = scoreFeasibility(
    input,
    timeline.totalEstimatedHours
  );
  const mvpScope = optimizeMvpScope(input.coreFeatures, timeline.fitsInDuration);
  const risks = identifyRisks(input, missingStackSkills, timeline.fitsInDuration);

  const bottleneckWarning =
    input.teamSize === 1
      ? 'Solo participant: all planning, coding, testing, and demo prep fall on one person.'
      : missingStackSkills.length > 0
        ? `Potential bottleneck: no team member listed ${missingStackSkills.join(', ')}.`
        : null;

  const assumptions = [
    `Hackathon duration is ${input.durationHours} hours with ${input.teamSize} participant(s).`,
    'Effective capacity assumes 75% productive coding time after coordination and breaks.',
    'All feasibility scores are deterministic rule-based estimates, not AI guesses.',
  ];

  return {
    title: input.title,
    overallScore,
    verdict,
    dimensions,
    timeline,
    mvpScope,
    teamCapability: {
      availableSkills: input.teamSkills,
      missingStackSkills,
      bottleneckWarning,
    },
    risks,
    assumptions,
    generatedAt: new Date().toISOString(),
  };
}
