import assert from 'node:assert/strict';
import { normalize, normalizeEligibility } from '../src/pipeline/normalizer';
import { parseUnstopPayload } from '../src/crawler/adapters/unstop/parser';

for (const [label, expected] of [
  ['Open to all', 'open'], ['Students only', 'student_only'],
  ['Invitation only', 'invite_only'], ['Regional only', 'regional'],
  ['Students and professionals', 'unknown'], [undefined, 'unknown'],
  [{ label: 'Students only' }, 'unknown'],
] as const) {
  const [event] = parseUnstopPayload({ data: [{ id: 1, title: 'Example hackathon', public_url: 'hackathons/example', eligibility: label }] });
  assert.equal(event.eligibility, expected);
  assert.equal(normalize(event).eligibility, expected);
}
assert.equal(normalizeEligibility('invalid'), 'unknown');
assert.equal(normalizeEligibility(undefined), 'unknown');
console.log('Eligibility tests passed.');
