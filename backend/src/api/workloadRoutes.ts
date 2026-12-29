import type { IncomingMessage, ServerResponse } from 'node:http';
import type { URL } from 'node:url';
import { getAuthUser } from '../teams/auth';
import { sanitizeString, sanitizeStringArray } from '../teams/validation';
import { analyzeTeamWorkload } from '../workload/engine';
import type { TaskPriority, TaskStatus } from '../workload/types';

type SendJson = (res: ServerResponse, statusCode: number, body: unknown, origin?: string | null) => void;
type ParseBody = (req: IncomingMessage, maxBytes?: number) => Promise<unknown>;

const VALID_STATUSES: TaskStatus[] = ['backlog', 'todo', 'in_progress', 'in_review', 'completed', 'blocked'];
const VALID_PRIORITIES: TaskPriority[] = ['low', 'medium', 'high', 'critical'];

export async function handleWorkloadRoute(
  req: IncomingMessage,
  res: ServerResponse,
  url: URL,
  origin: string | undefined,
  sendJson: SendJson,
  parseBody: ParseBody
): Promise<boolean> {
  if (url.pathname !== '/api/workload/analyze' || req.method !== 'POST') {
    return false;
  }

  const auth = getAuthUser(req);
  if (!auth) {
    sendJson(res, 401, { error: 'Authentication required.' }, origin);
    return true;
  }

  try {
    const body = (await parseBody(req, 64 * 1024)) as Record<string, unknown>;
    const rawMembers = Array.isArray(body.members) ? body.members : [];
    const rawTasks = Array.isArray(body.tasks) ? body.tasks : [];

    const members = rawMembers
      .slice(0, 20)
      .filter((m): m is Record<string, unknown> => Boolean(m && typeof m === 'object'))
      .map((m) => ({
        id: sanitizeString(m.id, 64) ?? '',
        name: sanitizeString(m.name, 80) ?? 'Member',
        availableHours: Math.max(0, Math.min(200, Number(m.availableHours ?? 0) || 0)),
        skills: sanitizeStringArray(m.skills, 20, 50),
      }))
      .filter((m) => m.id.length > 0);

    const tasks = rawTasks
      .slice(0, 100)
      .filter((t): t is Record<string, unknown> => Boolean(t && typeof t === 'object'))
      .map((t) => ({
        id: sanitizeString(t.id, 64) ?? '',
        title: sanitizeString(t.title, 120) ?? 'Untitled Task',
        status: VALID_STATUSES.includes(t.status as TaskStatus) ? (t.status as TaskStatus) : 'todo',
        priority: VALID_PRIORITIES.includes(t.priority as TaskPriority) ? (t.priority as TaskPriority) : 'medium',
        estimatedHours: Math.max(0, Math.min(200, Number(t.estimatedHours ?? 0) || 0)),
        assigneeId: sanitizeString(t.assigneeId, 64),
        requiredSkills: sanitizeStringArray(t.requiredSkills, 15, 50),
        dependsOn: sanitizeStringArray(t.dependsOn, 15, 64),
      }))
      .filter((t) => t.id.length > 0);

    const report = analyzeTeamWorkload(members, tasks);
    sendJson(res, 200, { report }, origin);
  } catch (error) {
    sendJson(res, 400, { error: error instanceof Error ? error.message : 'Invalid payload.' }, origin);
  }

  return true;
}
