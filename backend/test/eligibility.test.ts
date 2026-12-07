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
assert.equal(parseUnstopPayload({
  data: [{ id: 4, title: 'Explicit event', public_url: 'hackathons/explicit-event', eligibility: 'student_only' }],
})[0].eligibility, 'student_only');

const studentFilters = [
  { type: 'eligible', name: 'Engineering Students' },
  { type: 'eligible', name: 'Undergraduate' },
];
const [studentEvent] = parseUnstopPayload({
  data: [{ id: 2, title: 'Student event', public_url: 'hackathons/student-event', filters: studentFilters }],
});
assert.equal(studentEvent.eligibility, 'student_only');

const [mixedAudienceEvent] = parseUnstopPayload({
  data: [{
    id: 3,
    title: 'Mixed audience event',
    public_url: 'hackathons/mixed-event',
    filters: [...studentFilters, { type: 'eligible', name: 'Experienced Professionals' }],
  }],
});
assert.equal(mixedAudienceEvent.eligibility, 'unknown');
const [incompleteEligibilityEvent] = parseUnstopPayload({
  data: [{
    id: 5,
    title: 'Incomplete eligibility event',
    public_url: 'hackathons/incomplete-event',
    filters: [...studentFilters, { type: 'eligible' }],
  }],
});
assert.equal(incompleteEligibilityEvent.eligibility, 'unknown');
console.log('Eligibility tests passed.');
