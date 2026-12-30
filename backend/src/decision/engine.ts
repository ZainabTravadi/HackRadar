import {
  DEFAULT_DECISION_WEIGHTS,
  type DecisionHackathonInput,
  type DecisionProfileInput,
  type DecisionWeights,
  type EligibilityStatus,
  type EvaluatedOpportunity,
  type RecommendationCategory,
} from './types';

export const METHODOLOGY_VERSION = '1.0.0';

function toLowerSet(items: string[]): Set<string> {
  return new Set(items.map((i) => i.trim().toLowerCase()).filter(Boolean));
}

function clamp(n: number): number {
  return Math.max(0, Math.min(100, Math.round(n)));
}

export function evaluateOpportunities(
  profile: DecisionProfileInput,
  hackathons: DecisionHackathonInput[],
  customWeights?: Partial<DecisionWeights>
): EvaluatedOpportunity[] {
  const weights: DecisionWeights = { ...DEFAULT_DECISION_WEIGHTS, ...customWeights };
  const weightSum =
    weights.interest +
    weights.skills +
    weights.eligibility +
    weights.experience +
    weights.schedule +
    weights.format +
    weights.location;
  const norm = weightSum > 0 ? weightSum : 1;

  const userSkills = toLowerSet(profile.skills);
  const userDomains = toLowerSet(profile.domains);
  const now = new Date().toISOString();

  return hackathons
    .map((h) => {
      const positiveFactors: string[] = [];
      const concerns: string[] = [];
      const missingInformation: string[] = [];
      let knownDimensions = 0;
      const totalDimensions = 7;

      // 1. Interest alignment
      const themes = toLowerSet(h.themes);
      let interestScore = 60;
      let interestReason = 'Themes or preferred domains not fully specified (neutral score).';
      if (themes.size > 0 && userDomains.size > 0) {
        knownDimensions++;
        const matched = [...themes].filter((t) => userDomains.has(t)).length;
        interestScore = clamp((matched / Math.max(1, themes.size)) * 100);
        interestReason = `${matched}/${themes.size} event theme(s) align with your preferred domains.`;
        if (matched > 0) positiveFactors.push('Strong alignment with your preferred technical domains.');
        else concerns.push('Event themes do not overlap with your listed interests.');
      } else {
        missingInformation.push('Event themes or user domain preferences are missing.');
      }

      // 2. Technical skill alignment
      const reqSkills = toLowerSet(h.requiredSkills);
      let skillScore = 60;
      let skillReason = 'No explicit required skills listed (neutral score).';
      if (reqSkills.size > 0) {
        knownDimensions++;
        const matched = [...reqSkills].filter((s) => userSkills.has(s)).length;
        skillScore = clamp((matched / reqSkills.size) * 100);
        skillReason = `${matched}/${reqSkills.size} stated skill(s) match your profile.`;
        if (matched === reqSkills.size) positiveFactors.push('Your existing skills match all stated requirements.');
        else if (matched === 0) concerns.push('None of the event’s stated skills appear in your profile.');
      } else {
        missingInformation.push('Explicit technical skill requirements are not listed.');
      }

      // 3. Eligibility compatibility
      let eligibilityStatus: EligibilityStatus = 'insufficient_information';
      let eligibilityScore = 65;
      let eligibilityReason = 'Event eligibility details are unavailable.';
      if (h.eligibility && h.eligibility !== 'unknown') {
        knownDimensions++;
        if (h.eligibility === 'open') {
          eligibilityStatus = 'confirmed_compatible';
          eligibilityScore = 100;
          eligibilityReason = 'Event is open to all participants.';
          positiveFactors.push('Open eligibility confirmed.');
        } else if (h.eligibility === 'student_only') {
          if (profile.isStudent === true) {
            eligibilityStatus = 'confirmed_compatible';
            eligibilityScore = 100;
            eligibilityReason = 'Student-only event matches your profile.';
          } else if (profile.isStudent === false) {
            eligibilityStatus = 'potential_mismatch';
            eligibilityScore = 15;
            eligibilityReason = 'Event is restricted to students.';
            concerns.push('Eligibility mismatch: student-only event.');
          } else {
            eligibilityStatus = 'requires_verification';
            eligibilityScore = 55;
            eligibilityReason = 'Student-only event; student status not specified in profile.';
            missingInformation.push('Confirm whether you meet student eligibility.');
          }
        } else {
          eligibilityStatus = 'requires_verification';
          eligibilityScore = 55;
          eligibilityReason = `Eligibility is "${h.eligibility.replace(/_/g, ' ')}" and requires manual verification.`;
          concerns.push('An eligibility requirement needs manual verification.');
        }
      } else {
        missingInformation.push('Event eligibility criteria are unavailable.');
      }

      // 4. Experience alignment
      const ranks: Record<string, number> = { beginner: 1, intermediate: 2, advanced: 3 };
      let expScore = 65;
      let expReason = 'Experience level not fully specified (neutral score).';
      if (h.experienceLevel && h.experienceLevel !== 'open' && profile.experienceLevel) {
        knownDimensions++;
        const diff = Math.abs((ranks[profile.experienceLevel] ?? 2) - (ranks[h.experienceLevel] ?? 2));
        expScore = diff === 0 ? 100 : diff === 1 ? 80 : 45;
        expReason = `Your level (${profile.experienceLevel}) vs event level (${h.experienceLevel}).`;
      } else if (h.experienceLevel === 'open') {
        knownDimensions++;
        expScore = 100;
        expReason = 'Event welcomes all experience levels.';
      } else {
        missingInformation.push('Experience level details are incomplete.');
      }

      // 5. Schedule feasibility
      let scheduleScore = 65;
      let scheduleReason = 'Available hours or estimated effort not provided.';
      if (typeof profile.availableHours === 'number' && typeof h.estimatedHours === 'number' && h.estimatedHours > 0) {
        knownDimensions++;
        const ratio = profile.availableHours / h.estimatedHours;
        scheduleScore = ratio >= 1 ? 100 : ratio >= 0.75 ? 75 : 40;
        scheduleReason = `${profile.availableHours}h available vs ${h.estimatedHours}h estimated commitment.`;
        if (ratio < 0.75) concerns.push('Event workload may exceed your available time.');
      } else {
        missingInformation.push('Schedule hours comparison unavailable.');
      }

      // 6. Participation format compatibility
      let formatScore = 65;
      let formatReason = 'Format preference or event format not specified.';
      if (h.format && h.format !== 'unknown' && profile.preferredFormat) {
        knownDimensions++;
        if (profile.preferredFormat === 'any' || profile.preferredFormat === h.format || h.format === 'hybrid') {
          formatScore = 100;
          formatReason = `Event format (${h.format}) matches your preference (${profile.preferredFormat}).`;
        } else {
          formatScore = 30;
          formatReason = `Event format (${h.format}) differs from your preference (${profile.preferredFormat}).`;
          concerns.push(`Format mismatch: event is ${h.format}.`);
        }
      } else {
        missingInformation.push('Event format information is incomplete.');
      }

      // 7. Location compatibility
      let locationScore = 70;
      let locationReason = 'Location details not required or unavailable.';
      if (h.format === 'online') {
        knownDimensions++;
        locationScore = 100;
        locationReason = 'Online event has no geographic location constraint.';
      } else if (h.countryCode && profile.countryCode) {
        knownDimensions++;
        const same = h.countryCode.toUpperCase() === profile.countryCode.toUpperCase();
        locationScore = same ? 100 : 40;
        locationReason = same
          ? `Event country (${h.countryCode}) matches your location.`
          : `Event country (${h.countryCode}) differs from your location (${profile.countryCode}).`;
      } else {
        missingInformation.push('Geographic location information is incomplete.');
      }

      const dimensions = [
        { dimension: 'Interest Alignment', score: interestScore, weight: Math.round((weights.interest / norm) * 100), reason: interestReason },
        { dimension: 'Technical Skill Alignment', score: skillScore, weight: Math.round((weights.skills / norm) * 100), reason: skillReason },
        { dimension: 'Eligibility Compatibility', score: eligibilityScore, weight: Math.round((weights.eligibility / norm) * 100), reason: eligibilityReason },
        { dimension: 'Experience Alignment', score: expScore, weight: Math.round((weights.experience / norm) * 100), reason: expReason },
        { dimension: 'Schedule Feasibility', score: scheduleScore, weight: Math.round((weights.schedule / norm) * 100), reason: scheduleReason },
        { dimension: 'Format Compatibility', score: formatScore, weight: Math.round((weights.format / norm) * 100), reason: formatReason },
        { dimension: 'Location Compatibility', score: locationScore, weight: Math.round((weights.location / norm) * 100), reason: locationReason },
      ];

      const suitabilityScore = clamp(
        (interestScore * weights.interest +
          skillScore * weights.skills +
          eligibilityScore * weights.eligibility +
          expScore * weights.experience +
          scheduleScore * weights.schedule +
          formatScore * weights.format +
          locationScore * weights.location) /
          norm
      );

      const dataCoveragePercentage = Math.round((knownDimensions / totalDimensions) * 100);

      let category: RecommendationCategory;
      if (eligibilityStatus === 'potential_mismatch' || suitabilityScore < 45) {
        category = 'low_compatibility';
      } else if (eligibilityStatus === 'requires_verification' || dataCoveragePercentage < 50) {
        category = 'needs_verification';
      } else if (suitabilityScore >= 75) {
        category = 'strong_match';
      } else {
        category = 'potential_match';
      }

      return {
        hackathonId: h.id,
        title: h.title,
        suitabilityScore,
        dataCoveragePercentage,
        category,
        eligibilityStatus,
        dimensions,
        positiveFactors,
        concerns,
        missingInformation,
        methodologyVersion: METHODOLOGY_VERSION,
        evaluatedAt: now,
      };
    })
    .sort((a, b) => b.suitabilityScore - a.suitabilityScore);
}
