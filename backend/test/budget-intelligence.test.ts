import assert from 'node:assert/strict';
import { estimateParticipationBudget } from '../src/budget/engine';

export function runBudgetIntelligenceTests() {
  // 1. Online event within budget
  const online = estimateParticipationBudget({
    eventTitle: 'Online Hack',
    format: 'online',
    currency: 'USD',
    maxBudget: 100,
    expenses: [
      { category: 'registration', amount: 0, currency: 'USD', mandatory: true, status: 'verified' },
      { category: 'cloud', amount: 25, currency: 'USD', mandatory: false, status: 'estimated' },
    ],
    mealsProvided: false,
    accommodationProvided: false,
    travelCovered: false,
  });
  assert.equal(online.feasibilityStatus, 'within_budget');
  assert.equal(online.knownGrandTotal, 25);
  assert.equal(online.hiddenCostWarnings.length, 0);

  // 2. Offline event with missing travel/lodging/meals => insufficient_cost_information
  const offlineIncomplete = estimateParticipationBudget({
    eventTitle: 'City Hack',
    format: 'in_person',
    currency: 'USD',
    maxBudget: 200,
    expenses: [
      { category: 'registration', amount: 10, currency: 'USD', mandatory: true, status: 'verified' },
    ],
    mealsProvided: false,
    accommodationProvided: false,
    travelCovered: false,
  });
  assert.equal(offlineIncomplete.feasibilityStatus, 'insufficient_cost_information');
  assert.equal(offlineIncomplete.hiddenCostWarnings.length, 3);

  // 3. Over budget => budget_stretch
  const over = estimateParticipationBudget({
    eventTitle: 'Online Hack',
    format: 'online',
    currency: 'USD',
    maxBudget: 50,
    expenses: [
      { category: 'cloud', amount: 80, currency: 'USD', mandatory: true, status: 'estimated' },
    ],
    mealsProvided: false,
    accommodationProvided: false,
    travelCovered: false,
  });
  assert.equal(over.feasibilityStatus, 'budget_stretch');
  assert.equal(over.remainingBudget, -30);
}
