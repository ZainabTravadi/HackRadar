import { getFellowshipContributor, getFellowshipLeaderboard, getPublicContributorsResult, recordMergedContribution, type RecordContributionInput } from '../services/fellowship';
import { logPrivacySafeFailure } from '../utils/safeLog';
import type { IncomingMessage, ServerResponse } from 'node:http';
type SendJson = (res: ServerResponse, statusCode: number, body: unknown, origin?: string | null) => void;

export async function handleFellowshipRoute(req: IncomingMessage, res: ServerResponse, url: URL, origin: string | undefined, sendJson: SendJson, checkInternalAuth: (req: IncomingMessage) => boolean, parseBody: (req: IncomingMessage, maxBytes?: number) => Promise<unknown>): Promise<boolean> {
  if (url.pathname === '/api/contributors' && req.method === 'GET') {
    try {
      const result = await getPublicContributorsResult();
      sendJson(
        res,
        200,
        {
          updatedAt: new Date().toISOString(),
          contributors: result.contributors,
          partial: result.partial,
        },
        origin,
      );
    } catch {
      logPrivacySafeFailure('public_contributors_fetch_failed');
      sendJson(res, 503, { error: 'Contributor directory is temporarily unavailable.' }, origin);
    }
    return true;
  }

  if (url.pathname === '/api/fellowship/leaderboard' && req.method === 'GET') {
    const leaderboard = await getFellowshipLeaderboard();
    sendJson(res, 200, {
      updatedAt: new Date().toISOString(),
      leaderboard,
    }, origin);
    return true;
  }

  const fellowshipContributorMatch = url.pathname.match(/^\/api\/fellowship\/contributors\/([^/]+)$/);
  if (fellowshipContributorMatch && req.method === 'GET') {
    let username: string;
    try {
      username = decodeURIComponent(fellowshipContributorMatch[1]);
    } catch {
      sendJson(res, 400, { error: 'Malformed URL path encoding' }, origin);
      return true;
    }
    const contributor = await getFellowshipContributor(username);
    if (!contributor) {
      sendJson(res, 404, { error: 'Contributor not found' }, origin);
      return true;
    }
    sendJson(res, 200, { contributor, updatedAt: new Date().toISOString() }, origin);
    return true;
  }

  if (url.pathname === '/internal/fellowship/contributions' && req.method === 'POST') {
    if (!checkInternalAuth(req)) {
      sendJson(res, 401, { error: 'Unauthorized' }, origin);
      return true;
    }

    try {
      const body = await parseBody(req, 64 * 1024);
      const result = await recordMergedContribution(body as RecordContributionInput);
      sendJson(res, result.recorded ? 201 : 200, {
        success: result.recorded,
        duplicate: result.duplicate,
        ...(result.recorded ? { contribution: result.contribution } : {}),
        ...(result.recorded || result.duplicate ? {} : { reason: result.reason }),
      }, origin);
      return true;
    } catch (error) {
      if (error instanceof Error && error.message === 'Invalid JSON payload') {
        sendJson(res, 400, { success: false, error: error.message }, origin);
        return true;
      }
      if (error instanceof Error && error.message === 'Request body too large') {
        sendJson(res, 413, { success: false, error: error.message }, origin);
        return true;
      }
      console.error(JSON.stringify({ event: 'fellowship_contribution_record_failed' }));
      sendJson(res, 500, { success: false, error: 'Unable to record contribution.' }, origin);
      return true;
    }
  }
  return false;
}
