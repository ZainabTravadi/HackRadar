import type { IncomingMessage, ServerResponse } from 'node:http';
import type { URL } from 'node:url';
import { and, eq } from 'drizzle-orm';
import { db } from '../db';
import { developerProfiles, teamMembers, teams, users, workloadTasks } from '../db/schema';
import { getAuthUser } from '../teams/auth';
import { sanitizeString, sanitizeStringArray } from '../teams/validation';
import { analyzeTeamWorkload } from '../workload/engine';
import type { TaskPriority, TaskStatus, WorkloadMemberInput, WorkloadTaskInput } from '../workload/types';

type SendJson = (res: ServerResponse, statusCode: number, body: unknown, origin?: string | null) => void;
type ParseBody = (req: IncomingMessage, maxBytes?: number) => Promise<unknown>;
const STATUSES: TaskStatus[] = ['backlog', 'todo', 'in_progress', 'in_review', 'completed', 'blocked'];
const PRIORITIES: TaskPriority[] = ['low', 'medium', 'high', 'critical'];

function validId(value: unknown): string | null { const id = sanitizeString(value, 64); return id && /^[0-9a-f-]{36}$/i.test(id) ? id : null; }
async function teamAccess(teamId: string, userId: string) {
  const [row] = await db.select({ role: teamMembers.role, ownerId: teams.ownerId }).from(teamMembers).innerJoin(teams, eq(teamMembers.teamId, teams.id)).where(and(eq(teamMembers.teamId, teamId), eq(teamMembers.userId, userId))).limit(1);
  return row ?? null;
}
function availableHours(availability: string | null | undefined): number { if (availability === 'full_time') return 40; if (availability === 'part_time') return 20; if (availability === 'weekends') return 16; return 24; }

async function loadAnalysis(teamId: string): Promise<{ members: WorkloadMemberInput[]; tasks: WorkloadTaskInput[] }> {
  const members = await db.select({ userId: teamMembers.userId, name: users.displayName, profile: developerProfiles }).from(teamMembers).innerJoin(users, eq(teamMembers.userId, users.id)).leftJoin(developerProfiles, eq(teamMembers.userId, developerProfiles.userId)).where(eq(teamMembers.teamId, teamId));
  const tasks = await db.select().from(workloadTasks).where(eq(workloadTasks.teamId, teamId));
  return {
    members: members.map((m) => ({ id: m.userId, name: m.name, availableHours: availableHours(m.profile?.availability), skills: [...(m.profile?.languages ?? []), ...(m.profile?.frameworks ?? []), ...(m.profile?.tools ?? [])] })),
    tasks: tasks.map((t) => ({ id: t.id, title: t.title, status: t.status as TaskStatus, priority: t.priority as TaskPriority, estimatedHours: t.estimatedHours, assigneeId: t.assigneeId, requiredSkills: t.requiredSkills, dependsOn: t.dependsOn, deadline: t.deadline?.toISOString() ?? null, progress: t.progress, blocker: t.blocker, selfReportedHours: t.selfReportedHours, reviewApproved: t.reviewApproved })),
  };
}

function taskInput(body: Record<string, unknown>, existing?: typeof workloadTasks.$inferSelect) {
  const status = STATUSES.includes(body.status as TaskStatus) ? body.status as TaskStatus : existing?.status as TaskStatus ?? 'todo';
  const priority = PRIORITIES.includes(body.priority as TaskPriority) ? body.priority as TaskPriority : existing?.priority as TaskPriority ?? 'medium';
  const rawDeadline = body.deadline === null || body.deadline === '' ? null : sanitizeString(body.deadline, 40) ?? existing?.deadline?.toISOString() ?? null;
  if (rawDeadline && Number.isNaN(Date.parse(rawDeadline))) throw new Error('deadline must be a valid date');
  return { title: sanitizeString(body.title, 120) ?? existing?.title ?? 'Untitled task', description: sanitizeString(body.description, 2000) ?? existing?.description ?? null, status, priority, estimatedHours: Math.max(0, Math.min(200, Number(body.estimatedHours ?? existing?.estimatedHours ?? 0) || 0)), selfReportedHours: body.selfReportedHours === null ? null : Math.max(0, Math.min(500, Number(body.selfReportedHours ?? existing?.selfReportedHours ?? 0) || 0)), deadline: rawDeadline ? new Date(rawDeadline) : null, assigneeId: body.assigneeId === null ? null : validId(body.assigneeId) ?? existing?.assigneeId ?? null, requiredSkills: sanitizeStringArray(body.requiredSkills ?? existing?.requiredSkills, 15, 50), dependsOn: (Array.isArray(body.dependsOn) ? body.dependsOn : existing?.dependsOn ?? []).map(validId).filter((id): id is string => Boolean(id)), progress: Math.max(0, Math.min(100, Number(body.progress ?? existing?.progress ?? 0) || 0)), blocker: sanitizeString(body.blocker, 1000) ?? existing?.blocker ?? null, reviewApproved: Boolean(body.reviewApproved ?? existing?.reviewApproved ?? false), updatedAt: new Date() };
}

