import assert from 'node:assert/strict';
import { calculateReadiness } from '../src/auditor/readiness';
import { parseGitHubRepoUrl } from '../src/auditor/githubAuditor';

export function runSubmissionAuditorTests() {
  // 1. Safe GitHub URL parsing (rejects non-GitHub hosts / SSRF attempts)
  assert.deepEqual(parseGitHubRepoUrl('https://github.com/ZainabTravadi/HackRadar'), {
    owner: 'ZainabTravadi',
    repo: 'HackRadar',
  });
  assert.equal(parseGitHubRepoUrl('https://github.com/ZainabTravadi/HackRadar.git')?.repo, 'HackRadar');
  assert.equal(parseGitHubRepoUrl('http://127.0.0.1:3000/owner/repo'), null);
  assert.equal(parseGitHubRepoUrl('https://evil.example/owner/repo'), null);
  assert.equal(parseGitHubRepoUrl('https://user:pass@github.com/owner/repo'), null);

  // 2. Empty checklist returns 0 score
  const empty = calculateReadiness([]);
  assert.equal(empty.readinessScore, 0);

  // 3. Unverified completed mandatory item gets partial credit (50%), not 100%
  const unverified = calculateReadiness([
    { title: 'README', isMandatory: true, status: 'completed', verificationStatus: 'unverified' },
  ]);
  assert.equal(unverified.mandatoryCompleted, 1);
  assert.equal(unverified.mandatoryVerified, 0);
  // mandatoryScore = 50 (weight 0.8 = 40), optionalScore = 100 (weight 0.2 = 20) => 60
  assert.equal(unverified.readinessScore, 60);

  // 4. All verified items return 100
  const verified = calculateReadiness([
    { title: 'Repo', isMandatory: true, status: 'completed', verificationStatus: 'passed' },
    { title: 'Demo Video', isMandatory: false, status: 'completed', verificationStatus: 'passed' },
  ]);
  assert.equal(verified.readinessScore, 100);
  assert.equal(verified.unverifiedCount, 0);

  // 5. Failed check receives 0 credit
  const failed = calculateReadiness([
    { title: 'Repo', isMandatory: true, status: 'completed', verificationStatus: 'failed' },
  ]);
  assert.equal(failed.failedCount, 1);
  assert.equal(failed.mandatoryVerified, 0);
}
