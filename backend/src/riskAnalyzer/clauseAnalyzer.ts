import type { OwnershipClassification, RiskFinding } from './types';

interface ClausePattern {
  id: string;
  title: string;
  category: 'ownership' | 'commercial';
  risk: 'LOW' | 'MEDIUM' | 'HIGH';
  regex: RegExp;
  explanation: string;
  impact: string;
  recommendation: string;
  ownershipClass?: OwnershipClassification;
}

const CLAUSE_PATTERNS: ClausePattern[] = [
  {
    id: 'ownership_transfer',
    title: 'Potential IP ownership transfer clause',
    category: 'ownership',
    risk: 'HIGH',
    regex: /\b(assign(?:s|ed|ment)?\s+all\s+(?:right|title|interest|intellectual property)|transfer(?:s|red)?\s+ownership|work\s+made\s+for\s+hire|become(?:s)?\s+the\s+sole\s+property\s+of)\b/i,
    explanation: 'This clause suggests you may be assigning or transferring intellectual property ownership to the organizer or sponsor.',
    impact: 'You could lose legal ownership and control over your submitted hackathon project.',
    recommendation: 'Review the exact legal wording carefully before submitting, or clarify with the organizer.',
    ownershipClass: 'ownership_transfer',
  },
  {
    id: 'exclusive_license',
    title: 'Exclusive licensing or commercialization rights',
    category: 'commercial',
    risk: 'HIGH',
    regex: /\b(exclusive(?:ly)?\s+licen[cs]e|perpetual,?\s+irrevocable.*commercial|sublicense.*without\s+(?:compensation|attribution)|sole\s+right\s+to\s+commercialize)\b/i,
    explanation: 'This clause grants broad exclusive or commercial rights over your submission.',
    impact: 'Your ability to independently commercialize or re-license the project later may be restricted.',
    recommendation: 'Confirm whether these rights are limited to promotional display or extend to commercial products.',
    ownershipClass: 'shared_or_conditional',
  },
  {
    id: 'organizer_sponsor_rights',
    title: 'Organizer or sponsor usage rights',
    category: 'commercial',
    risk: 'MEDIUM',
    regex: /\b(non-exclusive.*licen[cs]e|royalty-free.*(?:use|display|distribute|promote)|right\s+to\s+showcase|perpetual.*display)\b/i,
    explanation: 'This clause grants the organizer or sponsors permission to display, promote, or distribute your submission.',
    impact: 'Common for hackathon showcases, though perpetual/royalty-free wording should still be reviewed.',
    recommendation: 'Verify the license scope is limited to non-commercial promotion and judging.',
    ownershipClass: 'shared_or_conditional',
  },
  {
    id: 'ownership_retained',
    title: 'Participant ownership retention clause',
    category: 'ownership',
    risk: 'LOW',
    regex: /\b(you\s+retain\s+(?:all\s+)?ownership|participants?\s+retain\s+(?:all\s+)?(?:rights|ownership|ip)|all\s+intellectual\s+property\s+remains\s+with\s+(?:the\s+)?(?:participant|team|author))\b/i,
    explanation: 'This clause explicitly states that participants keep ownership of their submitted project.',
    impact: 'Low IP risk: you remain the owner of your work.',
    recommendation: 'Confirm there are no conflicting sponsor-specific override clauses elsewhere in the rules.',
    ownershipClass: 'ownership_retained',
  },
];

export function analyzeTermsText(
  termsText?: string | null,
  sourceUrl?: string | null
): { ownershipClassification: OwnershipClassification; findings: RiskFinding[] } {
  if (!termsText || !termsText.trim()) {
    return { ownershipClassification: 'unavailable', findings: [] };
  }

  const normalized = termsText.trim();
  const findings: RiskFinding[] = [];
  let ownershipClassification: OwnershipClassification = 'unclear';

  for (const pattern of CLAUSE_PATTERNS) {
    const match = normalized.match(pattern.regex);
    if (!match) continue;
    const snippetStart = Math.max(0, (match.index ?? 0) - 60);
    const snippetEnd = Math.min(normalized.length, (match.index ?? 0) + match[0].length + 120);
    const excerpt = normalized.slice(snippetStart, snippetEnd).replace(/\s+/g, ' ').trim();

    findings.push({
      id: pattern.id,
      title: pattern.title,
      risk: pattern.risk,
      category: pattern.category,
      evidence: excerpt,
      sourceReference: sourceUrl ?? 'User-provided terms text',
      explanation: pattern.explanation,
      potentialImpact: pattern.impact,
      recommendedAction: pattern.recommendation,
      confidence: 'medium',
      evidenceStatus: 'confirmed',
    });

    if (pattern.ownershipClass === 'ownership_transfer') {
      ownershipClassification = 'ownership_transfer';
    } else if (pattern.ownershipClass === 'shared_or_conditional' && ownershipClassification !== 'ownership_transfer') {
      ownershipClassification = 'shared_or_conditional';
    } else if (pattern.ownershipClass === 'ownership_retained' && ownershipClassification === 'unclear') {
      ownershipClassification = 'ownership_retained';
    }
  }

  return { ownershipClassification, findings };
}
