import assert from 'node:assert/strict';
import { analyzeTeamWorkload } from '../src/workload/engine';

export function runWorkloadIntelligenceTests() {
  const report = analyzeTeamWorkload(
    [
      { id: 'm1', name: 'Alice', availableHours: 10, skills: ['React', 'TypeScript'] },
      { id: 'm2', name: 'Bob', availableHours: 16, skills: ['Node.js', 'PostgreSQL'] },
    ],
    [
      { id: 't1', title: 'UI Build', status: 'in_progress', priority: 'high', estimatedHours: 14, assigneeId: 'm1', requiredSkills: ['React'], dependsOn: [] },
      { id: 't2', title: 'API Setup', status: 'todo', priority: 'critical', estimatedHours: 6, assigneeId: null, requiredSkills: ['Node.js'], dependsOn: [] },
      { id: 't3', title: 'Auth Bug', status: 'blocked', priority: 'medium', estimatedHours: 2, assigneeId: 'm2', requiredSkills: ['Node.js'], dependsOn: ['t2'] },
    ]
  );

  // Alice is overloaded (14/10 = 140%)
  const alice = report.members.find((m) => m.memberId === 'm1');
  assert.equal(alice?.utilizationPercentage, 140);
  assert.ok(report.imbalances.some((i) => i.id === 'overload-m1' && i.severity === 'high'));

  // Bob is underutilized (2/16 = 13%) while Alice is near/over capacity
  assert.ok(report.imbalances.some((i) => i.id === 'underutilized-m2'));

  // Unassigned critical task flagged + skill-based recommendation points to Bob
  assert.ok(report.imbalances.some((i) => i.id === 'unassigned-t2'));
  assert.equal(report.allocations[0].recommendedMemberId, 'm2');

  // Blocked task flagged
  assert.ok(report.imbalances.some((i) => i.id === 'blocked-t3'));
}
