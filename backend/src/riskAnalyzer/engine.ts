import { analyzeTermsText } from './clauseAnalyzer';
import { analyzeDependencyCompatibility, lookupLicense } from './licenseCatalog';
import type { RiskLevel, RiskReport } from './types';

export interface AnalyzeRiskInput {
  termsText?: string | null;
  sourceUrl?: string | null;
  projectLicense?: string | null;
  dependencies?: Array<{ name: string; license?: string | null }>;
}

const LEGAL_DISCLAIMER =
  'This report is an automated informational analysis based on deterministic rules and the text/metadata provided. It does not constitute legal advice. Always consult the official hackathon rules and a qualified legal professional for binding IP or licensing decisions.';

export function generateRiskReport(input: AnalyzeRiskInput): RiskReport {
  const missingInformation: string[] = [];
  const recommendedActions: string[] = [];

  const termsResult = analyzeTermsText(input.termsText, input.sourceUrl);
  if (!input.termsText || !input.termsText.trim()) {
    missingInformation.push('Hackathon Terms & Conditions text was not provided; ownership clauses could not be analyzed.');
  }

  const projectLicense = lookupLicense(input.projectLicense);
  if (!input.projectLicense) {
    missingInformation.push('Project license was not specified.');
  } else if (!projectLicense) {
    missingInformation.push(`Project license "${input.projectLicense}" is not recognized in the supported SPDX catalog.`);
  }

  const deps = input.dependencies ?? [];
  const depResult = analyzeDependencyCompatibility(projectLicense, deps);

  const findings = [...termsResult.findings, ...depResult.riskFindings];

  let overallRisk: RiskLevel = 'UNKNOWN';
  if (findings.some((f) => f.risk === 'HIGH')) {
    overallRisk = 'HIGH';
  } else if (findings.some((f) => f.risk === 'MEDIUM')) {
    overallRisk = 'MEDIUM';
  } else if (findings.length > 0 || (projectLicense && termsResult.ownershipClassification === 'ownership_retained')) {
    overallRisk = 'LOW';
  }

  for (const f of findings) {
    if (!recommendedActions.includes(f.recommendedAction)) {
      recommendedActions.push(f.recommendedAction);
    }
  }
  if (missingInformation.length > 0) {
    recommendedActions.push('Provide missing hackathon terms or license metadata for a more complete assessment.');
  }

  return {
    overallRisk,
    ownershipClassification: termsResult.ownershipClassification,
    projectLicense,
    findings,
    dependencyFindings: depResult.dependencyFindings,
    missingInformation,
    recommendedActions,
    disclaimer: LEGAL_DISCLAIMER,
    generatedAt: new Date().toISOString(),
  };
}
