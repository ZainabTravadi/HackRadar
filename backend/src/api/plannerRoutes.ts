import type { IncomingMessage, ServerResponse } from 'node:http';
import type { URL } from 'node:url';
import { getAuthUser } from '../teams/auth';
import { sanitizeString } from '../teams/validation';
import { analyzeScheduleAndCapacity } from '../planner/engine';

type SendJson = (res: ServerResponse, statusCode: number, body: unknown, origin?: string | null) => void;
type ParseBody = (req: IncomingMessage, maxBytes?: number) => Promise<unknown>;

export async function handlePlannerRoute(
  req: IncomingMessage,
  res: ServerResponse,
  url: URL,
  origin: string | undefined,
  sendJson: SendJson,
  parseBody: ParseBody
): Promise<boolean> {
  if (url.pathname !== '/api/planner/analyze' || req.method !== 'POST') {
    return false;
  }

  const auth = getAuthUser(req);
  if (!auth) {
    sendJson(res, 401, { error: 'Authentication required.' }, origin);
    return true;
  }

  try {
    const body = (await parseBody(req, 64 * 1024)) as Record<string, unknown>;
    const rawEvents = Array.isArray(body.hackathons) ? body.hackathons : [];
    const prefsRaw = (body.preferences && typeof body.preferences === 'object')
      ? (body.preferences as Record<string, unknown>)
      : {};

    const hackathons = rawEvents
      .slice(0, 30)
      .filter((h): h is Record<string, unknown> => Boolean(h && typeof h === 'object'))
      .map((h) => ({
        id: sanitizeString(h.id, 64) ?? '',
        title: sanitizeString(h.title, 150) ?? 'Untitled Hackathon',
        registrationDeadline: sanitizeString(h.registrationDeadline, 40),
        startDate: sanitizeString(h.startDate, 40),
        endDate: sanitizeString(h.endDate, 40),
        submissionDeadline: sanitizeString(h.submissionDeadline, 40),
        estimatedHours: Math.max(0, Math.min(200, Number(h.estimatedHours ?? 0) || 0)),
      }))
      .filter((h) => h.id.length > 0);

    const report = analyzeScheduleAndCapacity(hackathons, {
      hoursPerDay: Math.max(1, Math.min(16, Number(prefsRaw.hoursPerDay ?? 4) || 4)),
      daysPerWeek: Math.max(1, Math.min(7, Number(prefsRaw.daysPerWeek ?? 5) || 5)),
      maxSimultaneousCommitments: Math.max(1, Math.min(10, Number(prefsRaw.maxSimultaneousCommitments ?? 2) || 2)),
      deadlineWarningDays: Math.max(1, Math.min(30, Number(prefsRaw.deadlineWarningDays ?? 3) || 3)),
    });

    sendJson(res, 200, { report }, origin);
  } catch (error) {
    sendJson(res, 400, { error: error instanceof Error ? error.message : 'Invalid payload.' }, origin);
  }

  return true;
}
