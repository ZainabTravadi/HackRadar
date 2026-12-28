import type {
  Availability,
  CompatibilityResult,
  ExperienceLevel,
  ParticipationMode,
  PublicDeveloperProfile,
  ScoringFactorBreakdown,
  ScoringWeights,
} from './types';
import { DEFAULT_SCORING_WEIGHTS } from './types';
import { normalizeWeights } from './validation';
import { THEME_KEYWORDS } from '../pipeline/normalizer';

const EXPERIENCE_RANK: Record<ExperienceLevel, number> = {
  beginner: 1,
  intermediate: 2,
  advanced: 3,
  expert: 4,
};

function toLowerSet(items: string[]): Set<string> {
  return new Set(items.map((item) => item.trim().toLowerCase()).filter(Boolean));
}

/** True when `phrase` appears in `text` as whole words, so "ai" is not found in "blockchain". */
function containsWords(text: string, phrase: string): boolean {
  const pad = (value: string) => ` ${value.split(/[^\p{L}\p{N}]+/u).filter(Boolean).join(' ')} `;
  return pad(text).includes(pad(phrase));
}

/** A domain matches a theme by its name, or by one of the classifier's keywords for it. */
function domainMatchesTheme(domain: string, theme: string): boolean {
  if (containsWords(domain, theme) || containsWords(theme, domain)) return true;
  const keywords: string[] = Object.entries(THEME_KEYWORDS).find(([name]) => name === theme)?.[1] ?? [];
  return keywords.some((keyword) => containsWords(domain, keyword));
}

function getAllSkills(profile: PublicDeveloperProfile): string[] {
  const seen = new Set<string>();
  const all: string[] = [];
  for (const item of [...profile.languages, ...profile.frameworks, ...profile.databases, ...profile.tools]) {
    const key = item.trim().toLowerCase();
    if (!key || seen.has(key)) continue;
    seen.add(key);
    all.push(item.trim());
  }
  return all;
}

function computeAvailabilityScore(
  a: Availability,
  b: Availability,
  modeA: ParticipationMode,
  modeB: ParticipationMode,
  hackathonMode?: string
): number {
  let availScore = 60;
  if (a === b) availScore = 100;
  else if (a === 'flexible' || b === 'flexible') availScore = 85;
  else if ((a === 'full_time' && b === 'part_time') || (a === 'part_time' && b === 'full_time')) availScore = 70;
  else availScore = 40;

  let modeScore = 80;
  if (modeA === modeB) modeScore = 100;
  else if (modeA === 'flexible' || modeB === 'flexible') modeScore = 90;
  else if (modeA === 'hybrid' || modeB === 'hybrid') modeScore = 75;
  else modeScore = 30;

  if (hackathonMode && hackathonMode !== 'unknown') {
    const hm = hackathonMode.toLowerCase();
    const bCompatible = modeB === 'flexible' || modeB === 'hybrid' || modeB === hm;
    if (!bCompatible) modeScore = Math.max(20, modeScore - 35);
  }

  return Math.round(availScore * 0.6 + modeScore * 0.4);
}

export interface MatchingContext {
  hackathonThemes?: string[];
  hackathonMode?: string;
  requiredSkills?: string[];
  requiredRoles?: string[];
  weights?: Partial<ScoringWeights>;
}

