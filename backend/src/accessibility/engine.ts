import type {
  AccessibilityCategory,
  AccessibilityClaim,
  AccessibilityMatchItem,
  AccessibilityReport,
  AccommodationMatchStatus,
} from './types';

const ALL_CATEGORIES: AccessibilityCategory[] = [
  'physical',
  'digital',
  'communication',
  'participation_flexibility',
  'additional',
];

function normalize(value: string): string {
  return value.trim().toLowerCase();
}

export function evaluateAccessibility(
  requirements: string[],
  claims: AccessibilityClaim[]
): AccessibilityReport {
  const categoryPresent = new Set<AccessibilityCategory>();
  const claimsByKey = new Map<string, AccessibilityClaim>();

  for (const claim of claims) {
    if (claim.available !== null || claim.verificationStatus !== 'unavailable') {
      categoryPresent.add(claim.category);
    }
    claimsByKey.set(normalize(claim.key), claim);
    claimsByKey.set(normalize(claim.label), claim);
  }

  const categoryCompleteness = ALL_CATEGORIES.reduce((acc, cat) => {
    acc[cat] = categoryPresent.has(cat) ? 100 : 0;
    return acc;
  }, {} as Record<AccessibilityCategory, number>);

  const completenessPercentage = Math.round((categoryPresent.size / ALL_CATEGORIES.length) * 100);

  const matches: AccessibilityMatchItem[] = requirements
    .map((req) => req.trim())
    .filter(Boolean)
    .map((req) => {
      const claim = claimsByKey.get(normalize(req));
      if (!claim) {
        return {
          requirement: req,
          status: 'information_missing' as AccommodationMatchStatus,
          explanation: `No information available for "${req}". Missing information does not confirm unavailability.`,
          source: null,
        };
      }

      if (claim.available === false && claim.verificationStatus === 'organizer_verified') {
        return {
          requirement: req,
          status: 'confirmed_unavailable',
          explanation: `Organizer verified that "${claim.label}" is unavailable.`,
          source: claim.source ?? null,
        };
      }

      if (claim.available === true && claim.verificationStatus === 'organizer_verified') {
        return {
          requirement: req,
          status: 'confirmed_available',
          explanation: `Confirmed available based on organizer-verified information for "${claim.label}".`,
          source: claim.source ?? null,
        };
      }

      if (claim.available === true && (claim.verificationStatus === 'organizer_claimed' || claim.verificationStatus === 'community_reported')) {
        return {
          requirement: req,
          status: 'potentially_available',
          explanation: `Reported as available (${claim.verificationStatus.replace(/_/g, ' ')}); confirm directly with the organizer.`,
          source: claim.source ?? null,
        };
      }

      return {
        requirement: req,
        status: 'requires_confirmation',
        explanation: `Details for "${claim.label}" require organizer confirmation.`,
        source: claim.source ?? null,
      };
    });

  return {
    completenessPercentage,
    categoryCompleteness,
    matches,
    disclaimer:
      'Information completeness reflects whether details are recorded, not whether an event is fully accessible. Missing information never confirms unavailability.',
    evaluatedAt: new Date().toISOString(),
  };
}
