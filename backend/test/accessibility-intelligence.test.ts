import assert from 'node:assert/strict';
import { evaluateAccessibility } from '../src/accessibility/engine';

export function runAccessibilityIntelligenceTests() {
  const report = evaluateAccessibility(
    ['Wheelchair-accessible entrance', 'Live captions', 'Remote participation', 'Quiet space'],
    [
      {
        key: 'wheelchair_entrance',
        label: 'Wheelchair-accessible entrance',
        category: 'physical',
        available: true,
        verificationStatus: 'organizer_verified',
        source: 'Venue page',
      },
      {
        key: 'remote_participation',
        label: 'Remote participation',
        category: 'participation_flexibility',
        available: true,
        verificationStatus: 'organizer_claimed',
        source: 'FAQ',
      },
      {
        key: 'quiet_space',
        label: 'Quiet space',
        category: 'additional',
        available: false,
        verificationStatus: 'organizer_verified',
        source: 'Organizer reply',
      },
    ]
  );

  // 3 of 5 categories have recorded claims => 60% completeness
  assert.equal(report.completenessPercentage, 60);

  const wheelchair = report.matches.find((m) => m.requirement === 'Wheelchair-accessible entrance');
  assert.equal(wheelchair?.status, 'confirmed_available');

  const captions = report.matches.find((m) => m.requirement === 'Live captions');
  assert.equal(captions?.status, 'information_missing');

  const remote = report.matches.find((m) => m.requirement === 'Remote participation');
  assert.equal(remote?.status, 'potentially_available');

  const quiet = report.matches.find((m) => m.requirement === 'Quiet space');
  assert.equal(quiet?.status, 'confirmed_unavailable');
}
