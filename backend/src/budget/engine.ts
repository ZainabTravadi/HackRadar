import type {
  BudgetEstimateInput,
  BudgetEstimateReport,
  BudgetFeasibilityStatus,
  ExpenseCategory,
  HiddenCostWarning,
} from './types';

function roundMoney(value: number): number {
  return Math.round(value * 100) / 100;
}

export function estimateParticipationBudget(input: BudgetEstimateInput): BudgetEstimateReport {
  const hiddenCostWarnings: HiddenCostWarning[] = [];
  const optimizationTips: string[] = [];
  const eventDurationDays = Math.max(1, Math.min(30, Math.round(input.eventDurationDays ?? 1)));

  const knownMandatoryTotal = roundMoney(
    input.expenses
      .filter((e) => e.mandatory && e.amount !== null && e.status !== 'unknown')
      .reduce((sum, e) => sum + Math.max(0, e.amount!), 0)
  );

  const knownOptionalTotal = roundMoney(
    input.expenses
      .filter((e) => !e.mandatory && e.amount !== null && e.status !== 'unknown')
      .reduce((sum, e) => sum + Math.max(0, e.amount!), 0)
  );

  const knownGrandTotal = roundMoney(knownMandatoryTotal + knownOptionalTotal);
  const remainingBudget = roundMoney(input.maxBudget - knownGrandTotal);

  const unknownExpenses = input.expenses.filter((e) => e.amount === null || e.status === 'unknown');

  const categoryMap = new Map<ExpenseCategory, { amount: number | null; status: string }>();
  for (const item of input.expenses) {
    const prev = categoryMap.get(item.category);
    if (item.amount === null || item.status === 'unknown') {
      if (!prev) categoryMap.set(item.category, { amount: null, status: 'unknown' });
    } else {
      categoryMap.set(item.category, {
        amount: roundMoney((prev?.amount ?? 0) + Math.max(0, item.amount)),
        status: prev?.status === 'unknown' ? 'estimated' : item.status,
      });
    }
  }

  // Hidden cost detection for offline / hybrid events (never inventing prices)
  if (input.format === 'in_person' || input.format === 'hybrid') {
    if (!input.travelCovered && !categoryMap.has('transportation')) {
      hiddenCostWarnings.push({
        category: 'transportation',
        reason: 'Travel is not marked as covered and no transportation cost was entered.',
        verificationStatus: 'unknown',
        recommendedAction: 'Add your expected travel cost before committing to this event.',
      });
    }
    if (!input.accommodationProvided && !categoryMap.has('accommodation')) {
      hiddenCostWarnings.push({
        category: 'accommodation',
        reason: 'Accommodation is not provided and no lodging cost was entered.',
        verificationStatus: 'unknown',
        recommendedAction: 'Check venue lodging options and add an estimate if staying overnight.',
      });
    }
    if (!input.mealsProvided && !categoryMap.has('food')) {
      hiddenCostWarnings.push({
        category: 'food',
        reason: `Meals are not marked as provided and no food cost was entered for this ${eventDurationDays}-day event.`,
        verificationStatus: 'unknown',
        recommendedAction: 'Budget for meals during the hackathon window.',
      });
    }
  }

  if (input.format === 'online' || input.format === 'hybrid') {
    optimizationTips.push('Review free-tier limits on cloud hosting and APIs before incurring paid usage.');
  }
  if (input.format === 'in_person' || input.format === 'hybrid') {
    optimizationTips.push('Share accommodation or use economical transit where practical to lower participation cost.');
  }
  if (knownOptionalTotal > 0) {
    optimizationTips.push('Defer optional hardware/software expenses by reusing existing devices and open-source tools.');
  }

  let feasibilityStatus: BudgetFeasibilityStatus;
  let explanation: string;

  if (unknownExpenses.length > 0 || hiddenCostWarnings.length > 0) {
    feasibilityStatus = 'insufficient_cost_information';
    explanation = `${unknownExpenses.length} expense item(s) have unknown amounts and ${hiddenCostWarnings.length} potential overlooked cost(s) were detected. Known total is ${knownGrandTotal} ${input.currency}.`;
  } else if (knownGrandTotal > input.maxBudget) {
    feasibilityStatus = 'budget_stretch';
    explanation = `Estimated total (${knownGrandTotal} ${input.currency}) exceeds your maximum budget (${input.maxBudget} ${input.currency}).`;
  } else if (input.maxBudget > 0 && knownGrandTotal >= input.maxBudget * 0.85) {
    feasibilityStatus = 'near_budget_limit';
    explanation = `Estimated total (${knownGrandTotal} ${input.currency}) is close to your maximum budget (${input.maxBudget} ${input.currency}).`;
  } else {
    feasibilityStatus = 'within_budget';
    explanation = `Estimated total (${knownGrandTotal} ${input.currency}) fits within your maximum budget (${input.maxBudget} ${input.currency}).`;
  }

  return {
    eventTitle: input.eventTitle,
    format: input.format,
    currency: input.currency,
    maxBudget: roundMoney(input.maxBudget),
    knownMandatoryTotal,
    knownOptionalTotal,
    knownGrandTotal,
    remainingBudget,
    unknownExpenseCount: unknownExpenses.length,
    feasibilityStatus,
    explanation,
    categoryTotals: [...categoryMap.entries()].map(([category, v]) => ({
      category,
      amount: v.amount,
      status: v.status,
    })),
    hiddenCostWarnings,
    optimizationTips,
    disclaimer:
      'Unknown expenses are never treated as zero. Prize amounts are never counted as guaranteed income.',
    calculatedAt: new Date().toISOString(),
    eventDurationDays,
    location: input.location ?? null,
    pricingSource: input.pricingSource ?? null,
    pricingUpdatedAt: input.pricingUpdatedAt ?? null,
  };
}

export function compareBudgetReports(reports: BudgetEstimateReport[]) {
  return reports.map((report) => ({
    eventTitle: report.eventTitle,
    currency: report.currency,
    knownGrandTotal: report.knownGrandTotal,
    unknownExpenseCount: report.unknownExpenseCount,
    feasibilityStatus: report.feasibilityStatus,
    location: report.location,
    eventDurationDays: report.eventDurationDays,
  }));
}
