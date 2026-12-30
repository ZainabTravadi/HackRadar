export type AccessibilityCategory =
  | 'physical'
  | 'digital'
  | 'communication'
  | 'participation_flexibility'
  | 'additional';

export type AccessibilityVerificationStatus =
  | 'organizer_verified'
  | 'organizer_claimed'
  | 'community_reported'
  | 'requires_confirmation'
  | 'unavailable';

export type AccommodationMatchStatus =
  | 'confirmed_available'
  | 'potentially_available'
  | 'requires_confirmation'
  | 'confirmed_unavailable'
  | 'information_missing';

export interface AccessibilityClaim {
  key: string;
  label: string;
  category: AccessibilityCategory;
  available: boolean | null; // null = unknown
  verificationStatus: AccessibilityVerificationStatus;
  source?: string | null;
  notes?: string | null;
}

export interface AccessibilityMatchItem {
  requirement: string;
  status: AccommodationMatchStatus;
  explanation: string;
  source: string | null;
}

export interface AccessibilityReport {
  completenessPercentage: number; // separate from accessibility quality
  categoryCompleteness: Record<AccessibilityCategory, number>;
  matches: AccessibilityMatchItem[];
  disclaimer: string;
  evaluatedAt: string;
}
