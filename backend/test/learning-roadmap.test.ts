import assert from 'node:assert/strict';
import { analyzeSkillGaps } from '../src/learning/analyzer';
import { generateLearningRoadmap } from '../src/learning/roadmapGenerator';
import { calculateRoadmapProgress } from '../src/learning/service';

export function runLearningRoadmapTests() {
  // 1. Skill gap analysis: matched, partial, missing, foundational ordering
  const gap = analyzeSkillGaps(
    [
      { skillName: 'React', category: 'framework', proficiencyLevel: 'intermediate', evidenceSource: 'declared' },
      { skillName: 'TypeScript', category: 'language', proficiencyLevel: 'beginner', evidenceSource: 'declared' },
    ],
    {
      targetType: 'goal',
      targetLabel: 'Build Full-Stack App',
      requiredSkills: ['React', 'TypeScript', 'PostgreSQL', 'SQL'],
    }
  );
  assert.deepEqual(gap.matchedSkills, ['React']);
  assert.equal(gap.partialSkills.length, 1);
  assert.equal(gap.partialSkills[0].skill, 'TypeScript');
  assert.equal(gap.missingSkills.length, 2);
  // SQL is foundational so it should be ordered before PostgreSQL
  assert.equal(gap.missingSkills[0].skill, 'SQL');
  assert.equal(gap.missingSkills[0].foundational, true);

  // 2. Incomplete hackathon requirements must be flagged explicitly
  const incompleteHack = analyzeSkillGaps([], {
    targetType: 'hackathon',
    targetId: 'hack-1',
    targetLabel: 'Mystery Hackathon',
    hackathonThemes: [],
  });
  assert.equal(incompleteHack.requirementsIncomplete, true);
  assert.equal(incompleteHack.missingSkills.length, 0);
  assert.ok(incompleteHack.incompleteReason);

  // Themes drive the analysis when no explicit target skills are given (#363)
  const themedHack = analyzeSkillGaps([], {
    targetType: 'hackathon',
    targetId: 'h-1',
    targetLabel: 'Themed Hackathon',
    hackathonThemes: ['AI', 'Blockchain'],
  });
  assert.ok(themedHack.requirementsIncomplete);
  assert.deepEqual(
    themedHack.missingSkills.map((s) => s.skill).sort(),
    ['ai', 'blockchain'],
  );

  // 3. Deterministic roadmap generation with verified official docs
  const roadmap = generateLearningRoadmap(gap, 'Full-Stack Readiness');
  assert.equal(roadmap.generationMode, 'deterministic_fallback');
  assert.ok(roadmap.milestones.length >= 3);
  assert.ok(roadmap.milestones.some((m) => m.phase === 'Phase 1 – Foundations'));
  assert.ok(roadmap.milestones.some((m) => m.phase === 'Phase 4 – Hackathon Preparation'));

  // 3b. Generation truncates missing skills and reports them (#364)
  const gapSix = analyzeSkillGaps([], {
    targetType: 'goal',
    targetLabel: 'Systems programming',
    requiredSkills: ['Rust', 'Go', 'Kubernetes', 'Terraform', 'Kafka', 'Redis'],
  });
  const roadSix = generateLearningRoadmap(gapSix, 'Systems');
  assert.equal(roadSix.milestones.filter((m) => m.phase === 'Phase 2 – Core Technologies').length, 5);
  assert.ok(roadSix.truncatedSkills, 'truncatedSkills must be reported');
  assert.ok(roadSix.truncatedSkills!.includes('Redis'), `expected redis truncated, got ${roadSix.truncatedSkills}`);

  // 4. Progress percentage calculation
  const progress = calculateRoadmapProgress([
    { status: 'completed' },
    { status: 'completed' },
    { status: 'in_progress' },
    { status: 'not_started' },
  ]);
  assert.equal(progress.total, 4);
  assert.equal(progress.completed, 2);
  assert.equal(progress.inProgress, 1);
  assert.equal(progress.remaining, 2);
  assert.equal(progress.completionPercentage, 50);

  const emptyProgress = calculateRoadmapProgress([]);
  assert.equal(emptyProgress.completionPercentage, 0);
}
