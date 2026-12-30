import assert from 'node:assert/strict';
import { analyzeScheduleAndCapacity } from '../src/planner/engine';

export function runCapacityPlannerTests() {
  // 1. Non-overlapping manageable schedule
  const ok = analyzeScheduleAndCapacity(
    [
      { id: '1', title: 'Hack A', startDate: '2026-05-01', endDate: '2026-05-02', submissionDeadline: '2026-05-02T18:00:00Z', estimatedHours: 10 },
      { id: '2', title: 'Hack B', startDate: '2026-05-20', endDate: '2026-05-22', submissionDeadline: '2026-05-22T18:00:00Z', estimatedHours: 8 },
    ],
    { hoursPerDay: 4, daysPerWeek: 5, maxSimultaneousCommitments: 2, deadlineWarningDays: 3 }
  );
  assert.equal(ok.status, 'manageable');
  assert.equal(ok.collisions.length, 0);

  // 2. Identical deadlines & overlapping windows => scheduling_conflict
  const conflict = analyzeScheduleAndCapacity(
    [
      { id: '1', title: 'Hack A', startDate: '2026-05-01', endDate: '2026-05-03', submissionDeadline: '2026-05-03T18:00:00Z', estimatedHours: 15 },
      { id: '2', title: 'Hack B', startDate: '2026-05-02', endDate: '2026-05-04', submissionDeadline: '2026-05-03T18:00:00Z', estimatedHours: 15 },
    ],
    { hoursPerDay: 4, daysPerWeek: 5, maxSimultaneousCommitments: 2, deadlineWarningDays: 3 }
  );
  assert.equal(conflict.status, 'scheduling_conflict');
  assert.ok(conflict.collisions.some((c) => c.type === 'window_overlap'));
  assert.ok(conflict.collisions.some((c) => c.type === 'identical_deadline'));

  // 3. Missing dates are flagged as incomplete events
  const missing = analyzeScheduleAndCapacity(
    [{ id: '3', title: 'Mystery Hack', estimatedHours: 5 }],
    { hoursPerDay: 4, daysPerWeek: 5, maxSimultaneousCommitments: 2, deadlineWarningDays: 3 }
  );
  assert.equal(missing.incompleteEvents.length, 1);
  assert.equal(missing.incompleteEvents[0].id, '3');
}
