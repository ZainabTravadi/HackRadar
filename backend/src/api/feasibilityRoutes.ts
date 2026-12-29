import type { IncomingMessage, ServerResponse } from 'node:http';
import type { URL } from 'node:url';
import { simulateIdeaFeasibility } from '../feasibility/engine';
import { sanitizeString, sanitizeStringArray } from '../teams/validation';

type SendJson = (res: ServerResponse, statusCode: number, body: unknown, origin?: string | null) => void;
type ParseBody = (req: IncomingMessage, maxBytes?: number) => Promise<unknown>;

export async function handleFeasibilityRoute(
  req: IncomingMessage,
  res: ServerResponse,
  url: URL,
  origin: string | undefined,
  sendJson: SendJson,
  parseBody: ParseBody
): Promise<boolean> {
  if (url.pathname !== '/api/feasibility/simulate' || req.method !== 'POST') {
    return false;
  }

  try {
    const body = (await parseBody(req, 32 * 1024)) as Record<string, unknown>;
    const title = sanitizeString(body.title, 120);
    if (!title || title.length < 3) {
      sendJson(res, 400, { error: 'Project title must be at least 3 characters.' }, origin);
      return true;
    }

    const durationRaw = Number(body.durationHours ?? 36);
    const durationHours = Number.isFinite(durationRaw) ? Math.max(4, Math.min(336, Math.round(durationRaw))) : 36;

    const teamSizeRaw = Number(body.teamSize ?? 2);
    const teamSize = Number.isFinite(teamSizeRaw) ? Math.max(1, Math.min(12, Math.round(teamSizeRaw))) : 2;

    const budgetRaw = Number(body.budgetUsd ?? 0);
    const budgetUsd = Number.isFinite(budgetRaw) ? Math.max(0, Math.min(100000, budgetRaw)) : 0;

    const report = simulateIdeaFeasibility({
      title,
      problemStatement: sanitizeString(body.problemStatement, 1000) ?? '',
      solution: sanitizeString(body.solution, 1000) ?? '',
      coreFeatures: sanitizeStringArray(body.coreFeatures, 20, 120),
      durationHours,
      teamSize,
      teamSkills: sanitizeStringArray(body.teamSkills, 30, 50),
      preferredStack: sanitizeStringArray(body.preferredStack, 20, 50),
      externalApis: sanitizeStringArray(body.externalApis, 15, 60),
      hasDatasets: body.hasDatasets !== false,
      budgetUsd,
    });

    sendJson(res, 200, { report }, origin);
  } catch (error) {
    sendJson(res, 400, { error: error instanceof Error ? error.message : 'Invalid request payload.' }, origin);
  }

  return true;
}
