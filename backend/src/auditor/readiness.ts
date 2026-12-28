import type { ReadinessInputItem, ReadinessSummary } from './types';

function safePercent(part: number, total: number): number {
  if (total <= 0) return 0;
  return Math.round((part / total) * 100);
}

/**
 * Deterministic submission readiness calculator.
 * - Mandatory requirements carry 80% of the score; optional carry 20%.
 * - Verified (passed) items receive full credit; user-marked completed but unverified items
 *   receive partial credit (50%) so a simple checkbox never falsely implies verified compliance.
 * - Failed checks receive 0 credit.
 */
export function calculateReadiness(items: ReadinessInputItem[]): ReadinessSummary {
  const mandatory = items.filter((i) => i.isMandatory);
  const optional = items.filter((i) => !i.isMandatory);

  const itemCredit = (item: ReadinessInputItem): number => {
    if (item.verificationStatus === 'passed') return 1;
    if (item.verificationStatus === 'failed') return 0;
    return item.status === 'completed' ? 0.5 : 0;
  };

  const mandatoryCompleted = mandatory.filter((i) => i.status === 'completed').length;
  const mandatoryVerified = mandatory.filter((i) => i.verificationStatus === 'passed').length;
  const optionalCompleted = optional.filter((i) => i.status === 'completed').length;
  const optionalVerified = optional.filter((i) => i.verificationStatus === 'passed').length;

  const mandatoryScore =
    mandatory.length === 0
      ? 100
      : Math.round((mandatory.reduce((acc, item) => acc + itemCredit(item), 0) / mandatory.length) * 100);

  const optionalScore =
    optional.length === 0
      ? 100
      : Math.round((optional.reduce((acc, item) => acc + itemCredit(item), 0) / optional.length) * 100);

  const readinessScore =
    items.length === 0
      ? 0
      : Math.round(mandatoryScore * 0.8 + optionalScore * 0.2);

  const pendingCount = items.filter((i) => i.status === 'pending').length;
  const unverifiedCount = items.filter((i) => i.verificationStatus === 'unverified').length;
  const failedCount = items.filter((i) => i.verificationStatus === 'failed').length;

  const explanation =
    items.length === 0
      ? 'No requirements added yet. Add or extract hackathon requirements to calculate readiness.'
      : `Mandatory: ${mandatoryVerified}/${mandatory.length} verified (${mandatoryCompleted} marked complete, ${safePercent(mandatoryCompleted, mandatory.length)}%). Optional: ${optionalVerified}/${optional.length} verified. Unverified items receive partial credit only.`;

  return {
    readinessScore,
    mandatoryTotal: mandatory.length,
    mandatoryCompleted,
    mandatoryVerified,
    optionalTotal: optional.length,
    optionalCompleted,
    optionalVerified,
    pendingCount,
    unverifiedCount,
    failedCount,
    explanation,
  };
}
