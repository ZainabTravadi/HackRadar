import assert from 'node:assert/strict';
import { calculateAchievements } from '../src/analytics/achievements';

export function runPersonalAnalyticsTests() {
  // 1. Empty history yields no achievements
  assert.deepEqual(calculateAchievements([], []), []);

  // 2. Participation + consecutive months + verified finalist & winner
  const participations = [
    { status: 'completed', registeredAt: new Date('2026-01-01T00:00:00Z'), participatedAt: new Date('2026-01-10T00:00:00Z') },
    { status: 'completed', registeredAt: new Date('2026-02-01T00:00:00Z'), participatedAt: new Date('2026-02-15T00:00:00Z') },
  ];
  const submissions = [
    {
      status: 'winner',
      submittedAt: new Date('2026-01-12T00:00:00Z'),
      isFinalist: true,
      awardTitle: 'Best AI Hack',
      isVerified: true,
    },
    {
      status: 'submitted',
      submittedAt: new Date('2026-02-16T00:00:00Z'),
      isFinalist: false,
      awardTitle: null,
      isVerified: false,
    },
  ];

  const achievements = calculateAchievements(participations, submissions);
  const ids = achievements.map((a) => a.id);

  assert.ok(ids.includes('first_step'));
  assert.ok(ids.includes('builder'));
  assert.ok(ids.includes('finalist'));
  assert.ok(ids.includes('winner'));
  assert.ok(ids.includes('consistent'));
  // No duplicates
  assert.equal(ids.length, new Set(ids).size);

  // 3. Unverified finalist/winner must NOT trigger verified recognition achievements
  const unverified = calculateAchievements(
    participations,
    [
      {
        status: 'winner',
        submittedAt: new Date('2026-01-12T00:00:00Z'),
        isFinalist: true,
        awardTitle: 'Self-reported Prize',
        isVerified: false,
      },
    ]
  );
  const unverifiedIds = unverified.map((a) => a.id);
  assert.ok(!unverifiedIds.includes('finalist'));
  assert.ok(!unverifiedIds.includes('winner'));

  // Draft projects are not submissions and must not earn submission achievements.
  assert.deepEqual(calculateAchievements([], [{
    status: 'draft',
    submittedAt: new Date('2026-03-01T00:00:00Z'),
    isFinalist: false,
    awardTitle: null,
    isVerified: false,
  }]), []);
}

runPersonalAnalyticsTests();
