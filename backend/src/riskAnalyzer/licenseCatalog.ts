import type { DependencyLicenseFinding, LicenseInfo, RiskFinding } from './types';

export const SUPPORTED_LICENSES: Record<string, LicenseInfo> = {
  MIT: { spdx: 'MIT', name: 'MIT License', copyleft: 'none', commercialUse: true, attributionRequired: true, summary: 'Permissive license allowing commercial use and modification with attribution.' },
  'Apache-2.0': { spdx: 'Apache-2.0', name: 'Apache License 2.0', copyleft: 'none', commercialUse: true, attributionRequired: true, summary: 'Permissive license with explicit patent grant and notice obligations.' },
  'GPL-2.0': { spdx: 'GPL-2.0', name: 'GNU GPL v2.0', copyleft: 'strong', commercialUse: true, attributionRequired: true, summary: 'Strong copyleft requiring derivative works to be distributed under GPL-2.0.' },
  'GPL-3.0': { spdx: 'GPL-3.0', name: 'GNU GPL v3.0', copyleft: 'strong', commercialUse: true, attributionRequired: true, summary: 'Strong copyleft requiring derivative works to be licensed under GPL-3.0.' },
  'LGPL-2.1': { spdx: 'LGPL-2.1', name: 'GNU LGPL v2.1', copyleft: 'weak', commercialUse: true, attributionRequired: true, summary: 'Weak copyleft allowing dynamic linking in proprietary or permissively licensed apps.' },
  'LGPL-3.0': { spdx: 'LGPL-3.0', name: 'GNU LGPL v3.0', copyleft: 'weak', commercialUse: true, attributionRequired: true, summary: 'Weak copyleft allowing linking with notice and relinking obligations.' },
  'BSD-2-Clause': { spdx: 'BSD-2-Clause', name: 'BSD 2-Clause License', copyleft: 'none', commercialUse: true, attributionRequired: true, summary: 'Permissive license requiring copyright and disclaimer retention.' },
  'BSD-3-Clause': { spdx: 'BSD-3-Clause', name: 'BSD 3-Clause License', copyleft: 'none', commercialUse: true, attributionRequired: true, summary: 'Permissive license prohibiting use of contributor names for endorsement.' },
  'MPL-2.0': { spdx: 'MPL-2.0', name: 'Mozilla Public License 2.0', copyleft: 'weak', commercialUse: true, attributionRequired: true, summary: 'File-level weak copyleft allowing combination with other licenses.' },
  ISC: { spdx: 'ISC', name: 'ISC License', copyleft: 'none', commercialUse: true, attributionRequired: true, summary: 'Permissive license functionally equivalent to MIT.' },
  'AGPL-3.0': { spdx: 'AGPL-3.0', name: 'GNU AGPL v3.0', copyleft: 'network', commercialUse: true, attributionRequired: true, summary: 'Network copyleft requiring source disclosure for SaaS/network-exposed derivatives.' },
  Unlicense: { spdx: 'Unlicense', name: 'The Unlicense', copyleft: 'none', commercialUse: true, attributionRequired: false, summary: 'Public domain dedication with no attribution requirement.' },
  'CC0-1.0': { spdx: 'CC0-1.0', name: 'Creative Commons Zero v1.0', copyleft: 'none', commercialUse: true, attributionRequired: false, summary: 'Public domain dedication waiving copyright where permitted.' },
};

export function lookupLicense(spdx?: string | null): LicenseInfo | null {
  if (!spdx) return null;
  const trimmed = spdx.trim();
  const exact = SUPPORTED_LICENSES[trimmed];
  if (exact) return exact;
  const matchKey = Object.keys(SUPPORTED_LICENSES).find((k) => k.toLowerCase() === trimmed.toLowerCase());
  return matchKey ? SUPPORTED_LICENSES[matchKey] : null;
}

export function analyzeDependencyCompatibility(
  projectLicense: LicenseInfo | null,
  dependencies: Array<{ name: string; license?: string | null }>
): { dependencyFindings: DependencyLicenseFinding[]; riskFindings: RiskFinding[] } {
  const dependencyFindings: DependencyLicenseFinding[] = [];
  const riskFindings: RiskFinding[] = [];

  for (const dep of dependencies) {
    const depInfo = lookupLicense(dep.license);
    if (!dep.license || !depInfo) {
      dependencyFindings.push({
        name: dep.name,
        declaredLicense: dep.license ?? null,
        status: 'unknown',
        reason: dep.license
          ? `License "${dep.license}" is not in the supported SPDX catalog; verify manually.`
          : 'No license metadata declared for this dependency.',
      });
      continue;
    }

    if (projectLicense && projectLicense.copyleft === 'none' && depInfo.copyleft === 'network') {
      dependencyFindings.push({
        name: dep.name,
        declaredLicense: depInfo.spdx,
        status: 'confirmed_conflict',
        reason: `${depInfo.spdx} is network copyleft and may require disclosing source code for your ${projectLicense.spdx} project.`,
      });
      riskFindings.push({
        id: `dep-conflict-${dep.name}`,
        title: `Network copyleft conflict: ${dep.name} (${depInfo.spdx})`,
        risk: 'HIGH',
        category: 'dependency',
        evidence: `${dep.name}: ${depInfo.spdx}`,
        sourceReference: 'Project dependency declaration',
        explanation: `${depInfo.spdx} imposes network copyleft obligations that conflict with distributing a purely ${projectLicense.spdx} project.`,
        potentialImpact: 'May require releasing your entire service source code under AGPL-3.0 if offered over a network.',
        recommendedAction: 'Replace this dependency with a permissively licensed alternative or review obligations carefully.',
        confidence: 'high',
        evidenceStatus: 'confirmed',
      });
    } else if (projectLicense && projectLicense.copyleft === 'none' && depInfo.copyleft === 'strong') {
      dependencyFindings.push({
        name: dep.name,
        declaredLicense: depInfo.spdx,
        status: 'potential_concern',
        reason: `${depInfo.spdx} is strong copyleft and can restrict relicensing/redistribution alongside ${projectLicense.spdx}.`,
      });
      riskFindings.push({
        id: `dep-concern-${dep.name}`,
        title: `Copyleft dependency concern: ${dep.name} (${depInfo.spdx})`,
        risk: 'MEDIUM',
        category: 'dependency',
        evidence: `${dep.name}: ${depInfo.spdx}`,
        sourceReference: 'Project dependency declaration',
        explanation: `${depInfo.spdx} imposes strong copyleft obligations on combined/derivative works.`,
        potentialImpact: 'Redistributing the combined project may require complying with GPL terms.',
        recommendedAction: 'Verify how the dependency is linked/used or consider a permissive alternative.',
        confidence: 'medium',
        evidenceStatus: 'potential',
      });
    } else {
      dependencyFindings.push({
        name: dep.name,
        declaredLicense: depInfo.spdx,
        status: 'compatible',
        reason: `${depInfo.spdx} appears compatible based on declared metadata.${depInfo.attributionRequired ? ' Attribution required.' : ''}`,
      });
    }
  }

  return { dependencyFindings, riskFindings };
}
