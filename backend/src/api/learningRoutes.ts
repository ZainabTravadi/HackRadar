import type { IncomingMessage, ServerResponse } from 'node:http';
import type { URL } from 'node:url';
import { getAuthUser } from '../teams/auth';
import { getHackathonByIdOrSlug } from '../teams/service';
import { sanitizeString, sanitizeStringArray } from '../teams/validation';
import { analyzeSkillGaps } from '../learning/analyzer';
import { generateLearningRoadmap } from '../learning/roadmapGenerator';
import {
  addUserSkill,
  createRoadmapWithMilestones,
  deleteOwnedRoadmap,
  deleteUserSkill,
  formatRoadmapMilestone,
  getOwnedRoadmapDetail,
  listSkillGapHistory,
  listUserRoadmaps,
  listUserSkills,
  saveSkillGapAnalysis,
  updateMilestoneProgress,
  updateUserSkill,
} from '../learning/service';
import type {
  MilestoneStatus,
  SkillCategory,
  SkillGapTargetType,
  SkillProficiency,
} from '../learning/types';

type SendJson = (res: ServerResponse, statusCode: number, body: unknown, origin?: string | null) => void;
type ParseBody = (req: IncomingMessage, maxBytes?: number) => Promise<unknown>;

const VALID_CATEGORIES: SkillCategory[] = ['language', 'framework', 'database', 'cloud', 'ai_ml', 'devops', 'tool', 'other'];
const VALID_PROFICIENCIES: SkillProficiency[] = ['beginner', 'intermediate', 'advanced'];
const VALID_TARGET_TYPES: SkillGapTargetType[] = ['hackathon', 'category', 'goal', 'role'];
const VALID_MILESTONE_STATUSES: MilestoneStatus[] = ['not_started', 'in_progress', 'completed'];

function isUuid(value: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
}

