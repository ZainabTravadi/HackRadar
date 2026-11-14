import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { isMaintainerBearer } from '../src/utils/maintainerAuth';
import { logPrivacySafeFailure } from '../src/utils/safeLog';

assert.equal(isMaintainerBearer(undefined, 'secret'), false);
assert.equal(isMaintainerBearer('Bearer secret', ''), false);
assert.equal(isMaintainerBearer('Bearer secret', 'secret'), true);
assert.equal(isMaintainerBearer('Bearer shared', 'shared', 'shared'), false);
assert.equal(isMaintainerBearer('secret', 'secret'), false);
assert.equal(isMaintainerBearer('Bearer wrong', 'secret'), false);

let written = '';
const originalError = console.error;
try {
  console.error = (message?: unknown) => { written = String(message); };
  logPrivacySafeFailure('initiative_notification_failed');
} finally {
  console.error = originalError;
}
assert.deepEqual(JSON.parse(written), { event: 'initiative_notification_failed' });
assert.doesNotMatch(written, /email|secret|message|stack|error/i);
const rootFile = (path: string) => readFileSync(resolve(process.cwd(), '..', path), 'utf8');
const contributing = rootFile('CONTRIBUTING.md');
const pullRequestTemplate = rootFile('.github/PULL_REQUEST_TEMPLATE.md');
const license = rootFile('LICENSE');
assert.match(contributing, /MIT is HackRadar's standard license/i);
assert.match(pullRequestTemplate, /I confirm that I have the right to submit this contribution and agree that my contribution may be distributed as part of HackRadar under the MIT License\./);
assert.match(license, /Historical contributions identified in[\s\S]*excluded/);
assert.match(contributing, /does not license third-party material, user data, listings, or assets/);
console.log('Maintainer authentication and privacy-safe logging tests passed');
