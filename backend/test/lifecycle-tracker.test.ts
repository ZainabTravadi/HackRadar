import assert from 'node:assert/strict';
import { buildLifecycleSummary, classifyStageCategory, isValidLifecycleStage } from '../src/lifecycle/engine';

export function runLifecycleTrackerTests() {
  assert.equal(isValidLifecycleStage('development'), true);
  assert.equal(isValidLifecycleStage('unknown_stage'), false);

  assert.equal(classifyStageCategory('development'), 'active');
  assert.equal(classifyStageCategory('submitted'), 'completed');
  assert.equal(classifyStageCategory('withdrawn'), 'withdrawn');

  const summary = buildLifecycleSummary([
    {
      id: '1',
      hackathonId: 'h1',
      title: 'Hack 1',
      stage: 'development',
      milestones: [
        { id: 'm1', title: 'Setup', completed: true },
        { id: 'm2', title: 'Build', completed: false },
      ],
    },
    {
      id: '2',
      hackathonId: 'h2',
      title: 'Hack 2',
      stage: 'winner',
      milestones: [{ id: 'm3', title: 'Submit', completed: true }],
    },
    {
      id: '3',
      hackathonId: 'h3',
      title: 'Hack 3',
      stage: 'withdrawn',
      milestones: [],
    },
  ]);

  assert.equal(summary.overview.totalTracked, 3);
  assert.equal(summary.overview.active, 1);
  assert.equal(summary.overview.submitted, 1);
  assert.equal(summary.overview.finalOutcomes, 1);
  assert.equal(summary.overview.withdrawn, 1);
  assert.equal(summary.opportunities[0].milestoneProgressPercentage, 50);
  assert.equal(summary.opportunities[1].milestoneProgressPercentage, 100);
  assert.equal(summary.opportunities[2].milestoneProgressPercentage, 0);
}