export function scoreCompatibility(
  requester: PublicDeveloperProfile,
  candidate: PublicDeveloperProfile,
  context: MatchingContext = {}
): CompatibilityResult {
  const weights = normalizeWeights(context.weights ?? DEFAULT_SCORING_WEIGHTS);

  const reqSkills = getAllSkills(requester);
  const candSkills = getAllSkills(candidate);
  const reqSkillSet = toLowerSet(reqSkills);
  const candSkillSet = toLowerSet(candSkills);

  const sharedSkills = candSkills.filter((s) => reqSkillSet.has(s.toLowerCase()));
  const complementarySkills = candSkills.filter((s) => !reqSkillSet.has(s.toLowerCase()));

  const requiredSkillsList = (context.requiredSkills ?? []).map((s) => s.trim()).filter(Boolean);
  const combinedSkillSet = new Set([...reqSkillSet, ...candSkillSet]);
  const missingSkills = requiredSkillsList.filter((s) => !combinedSkillSet.has(s.toLowerCase()));

  // 1. Technical skill overlap (0-100): balanced sweet spot when they share core tech without being identical
  const unionSize = new Set([...reqSkillSet, ...candSkillSet]).size;
  const skillOverlapRaw =
    unionSize === 0 ? 50 : Math.min(100, Math.round((sharedSkills.length / Math.max(1, Math.min(reqSkillSet.size, candSkillSet.size))) * 100));

  // 2. Complementary expertise (0-100): reward distinct skills that broaden the team
  let complementaryRaw =
    candSkillSet.size === 0
      ? 30
      : Math.min(100, Math.round((complementarySkills.length / Math.max(1, candSkillSet.size)) * 100));

  const needed = [...toLowerSet(requiredSkillsList)].filter((s) => !reqSkillSet.has(s));
  const fills = needed.filter((s) => candSkillSet.has(s));
  if (needed.length) {
    complementaryRaw = Math.round(complementaryRaw * 0.2 + 80 * fills.length / needed.length);
  }

  // 3. Hackathon interest compatibility (0-100)
  const reqDomains = toLowerSet(requester.domains);
  const candDomains = toLowerSet(candidate.domains);
  const hackThemes = toLowerSet(context.hackathonThemes ?? []);
  let interestRaw = 50;
  if (hackThemes.size > 0) {
    const candThemeMatches = [...candDomains].filter((d) =>
      [...hackThemes].some((t) => domainMatchesTheme(d, t))
    ).length;
    const reqThemeMatches = [...reqDomains].filter((d) =>
      [...hackThemes].some((t) => domainMatchesTheme(d, t))
    ).length;
    interestRaw = Math.min(
      100,
      Math.round(
        (candThemeMatches / Math.max(1, hackThemes.size)) * 60 +
          (Math.min(candThemeMatches, reqThemeMatches) / Math.max(1, hackThemes.size)) * 40
      )
    );
  } else if (reqDomains.size > 0 && candDomains.size > 0) {
    const overlap = [...reqDomains].filter((d) => candDomains.has(d)).length;
    interestRaw = Math.min(100, Math.round((overlap / Math.max(1, Math.min(reqDomains.size, candDomains.size))) * 100));
  }

  // 4. Role compatibility (0-100): complementary roles score higher than duplicate roles
  const reqRoles = toLowerSet(requester.preferredRoles);
  const candRoles = toLowerSet(candidate.preferredRoles);
  const distinctCandRoles = [...candRoles].filter((r) => !reqRoles.has(r));
  let roleRaw = 50;
  if (candRoles.size > 0 && reqRoles.size > 0) {
    roleRaw = distinctCandRoles.length > 0 ? Math.min(100, 65 + distinctCandRoles.length * 20) : 55;
  } else if (candRoles.size > 0) {
    roleRaw = 75;
  }

  const wantedRoles = [...toLowerSet(context.requiredRoles ?? [])].filter((role) => !reqRoles.has(role));
  if (wantedRoles.length) {
    roleRaw = Math.round(roleRaw * 0.3 + 70 * wantedRoles.filter((r) => candRoles.has(r)).length / wantedRoles.length);
  }

  // 5. Experience compatibility (0-100): adjacent or matching levels collaborate smoothly
  const diff = Math.abs(EXPERIENCE_RANK[requester.experienceLevel] - EXPERIENCE_RANK[candidate.experienceLevel]);
  const experienceRaw = diff === 0 ? 100 : diff === 1 ? 80 : diff === 2 ? 55 : 35;

  // 6. Availability & mode compatibility (0-100)
  let availabilityRaw = computeAvailabilityScore(
    requester.availability,
    candidate.availability,
    requester.participationMode,
    candidate.participationMode,
    context.hackathonMode
  );

  const compareStyles = requester.collaborationStyle && candidate.collaborationStyle;
  const sameStyle = requester.collaborationStyle?.toLowerCase() === candidate.collaborationStyle?.toLowerCase();
  if (compareStyles) availabilityRaw = Math.round(availabilityRaw * 0.7 + (sameStyle ? 30 : 0));

  const factors: ScoringFactorBreakdown[] = [
    {
      key: 'skillOverlap',
      label: 'Technical Skill Compatibility',
      weight: Math.round(weights.skillOverlap * 100),
      rawScore: skillOverlapRaw,
      weightedScore: Math.round(skillOverlapRaw * weights.skillOverlap * 10) / 10,
    },
    {
      key: 'complementaryExpertise',
      label: 'Complementary Expertise',
      weight: Math.round(weights.complementaryExpertise * 100),
      rawScore: complementaryRaw,
      weightedScore: Math.round(complementaryRaw * weights.complementaryExpertise * 10) / 10,
    },
    {
      key: 'hackathonInterest',
      label: 'Hackathon Interest Compatibility',
      weight: Math.round(weights.hackathonInterest * 100),
      rawScore: interestRaw,
      weightedScore: Math.round(interestRaw * weights.hackathonInterest * 10) / 10,
    },
    {
      key: 'roleCompatibility',
      label: 'Role Compatibility',
      weight: Math.round(weights.roleCompatibility * 100),
      rawScore: roleRaw,
      weightedScore: Math.round(roleRaw * weights.roleCompatibility * 10) / 10,
    },
    {
      key: 'experienceCompatibility',
      label: 'Experience Compatibility',
      weight: Math.round(weights.experienceCompatibility * 100),
      rawScore: experienceRaw,
      weightedScore: Math.round(experienceRaw * weights.experienceCompatibility * 10) / 10,
    },
    {
      key: 'availabilityCompatibility',
      label: 'Availability Compatibility',
      weight: Math.round(weights.availabilityCompatibility * 100),
      rawScore: availabilityRaw,
      weightedScore: Math.round(availabilityRaw * weights.availabilityCompatibility * 10) / 10,
    },
  ];

  const totalScore = Math.max(
    0,
    Math.min(100, Math.round(factors.reduce((sum, f) => sum + f.weightedScore, 0)))
  );

  const explanation: string[] = [];
  const collaborationStrengths: string[] = [];

  if (fills.length) explanation.push(`Adds required skills including ${fills.join(', ')}.`);
  if (compareStyles && sameStyle) explanation.push('Shared collaboration style.');
  if (sharedSkills.length > 0) {
    explanation.push(`Shared technical foundation in ${sharedSkills.slice(0, 4).join(', ')}.`);
    collaborationStrengths.push('Common stack for faster collaboration');
  }
  if (complementarySkills.length > 0) {
    explanation.push(`Brings complementary skills in ${complementarySkills.slice(0, 4).join(', ')}.`);
    collaborationStrengths.push('Broadens combined technical coverage');
  }
  if (distinctCandRoles.length > 0) {
    explanation.push(`Covers complementary role(s): ${candidate.preferredRoles.filter((r) => !reqRoles.has(r.toLowerCase())).slice(0, 3).join(', ')}.`);
    collaborationStrengths.push('Balanced role distribution');
  }
  if (interestRaw >= 70) {
    explanation.push('Strong alignment on domains and hackathon themes.');
    collaborationStrengths.push('Aligned hackathon interests');
  }
  if (availabilityRaw >= 80) {
    explanation.push('Compatible availability and participation mode.');
    collaborationStrengths.push('Synced schedule and format');
  }
  if (explanation.length === 0) {
    explanation.push('Profile shows potential to diversify your team based on available metadata.');
  }

  return {
    candidate,
    score: totalScore,
    factors,
    sharedSkills,
    complementarySkills,
    missingSkills,
    collaborationStrengths,
    explanation,
  };
}
