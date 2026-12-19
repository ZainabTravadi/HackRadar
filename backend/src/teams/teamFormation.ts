import type { PublicDeveloperProfile, SkillGapAnalysis, TeamSuggestion } from './types';
import { scoreCompatibility, type MatchingContext } from './matchingEngine';

function getMemberSkills(member: PublicDeveloperProfile): string[] {
  return [...member.languages, ...member.frameworks, ...member.databases, ...member.tools]
    .map((s) => s.trim())
    .filter(Boolean);
}

export function analyzeTeamSkillGaps(
  members: PublicDeveloperProfile[],
  requiredSkills: string[],
  requiredRoles: string[]
): SkillGapAnalysis {
  const skillMemberCounts = new Map<string, number>();
  const canonicalSkillName = new Map<string, string>();
  const coveredRoleSet = new Set<string>();
  const coveredRoles: string[] = [];

  for (const member of members) {
    const memberUniqueSkills = new Set<string>();
    for (const skill of getMemberSkills(member)) {
      const key = skill.toLowerCase();
      if (!canonicalSkillName.has(key)) canonicalSkillName.set(key, skill);
      memberUniqueSkills.add(key);
    }
    for (const key of memberUniqueSkills) {
      skillMemberCounts.set(key, (skillMemberCounts.get(key) ?? 0) + 1);
    }

    for (const role of member.preferredRoles) {
      const roleKey = role.trim().toLowerCase();
      if (roleKey && !coveredRoleSet.has(roleKey)) {
        coveredRoleSet.add(roleKey);
        coveredRoles.push(role.trim());
      }
    }
  }

  const normalizedReqSkills = requiredSkills
    .map((s) => s.trim())
    .filter(Boolean);
  const reqSkillUnique = [...new Map(normalizedReqSkills.map((s) => [s.toLowerCase(), s])).values()];

  const coveredSkills: string[] = [];
  const partiallyCoveredSkills: string[] = [];
  const missingSkills: string[] = [];

  if (reqSkillUnique.length > 0) {
    for (const req of reqSkillUnique) {
      const key = req.toLowerCase();
      const count = skillMemberCounts.get(key) ?? 0;
      if (count >= 2) {
        coveredSkills.push(req);
      } else if (count === 1) {
        coveredSkills.push(req);
        partiallyCoveredSkills.push(req);
      } else {
        missingSkills.push(req);
      }
    }
  } else {
    for (const [key, name] of canonicalSkillName.entries()) {
      coveredSkills.push(name);
      if ((skillMemberCounts.get(key) ?? 0) === 1) {
        partiallyCoveredSkills.push(name);
      }
    }
  }

  const reqRolesUnique = [...new Map(requiredRoles.map((r) => [r.trim().toLowerCase(), r.trim()])).values()].filter(Boolean);
  const missingRoles = reqRolesUnique.filter((role) => !coveredRoleSet.has(role.toLowerCase()));

  const suggestedRolesToRecruit = [...missingRoles];
  if (suggestedRolesToRecruit.length === 0 && missingSkills.length > 0) {
    suggestedRolesToRecruit.push('Specialist covering missing skills');
  }

  const coveragePercentage =
    reqSkillUnique.length === 0
      ? (coveredSkills.length > 0 ? 100 : 0)
      : Math.round((coveredSkills.length / reqSkillUnique.length) * 100);

  return {
    coveragePercentage,
    requiredSkills: reqSkillUnique,
    coveredSkills,
    partiallyCoveredSkills,
    missingSkills,
    coveredRoles,
    missingRoles,
    suggestedRolesToRecruit,
  };
}

