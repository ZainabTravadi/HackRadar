import { and, asc, desc, eq } from 'drizzle-orm';
import { db } from '../db';
import {
  hackathons,
  submissionAudits,
  submissionChecklistItems,
  submissionEvidence,
  submissionRequirements,
} from '../db/schema';
import { calculateReadiness } from './readiness';
import type { AuditStatus, ChecklistStatus, RequirementCategory, VerificationStatus } from './types';

export async function createSubmissionAudit(input: {
  userId: string;
  hackathonId: string;
  projectName: string;
  repositoryUrl: string | null;
}) {
  const [audit] = await db
    .insert(submissionAudits)
    .values({
      userId: input.userId,
      hackathonId: input.hackathonId,
      projectName: input.projectName,
      repositoryUrl: input.repositoryUrl,
      status: 'draft',
      readinessScore: 0,
    })
    .returning();
  return audit;
}

export async function listUserAudits(userId: string) {
  return db
    .select({
      id: submissionAudits.id,
      hackathonId: submissionAudits.hackathonId,
      hackathonTitle: hackathons.title,
      projectName: submissionAudits.projectName,
      repositoryUrl: submissionAudits.repositoryUrl,
      status: submissionAudits.status,
      readinessScore: submissionAudits.readinessScore,
      createdAt: submissionAudits.createdAt,
      updatedAt: submissionAudits.updatedAt,
    })
    .from(submissionAudits)
    .leftJoin(hackathons, eq(submissionAudits.hackathonId, hackathons.id))
    .where(eq(submissionAudits.userId, userId))
    .orderBy(desc(submissionAudits.updatedAt));
}

export async function getOwnedAudit(userId: string, auditId: string) {
  const [audit] = await db
    .select()
    .from(submissionAudits)
    .where(and(eq(submissionAudits.id, auditId), eq(submissionAudits.userId, userId)))
    .limit(1);
  return audit ?? null;
}

export async function addRequirementWithChecklistItem(input: {
  auditId: string;
  title: string;
  description: string | null;
  category: RequirementCategory;
  isMandatory: boolean;
  sourceUrl: string | null;
  sourceExcerpt: string | null;
  extractionStatus: 'extracted' | 'manual';
}) {
  return db.transaction(async (tx) => {
    const [reqRow] = await tx
      .insert(submissionRequirements)
      .values(input)
      .returning();

    const [itemRow] = await tx
      .insert(submissionChecklistItems)
      .values({
        auditId: input.auditId,
        requirementId: reqRow.id,
        status: 'pending',
        verificationStatus: 'unverified',
      })
      .returning();

    return { requirement: reqRow, checklistItem: itemRow };
  });
}

export async function getAuditChecklist(auditId: string) {
  const rows = await db
    .select({
      checklistItemId: submissionChecklistItems.id,
      status: submissionChecklistItems.status,
      verificationStatus: submissionChecklistItems.verificationStatus,
      requirementId: submissionRequirements.id,
      title: submissionRequirements.title,
      description: submissionRequirements.description,
      category: submissionRequirements.category,
      isMandatory: submissionRequirements.isMandatory,
      sourceUrl: submissionRequirements.sourceUrl,
      sourceExcerpt: submissionRequirements.sourceExcerpt,
      extractionStatus: submissionRequirements.extractionStatus,
    })
    .from(submissionChecklistItems)
    .innerJoin(submissionRequirements, eq(submissionChecklistItems.requirementId, submissionRequirements.id))
    .where(eq(submissionChecklistItems.auditId, auditId))
    .orderBy(asc(submissionRequirements.createdAt));

  const evidenceRows = await db
    .select()
    .from(submissionEvidence)
    .where(eq(submissionEvidence.auditId, auditId))
    .orderBy(desc(submissionEvidence.createdAt));

  return {
    items: rows.map((r) => ({
      ...r,
      evidence: evidenceRows.filter((e) => e.checklistItemId === r.checklistItemId),
    })),
    readiness: calculateReadiness(rows),
  };
}