export async function handleLearningRoute(
  req: IncomingMessage,
  res: ServerResponse,
  url: URL,
  origin: string | undefined,
  sendJson: SendJson,
  parseBody: ParseBody
): Promise<boolean> {
  const path = url.pathname;
  const method = req.method ?? 'GET';

  if (
    !path.startsWith('/api/v1/skills') &&
    !path.startsWith('/api/v1/skill-gap') &&
    !path.startsWith('/api/v1/learning-roadmaps') &&
    !path.match(/^\/api\/v1\/hackathons\/[^/]+\/skill-readiness$/)
  ) {
    return false;
  }

  const auth = getAuthUser(req);
  if (!auth) {
    sendJson(res, 401, { error: 'Authentication required.' }, origin);
    return true;
  }

  // --- Skills CRUD ---
  if (path === '/api/v1/skills' && method === 'GET') {
    const skills = await listUserSkills(auth.userId);
    sendJson(res, 200, { skills }, origin);
    return true;
  }

  if (path === '/api/v1/skills' && method === 'POST') {
    try {
      const body = (await parseBody(req)) as Record<string, unknown>;
      const skillName = sanitizeString(body.skillName, 80);
      if (!skillName) {
        sendJson(res, 400, { error: 'Skill name is required.' }, origin);
        return true;
      }
      const category = VALID_CATEGORIES.includes(body.category as SkillCategory)
        ? (body.category as SkillCategory)
        : 'other';
      const proficiencyLevel = VALID_PROFICIENCIES.includes(body.proficiencyLevel as SkillProficiency)
        ? (body.proficiencyLevel as SkillProficiency)
        : 'beginner';
      // Reject case-insensitive duplicates (analyzer compares lowercase names).
      // Original casing is preserved for display; exact duplicates still hit
      // the unique index and are mapped to 409 by the catch below.
      const normalizedSkillName = skillName.toLowerCase();
      const existing = await listUserSkills(auth.userId);
      if (existing.some((s) => s.skillName.toLowerCase() === normalizedSkillName)) {
        sendJson(res, 409, { error: 'A skill with that name (case-insensitive) already exists.' }, origin);
        return true;
      }
      const skill = await addUserSkill({
        userId: auth.userId,
        skillName,
        category,
        proficiencyLevel,
        // Evidence labels are assigned only by trusted integrations, never by client input.
        evidenceSource: 'declared',
      });
      sendJson(res, 201, { skill }, origin);
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Could not add skill.';
      const status = msg.toLowerCase().includes('unique') ? 409 : 400;
      sendJson(res, status, { error: status === 409 ? 'Skill already exists in your profile.' : msg }, origin);
    }
    return true;
  }

  const skillMatch = path.match(/^\/api\/v1\/skills\/([^/]+)$/);
  if (skillMatch) {
    const skillId = skillMatch[1];
    if (!isUuid(skillId)) {
      sendJson(res, 400, { error: 'Invalid skill ID.' }, origin);
      return true;
    }

    if (method === 'PATCH') {
      try {
        const body = (await parseBody(req)) as Record<string, unknown>;
        const patch: { category?: SkillCategory; proficiencyLevel?: SkillProficiency } = {};
        if (body.category !== undefined) {
          if (!VALID_CATEGORIES.includes(body.category as SkillCategory)) {
            sendJson(res, 400, { error: `Invalid skill category. Must be one of: ${VALID_CATEGORIES.join(', ')}.` }, origin);
            return true;
          }
          patch.category = body.category as SkillCategory;
        }
        if (body.proficiencyLevel !== undefined) {
          if (!VALID_PROFICIENCIES.includes(body.proficiencyLevel as SkillProficiency)) {
            sendJson(res, 400, { error: `Invalid proficiency level. Must be one of: ${VALID_PROFICIENCIES.join(', ')}.` }, origin);
            return true;
          }
          patch.proficiencyLevel = body.proficiencyLevel as SkillProficiency;
        }
        if (Object.keys(patch).length === 0) {
          sendJson(res, 400, { error: 'At least one valid field (category or proficiencyLevel) is required.' }, origin);
          return true;
        }
        const updated = await updateUserSkill(auth.userId, skillId, patch);
        if (!updated) {
          sendJson(res, 404, { error: 'Skill not found.' }, origin);
          return true;
        }
        sendJson(res, 200, { skill: updated }, origin);
      } catch (error) {
        sendJson(res, 400, { error: error instanceof Error ? error.message : 'Invalid payload.' }, origin);
      }
      return true;
    }

    if (method === 'DELETE') {
      const deleted = await deleteUserSkill(auth.userId, skillId);
      if (!deleted) {
        sendJson(res, 404, { error: 'Skill not found.' }, origin);
        return true;
      }
      sendJson(res, 200, { deletedId: deleted.id }, origin);
      return true;
    }
  }

  // --- Skill Gap Analysis ---
  if (path === '/api/v1/skill-gap/analyze' && method === 'POST') {
    try {
      const body = (await parseBody(req)) as Record<string, unknown>;
      const targetType = VALID_TARGET_TYPES.includes(body.targetType as SkillGapTargetType)
        ? (body.targetType as SkillGapTargetType)
        : 'goal';
      const requiredSkills = sanitizeStringArray(body.requiredSkills, 30, 60);
      let targetId = sanitizeString(body.targetId, 120);
      let targetLabel = sanitizeString(body.targetLabel, 150) ?? 'Custom Learning Goal';
      let hackathonThemes: string[] = [];

      if (targetType === 'hackathon') {
        if (!targetId) {
          sendJson(res, 400, { error: 'Hackathon target ID is required.' }, origin);
          return true;
        }
        const hackathon = await getHackathonByIdOrSlug(targetId);
        if (!hackathon) {
          sendJson(res, 400, { error: 'A valid hackathon target ID or slug is required.' }, origin);
          return true;
        }
        targetId = hackathon.id;
        targetLabel = hackathon.title;
        hackathonThemes = hackathon.themes ?? [];
      }

      const skills = await listUserSkills(auth.userId);
      const analysis = analyzeSkillGaps(skills, {
        targetType,
        targetId,
        targetLabel,
        requiredSkills,
        hackathonThemes,
      });

      const saved = await saveSkillGapAnalysis(auth.userId, analysis);
      sendJson(res, 200, { analysisId: saved.id, analysis }, origin);
    } catch (error) {
      sendJson(res, 400, { error: error instanceof Error ? error.message : 'Analysis failed.' }, origin);
    }
    return true;
  }

  if (path === '/api/v1/skill-gap/history' && method === 'GET') {
    const history = await listSkillGapHistory(auth.userId);
    sendJson(res, 200, { history }, origin);
    return true;
  }

  // --- Hackathon Skill Readiness ---
  const readinessMatch = path.match(/^\/api\/v1\/hackathons\/([^/]+)\/skill-readiness$/);
  if (readinessMatch && method === 'GET') {
    const hackathonRef = readinessMatch[1];
    const hackathon = await getHackathonByIdOrSlug(hackathonRef);
    if (!hackathon) {
      sendJson(res, 404, { error: 'Hackathon not found.' }, origin);
      return true;
    }
    const skills = await listUserSkills(auth.userId);
    const analysis = analyzeSkillGaps(skills, {
      targetType: 'hackathon',
      targetId: hackathon.id,
      targetLabel: hackathon.title,
      hackathonThemes: hackathon.themes ?? [],
    });
    sendJson(res, 200, {
      hackathon: {
        id: hackathon.id,
        slug: hackathon.slug,
        title: hackathon.title,
        themes: hackathon.themes,
        sourceUrl: hackathon.sourceUrl,
      },
      readiness: analysis,
    }, origin);
    return true;
  }

  // --- Learning Roadmaps ---
  if (path === '/api/v1/learning-roadmaps/generate' && method === 'POST') {
    try {
      const body = (await parseBody(req)) as Record<string, unknown>;
      const targetType = VALID_TARGET_TYPES.includes(body.targetType as SkillGapTargetType)
        ? (body.targetType as SkillGapTargetType)
        : 'goal';
      const requiredSkills = sanitizeStringArray(body.requiredSkills, 30, 60);
      let targetId = sanitizeString(body.targetId, 120);
      let targetLabel = sanitizeString(body.targetLabel, 150) ?? 'Custom Learning Goal';
      let hackathonThemes: string[] = [];

      if (targetType === 'hackathon') {
        if (!targetId) {
          sendJson(res, 400, { error: 'Hackathon target ID is required.' }, origin);
          return true;
        }
        const hackathon = await getHackathonByIdOrSlug(targetId);
        if (!hackathon) {
          sendJson(res, 400, { error: 'A valid hackathon target ID or slug is required.' }, origin);
          return true;
        }
        targetId = hackathon.id;
        targetLabel = hackathon.title;
        hackathonThemes = hackathon.themes ?? [];
      }

      const skills = await listUserSkills(auth.userId);
      const analysis = analyzeSkillGaps(skills, {
        targetType,
        targetId,
        targetLabel,
        requiredSkills,
        hackathonThemes,
      });

      const savedAnalysis = await saveSkillGapAnalysis(auth.userId, analysis);
      const generated = generateLearningRoadmap(analysis, sanitizeString(body.targetGoal, 200) ?? undefined);
      const persisted = await createRoadmapWithMilestones(auth.userId, savedAnalysis.id, generated);

      sendJson(res, 201, {
        roadmap: persisted.roadmap,
        milestones: persisted.milestones.map(formatRoadmapMilestone),
        generationMode: generated.generationMode,
        analysis,
      }, origin);
    } catch (error) {
      sendJson(res, 400, { error: error instanceof Error ? error.message : 'Roadmap generation failed.' }, origin);
    }
    return true;
  }

  if (path === '/api/v1/learning-roadmaps' && method === 'GET') {
    const roadmaps = await listUserRoadmaps(auth.userId);
    sendJson(res, 200, { roadmaps }, origin);
    return true;
  }

  const progressMatch = path.match(/^\/api\/v1\/learning-roadmaps\/([^/]+)\/milestones\/([^/]+)\/progress$/);
  if (progressMatch && method === 'PATCH') {
    const [, roadmapId, milestoneId] = progressMatch;
    if (!isUuid(roadmapId) || !isUuid(milestoneId)) {
      sendJson(res, 400, { error: 'Invalid roadmap or milestone ID.' }, origin);
      return true;
    }
    try {
      const body = (await parseBody(req)) as Record<string, unknown>;
      if (!VALID_MILESTONE_STATUSES.includes(body.status as MilestoneStatus)) {
        sendJson(res, 400, { error: 'Status must be not_started, in_progress, or completed.' }, origin);
        return true;
      }
      const updated = await updateMilestoneProgress(
        auth.userId,
        roadmapId,
        milestoneId,
        body.status as MilestoneStatus
      );
      if (!updated) {
        sendJson(res, 404, { error: 'Roadmap or milestone not found.' }, origin);
        return true;
      }
      sendJson(res, 200, updated, origin);
    } catch (error) {
      sendJson(res, 400, { error: error instanceof Error ? error.message : 'Failed to update progress.' }, origin);
    }
    return true;
  }

  const roadmapProgressGet = path.match(/^\/api\/v1\/learning-roadmaps\/([^/]+)\/progress$/);
  if (roadmapProgressGet && method === 'GET') {
    const roadmapId = roadmapProgressGet[1];
    if (!isUuid(roadmapId)) {
      sendJson(res, 400, { error: 'Invalid roadmap ID.' }, origin);
      return true;
    }
    const detail = await getOwnedRoadmapDetail(auth.userId, roadmapId);
    if (!detail) {
      sendJson(res, 404, { error: 'Roadmap not found.' }, origin);
      return true;
    }
    sendJson(res, 200, { progress: detail.progress }, origin);
    return true;
  }

  const roadmapDetailMatch = path.match(/^\/api\/v1\/learning-roadmaps\/([^/]+)$/);
  if (roadmapDetailMatch) {
    const roadmapId = roadmapDetailMatch[1];
    if (!isUuid(roadmapId)) {
      sendJson(res, 400, { error: 'Invalid roadmap ID.' }, origin);
      return true;
    }

    if (method === 'GET') {
      const detail = await getOwnedRoadmapDetail(auth.userId, roadmapId);
      if (!detail) {
        sendJson(res, 404, { error: 'Roadmap not found.' }, origin);
        return true;
      }
      sendJson(res, 200, detail, origin);
      return true;
    }

    if (method === 'DELETE') {
      const deleted = await deleteOwnedRoadmap(auth.userId, roadmapId);
      if (!deleted) {
        sendJson(res, 404, { error: 'Roadmap not found.' }, origin);
        return true;
      }
      sendJson(res, 200, { deletedId: deleted.id }, origin);
      return true;
    }
  }

  return false;
}
