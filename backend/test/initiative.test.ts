import assert from 'assert';
import { validateApplicationPayload } from '../src/validators/initiative';

function shouldThrow(fn: () => any, msgContains?: string) {
  try { fn(); } catch (e: any) { if (!msgContains || String(e.message).includes(msgContains)) return; throw e; }
  throw new Error('Expected function to throw');
}

// Valid payload
const valid = {
  email: 'alice@example.com',
  githubUsername: 'alice',
  contributionAreas: ['engineering','documentation'],
  experienceLevel: 'Intermediate',
  availability: '1-3 hours/week',
  contributionTypes: ['Fix issues'],
  motivation: 'I want to help.',
  privacyAcknowledged: true,
};

// Tests
(function run() {
  // validate success
  const c = validateApplicationPayload(valid);
  assert.strictEqual(c.email, 'alice@example.com');
  assert.strictEqual('name' in c, false);
  assert.strictEqual('linkedinUrl' in c, false);

  // invalid email
  shouldThrow(() => validateApplicationPayload({ ...valid, email: 'not-an-email' }), 'Valid email');

  // invalid contribution area
  shouldThrow(() => validateApplicationPayload({ ...valid, contributionAreas: ['notarealarea'] }), 'Invalid contribution area');

  // empty contribution array
  shouldThrow(() => validateApplicationPayload({ ...valid, contributionAreas: [] }), 'At least one contribution area');

  // invalid experience level
  shouldThrow(() => validateApplicationPayload({ ...valid, experienceLevel: 'Expert' }), 'Invalid experience level');

  // invalid availability
  shouldThrow(() => validateApplicationPayload({ ...valid, availability: 'All day' }), 'Invalid availability');

  // too long motivation
  shouldThrow(() => validateApplicationPayload({ ...valid, motivation: 'a'.repeat(5000) }), 'Motivation too long');

  // client-supplied status should be rejected
  shouldThrow(() => validateApplicationPayload({ ...valid, status: 'accepted' }), 'Client may not set status');

  // Consent notice must be acknowledged on the server.
  shouldThrow(() => validateApplicationPayload({ ...valid, privacyAcknowledged: false }), 'Privacy notice acknowledgement');

  console.log('All initiative validator tests passed');
})();
