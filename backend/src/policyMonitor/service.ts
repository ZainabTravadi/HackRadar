import { and, desc, eq } from 'drizzle-orm';
import { db } from '../db';
import { policyChanges, policySnapshots, policySubscriptions } from '../db/schema';
import { diffPolicySnapshots, hashPolicyFields } from './diffEngine';
import type { PolicySeverity, PolicySnapshotFields } from './types';

export async function recordPolicySnapshot(input: {
  hackathonId: string;
  sourceUrl: string;
  fields: PolicySnapshotFields;
  isVerified: boolean;
}) {
  if (!input.isVerified) {
    return { status: 'skipped_unverified' as const, changes: [] };
  }

  const contentHash = hashPolicyFields(input.fields);

  return db.transaction(async (tx) => {
    const [existingHash] = await tx
      .select({ id: policySnapshots.id })
      .from(policySnapshots)
      .where(
        and(
          eq(policySnapshots.hackathonId, input.hackathonId),
          eq(policySnapshots.contentHash, contentHash)
        )
      )
      .limit(1);

    if (existingHash) {
      return { status: 'unchanged' as const, snapshotId: existingHash.id, changes: [] };
    }

    const [latest] = await tx
      .select()
      .from(policySnapshots)
      .where(
        and(
          eq(policySnapshots.hackathonId, input.hackathonId),
          eq(policySnapshots.isVerified, true)
        )
      )
      .orderBy(desc(policySnapshots.capturedAt))
      .limit(1);

    const [snapshot] = await tx
      .insert(policySnapshots)
      .values({
        hackathonId: input.hackathonId,
        sourceUrl: input.sourceUrl,
        contentHash,
        normalizedFields: JSON.stringify(input.fields),
        isVerified: true,
      })
      .returning();

    if (!latest) {
      return { status: 'initial_snapshot' as const, snapshotId: snapshot.id, changes: [] };
    }

    const previousFields = JSON.parse(latest.normalizedFields || '{}') as PolicySnapshotFields;
    const detected = diffPolicySnapshots(previousFields, input.fields);

    const insertedChanges =
      detected.length > 0
        ? await tx
            .insert(policyChanges)
            .values(
              detected.map((c) => ({
                hackathonId: input.hackathonId,
                snapshotId: snapshot.id,
                category: c.category,
                changeType: c.changeType,
                severity: c.severity,
                fieldKey: c.fieldKey,
                previousValue: c.previousValue,
                updatedValue: c.updatedValue,
                sourceUrl: input.sourceUrl,
              }))
            )
            .returning()
        : [];

    return { status: 'changed' as const, snapshotId: snapshot.id, changes: insertedChanges };
  });
}

export async function listPolicyChanges(hackathonId?: string, limit = 50) {
  const safeLimit = Math.max(1, Math.min(100, limit));
  if (hackathonId) {
    return db
      .select()
      .from(policyChanges)
      .where(eq(policyChanges.hackathonId, hackathonId))
      .orderBy(desc(policyChanges.detectedAt))
      .limit(safeLimit);
  }
  return db
    .select()
    .from(policyChanges)
    .orderBy(desc(policyChanges.detectedAt))
    .limit(safeLimit);
}

export async function listPolicyHistory(hackathonId: string, limit = 20) {
  const safeLimit = Math.max(1, Math.min(50, limit));
  const rows = await db
    .select()
    .from(policySnapshots)
    .where(eq(policySnapshots.hackathonId, hackathonId))
    .orderBy(desc(policySnapshots.capturedAt))
    .limit(safeLimit);

  return rows.map((row) => ({
    ...row,
    normalizedFields: JSON.parse(row.normalizedFields || '{}') as PolicySnapshotFields,
  }));
}

export async function upsertPolicySubscription(
  userId: string,
  hackathonId: string,
  minSeverity: PolicySeverity
) {
  const [existing] = await db
    .select({ id: policySubscriptions.id })
    .from(policySubscriptions)
    .where(
      and(
        eq(policySubscriptions.userId, userId),
        eq(policySubscriptions.hackathonId, hackathonId)
      )
    )
    .limit(1);

  if (existing) {
    const [updated] = await db
      .update(policySubscriptions)
      .set({ minSeverity, updatedAt: new Date() })
      .where(eq(policySubscriptions.id, existing.id))
      .returning();
    return updated;
  }

  const [created] = await db
    .insert(policySubscriptions)
    .values({ userId, hackathonId, minSeverity })
    .returning();
  return created;
}
