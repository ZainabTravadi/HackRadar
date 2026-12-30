import assert from 'node:assert/strict';
import { evaluateOpportunities } from '../src/decision/engine';

export function runDecisionIntelligenceTests() {
  const profile = {
    skills: ['React', 'TypeScript'],
    domains: ['AI'],
    experienceLevel: 'intermediate' as const,
    preferredFormat: 'online' as const,
    isStudent: false,
    availableHours: 24,
  };

  const results = evaluateOpportunities(profile, [
    {
      id: 'strong',
      title: 'AI Web Hack',
      themes: ['AI'],
      requiredSkills: ['React', 'TypeScript'],
      format: 'online',
      eligibility: 'open',
      experienceLevel: 'open',
      estimatedHours: 20,
    },
    {
      id: 'mismatch',
      title: 'Student Only Hack',
      themes: ['AI'],
      requiredSkills: ['React'],
      format: 'online',
      eligibility: 'student_only',
      experienceLevel: 'open',
      estimatedHours: 16,
    },
    {
      id: 'incomplete',
      title: 'Sparse Event',
      themes: [],
      requiredSkills: [],
    },
  ]);

  const strong = results.find((r) => r.hackathonId === 'strong');
  assert.equal(strong?.category, 'strong_match');
  assert.equal(strong?.eligibilityStatus, 'confirmed_compatible');
  assert.equal(strong?.dataCoveragePercentage, 100);

  const mismatch = results.find((r) => r.hackathonId === 'mismatch');
  assert.equal(mismatch?.eligibilityStatus, 'potential_mismatch');
  assert.equal(mismatch?.category, 'low_compatibility');

  const incomplete = results.find((r) => r.hackathonId === 'incomplete');
  assert.equal(incomplete?.category, 'needs_verification');
  assert.ok((incomplete?.missingInformation.length ?? 0) >= 4);
}
