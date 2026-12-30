import { analyzeRegistrationUrl } from './urlSafety';
import type { TrustAssessmentInput, TrustAssessmentReport, TrustDimension, TrustSignal } from './types';

function clamp(value: number): number {
  return Math.max(0, Math.min(100, Math.round(value)));
}

export function assessEventTrust(input: TrustAssessmentInput): TrustAssessmentReport {
  const now = new Date().toISOString();
  const signals: TrustSignal[] = [];
  const missingEvidence: string[] = [];

  const urlSafety = input.registrationUrl ? analyzeRegistrationUrl(input.registrationUrl) : null;

  // 1. Organizer identity confidence
  const hasOrgName = Boolean(input.organizerName?.trim());
  const hasOrgSite = Boolean(input.organizerWebsite?.trim());
  const hasContact = Boolean(input.contactEmail?.trim());
  const identityScore = clamp((hasOrgName ? 40 : 0) + (hasOrgSite ? 35 : 0) + (hasContact ? 25 : 0));

  if (!hasOrgSite) missingEvidence.push('Organizer official website is missing.');
  if (!hasContact) missingEvidence.push('Public organizer contact email is missing.');

  // Domain consistency check between organizer website & registration URL
  if (hasOrgSite && urlSafety?.hostname) {
    try {
      const orgHost = new URL(input.organizerWebsite!.trim()).hostname.replace(/^www\./, '').toLowerCase();
      const regHost = urlSafety.hostname.replace(/^www\./, '').toLowerCase();
      if (orgHost !== regHost && !regHost.endsWith(`.${orgHost}`)) {
        signals.push({
          id: 'domain-mismatch',
          category: 'identity_consistency',
          severity: 'medium',
          description: `Registration domain (${regHost}) differs from organizer website (${orgHost}).`,
          evidenceClass: 'organizer_claimed',
          evidence: `Organizer: ${orgHost} | Registration: ${regHost}`,
          recommendedAction: 'Confirm on the official organizer website that this registration link is authorized.',
          detectedAt: now,
        });
      }
    } catch {
      signals.push({
        id: 'invalid-org-site',
        category: 'identity_consistency',
        severity: 'low',
        description: 'Organizer website URL could not be parsed.',
        evidenceClass: 'unverified',
        evidence: input.organizerWebsite ?? '',
        recommendedAction: 'Verify the organizer website URL manually.',
        detectedAt: now,
      });
    }
  }

  // 2. Registration link integrity
  const linkScore = !urlSafety
    ? 0
    : !urlSafety.valid
      ? 10
      : clamp(90 - urlSafety.warnings.length * 20);

  if (urlSafety && urlSafety.warnings.length > 0) {
    for (const [idx, warning] of urlSafety.warnings.entries()) {
      signals.push({
        id: `url-warning-${idx}`,
        category: 'registration_link',
        severity: urlSafety.isBlockedIpOrHost ? 'high' : 'medium',
        description: warning,
        evidenceClass: 'unverified',
        evidence: input.registrationUrl ?? '',
        recommendedAction: 'Verify the registration destination before sharing personal information.',
        detectedAt: now,
      });
    }
  }

  // 3. Policy completeness
  const policyScore = clamp(
    (input.hasPublishedRules ? 40 : 0) +
      (input.hasEligibility ? 30 : 0) +
      (input.hasFeeDisclosure ? 30 : 0)
  );
  if (!input.hasPublishedRules) missingEvidence.push('Published event rules are not available.');
  if (!input.hasFeeDisclosure) missingEvidence.push('Participation fee disclosure is missing.');

  // 4. Prize & sponsorship transparency
  const prizeScore = clamp((input.hasPrizeDetails ? 55 : 0) + (input.hasSponsorEvidence ? 45 : 0));
  if (!input.hasPrizeDetails) missingEvidence.push('Detailed prize information is missing.');

  const dimensions: TrustDimension[] = [
    {
      dimension: 'Organizer Identity Transparency',
      score: identityScore,
      weight: 0.3,
      evidenceClass: hasOrgName && hasOrgSite ? 'organizer_claimed' : 'missing',
      reason: `Name: ${hasOrgName ? 'present' : 'missing'}, website: ${hasOrgSite ? 'present' : 'missing'}, contact: ${hasContact ? 'present' : 'missing'}.`,
    },
    {
      dimension: 'Registration Link Integrity',
      score: linkScore,
      weight: 0.25,
      evidenceClass: urlSafety?.valid ? 'unverified' : 'missing',
      reason: urlSafety ? (urlSafety.valid ? 'Syntax valid; verify domain ownership.' : 'Invalid or blocked URL.') : 'No registration URL provided.',
    },
    {
      dimension: 'Rules & Policy Completeness',
      score: policyScore,
      weight: 0.25,
      evidenceClass: input.hasPublishedRules ? 'organizer_claimed' : 'missing',
      reason: `Rules: ${input.hasPublishedRules ? 'yes' : 'no'}, eligibility: ${input.hasEligibility ? 'yes' : 'no'}, fee disclosure: ${input.hasFeeDisclosure ? 'yes' : 'no'}.`,
    },
    {
      dimension: 'Prize & Sponsor Transparency',
      score: prizeScore,
      weight: 0.2,
      evidenceClass: input.hasSponsorEvidence ? 'organizer_claimed' : 'missing',
      reason: `Prize details: ${input.hasPrizeDetails ? 'present' : 'missing'}, sponsor evidence: ${input.hasSponsorEvidence ? 'present' : 'missing'}.`,
    },
  ];

  const transparencyScore = clamp(
    dimensions.reduce((sum, d) => sum + d.score * d.weight, 0)
  );

  const assessmentLabel =
    transparencyScore >= 75
      ? 'strong_transparency'
      : transparencyScore >= 45
        ? 'moderate_transparency'
        : 'limited_evidence';

  return {
    eventTitle: input.eventTitle,
    assessmentLabel,
    transparencyScore,
    confidenceNote:
      'Limited evidence does not imply fraud; new or small organizers may simply have fewer public disclosures.',
    dimensions,
    urlSafety,
    signals,
    missingEvidence,
    disclaimer:
      'This assessment evaluates listing transparency and available signals only. It does not guarantee legitimacy or label any organizer as fraudulent.',
    assessedAt: now,
  };
}
