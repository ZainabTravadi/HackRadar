import assert from 'node:assert/strict';
import { generateRiskReport } from '../src/riskAnalyzer/engine';

export function runRiskAnalyzerTests() {
  // 1. Missing information returns UNKNOWN, never fabricated risk
  const empty = generateRiskReport({});
  assert.equal(empty.overallRisk, 'UNKNOWN');
  assert.equal(empty.ownershipClassification, 'unavailable');
  assert.ok(empty.missingInformation.length >= 2);
  assert.ok(empty.disclaimer.toLowerCase().includes('not constitute legal advice'));

  // 2. Ownership transfer detection => HIGH risk
  const transfer = generateRiskReport({
    termsText: 'By submitting, participants assign all right, title, and interest in the project to the organizer.',
    projectLicense: 'MIT',
  });
  assert.equal(transfer.overallRisk, 'HIGH');
  assert.equal(transfer.ownershipClassification, 'ownership_transfer');
  assert.ok(transfer.findings.some((f) => f.id === 'ownership_transfer'));

  // 3. Ownership retention => LOW risk
  const retained = generateRiskReport({
    termsText: 'Participants retain all ownership of their intellectual property.',
    projectLicense: 'MIT',
  });
  assert.equal(retained.overallRisk, 'LOW');
  assert.equal(retained.ownershipClassification, 'ownership_retained');

  // 4. License compatibility: MIT + AGPL-3.0 => confirmed_conflict (HIGH)
  const conflict = generateRiskReport({
    projectLicense: 'MIT',
    dependencies: [
      { name: 'react', license: 'MIT' },
      { name: 'agpl-pkg', license: 'AGPL-3.0' },
      { name: 'mystery-pkg' },
    ],
  });
  assert.equal(conflict.overallRisk, 'HIGH');
  assert.equal(conflict.dependencyFindings.find((d) => d.name === 'react')?.status, 'compatible');
  assert.equal(conflict.dependencyFindings.find((d) => d.name === 'agpl-pkg')?.status, 'confirmed_conflict');
  assert.equal(conflict.dependencyFindings.find((d) => d.name === 'mystery-pkg')?.status, 'unknown');
}
