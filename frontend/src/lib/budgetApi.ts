import { getApiBaseUrl } from './api';

export interface BudgetEstimateReportDTO {
  eventTitle: string;
  format: 'online' | 'in_person' | 'hybrid';
  currency: string;
  maxBudget: number;
  knownMandatoryTotal: number;
  knownOptionalTotal: number;
  knownGrandTotal: number;
  remainingBudget: number;
  unknownExpenseCount: number;
  feasibilityStatus: 'within_budget' | 'near_budget_limit' | 'budget_stretch' | 'insufficient_cost_information';
  explanation: string;
  categoryTotals: Array<{ category: string; amount: number | null; status: string }>;
  hiddenCostWarnings: Array<{
    category: string;
    reason: string;
    verificationStatus: string;
    recommendedAction: string;
  }>;
  optimizationTips: string[];
  disclaimer: string;
  calculatedAt: string;
}

export async function estimateBudget(payload: {
  eventTitle: string;
  format: 'online' | 'in_person' | 'hybrid';
  currency: string;
  maxBudget: number;
  mealsProvided: boolean;
  accommodationProvided: boolean;
  travelCovered: boolean;
  expenses: Array<{
    category: string;
    amount: number | null;
    mandatory: boolean;
    status: 'verified' | 'estimated' | 'unknown';
  }>;
}): Promise<BudgetEstimateReportDTO> {
  const baseUrl = getApiBaseUrl();
  const res = await fetch(`${baseUrl}/api/budget/estimate`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const data = (await res.json().catch(() => ({}))) as { report?: BudgetEstimateReportDTO; error?: string };
  if (!res.ok || !data.report) {
    throw new Error(data.error || `Request failed with status ${res.status}`);
  }
  return data.report;
}