export async function recalculateAndPersistAuditScore(auditId: string) {
  const checklist = await getAuditChecklist(auditId);
  const nextStatus: AuditStatus =
    checklist.items.length === 0
      ? 'draft'
      : checklist.readiness.readinessScore >= 90 && checklist.readiness.failedCount === 0
        ? 'ready'
        : checklist.readiness.readinessScore > 0
          ? 'in_progress'
          : 'incomplete';

  await db
    .update(submissionAudits)
    .set({
      readinessScore: checklist.readiness.readinessScore,
      status: nextStatus,
      updatedAt: new Date(),
    })
    .where(eq(submissionAudits.id, auditId));

  return { readiness: checklist.readiness, status: nextStatus };
}

export async function updateChecklistItemStatus(
  auditId: string,
  itemId: string,
  patch: { status?: ChecklistStatus; verificationStatus?: VerificationStatus }
) {
  const [updated] = await db
    .update(submissionChecklistItems)
    .set({ ...patch, updatedAt: new Date() })
    .where(and(eq(submissionChecklistItems.id, itemId), eq(submissionChecklistItems.auditId, auditId)))
    .returning();

  if (!updated) return null;
  const summary = await recalculateAndPersistAuditScore(auditId);
  return { item: updated, ...summary };
}

export async function applyGitHubChecksToChecklist(
  auditId: string,
  checks: Array<{ check: string; status: VerificationStatus }>
) {
  const checklist = await getAuditChecklist(auditId);
  for (const check of checks) {
    const normalizedCheck = check.check.toLowerCase();
    const item = checklist.items.find((candidate) => {
      const title = candidate.title.toLowerCase();
      return normalizedCheck.includes('readme')
        ? title.includes('readme')
        : normalizedCheck.includes('description')
          ? title.includes('description')
          : normalizedCheck.includes('license')
            ? title.includes('license')
            : normalizedCheck.includes('accessibility')
              ? title.includes('github') || title.includes('repository')
              : false;
    });
    if (!item) continue;
    await db
      .update(submissionChecklistItems)
      .set({
        status: check.status === 'passed' ? 'completed' : 'pending',
        verificationStatus: check.status,
        updatedAt: new Date(),
      })
      .where(and(eq(submissionChecklistItems.id, item.checklistItemId), eq(submissionChecklistItems.auditId, auditId)));
  }
}

export async function checklistItemBelongsToAudit(auditId: string, checklistItemId: string) {
  const [item] = await db
    .select({ id: submissionChecklistItems.id })
    .from(submissionChecklistItems)
    .where(and(eq(submissionChecklistItems.id, checklistItemId), eq(submissionChecklistItems.auditId, auditId)))
    .limit(1);
  return Boolean(item);
}

export async function updateRequirementForAudit(
  auditId: string,
  checklistItemId: string,
  patch: Partial<Pick<typeof submissionRequirements.$inferInsert, 'title' | 'description' | 'isMandatory' | 'sourceUrl' | 'sourceExcerpt'>>
) {
  const [item] = await db
    .select({ requirementId: submissionChecklistItems.requirementId })
    .from(submissionChecklistItems)
    .where(and(eq(submissionChecklistItems.id, checklistItemId), eq(submissionChecklistItems.auditId, auditId)))
    .limit(1);
  if (!item) return null;
  const [updated] = await db
    .update(submissionRequirements)
    .set({ ...patch, updatedAt: new Date() })
    .where(and(eq(submissionRequirements.id, item.requirementId), eq(submissionRequirements.auditId, auditId)))
    .returning();
  return updated ?? null;
}

export async function addEvidenceRecord(input: {
  auditId: string;
  checklistItemId: string;
  evidenceType: string;
  evidenceUrl: string;
  verificationStatus?: VerificationStatus;
  verificationDetails?: string | null;
}) {
  const [evidence] = await db
    .insert(submissionEvidence)
    .values({
      auditId: input.auditId,
      checklistItemId: input.checklistItemId,
      evidenceType: input.evidenceType,
      evidenceUrl: input.evidenceUrl,
      verificationStatus: input.verificationStatus ?? 'unverified',
      verificationDetails: input.verificationDetails ?? null,
    })
    .returning();
  return evidence;
}

export async function deleteOwnedAudit(userId: string, auditId: string) {
  const [deleted] = await db
    .delete(submissionAudits)
    .where(and(eq(submissionAudits.id, auditId), eq(submissionAudits.userId, userId)))
    .returning({ id: submissionAudits.id });
  return deleted ?? null;
}
