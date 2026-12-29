import assert from 'node:assert/strict';
import {
  classifyPolicySeverity,
  diffPolicySnapshots,
  hashPolicyFields,
} from '../src/policyMonitor/diffEngine';

export function runPolicyMonitorTests() {
  // 1. Deterministic content hashing normalizes whitespace & key order
  const h1 = hashPolicyFields({ eligibility: 'Open to all', team_size: '1-4' });
  const h2 = hashPolicyFields({ team_size: ' 1-4 ', eligibility: 'Open   to all' });
  assert.equal(h1, h2);

  // 2. Unchanged snapshot produces no diffs
  const unchanged = diffPolicySnapshots(
    { submission_deadline: '2026-06-01', team_size: '2-4' },
    { submission_deadline: '2026-06-01', team_size: '2-4' }
  );
  assert.equal(unchanged.length, 0);

  // 3. Modified, added, and removed detection + severity classification
  const diffs = diffPolicySnapshots(
    {
      submission_deadline: '2026-06-01',
      eligibility: 'Students only',
      prize_distribution: '$10,000',
    },
    {
      submission_deadline: '2026-06-15',
      deliverables: 'GitHub repo + 3 min video',
      prize_distribution: null,
    }
  );

  const deadlineChange = diffs.find((d) => d.category === 'submission_deadline');
  assert.ok(deadlineChange);
  assert.equal(deadlineChange.changeType, 'modified');
  assert.equal(deadlineChange.severity, 'critical');

  const eligibilityChange = diffs.find((d) => d.category === 'eligibility');
  assert.ok(eligibilityChange);
  assert.equal(eligibilityChange.changeType, 'removed');
  assert.equal(eligibilityChange.severity, 'critical');

  const deliverablesChange = diffs.find((d) => d.category === 'deliverables');
  assert.ok(deliverablesChange);
  assert.equal(deliverablesChange.changeType, 'added');
  assert.equal(deliverablesChange.severity, 'high');

  const prizeChange = diffs.find((d) => d.category === 'prize_distribution');
  assert.ok(prizeChange);
  assert.equal(prizeChange.changeType, 'removed');
  assert.equal(prizeChange.severity, 'medium');

  // 4. Configurable severity override
  assert.equal(classifyPolicySeverity('prize_distribution', { prize_distribution: 'critical' }), 'critical');
}
