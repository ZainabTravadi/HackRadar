import assert from 'node:assert/strict';
import { simulateIdeaFeasibility } from '../src/feasibility/engine';

export function runFeasibilitySimulatorTests() {
  // 1. Well-scoped idea with matching team skills scores high
  const feasible = simulateIdeaFeasibility({
    title: 'HackFinder Lite',
    problemStatement: 'Students miss deadlines.',
    solution: 'Clean web app for reminders.',
    coreFeatures: ['Auth', 'Alerts', 'Search'],
    durationHours: 48,
    teamSize: 3,
    teamSkills: ['TypeScript', 'React', 'PostgreSQL'],
    preferredStack: ['TypeScript', 'React', 'PostgreSQL'],
    externalApis: [],
    hasDatasets: true,
    budgetUsd: 50,
  });
  assert.equal(feasible.verdict, 'high');
  assert.equal(feasible.timeline.fitsInDuration, true);
  assert.equal(feasible.teamCapability.missingStackSkills.length, 0);
  assert.equal(feasible.mvpScope[0].tier, 'must_have');
  assert.deepEqual(feasible.identifiedRequirements, [
    'Core feature: Auth',
    'Core feature: Alerts',
    'Core feature: Search',
    'Technology: TypeScript',
    'Technology: React',
    'Technology: PostgreSQL',
    'Dataset access confirmed',
  ]);
  assert.deepEqual(feasible.dependencies, ['Budgeted paid services']);

  // 2. What-if recalculation: shrinking duration & adding APIs reduces score and adds risks
  const constrained = simulateIdeaFeasibility({
    title: 'HackFinder Lite',
    problemStatement: 'Students miss deadlines.',
    solution: 'AI-powered RAG platform.',
    coreFeatures: ['Auth', 'Alerts', 'Search', 'RAG', 'Billing', 'Analytics', 'Mobile'],
    durationHours: 8,
    teamSize: 1,
    teamSkills: ['HTML'],
    preferredStack: ['TypeScript', 'Python', 'Kubernetes'],
    externalApis: ['OpenAI', 'Stripe', 'Twilio'],
    hasDatasets: false,
    budgetUsd: 0,
  });
  assert.ok(constrained.overallScore < feasible.overallScore);
  assert.equal(constrained.timeline.fitsInDuration, false);
  assert.ok(constrained.risks.some((r) => r.id === 'schedule-overrun'));
  assert.ok(constrained.risks.some((r) => r.id === 'external-api'));
  assert.ok(constrained.risks.some((r) => r.id === 'skill-gap'));
  assert.ok(constrained.risks.some((r) => r.id === 'missing-datasets'));
  assert.ok(constrained.mvpScope.some((m) => m.tier === 'out_of_scope'));
  assert.deepEqual(constrained.dependencies, [
    'External API: OpenAI',
    'External API: Stripe',
    'External API: Twilio',
    'Dataset availability',
    'No paid-service budget',
  ]);
}
