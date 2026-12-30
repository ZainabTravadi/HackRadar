export type ExpenseCategory =
  | 'registration'
  | 'transportation'
  | 'accommodation'
  | 'food'
  | 'internet'
  | 'hardware'
  | 'cloud'
  | 'software_api'
  | 'other';

export type EventFormat = 'online' | 'in_person' | 'hybrid';
export type BudgetFeasibilityStatus =
  | 'within_budget'
  | 'near_budget_limit'
  | 'budget_stretch'
  | 'insufficient_cost_information';

export interface ExpenseLineItem {
  category: ExpenseCategory;
  amount: number | null; // null represents unknown (never treated as zero)
  currency: string;
  mandatory: boolean;
  status: 'verified' | 'estimated' | 'unknown';
  notes?: string | null;
}

export interface BudgetEstimateInput {
  eventTitle: string;
  format: EventFormat;
  currency: string;
  maxBudget: number;
  expenses: ExpenseLineItem[];
  mealsProvided: boolean;
  accommodationProvided: boolean;
  travelCovered: boolean;
  eventDurationDays?: number;
  location?: string | null;
  pricingSource?: string | null;
  pricingUpdatedAt?: string | null;
}

export interface HiddenCostWarning {
  category: ExpenseCategory;
  reason: string;
  verificationStatus: 'unverified' | 'unknown';
  recommendedAction: string;
}

export interface BudgetEstimateReport {
  eventTitle: string;
  format: EventFormat;
  currency: string;
  maxBudget: number;
  knownMandatoryTotal: number;
  knownOptionalTotal: number;
  knownGrandTotal: number;
  remainingBudget: number;
  unknownExpenseCount: number;
  feasibilityStatus: BudgetFeasibilityStatus;
  explanation: string;
  categoryTotals: Array<{ category: ExpenseCategory; amount: number | null; status: string }>;
  hiddenCostWarnings: HiddenCostWarning[];
  optimizationTips: string[];
  disclaimer: string;
  calculatedAt: string;
  eventDurationDays: number;
  location: string | null;
  pricingSource: string | null;
  pricingUpdatedAt: string | null;
}
