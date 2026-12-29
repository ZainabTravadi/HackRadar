import type { IncomingMessage, ServerResponse } from 'node:http';
import type { URL } from 'node:url';
import { getAuthUser } from '../teams/auth';
import { getHackathonByIdOrSlug } from '../teams/service';
import { listPolicyChanges, listPolicyHistory, upsertPolicySubscription } from '../policyMonitor/service';
import type { PolicySeverity } from '../policyMonitor/types';

type SendJson = (res: ServerResponse, statusCode: number, body: unknown, origin?: string | null) => void;
type ParseBody = (req: IncomingMessage, maxBytes?: number) => Promise<unknown>;

const VALID_SEVERITIES: PolicySeverity[] = ['critical', 'high', 'medium', 'low'];

export async function handlePolicyMonitorRoute(
  req: IncomingMessage,
  res: ServerResponse,
  url: URL,
  origin: string | undefined,
  sendJson: SendJson,
  parseBody: ParseBody
): Promise<boolean> {
  const path = url.pathname;
  const method = req.method ?? 'GET';

  if (path === '/api/v1/policy-changes' && method === 'GET') {
    const limit = Number(url.searchParams.get('limit') ?? 50);
    const changes = await listPolicyChanges(undefined, Number.isFinite(limit) ? limit : 50);
    sendJson(res, 200, { changes }, origin);
    return true;
  }

  const changesMatch = path.match(/^\/api\/v1\/hackathons\/([^/]+)\/policy-changes$/);
  if (changesMatch && method === 'GET') {
    const hackathon = await getHackathonByIdOrSlug(decodeURIComponent(changesMatch[1]));
    if (!hackathon) {
      sendJson(res, 404, { error: 'Hackathon not found.' }, origin);
      return true;
    }
    const changes = await listPolicyChanges(hackathon.id, 50);
    sendJson(res, 200, { hackathon: { id: hackathon.id, slug: hackathon.slug, title: hackathon.title }, changes }, origin);
    return true;
  }

  const historyMatch = path.match(/^\/api\/v1\/hackathons\/([^/]+)\/policy-history$/);
  if (historyMatch && method === 'GET') {
    const hackathon = await getHackathonByIdOrSlug(decodeURIComponent(historyMatch[1]));
    if (!hackathon) {
      sendJson(res, 404, { error: 'Hackathon not found.' }, origin);
      return true;
    }
    const history = await listPolicyHistory(hackathon.id, 20);
    sendJson(res, 200, { hackathon: { id: hackathon.id, slug: hackathon.slug, title: hackathon.title }, history }, origin);
    return true;
  }

  const subscribeMatch = path.match(/^\/api\/v1\/hackathons\/([^/]+)\/monitoring\/subscribe$/);
  if (subscribeMatch && method === 'POST') {
    const auth = getAuthUser(req);
    if (!auth) {
      sendJson(res, 401, { error: 'Authentication required.' }, origin);
      return true;
    }
    const hackathon = await getHackathonByIdOrSlug(decodeURIComponent(subscribeMatch[1]));
    if (!hackathon) {
      sendJson(res, 404, { error: 'Hackathon not found.' }, origin);
      return true;
    }
    try {
      const body = (await parseBody(req)) as Record<string, unknown>;
      const minSeverity: PolicySeverity = VALID_SEVERITIES.includes(body.minSeverity as PolicySeverity)
        ? (body.minSeverity as PolicySeverity)
        : 'medium';
      const subscription = await upsertPolicySubscription(auth.userId, hackathon.id, minSeverity);
      sendJson(res, 200, { subscription }, origin);
    } catch (error) {
      sendJson(res, 400, { error: error instanceof Error ? error.message : 'Invalid payload.' }, origin);
    }
    return true;
  }

  if (path === '/api/v1/policy-notifications/preferences' && method === 'PATCH') {
    const auth = getAuthUser(req);
    if (!auth) {
      sendJson(res, 401, { error: 'Authentication required.' }, origin);
      return true;
    }
    try {
      const body = (await parseBody(req)) as Record<string, unknown>;
      const hackathonRef = typeof body.hackathonId === 'string' ? body.hackathonId : '';
      const hackathon = hackathonRef ? await getHackathonByIdOrSlug(hackathonRef) : null;
      if (!hackathon) {
        sendJson(res, 404, { error: 'Hackathon not found.' }, origin);
        return true;
      }
      const minSeverity: PolicySeverity = VALID_SEVERITIES.includes(body.minSeverity as PolicySeverity)
        ? (body.minSeverity as PolicySeverity)
        : 'medium';
      const subscription = await upsertPolicySubscription(auth.userId, hackathon.id, minSeverity);
      sendJson(res, 200, { subscription }, origin);
    } catch (error) {
      sendJson(res, 400, { error: error instanceof Error ? error.message : 'Invalid payload.' }, origin);
    }
    return true;
  }

  return false;
}
