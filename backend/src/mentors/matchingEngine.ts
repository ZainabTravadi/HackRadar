import { findMatchingSlots } from './scheduling';
import type {
  CapacityStatus,
  DimensionScores,
  MatchCriteria,
  MatchLevel,
  MentorMatchDTO,
  MentorProfileDTO,
} from './types';

function normalizeToken(value: string): string {
  return value.trim().toLowerCase();
}

function normalizeSet(values: string[]): Set<string> {
  return new Set(values.map(normalizeToken).filter(Boolean));
}

function tokenOverlap(needed: string[], available: Set<string>): { matched: string[]; missing: string[]; ratio: number } {
  const uniqueNeeded: string[] = [];
  const seen = new Set<string>();
  for (const raw of needed) {
    const norm = normalizeToken(raw);
    if (!norm || seen.has(norm)) continue;
    seen.add(norm);
    uniqueNeeded.push(raw.trim());
  }

  if (uniqueNeeded.length === 0) {
    return { matched: [], missing: [], ratio: 0 };
  }

  const matched: string[] = [];
  const missing: string[] = [];
  for (const item of uniqueNeeded) {
    const norm = normalizeToken(item);
    let found = available.has(norm);
    if (!found) {
      for (const candidate of available) {
        if (candidate.includes(norm) || norm.includes(candidate)) {
          found = true;
          break;
        }
      }
    }
    if (found) matched.push(item);
    else missing.push(item);
  }

  return {
    matched,
    missing,
    ratio: matched.length / uniqueNeeded.length,
  };
}

interface ContextPattern {
  category: string;
  keywords: string[];
  mentorSignals: string[];
}

const PROJECT_CONTEXT_PATTERNS: ContextPattern[] = [
  {
    category: 'AI/ML & Deployment',
    keywords: ['ai', 'ml', 'machine learning', 'llm', 'rag', 'model', 'pytorch', 'tensorflow', 'inference', 'nlp', 'computer vision'],
    mentorSignals: ['ai', 'ml', 'machine learning', 'deep learning', 'llm', 'mlops', 'python', 'pytorch', 'tensorflow', 'deployment'],
  },
  {
    category: 'Backend & Architecture',
    keywords: ['backend', 'api', 'architecture', 'mern', 'database', 'postgres', 'mongodb', 'microservices', 'scaling', 'graphql', 'rest'],
    mentorSignals: ['backend', 'architecture', 'system design', 'node', 'express', 'postgres', 'mongodb', 'mern', 'api', 'microservices'],
  },
  {
    category: 'Frontend & UX',
    keywords: ['frontend', 'ui', 'ux', 'react', 'nextjs', 'next.js', 'tailwind', 'accessibility', 'design system'],
    mentorSignals: ['frontend', 'react', 'typescript', 'next.js', 'ui', 'ux', 'css', 'tailwind', 'design'],
  },
  {
    category: 'Cybersecurity',
    keywords: ['security', 'cybersecurity', 'threat model', 'auth', 'oauth', 'encryption', 'vulnerability', 'pentest', 'privacy'],
    mentorSignals: ['security', 'cybersecurity', 'threat modeling', 'appsec', 'cryptography', 'oauth', 'privacy'],
  },
  {
    category: 'Hardware & Embedded',
    keywords: ['hardware', 'embedded', 'iot', 'arduino', 'esp32', 'raspberry', 'sensor', 'robotics', 'firmware'],
    mentorSignals: ['hardware', 'embedded', 'iot', 'robotics', 'firmware', 'arduino', 'c++', 'sensors'],
  },
  {
    category: 'Product & Startup',
    keywords: ['startup', 'product', 'validation', 'pitch', 'business', 'user research', 'mvp', 'go-to-market', 'market'],
    mentorSignals: ['product', 'startup', 'validation', 'strategy', 'growth', 'pitch', 'entrepreneurship', 'mvp'],
  },
  {
    category: 'Cloud & DevOps',
    keywords: ['cloud', 'devops', 'docker', 'kubernetes', 'ci/cd', 'aws', 'gcp', 'azure', 'terraform', 'deploy'],
    mentorSignals: ['cloud', 'devops', 'docker', 'kubernetes', 'aws', 'gcp', 'azure', 'ci/cd', 'deployment'],
  },
  {
    category: 'Web3 & Blockchain',
    keywords: ['web3', 'blockchain', 'solidity', 'smart contract', 'ethereum', 'crypto', 'defi'],
    mentorSignals: ['web3', 'blockchain', 'solidity', 'smart contracts', 'ethereum', 'defi'],
  },
];

