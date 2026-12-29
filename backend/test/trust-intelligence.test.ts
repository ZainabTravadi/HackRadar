import assert from 'node:assert/strict';
import { assessEventTrust } from '../src/trust/engine';
import { analyzeRegistrationUrl } from '../src/trust/urlSafety';

export function runTrustIntelligenceTests() {
  // 1. SSRF protection blocks loopback & private hosts
  const localhost = analyzeRegistrationUrl('http://127.0.0.1:8080/register');
  assert.equal(localhost.valid, false);
  assert.equal(localhost.isBlockedIpOrHost, true);

  const privateIp = analyzeRegistrationUrl('http://192.168.1.10/form');
  assert.equal(privateIp.valid, false);
  assert.equal(privateIp.isBlockedIpOrHost, true);

  const validHttps = analyzeRegistrationUrl('https://hackradar.example/register');
  assert.equal(validHttps.valid, true);
  assert.equal(validHttps.usesHttps, true);

  // 2. Domain mismatch detection between organizer website and registration URL
  const mismatch = assessEventTrust({
    eventTitle: 'Global Hack',
    organizerName: 'Example Org',
    organizerWebsite: 'https://example.org',
    contactEmail: 'hello@example.org',
    registrationUrl: 'https://other-site.com/apply',
    hasPublishedRules: true,
    hasPrizeDetails: true,
    hasEligibility: true,
    hasFeeDisclosure: true,
    hasSponsorEvidence: true,
  });
  assert.ok(mismatch.signals.some((s) => s.id === 'domain-mismatch'));
  assert.ok(mismatch.disclaimer.toLowerCase().includes('does not guarantee legitimacy'));

  // 3. Limited evidence does NOT label an event as fraudulent
  const limited = assessEventTrust({
    eventTitle: 'Small Campus Hack',
    hasPublishedRules: false,
    hasPrizeDetails: false,
    hasEligibility: false,
    hasFeeDisclosure: false,
    hasSponsorEvidence: false,
  });
  assert.equal(limited.assessmentLabel, 'limited_evidence');
  assert.ok(limited.missingEvidence.length >= 4);
}
