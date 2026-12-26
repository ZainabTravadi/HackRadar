import type { GapSkillItem, SkillGapPriority, SkillGapResult, SkillGapTargetType, SkillProficiency } from './types';

export interface UserSkillInput {
  skillName: string;
  category: string;
  proficiencyLevel: SkillProficiency;
  evidenceSource: string;
}

const ROLE_SKILL_BASELINE: Record<string, string[]> = {
  'frontend developer': ['HTML', 'CSS', 'JavaScript', 'TypeScript', 'React', 'Git'],
  'backend developer': ['Node.js', 'TypeScript', 'SQL', 'PostgreSQL', 'REST API', 'Git'],
  'full-stack developer': ['TypeScript', 'React', 'Node.js', 'PostgreSQL', 'Git', 'REST API'],
  'ai/ml engineer': ['Python', 'Machine Learning', 'Data Structures', 'SQL', 'Git'],
  'devops engineer': ['Linux', 'Docker', 'CI/CD', 'Git', 'Cloud Fundamentals'],
  'ui/ux designer': ['Figma', 'Wireframing', 'Accessibility', 'Design Systems'],
};

const FOUNDATIONAL_SKILLS = new Set([
  'html',
  'css',
  'javascript',
  'typescript',
  'python',
  'sql',
  'git',
  'linux',
  'rest api',
  'data structures',
]);

function normalize(value: string): string {
  return value.trim().toLowerCase();
}

export function resolveTargetRequirements(input: {
  targetType: SkillGapTargetType;
  targetLabel: string;
  requiredSkills?: string[];
  hackathonThemes?: string[];
}): { skills: string[]; incomplete: boolean; incompleteReason: string | null } {
  const explicit = (input.requiredSkills ?? []).map((s) => s.trim()).filter(Boolean);
  if (explicit.length > 0) {
    return { skills: [...new Map(explicit.map((s) => [normalize(s), s])).values()], incomplete: false, incompleteReason: null };
  }

  if (input.targetType === 'hackathon') {
    const themes = (input.hackathonThemes ?? []).map((t) => t.trim()).filter(Boolean);
    if (themes.length === 0) {
      return {
        skills: [],
        incomplete: true,
        incompleteReason: 'This hackathon does not list explicit technical requirements or themes in HackRadar.',
      };
    }
    return {
      skills: [...new Map(themes.map((t) => [normalize(t), t])).values()],
      incomplete: true,
      incompleteReason: 'Explicit technical requirements are not listed; comparison uses stored hackathon themes only.',
    };
  }

  if (input.targetType === 'role') {
    const key = normalize(input.targetLabel);
    const baseline = ROLE_SKILL_BASELINE[key];
    if (baseline) {
      return { skills: baseline, incomplete: false, incompleteReason: null };
    }
    return {
      skills: [],
      incomplete: true,
      incompleteReason: 'No predefined baseline found for that role. Please specify target skills explicitly.',
    };
  }

  return {
    skills: [],
    incomplete: true,
    incompleteReason: 'Please provide at least one target skill for this goal or category.',
  };
}

export function analyzeSkillGaps(
  userSkills: UserSkillInput[],
  target: {
    targetType: SkillGapTargetType;
    targetId?: string | null;
    targetLabel: string;
    requiredSkills?: string[];
    hackathonThemes?: string[];
  }
): SkillGapResult {
  const resolved = resolveTargetRequirements({
    targetType: target.targetType,
    targetLabel: target.targetLabel,
    requiredSkills: target.requiredSkills,
    hackathonThemes: target.hackathonThemes,
  });

  const userSkillMap = new Map<string, UserSkillInput>();
  const proficiencyRank: Record<SkillProficiency, number> = {
    beginner: 1,
    intermediate: 2,
    advanced: 3,
  };
  for (const s of userSkills) {
    const key = normalize(s.skillName);
    const existing = userSkillMap.get(key);
    if (!existing || proficiencyRank[s.proficiencyLevel] > proficiencyRank[existing.proficiencyLevel]) {
      userSkillMap.set(key, s);
    }
  }

  const matchedSkills: string[] = [];
  const partialSkills: GapSkillItem[] = [];
  const missingSkills: GapSkillItem[] = [];

  for (const reqSkill of resolved.skills) {
    const key = normalize(reqSkill);
    const existing = userSkillMap.get(key);
    const isFoundational = FOUNDATIONAL_SKILLS.has(key);

    if (!existing) {
      const priority: SkillGapPriority = isFoundational ? 'High' : resolved.skills.indexOf(reqSkill) < 3 ? 'High' : 'Medium';
      missingSkills.push({
        skill: reqSkill,
        priority,
        foundational: isFoundational,
        reason: isFoundational
          ? `${reqSkill} is a foundational skill needed before building higher-level features.`
          : `${reqSkill} is listed for "${target.targetLabel}" and is not yet in your skill profile.`,
      });
    } else if (existing.proficiencyLevel === 'beginner') {
      partialSkills.push({
        skill: reqSkill,
        priority: isFoundational ? 'Medium' : 'Low',
        foundational: isFoundational,
        reason: `You have ${reqSkill} marked as Beginner; strengthening it will improve confidence for "${target.targetLabel}".`,
      });
    } else {
      matchedSkills.push(reqSkill);
    }
  }

  // Sort foundational High-priority gaps first
  const priorityOrder: Record<SkillGapPriority, number> = { High: 0, Medium: 1, Low: 2 };
  missingSkills.sort((a, b) => {
    if (a.foundational !== b.foundational) return a.foundational ? -1 : 1;
    return priorityOrder[a.priority] - priorityOrder[b.priority];
  });

  let summary = '';
  if (resolved.skills.length === 0) {
    summary = resolved.incompleteReason ?? 'No target requirements were available to compare.';
  } else {
    summary = `Matched ${matchedSkills.length} of ${resolved.skills.length} target skill(s) for "${target.targetLabel}". ${partialSkills.length} partially covered, ${missingSkills.length} missing.`;
  }

  return {
    targetType: target.targetType,
    targetId: target.targetId ?? null,
    targetLabel: target.targetLabel,
    requirementsIncomplete: resolved.incomplete,
    incompleteReason: resolved.incompleteReason,
    matchedSkills,
    partialSkills,
    missingSkills,
    summary,
  };
}
