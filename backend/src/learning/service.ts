import { and, asc, desc, eq } from 'drizzle-orm';
import { db } from '../db';
import {
  learningRoadmaps,
  roadmapMilestones,
  skillGapAnalyses,
  users,
  userSkills,
  type RoadmapMilestone,
} from '../db/schema';
import type {
  GapSkillItem,
  GeneratedRoadmap,
  LearningResource,
  MilestoneStatus,
  RoadmapStatus,
  SkillCategory,
  SkillEvidenceSource,
  SkillGapResult,
  SkillProficiency,
} from './types';

function parseJsonArray<T>(raw: string | T[] | null | undefined): T[] {
  if (!raw) return [];
  if (Array.isArray(raw)) return raw;
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as T[]) : [];
  } catch {
    return [];
  }
}

function parseAnalysisMetadata(raw: string | Record<string, unknown> | null | undefined): Record<string, unknown> {
  if (!raw) return {};
  if (typeof raw === 'object' && !Array.isArray(raw)) return raw;
  if (typeof raw !== 'string') return {};
  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? (parsed as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

export function formatSkillGapAnalysis(row: typeof skillGapAnalyses.$inferSelect) {
  return {
    ...row,
    matchedSkills: parseJsonArray<string>(row.matchedSkills),
    missingSkills: parseJsonArray<GapSkillItem>(row.missingSkills),
    partialSkills: parseJsonArray<GapSkillItem>(row.partialSkills),
    analysisMetadata: parseAnalysisMetadata(row.analysisMetadata),
  };
}

export function parseMilestoneResources(raw: string | null | undefined): LearningResource[] {
  if (!raw) return [];
  if (Array.isArray(raw)) return raw;
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

/** Normalizes persisted milestone rows into the API DTO shape (parsed `resources` array). */
export function formatRoadmapMilestone(m: RoadmapMilestone) {
  return {
    ...m,
    resources: parseMilestoneResources(m.resources),
  };
}

export async function listUserSkills(userId: string) {
  return db
    .select()
    .from(userSkills)
    .where(eq(userSkills.userId, userId))
    .orderBy(asc(userSkills.category), asc(userSkills.skillName));
}

export async function addUserSkill(input: {
  userId: string;
  skillName: string;
  category: SkillCategory;
  proficiencyLevel: SkillProficiency;
  evidenceSource: SkillEvidenceSource;
}) {
  return db.transaction(async (tx) => {
    // Serialize additions per user so simultaneous case variants cannot both pass
    // the normalized-name check before either insert commits.
    await tx.select({ id: users.id }).from(users).where(eq(users.id, input.userId)).for('update');
    const existingSkills = await tx.select({ skillName: userSkills.skillName }).from(userSkills)
      .where(eq(userSkills.userId, input.userId));
    if (existingSkills.some((skill) => skill.skillName.trim().toLowerCase() === input.skillName.trim().toLowerCase())) {
      throw new Error('Skill name must be unique regardless of letter case.');
    }

    const [created] = await tx.insert(userSkills).values(input).returning();
    return created;
  });
}

export async function updateUserSkill(
  userId: string,
  skillId: string,
  patch: { category?: SkillCategory; proficiencyLevel?: SkillProficiency }
) {
  const [updated] = await db
    .update(userSkills)
    .set({ ...patch, updatedAt: new Date() })
    .where(and(eq(userSkills.id, skillId), eq(userSkills.userId, userId)))
    .returning();
  return updated ?? null;
}

export async function deleteUserSkill(userId: string, skillId: string) {
  const [deleted] = await db
    .delete(userSkills)
    .where(and(eq(userSkills.id, skillId), eq(userSkills.userId, userId)))
    .returning({ id: userSkills.id });
  return deleted ?? null;
}

export async function saveSkillGapAnalysis(userId: string, result: SkillGapResult) {
  const [record] = await db
    .insert(skillGapAnalyses)
    .values({
      userId,
      targetType: result.targetType,
      targetId: result.targetId,
      targetLabel: result.targetLabel,
      matchedSkills: JSON.stringify(result.matchedSkills),
      missingSkills: JSON.stringify(result.missingSkills),
      partialSkills: JSON.stringify(result.partialSkills),
      analysisMetadata: JSON.stringify({
        requirementsIncomplete: result.requirementsIncomplete,
        incompleteReason: result.incompleteReason,
        summary: result.summary,
      }),
    })
    .returning();
  return record;
}

export async function listSkillGapHistory(userId: string) {
  const rows = await db
    .select()
    .from(skillGapAnalyses)
    .where(eq(skillGapAnalyses.userId, userId))
    .orderBy(desc(skillGapAnalyses.createdAt))
    .limit(20);
  return rows.map(formatSkillGapAnalysis);
}

export async function createRoadmapWithMilestones(
  userId: string,
  analysisId: string | null,
  roadmap: GeneratedRoadmap
) {
  return db.transaction(async (tx) => {
    const [created] = await tx
      .insert(learningRoadmaps)
      .values({
        userId,
        analysisId,
        title: roadmap.title,
        description: roadmap.description,
        targetGoal: roadmap.targetGoal,
        status: 'active',
      })
      .returning();

    const milestoneRows =
      roadmap.milestones.length > 0
        ? await tx
            .insert(roadmapMilestones)
            .values(
              roadmap.milestones.map((m) => ({
                roadmapId: created.id,
                title: m.title,
                description: m.description,
                phase: m.phase,
                topics: m.topics,
                exercises: m.exercises,
                estimatedDuration: m.estimatedDuration,
                orderIndex: m.orderIndex,
                status: 'not_started' as MilestoneStatus,
                resources: JSON.stringify(m.resources),
                completionCriteria: m.completionCriteria,
              }))
            )
            .returning()
        : [];

    return { roadmap: created, milestones: milestoneRows };
  });
}

export function calculateRoadmapProgress(milestones: Array<{ status: MilestoneStatus }>) {
  const total = milestones.length;
  const completed = milestones.filter((m) => m.status === 'completed').length;
  const inProgress = milestones.filter((m) => m.status === 'in_progress').length;
  const remaining = total - completed;
  const completionPercentage = total === 0 ? 0 : Math.round((completed / total) * 100);
  return { total, completed, inProgress, remaining, completionPercentage };
}

export async function listUserRoadmaps(userId: string) {
  return db
    .select()
    .from(learningRoadmaps)
    .where(eq(learningRoadmaps.userId, userId))
    .orderBy(desc(learningRoadmaps.updatedAt));
}

export async function getOwnedRoadmapDetail(userId: string, roadmapId: string) {
  const [roadmap] = await db
    .select()
    .from(learningRoadmaps)
    .where(and(eq(learningRoadmaps.id, roadmapId), eq(learningRoadmaps.userId, userId)))
    .limit(1);

  if (!roadmap) return null;

  const milestones = await db
    .select()
    .from(roadmapMilestones)
    .where(eq(roadmapMilestones.roadmapId, roadmapId))
    .orderBy(asc(roadmapMilestones.orderIndex));

  return {
    roadmap,
    milestones: milestones.map(formatRoadmapMilestone),
    progress: calculateRoadmapProgress(milestones),
  };
}

export async function updateMilestoneProgress(
  userId: string,
  roadmapId: string,
  milestoneId: string,
  status: MilestoneStatus
) {
  return db.transaction(async (tx) => {
    const [roadmap] = await tx
      .select({ id: learningRoadmaps.id })
      .from(learningRoadmaps)
      .where(and(eq(learningRoadmaps.id, roadmapId), eq(learningRoadmaps.userId, userId)))
      .limit(1);

    if (!roadmap) return null;

    const [updated] = await tx
      .update(roadmapMilestones)
      .set({ status, updatedAt: new Date() })
      .where(and(eq(roadmapMilestones.id, milestoneId), eq(roadmapMilestones.roadmapId, roadmapId)))
      .returning();

    if (!updated) return null;

    const allMilestones = await tx
      .select({ status: roadmapMilestones.status })
      .from(roadmapMilestones)
      .where(eq(roadmapMilestones.roadmapId, roadmapId));

    const progress = calculateRoadmapProgress(allMilestones);
    const nextRoadmapStatus: RoadmapStatus =
      progress.total > 0 && progress.completed === progress.total ? 'completed' : 'active';

    await tx
      .update(learningRoadmaps)
      .set({ status: nextRoadmapStatus, updatedAt: new Date() })
      .where(eq(learningRoadmaps.id, roadmapId));

    return {
      milestone: formatRoadmapMilestone(updated),
      progress,
      roadmapStatus: nextRoadmapStatus,
    };
  });
}

export async function deleteOwnedRoadmap(userId: string, roadmapId: string) {
  const [deleted] = await db
    .delete(learningRoadmaps)
    .where(and(eq(learningRoadmaps.id, roadmapId), eq(learningRoadmaps.userId, userId)))
    .returning({ id: learningRoadmaps.id });
  return deleted ?? null;
}