export function inferProjectContextCategories(text: string): string[] {
  const lower = text.toLowerCase();
  const matched: string[] = [];
  for (const pattern of PROJECT_CONTEXT_PATTERNS) {
    if (pattern.keywords.some((kw) => lower.includes(kw))) {
      matched.push(pattern.category);
    }
  }
  return matched;
}

export function computeCapacityStatus(
  isAcceptingRequests: boolean,
  activeMentorships: number,
  maxCapacity: number
): CapacityStatus {
  if (!isAcceptingRequests) return 'unavailable';
  if (activeMentorships >= maxCapacity) return 'full';
  const remaining = maxCapacity - activeMentorships;
  if (remaining <= 1) return 'limited';
  return 'available';
}

function clamp(value: number, min = 0, max = 100): number {
  return Math.max(min, Math.min(max, Math.round(value)));
}

function classifyMatchLevel(score: number, capacityStatus: CapacityStatus): MatchLevel {
  if (capacityStatus === 'unavailable' || capacityStatus === 'full') return 'limited';
  if (score >= 78) return 'strong';
  if (score >= 58) return 'good';
  if (score >= 38) return 'partial';
  return 'limited';
}

// Weights sum to 100 for transparent, explainable matching.
const WEIGHTS = {
  skills: 24,
  projectContext: 18,
  expertise: 14,
  availability: 12,
  learningAlignment: 10,
  format: 7,
  language: 5,
  capacity: 6,
  reputation: 4,
} as const;

