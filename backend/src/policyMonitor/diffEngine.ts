import { createHash } from 'node:crypto';
import {
  DEFAULT_SEVERITY_BY_CATEGORY,
  type DetectedPolicyChange,
  type PolicyCategory,
  type PolicySeverity,
  type PolicySnapshotFields,
} from './types';

function normalizeValue(val: string | null | undefined): string | null {
  if (typeof val !== 'string') return null;
  const cleaned = val.replace(/\s+/g, ' ').trim();
  return cleaned.length > 0 ? cleaned : null;
}

export function hashPolicyFields(fields: PolicySnapshotFields): string {
  const sortedKeys = Object.keys(fields).sort() as PolicyCategory[];
  const canonical: Record<string, string | null> = {};
  for (const key of sortedKeys) {
    canonical[key] = normalizeValue(fields[key]);
  }
  return createHash('sha256').update(JSON.stringify(canonical), 'utf8').digest('hex');
}

export function classifyPolicySeverity(
  category: PolicyCategory,
  overrides?: Partial<Record<PolicyCategory, PolicySeverity>>
): PolicySeverity {
  if (overrides && overrides[category]) {
    return overrides[category]!;
  }
  return DEFAULT_SEVERITY_BY_CATEGORY[category] ?? 'low';
}

export function diffPolicySnapshots(
  previous: PolicySnapshotFields,
  next: PolicySnapshotFields,
  severityOverrides?: Partial<Record<PolicyCategory, PolicySeverity>>
): DetectedPolicyChange[] {
  const allKeys = new Set<PolicyCategory>([
    ...(Object.keys(previous) as PolicyCategory[]),
    ...(Object.keys(next) as PolicyCategory[]),
  ]);

  const changes: DetectedPolicyChange[] = [];

  for (const category of [...allKeys].sort()) {
    const prevVal = normalizeValue(previous[category]);
    const nextVal = normalizeValue(next[category]);

    if (prevVal === nextVal) continue;

    if (prevVal === null && nextVal !== null) {
      changes.push({
        category,
        fieldKey: category,
        changeType: 'added',
        severity: classifyPolicySeverity(category, severityOverrides),
        previousValue: null,
        updatedValue: nextVal,
      });
    } else if (prevVal !== null && nextVal === null) {
      changes.push({
        category,
        fieldKey: category,
        changeType: 'removed',
        severity: classifyPolicySeverity(category, severityOverrides),
        previousValue: prevVal,
        updatedValue: null,
      });
    } else {
      changes.push({
        category,
        fieldKey: category,
        changeType: 'modified',
        severity: classifyPolicySeverity(category, severityOverrides),
        previousValue: prevVal,
        updatedValue: nextVal,
      });
    }
  }

  return changes;
}
