import type { GeneratedMilestone, GeneratedRoadmap, LearningResource, SkillGapResult } from './types';

// Verified, official documentation resources only (no fabricated URLs)
const OFFICIAL_DOCS_BY_SKILL: Record<string, LearningResource> = {
  typescript: {
    title: 'TypeScript Handbook',
    description: 'Official TypeScript language guide covering types, interfaces, and tooling.',
    category: 'documentation',
    provider: 'TypeScript',
    url: 'https://www.typescriptlang.org/docs/handbook/intro.html',
    relatedSkill: 'TypeScript',
    cost: 'free',
  },
  javascript: {
    title: 'MDN JavaScript Guide',
    description: 'Official web documentation covering core JavaScript concepts.',
    category: 'documentation',
    provider: 'MDN Web Docs',
    url: 'https://developer.mozilla.org/en-US/docs/Web/JavaScript/Guide',
    relatedSkill: 'JavaScript',
    cost: 'free',
  },
  react: {
    title: 'React Official Documentation',
    description: 'Modern React guide with interactive examples for components, hooks, and state.',
    category: 'documentation',
    provider: 'React',
    url: 'https://react.dev/learn',
    relatedSkill: 'React',
    cost: 'free',
  },
  'node.js': {
    title: 'Node.js Official Guides',
    description: 'Core Node.js runtime guides for building backend services and APIs.',
    category: 'documentation',
    provider: 'Node.js',
    url: 'https://nodejs.org/en/learn/getting-started/introduction-to-nodejs',
    relatedSkill: 'Node.js',
    cost: 'free',
  },
  python: {
    title: 'The Python Tutorial',
    description: 'Official introductory tutorial covering Python syntax and standard library.',
    category: 'documentation',
    provider: 'Python Software Foundation',
    url: 'https://docs.python.org/3/tutorial/',
    relatedSkill: 'Python',
    cost: 'free',
  },
  postgresql: {
    title: 'PostgreSQL Documentation',
    description: 'Official reference and tutorial for SQL queries, indexing, and schema design.',
    category: 'documentation',
    provider: 'PostgreSQL',
    url: 'https://www.postgresql.org/docs/current/tutorial.html',
    relatedSkill: 'PostgreSQL',
    cost: 'free',
  },
  docker: {
    title: 'Docker Get Started',
    description: 'Official guide to containerizing applications with Docker.',
    category: 'documentation',
    provider: 'Docker',
    url: 'https://docs.docker.com/get-started/',
    relatedSkill: 'Docker',
    cost: 'free',
  },
  git: {
    title: 'Pro Git Book',
    description: 'Free official Git documentation covering branching, rebasing, and workflows.',
    category: 'documentation',
    provider: 'Git',
    url: 'https://git-scm.com/book/en/v2',
    relatedSkill: 'Git',
    cost: 'free',
  },
};

function getResourcesForSkill(skill: string): LearningResource[] {
  const doc = OFFICIAL_DOCS_BY_SKILL[skill.trim().toLowerCase()];
  return doc ? [doc] : [];
}

export function generateLearningRoadmap(gap: SkillGapResult, targetGoal?: string): GeneratedRoadmap {
  const goal = (targetGoal?.trim() || gap.targetLabel).slice(0, 200);
  const milestones: GeneratedMilestone[] = [];
  let orderIndex = 0;

  const foundationalMissing = gap.missingSkills.filter((s) => s.foundational);
  const coreMissing = gap.missingSkills.filter((s) => !s.foundational);

  // Skills that won't fit under the milestone caps are reported as truncated.
  const coveredMissing = new Set([
    ...foundationalMissing.slice(0, 4),
    ...coreMissing.slice(0, 5),
  ].map((s) => s.skill));
  const truncatedMissing = gap.missingSkills
    .filter((s) => !coveredMissing.has(s.skill))
    .map((s) => s.skill);
  const coveredPartial = new Set(gap.partialSkills.slice(0, 4).map((s) => s.skill));
  const truncatedPartial = gap.partialSkills
    .filter((s) => !coveredPartial.has(s.skill))
    .map((s) => s.skill);
  const truncatedSkills = [...truncatedMissing, ...truncatedPartial];

  // Phase 1 – Foundations (only if foundational skills are missing or beginner)
  for (const item of foundationalMissing.slice(0, 4)) {
    milestones.push({
      title: `Build Foundations in ${item.skill}`,
      description: item.reason,
      phase: 'Phase 1 – Foundations',
      topics: [`${item.skill} core syntax and concepts`, 'Common patterns and best practices', 'Debugging fundamentals'],
      exercises: [`Complete a small guided exercise using ${item.skill}`, `Write a minimal working example from scratch`],
      estimatedDuration: '3 hours',
      orderIndex: orderIndex++,
      resources: getResourcesForSkill(item.skill),
      completionCriteria: `You can build and explain a small standalone example using ${item.skill}.`,
    });
  }

  // Phase 2 – Core Technologies
  for (const item of coreMissing.slice(0, 5)) {
    milestones.push({
      title: `Learn Core ${item.skill}`,
      description: item.reason,
      phase: 'Phase 2 – Core Technologies',
      topics: [`${item.skill} architecture and setup`, 'Integration with your existing stack', 'Error handling'],
      exercises: [`Set up a starter project integrating ${item.skill}`, `Implement one core feature end-to-end`],
      estimatedDuration: '4 hours',
      orderIndex: orderIndex++,
      resources: getResourcesForSkill(item.skill),
      completionCriteria: `You have a working starter module using ${item.skill}.`,
    });
  }

  // Phase 3 – Practical Application (for partially covered skills)
  for (const item of gap.partialSkills.slice(0, 4)) {
    milestones.push({
      title: `Strengthen ${item.skill} Through Practice`,
      description: item.reason,
      phase: 'Phase 3 – Practical Application',
      topics: [`Intermediate ${item.skill} patterns`, 'Testing and edge cases'],
      exercises: [`Refactor an existing snippet or build a mini-feature in ${item.skill}`],
      estimatedDuration: '2 hours',
      orderIndex: orderIndex++,
      resources: getResourcesForSkill(item.skill),
      completionCriteria: `You can confidently implement and debug intermediate ${item.skill} features.`,
    });
  }

  // Phase 4 – Hackathon Preparation
  if (milestones.length > 0 || gap.matchedSkills.length > 0) {
    milestones.push({
      title: `Hackathon Preparation for ${gap.targetLabel}`,
      description: 'Combine your existing and newly learned skills into a quick prototype plan.',
      phase: 'Phase 4 – Hackathon Preparation',
      topics: ['MVP scoping', 'Architecture sketch', 'Demo storytelling'],
      exercises: ['Draft a 24-hour MVP scope using your target stack', 'Set up a reusable starter repository'],
      estimatedDuration: '2 hours',
      orderIndex: orderIndex++,
      resources: [],
      completionCriteria: 'You have a scoped MVP plan and a clean starter setup ready for the event.',
    });
  }

  return {
    title: `Learning Roadmap: ${gap.targetLabel}`,
    description: gap.summary,
    targetGoal: goal,
    generationMode: 'deterministic_fallback',
    milestones,
    truncatedSkills,
  };
}
