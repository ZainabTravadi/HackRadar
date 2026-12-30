import type { IncomingMessage, ServerResponse } from 'node:http';
import type { URL } from 'node:url';
import { getAuthUser } from '../teams/auth';
import { sanitizeString } from '../teams/validation';
import { buildLifecycleSummary, isValidLifecycleStage } from '../lifecycle/engine';
import type { TrackedOpportunityInput } from '../lifecycle/types';

type SendJson = (res: ServerResponse, statusCode: number, body: unknown, origin?: string | null) => void;
type ParseBody = (req: IncomingMessage, maxBytes?: number) => Promise<unknown>;

export async function handleLifecycleRoute(
  req: IncomingMessage,
  res: ServerResponse,
  url: URL,
  origin: string | undefined,
  sendJson: SendJson,
  parseBody: ParseBody
): Promise<boolean> {
  if (url.pathname !== '/api/lifecycle/summary' || req.method !== 'POST') {
    return false;
  }

  const auth = getAuthUser(req);
  if (!auth) {
    sendJson(res, 401, { error: 'Authentication required.' }, origin);
    return true;
  }

  try {
    const body = (await parseBody(req, 64 * 1024)) as Record<string, unknown>;
    const rawOps = Array.isArray(body.opportunities) ? body.opportunities : [];

    const opportunities: TrackedOpportunityInput[] = rawOps
      .slice(0, 100)
      .filter((o): o is Record<string, unknown> => Boolean(o && typeof o === 'object'))
      .map((o) => {
        const rawMilestones = Array.isArray(o.milestones) ? o.milestones : [];
        return {
          id: sanitizeString(o.id, 64) ?? '',
          hackathonId: sanitizeString(o.hackathonId, 64) ?? '',
          title: sanitizeString(o.title, 150) ?? 'Untitled Hackathon',
          stage: isValidLifecycleStage(o.stage) ? o.stage : 'discovered',
          registrationDeadline: sanitizeString(o.registrationDeadline, 40),
          submissionDeadline: sanitizeString(o.submissionDeadline, 40),
          milestones: rawMilestones
            .slice(0, 30)
            .filter((m): m is Record<string, unknown> => Boolean(m && typeof m === 'object'))
            .map((m, i) => ({
              id: sanitizeString(m.id, 64) ?? `ms-${i}`,
              title: sanitizeString(m.title, 120) ?? 'Milestone',
              completed: m.completed === true,
              dueDate: sanitizeString(m.dueDate, 40),
            })),
        };
      })
      .filter((o) => o.id.length > 0);

    const summary = buildLifecycleSummary(opportunities);
    sendJson(res, 200, { summary }, origin);
  } catch (error) {
    sendJson(res, 400, { error: error instanceof Error ? error.message : 'Invalid payload.' }, origin);
  }

  return true;
}