export function scoreMentorMatch(mentor: MentorProfileDTO, criteria: MatchCriteria): MentorMatchDTO {
  const reasons: string[] = [];
  const gaps: string[] = [];

  const mentorAllSkills = normalizeSet([
    ...mentor.technicalSkills,
    ...mentor.programmingLanguages,
    ...mentor.techStacks,
  ]);
  const mentorExpertise = normalizeSet([
    ...mentor.expertiseAreas,
    ...mentor.domains,
    ...mentor.technicalSkills,
    ...mentor.techStacks,
  ]);
  const mentorTopics = normalizeSet([
    ...mentor.preferredTopics,
    ...mentor.expertiseAreas,
    ...mentor.domains,
  ]);
  const mentorLanguages = normalizeSet(mentor.spokenLanguages);

  // 1. Skill & technology stack compatibility (including missing team skills)
  const targetSkills = [...criteria.requiredTechnologies, ...(criteria.missingTeamSkills ?? [])];
  const skillOverlap = tokenOverlap(targetSkills, mentorAllSkills);
  const skillsScore = targetSkills.length > 0 ? Math.round(skillOverlap.ratio * 100) : 50;
  if (skillOverlap.matched.length > 0) {
    reasons.push(`Matches technical skills: ${skillOverlap.matched.slice(0, 5).join(', ')}.`);
  }
  if (skillOverlap.missing.length > 0) {
    gaps.push(`Not listed on profile: ${skillOverlap.missing.slice(0, 4).join(', ')}.`);
  }

  // 2. Project-context relevance
  const contextText = [
    criteria.projectIdea ?? '',
    criteria.technicalChallenges ?? '',
    ...criteria.requiredTechnologies,
    ...(criteria.hackathonThemes ?? []),
  ].join(' ');
  const projectContextTags = inferProjectContextCategories(contextText);

  let projectContextScore = 45;
  const matchedContexts: string[] = [];
  if (projectContextTags.length > 0) {
    const mentorBlob = [
      mentor.headline ?? '',
      mentor.bio ?? '',
      ...mentor.technicalSkills,
      ...mentor.expertiseAreas,
      ...mentor.domains,
      ...mentor.techStacks,
      ...mentor.preferredTopics,
    ]
      .join(' ')
      .toLowerCase();

    for (const tag of projectContextTags) {
      const pattern = PROJECT_CONTEXT_PATTERNS.find((p) => p.category === tag);
      if (pattern && pattern.mentorSignals.some((sig) => mentorBlob.includes(sig))) {
        matchedContexts.push(tag);
      }
    }
    projectContextScore = Math.round((matchedContexts.length / projectContextTags.length) * 100);
    if (matchedContexts.length > 0) {
      reasons.push(`Strong project-context fit for ${matchedContexts.join(', ')}.`);
    } else {
      gaps.push(`Limited stated background in ${projectContextTags.slice(0, 2).join(', ')}.`);
    }
  }

  // 3. Expertise / domain / hackathon theme overlap
  const domainTargets = [...(criteria.hackathonThemes ?? []), ...criteria.preferredTopics];
  const expertiseOverlap = tokenOverlap(domainTargets, mentorExpertise);
  let expertiseScore = domainTargets.length > 0 ? Math.round(expertiseOverlap.ratio * 100) : 55;
  if (mentor.experienceLevel === 'expert') expertiseScore = Math.min(100, expertiseScore + 15);
  else if (mentor.experienceLevel === 'advanced') expertiseScore = Math.min(100, expertiseScore + 10);
  if (expertiseOverlap.matched.length > 0) {
    reasons.push(`Domain expertise aligns with ${expertiseOverlap.matched.slice(0, 3).join(', ')}.`);
  }

  // 4. Availability overlap
  const matchingSlots = findMatchingSlots(criteria.preferredTimeSlots, mentor.availabilitySlots);
  let availabilityScore = 40;
  if (criteria.preferredTimeSlots.length > 0) {
    if (mentor.availabilitySlots.length === 0) {
      availabilityScore = 30;
      gaps.push('Mentor has not published weekly availability windows yet.');
    } else if (matchingSlots.length > 0) {
      availabilityScore = Math.round((matchingSlots.length / criteria.preferredTimeSlots.length) * 100);
      reasons.push(`${matchingSlots.length} of ${criteria.preferredTimeSlots.length} preferred time slot(s) fit mentor availability.`);
    } else {
      availabilityScore = 0;
      gaps.push('Preferred time slots do not overlap published mentor availability.');
    }
  } else if (mentor.availabilitySlots.length > 0) {
    availabilityScore = 70;
    reasons.push(`Publishes ${mentor.availabilitySlots.length} weekly availability window(s) (${mentor.timezone}).`);
  }

  // 5. Learning objective & preferred topic alignment
  const learningTargets = [...criteria.learningObjectives, ...criteria.preferredTopics];
  const learningOverlap = tokenOverlap(learningTargets, mentorTopics);
  let learningAlignmentScore = 50;
  if (learningTargets.length > 0) {
    const topicHitRatio = learningOverlap.ratio;
    const mentorBlob = [...mentor.preferredTopics, ...mentor.expertiseAreas, mentor.bio ?? ''].join(' ').toLowerCase();
    const keywordMatches = learningTargets.filter((target) => {
      const words = target.toLowerCase().split(/\s+/).filter((w) => w.length >= 4);
      return words.some((w) => mentorBlob.includes(w));
    });
    const combinedRatio = Math.max(topicHitRatio, keywordMatches.length / learningTargets.length);
    learningAlignmentScore = Math.round(combinedRatio * 100);
    if (combinedRatio > 0) {
      reasons.push('Aligned with your learning objectives and preferred mentoring topics.');
    }
  }

  // 6. Communication format compatibility
  let formatScore = 60;
  if (criteria.preferredFormat) {
    if (criteria.preferredFormat === 'flexible' || mentor.mentoringFormat === 'flexible' || criteria.preferredFormat === mentor.mentoringFormat) {
      formatScore = 100;
      reasons.push(`Supports ${criteria.preferredFormat === 'flexible' ? mentor.mentoringFormat.replace('_', ' ') : criteria.preferredFormat.replace('_', ' ')} format.`);
    } else {
      formatScore = 20;
      gaps.push(`Prefers ${mentor.mentoringFormat.replace('_', ' ')} instead of ${criteria.preferredFormat.replace('_', ' ')}.`);
    }
  }

  // 7. Spoken language compatibility
  let languageScore = 65;
  if (criteria.spokenLanguages.length > 0) {
    const langOverlap = tokenOverlap(criteria.spokenLanguages, mentorLanguages);
    if (mentorLanguages.size === 0) {
      languageScore = 40;
    } else if (langOverlap.matched.length > 0) {
      languageScore = 100;
      reasons.push(`Shares language: ${langOverlap.matched.join(', ')}.`);
    } else {
      languageScore = 0;
      gaps.push(`No matching spoken language listed (mentor lists: ${mentor.spokenLanguages.join(', ')}).`);
    }
  }

  // 8. Capacity & availability intelligence
  const capacityStatus = computeCapacityStatus(
    mentor.isAcceptingRequests,
    mentor.activeMentorships,
    mentor.maxCapacity
  );
  let capacityScore = 100;
  if (capacityStatus === 'unavailable') {
    capacityScore = 0;
    gaps.push('Mentor is currently not accepting new mentorship requests.');
  } else if (capacityStatus === 'full') {
    capacityScore = 0;
    gaps.push(`Mentor has reached declared capacity (${mentor.activeMentorships}/${mentor.maxCapacity}).`);
  } else if (capacityStatus === 'limited') {
    capacityScore = 60;
    reasons.push(`Limited capacity remaining (${mentor.remainingCapacity} slot left).`);
  } else {
    reasons.push(`Available capacity (${mentor.remainingCapacity}/${mentor.maxCapacity} open).`);
  }

  // 9. Reputation bonus from verified completed-session feedback
  let reputationScore = 50;
  if (mentor.reputation.reviewCount > 0 && mentor.reputation.avgOverallRating !== null) {
    reputationScore = Math.round((mentor.reputation.avgOverallRating / 5) * 100);
    reasons.push(`Rated ${mentor.reputation.avgOverallRating.toFixed(1)}/5 across ${mentor.reputation.reviewCount} completed session review(s).`);
  }

  const dimensionScores: DimensionScores = {
    skills: clamp(skillsScore),
    projectContext: clamp(projectContextScore),
    expertise: clamp(expertiseScore),
    availability: clamp(availabilityScore),
    learningAlignment: clamp(learningAlignmentScore),
    format: clamp(formatScore),
    language: clamp(languageScore),
    capacity: clamp(capacityScore),
    reputation: clamp(reputationScore),
  };

  let weighted =
    (dimensionScores.skills * WEIGHTS.skills +
      dimensionScores.projectContext * WEIGHTS.projectContext +
      dimensionScores.expertise * WEIGHTS.expertise +
      dimensionScores.availability * WEIGHTS.availability +
      dimensionScores.learningAlignment * WEIGHTS.learningAlignment +
      dimensionScores.format * WEIGHTS.format +
      dimensionScores.language * WEIGHTS.language +
      dimensionScores.capacity * WEIGHTS.capacity +
      dimensionScores.reputation * WEIGHTS.reputation) /
    100;

  // Strongly deprioritize mentors who are unavailable or at full capacity
  if (capacityStatus === 'unavailable' || capacityStatus === 'full') {
    weighted *= 0.4;
  } else {
    if (criteria.urgency === 'critical' || criteria.urgency === 'high') {
      if (capacityStatus === 'available' && (matchingSlots.length > 0 || mentor.availabilitySlots.length > 0)) {
        weighted += 4;
      }
    }
    if (
      typeof criteria.upcomingDeadlineDays === 'number' &&
      criteria.upcomingDeadlineDays >= 0 &&
      criteria.upcomingDeadlineDays <= 7 &&
      capacityStatus === 'available' &&
      (matchingSlots.length > 0 || mentor.availabilitySlots.length > 0)
    ) {
      weighted += 3;
      reasons.push(`Prioritized for upcoming deadline in ${criteria.upcomingDeadlineDays} day(s) with open availability.`);
    }
  }

  // Encourage earlier-stage projects with mentors who have product/architecture breadth
  if (criteria.developmentStage === 'ideation' && projectContextTags.includes('Product & Startup') && matchedContexts.includes('Product & Startup')) {
    weighted += 3;
  }

  const score = clamp(weighted);

  return {
    mentor,
    score,
    matchLevel: classifyMatchLevel(score, capacityStatus),
    dimensionScores,
    reasons,
    gaps,
    projectContextTags,
    capacityStatus,
    matchingSlots,
  };
}

export function rankMentorMatches(
  mentors: MentorProfileDTO[],
  criteria: MatchCriteria,
  options: { excludeUserIds?: string[]; limit?: number } = {}
): MentorMatchDTO[] {
  const excluded = new Set(options.excludeUserIds ?? []);
  const includeUnavailable = Boolean(criteria.includeUnavailable);
  const limit = options.limit ?? 10;

  const scored = mentors
    .filter((mentor) => !excluded.has(mentor.userId))
    .map((mentor) => scoreMentorMatch(mentor, criteria))
    .filter((match) => includeUnavailable || (match.capacityStatus !== 'unavailable' && match.capacityStatus !== 'full'));

  scored.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    const rankA = a.capacityStatus === 'available' ? 2 : a.capacityStatus === 'limited' ? 1 : 0;
    const rankB = b.capacityStatus === 'available' ? 2 : b.capacityStatus === 'limited' ? 1 : 0;
    if (rankB !== rankA) return rankB - rankA;
    return b.mentor.reputation.completedSessionsCount - a.mentor.reputation.completedSessionsCount;
  });

  return scored.slice(0, limit);
}