export async function handleWorkloadRoute(req: IncomingMessage, res: ServerResponse, url: URL, origin: string | undefined, sendJson: SendJson, parseBody: ParseBody): Promise<boolean> {
  const match = url.pathname.match(/^\/api\/teams\/([0-9a-f-]{36})\/workload(?:\/tasks(?:\/([0-9a-f-]{36}))?)?(?:\/analyze)?$/i);
  const legacy = url.pathname === '/api/workload/analyze' && req.method === 'POST';
  if (!match && !legacy) return false;
  const auth = getAuthUser(req);
  if (!auth) { sendJson(res, 401, { error: 'Authentication required.' }, origin); return true; }
  if (legacy) { sendJson(res, 400, { error: 'Use /api/teams/:teamId/workload/analyze for team-scoped analysis.' }, origin); return true; }
  const teamId = match![1]; const taskId = match![2]; const access = await teamAccess(teamId, auth.userId);
  if (!access) { sendJson(res, 403, { error: 'You are not a member of this team.' }, origin); return true; }
  try {
    if (req.method === 'GET' && !taskId) { const data = await loadAnalysis(teamId); sendJson(res, 200, { tasks: data.tasks, report: analyzeTeamWorkload(data.members, data.tasks) }, origin); return true; }
    if (req.method === 'POST' && url.pathname.endsWith('/analyze')) { const data = await loadAnalysis(teamId); sendJson(res, 200, { report: analyzeTeamWorkload(data.members, data.tasks) }, origin); return true; }
    const body = (await parseBody(req, 64 * 1024)) as Record<string, unknown>;
    if (req.method === 'POST' && !taskId) {
      const input = taskInput(body);
      if (input.assigneeId) { const assigned = await db.select({ id: teamMembers.id }).from(teamMembers).where(and(eq(teamMembers.teamId, teamId), eq(teamMembers.userId, input.assigneeId))).limit(1); if (!assigned.length) { sendJson(res, 400, { error: 'Assignee must be a member of this team.' }, origin); return true; } }
      const [task] = await db.insert(workloadTasks).values({ ...input, teamId, createdBy: auth.userId }).returning(); sendJson(res, 201, { task }, origin); return true;
    }
    if (req.method === 'PATCH' && taskId) {
      const [existing] = await db.select().from(workloadTasks).where(and(eq(workloadTasks.id, taskId), eq(workloadTasks.teamId, teamId))).limit(1);
      if (!existing) { sendJson(res, 404, { error: 'Task not found.' }, origin); return true; }
      const requestedAssignee = body.assigneeId === null ? null : validId(body.assigneeId);
      if (requestedAssignee !== existing.assigneeId && body.assigneeId !== undefined && body.confirmReassignment !== true && access.role !== 'owner') { sendJson(res, 409, { error: 'Reassignment requires explicit confirmation.' }, origin); return true; }
      const input = taskInput(body, existing);
      if (input.assigneeId) { const assigned = await db.select({ id: teamMembers.id }).from(teamMembers).where(and(eq(teamMembers.teamId, teamId), eq(teamMembers.userId, input.assigneeId))).limit(1); if (!assigned.length) { sendJson(res, 400, { error: 'Assignee must be a member of this team.' }, origin); return true; } }
      const [task] = await db.update(workloadTasks).set(input).where(and(eq(workloadTasks.id, taskId), eq(workloadTasks.teamId, teamId))).returning(); sendJson(res, 200, { task }, origin); return true;
    }
    sendJson(res, 405, { error: 'Method not allowed.' }, origin); return true;
  } catch (error) { sendJson(res, 400, { error: error instanceof Error ? error.message : 'Invalid workload request.' }, origin); return true; }
}
