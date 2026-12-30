import {
  DEFAULT_CROSS_TEAM_WEIGHTS,
  type CompatibilityLabel,
  type CrossTeamMatchResult,
  type CrossTeamWeights,
  type ParticipantProfileInput,
} from './types';

function toLowerSet(items: string[]): Set<string> {
  return new Set(items.map((i) => i.trim().toLowerCase()).filter(Boolean));
}

function clamp(n: number): number {
  return Math.max(0, Math.min(100, Math.round(n)));
}

function computeAvailability(
  a: ParticipantProfileInput,
  b: ParticipantProfileInput
): { score: number; label: CompatibilityLabel; reason: string } {
  const daysA = toLowerSet(a.availableDays);
  const daysB = toLowerSet(b.availableDays);
  const hasTz = typeof a.timezoneOffsetHours === 'number' && typeof b.timezoneOffsetHours === 'number';

  if (daysA.size === 0 || daysB.size === 0) {
    return {
      score: 60,
      label: 'insufficient_data',
      reason: 'Missing availability days; treated neutrally rather than as incompatibility.',
    };
  }

  const sharedDays = [...daysA].filter((d) => daysB.has(d)).length;
  const dayRatio = sharedDays / Math.max(1, Math.min(daysA.size, daysB.size));
  let score = Math.round(dayRatio * 80);

  if (hasTz) {
    const tzDiff = Math.abs(a.timezoneOffsetHours! - b.timezoneOffsetHours!);
    if (tzDiff <= 3) score += 20;
    else if (tzDiff <= 6) score += 10;
    else score = Math.max(20, score - 10);
  } else {
    score += 10;
  }

  score = clamp(score);
  const label: CompatibilityLabel =
    score >= 75 ? 'strong_overlap' : score >= 45 ? 'partial_overlap' : 'potential_conflict';

  return {
    score,
    label,
    reason: `${sharedDays} overlapping available day(s)${hasTz ? `, ${Math.abs(a.timezoneOffsetHours! - b.timezoneOffsetHours!)}h timezone difference` : ''}.`,
  };
}

export function matchCrossHackathonTeammates(
  requester: ParticipantProfileInput,
  candidates: ParticipantProfileInput[],
  customWeights?: Partial<CrossTeamWeights>
): CrossTeamMatchResult[] {
  const weights: CrossTeamWeights = { ...DEFAULT_CROSS_TEAM_WEIGHTS, ...customWeights };
  const weightSum =
    weights.skillComplementarity +
    weights.availability +
    weights.sharedInterests +
    weights.collaborationPreferences +
    weights.experienceAlignment;
  const norm = weightSum > 0 ? weightSum : 1;

  const reqSkills = toLowerSet(requester.skills);
  const reqRoles = toLowerSet(requester.roles);
  const reqInterests = toLowerSet(requester.interests);

  return candidates
    .filter((c) => c.id !== requester.id)
    .map((candidate) => {
      const candSkills = toLowerSet(candidate.skills);
      const candRoles = toLowerSet(candidate.roles);
      const candInterests = toLowerSet(candidate.interests);

      const overlappingSkills = candidate.skills.filter((s) => reqSkills.has(s.trim().toLowerCase()));
      const complementarySkills = candidate.skills.filter((s) => !reqSkills.has(s.trim().toLowerCase()));
      const complementaryRoles = candidate.roles.filter((r) => !reqRoles.has(r.trim().toLowerCase()));
      const sharedInterests = candidate.interests.filter((i) => reqInterests.has(i.trim().toLowerCase()));

      // 1. Skill & role complementarity (reward distinct roles & skills, avoid duplicating everything)
      const skillCompScore =
        candSkills.size === 0 && candRoles.size === 0
          ? 60
          : clamp(
              Math.min(70, (complementarySkills.length / Math.max(1, candSkills.size)) * 70) +
                (complementaryRoles.length > 0 ? 30 : 10)
            );

      // 2. Availability compatibility
      const avail = computeAvailability(requester, candidate);

      // 3. Shared project interests
      const interestScore =
        reqInterests.size === 0 || candInterests.size === 0
          ? 60
          : clamp((sharedInterests.length / Math.max(1, Math.min(reqInterests.size, candInterests.size))) * 100);

      // 4. Collaboration mode preference
      let collabScore = 65;
      if (requester.collaborationMode && candidate.collaborationMode) {
        if (requester.collaborationMode === candidate.collaborationMode) collabScore = 100;
        else if (requester.collaborationMode === 'hybrid' || candidate.collaborationMode === 'hybrid') collabScore = 85;
        else collabScore = 45;
      }

      // 5. Experience alignment
      const ranks: Record<string, number> = { beginner: 1, intermediate: 2, advanced: 3 };
      let expScore = 70;
      if (requester.experienceLevel && candidate.experienceLevel) {
        const diff = Math.abs((ranks[requester.experienceLevel] ?? 2) - (ranks[candidate.experienceLevel] ?? 2));
        expScore = diff === 0 ? 100 : diff === 1 ? 80 : 55;
      }

      const breakdown = [
        {
          dimension: 'Technical Skill Complementarity',
          score: skillCompScore,
          weight: Math.round((weights.skillComplementarity / norm) * 100),
          reason: `${complementarySkills.length} complementary skill(s), ${complementaryRoles.length} complementary role(s), ${overlappingSkills.length} overlapping.`,
        },
        {
          dimension: 'Availability Compatibility',
          score: avail.score,
          weight: Math.round((weights.availability / norm) * 100),
          reason: avail.reason,
        },
        {
          dimension: 'Shared Project Interests',
          score: interestScore,
          weight: Math.round((weights.sharedInterests / norm) * 100),
          reason: sharedInterests.length > 0 ? `Shared interests: ${sharedInterests.join(', ')}.` : 'No overlapping interests specified.',
        },
        {
          dimension: 'Collaboration Preferences',
          score: collabScore,
          weight: Math.round((weights.collaborationPreferences / norm) * 100),
          reason:
            requester.collaborationMode && candidate.collaborationMode
              ? `${requester.collaborationMode} vs ${candidate.collaborationMode}`
              : 'Collaboration mode not fully specified.',
        },
        {
          dimension: 'Experience & Role Alignment',
          score: expScore,
          weight: Math.round((weights.experienceAlignment / norm) * 100),
          reason:
            requester.experienceLevel && candidate.experienceLevel
              ? `${requester.experienceLevel} / ${candidate.experienceLevel}`
              : 'Experience level not fully specified.',
        },
      ];

      const score = clamp(
        (skillCompScore * weights.skillComplementarity +
          avail.score * weights.availability +
          interestScore * weights.sharedInterests +
          collabScore * weights.collaborationPreferences +
          expScore * weights.experienceAlignment) /
          norm
      );

      return {
        candidateId: candidate.id,
        candidateName: candidate.displayName,
        score,
        availabilityLabel: avail.label,
        complementarySkills,
        overlappingSkills,
        complementaryRoles,
        sharedInterests,
        breakdown,
        explanation:
          complementaryRoles.length > 0
            ? `${candidate.displayName} brings complementary role(s) (${complementaryRoles.join(', ')}) with ${avail.label.replace(/_/g, ' ')}.`
            : `${candidate.displayName} matches at ${score}/100 based on available profile information.`,
        disclaimer: 'Compatibility scores are informational matching estimates and do not guarantee collaboration outcomes.',
      };
    })
    .sort((a, b) => b.score - a.score);
}