export function suggestBalancedTeams(
  requester: PublicDeveloperProfile,
  candidates: PublicDeveloperProfile[],
  options: {
    targetSize: number;
    requiredRoles?: string[];
    requiredSkills?: string[];
    context?: MatchingContext;
    maxSuggestions?: number;
  }
): TeamSuggestion[] {
  const targetSize = Math.max(2, Math.min(10, Math.round(options.targetSize || 4)));
  const combinations = new Set<string>();
  const maxSuggestions = options.maxSuggestions ?? 3;
  const requiredRoles = options.requiredRoles ?? [];
  const requiredSkills = options.requiredSkills ?? [];
  const context = { ...options.context, requiredSkills, requiredRoles };

  if (candidates.length === 0) return [];

  // Pre-score candidates relative to the requester and keep top pool for greedy balanced formation
  const scoredPool = candidates
    .filter((c) => c.userId !== requester.userId)
    .map((candidate) => ({
      candidate,
      compat: scoreCompatibility(requester, candidate, context),
    }))
    .sort((a, b) => b.compat.score - a.compat.score);

  if (scoredPool.length === 0) return [];

  const suggestions: TeamSuggestion[] = [];
  const seedOffsets = Math.min(maxSuggestions, scoredPool.length);

  for (let seed = 0; seed < seedOffsets; seed++) {
    const selected: PublicDeveloperProfile[] = [requester, scoredPool[seed].candidate];
    const selectedIds = new Set(selected.map((m) => m.userId));

    while (selected.length < targetSize) {
      let bestCandidate: PublicDeveloperProfile | null = null;
      let bestGain = -1;

      const currentGap = analyzeTeamSkillGaps(selected, requiredSkills, requiredRoles);

      for (const item of scoredPool) {
        if (selectedIds.has(item.candidate.userId)) continue;
        const proposed = [...selected, item.candidate];
        const proposedGap = analyzeTeamSkillGaps(proposed, requiredSkills, requiredRoles);

        const roleGain = (currentGap.missingRoles.length - proposedGap.missingRoles.length) * 25;
        const skillGain = (proposedGap.coveragePercentage - currentGap.coveragePercentage) * 0.8;
        const compatGain = item.compat.score * 0.6;
        const totalGain = roleGain + skillGain + compatGain;

        if (totalGain > bestGain) {
          bestGain = totalGain;
          bestCandidate = item.candidate;
        }
      }

      if (!bestCandidate) break;
      selected.push(bestCandidate);
      selectedIds.add(bestCandidate.userId);
    }

    const finalGap = analyzeTeamSkillGaps(selected, requiredSkills, requiredRoles);
    const compatScores = selected
      .slice(1)
      .map((m) => scoreCompatibility(requester, m, context).score);
    const avgCompat =
      compatScores.length > 0
        ? Math.round(compatScores.reduce((a, b) => a + b, 0) / compatScores.length)
        : 0;

    const roleCoverageRatio =
      requiredRoles.length === 0
        ? 1
        : (requiredRoles.length - finalGap.missingRoles.length) / Math.max(1, requiredRoles.length);

    const balanceScore = Math.round(
      avgCompat * 0.45 + finalGap.coveragePercentage * 0.35 + roleCoverageRatio * 100 * 0.2
    );

    const explanation: string[] = [];
    explanation.push(
      `Team of ${selected.length} achieves ${avgCompat}/100 average compatibility and ${finalGap.coveragePercentage}% skill coverage.`
    );
    if (finalGap.coveredRoles.length > 0) {
      explanation.push(`Covers roles: ${finalGap.coveredRoles.slice(0, 5).join(', ')}.`);
    }
    if (finalGap.missingRoles.length > 0) {
      explanation.push(`Still looking for: ${finalGap.missingRoles.slice(0, 4).join(', ')}.`);
    } else if (requiredRoles.length > 0) {
      explanation.push('All specified target roles are covered by this combination.');
    }

    const key = [...selectedIds].sort().join(',');
    if (!combinations.has(key)) {
      combinations.add(key);
      const alternatives = scoredPool.filter(({ candidate }) => {
        if (selectedIds.has(candidate.userId)) return false;
        const gap = analyzeTeamSkillGaps([...selected, candidate], requiredSkills, requiredRoles);
        return gap.missingSkills.length < finalGap.missingSkills.length ||
          gap.missingRoles.length < finalGap.missingRoles.length;
      }).slice(0, 3).map(({ candidate }) => candidate);
      suggestions.push({
        alternatives,
        members: selected,
        averageCompatibility: avgCompat,
        skillCoveragePercentage: finalGap.coveragePercentage,
        balanceScore,
        coveredRoles: finalGap.coveredRoles,
        missingRoles: finalGap.missingRoles,
        coveredSkills: finalGap.coveredSkills,
        missingSkills: finalGap.missingSkills,
        explanation,
      });
    }
  }

  return suggestions.sort((a, b) => b.balanceScore - a.balanceScore);
}
