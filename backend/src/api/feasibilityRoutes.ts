import type { IncomingMessage, ServerResponse } from 'node:http';
import type { URL } from 'node:url';
import { desc, eq } from 'drizzle-orm';
import { db } from '../db';
import { feasibilityReports } from '../db/schema';
import { getAuthUser } from '../teams/auth';
import { sanitizeString, sanitizeStringArray } from '../teams/validation';
import { simulateIdeaFeasibility } from '../feasibility/engine';
import type { IdeaInput } from '../feasibility/types';

type SendJson = (res: ServerResponse, statusCode: number, body: unknown, origin?: string | null) => void;
type ParseBody = (req: IncomingMessage, maxBytes?: number) => Promise<unknown>;

function normalizeIdeaInput(value: unknown): { input?: IdeaInput; error?: string } {
  const body = value && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, unknown>
    : {};
  const title = sanitizeString(body.title, 120);
  if (!title || title.length < 3) return { error: 'Project title must be at least 3 characters.' };

  const durationRaw = Number(body.durationHours ?? 36);
  const teamSizeRaw = Number(body.teamSize ?? 2);
  const budgetRaw = Number(body.budgetUsd ?? 0);
  const durationHours = Number.isFinite(durationRaw) ? Math.max(4, Math.min(336, Math.round(durationRaw))) : 36;
  const teamSize = Number.isFinite(teamSizeRaw) ? Math.max(1, Math.min(12, Math.round(teamSizeRaw))) : 2;
  const budgetUsd = Number.isFinite(budgetRaw) ? Math.max(0, Math.min(100000, budgetRaw)) : 0;

  return { input: {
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
  } };
}

function parseSavedReport(row: typeof feasibilityReports.$inferSelect) {
  try {
    return { id: row.id, title: row.title, input: JSON.parse(row.input) as IdeaInput, report: JSON.parse(row.report), createdAt: row.createdAt, updatedAt: row.updatedAt };
  } catch {
    return null;
  }
}

export async function handleFeasibilityRoute(
  req: IncomingMessage, res: ServerResponse, url: URL, origin: string | undefined,
  sendJson: SendJson, parseBody: ParseBody
): Promise<boolean> {
  const path = url.pathname;

  if (path === '/api/feasibility/simulate' && req.method === 'POST') {
    try {
      const normalized = normalizeIdeaInput(await parseBody(req, 32 * 1024));
      if (!normalized.input) { sendJson(res, 400, { error: normalized.error ?? 'Invalid request payload.' }, origin); return true; }
      sendJson(res, 200, { report: simulateIdeaFeasibility(normalized.input) }, origin);
    } catch (error) {
      sendJson(res, 400, { error: error instanceof Error ? error.message : 'Invalid request payload.' }, origin);
    }
    return true;
  }

  if (path !== '/api/feasibility/reports' || !['GET', 'POST'].includes(req.method ?? '')) return false;
  const auth = getAuthUser(req);
  if (!auth) { sendJson(res, 401, { error: 'Authentication required.' }, origin); return true; }

  if (req.method === 'GET') {
    const rows = await db.select().from(feasibilityReports)
      .where(eq(feasibilityReports.userId, auth.userId))
      .orderBy(desc(feasibilityReports.updatedAt)).limit(50);
    sendJson(res, 200, { reports: rows.map(parseSavedReport).filter(Boolean) }, origin);
    return true;
  }

  try {
    const body = await parseBody(req, 128 * 1024);
    const source = body && typeof body === 'object' && !Array.isArray(body) && 'input' in body
      ? (body as Record<string, unknown>).input : body;
    const normalized = normalizeIdeaInput(source);
    if (!normalized.input) { sendJson(res, 400, { error: normalized.error ?? 'Invalid request payload.' }, origin); return true; }
    const report = simulateIdeaFeasibility(normalized.input);
    const [saved] = await db.insert(feasibilityReports).values({
      userId: auth.userId, title: normalized.input.title,
      input: JSON.stringify(normalized.input), report: JSON.stringify(report),
    }).returning();
    sendJson(res, 201, { report: parseSavedReport(saved) }, origin);
  } catch (error) {
    sendJson(res, 400, { error: error instanceof Error ? error.message : 'Unable to save report.' }, origin);
  }
  return true;
}
