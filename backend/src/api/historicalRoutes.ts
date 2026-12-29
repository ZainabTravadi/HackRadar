import type { IncomingMessage, ServerResponse } from 'node:http';
import type { URL } from 'node:url';
import { getHackathonByIdOrSlug } from '../teams/service';
import { getHistoricalIntelligence, ingestHistoricalIntelligence } from '../historical/service';
import { normalizeHistoricalIngestionPayload } from '../historical/ingestion';

type SendJson = (res: ServerResponse, statusCode: number, body: unknown, origin?: string | null) => void;
type ParseBody = (req: IncomingMessage, maxBytes?: number) => Promise<unknown>;

export async function handleHistoricalRoute(
  req: IncomingMessage,
  res: ServerResponse,
  url: URL,
  origin: string | undefined,
  sendJson: SendJson,
  checkInternalAuth: (req: IncomingMessage) => boolean,
  parseBody: ParseBody
): Promise<boolean> {
  const internalMatch = url.pathname.match(/^\/internal\/hackathons\/([^/]+)\/historical$/);
  if (internalMatch && req.method === 'POST') {
    if (!checkInternalAuth(req)) {
      sendJson(res, 401, { error: 'Unauthorized' }, origin);
      return true;
    }

    try {
      const idOrSlug = decodeURIComponent(internalMatch[1]);
      const payload = normalizeHistoricalIngestionPayload(await parseBody(req, 256 * 1024));
      const hackathon = await getHackathonByIdOrSlug(idOrSlug);
      if (!hackathon) {
        sendJson(res, 404, { error: 'Hackathon not found.' }, origin);
        return true;
      }
      const counts = await ingestHistoricalIntelligence(hackathon.id, payload);
      sendJson(res, 200, { success: true, ...counts }, origin);
    } catch (error) {
      if (error instanceof URIError) {
        sendJson(res, 400, { error: 'Invalid hackathon identifier.' }, origin);
        return true;
      }
      if (error instanceof Error && (error.message === 'Invalid JSON payload' || error.message === 'Request body too large' || error.message.startsWith('Payload must'))) {
        sendJson(res, error.message === 'Request body too large' ? 413 : 400, { error: error.message }, origin);
        return true;
      }
      sendJson(res, 500, { error: 'Unable to ingest historical records.' }, origin);
    }
    return true;
  }

  if (req.method !== 'GET') return false;

  const match = url.pathname.match(/^\/api\/hackathons\/([^/]+)\/historical$/);
  if (!match) return false;

  let idOrSlug: string;
  try {
    idOrSlug = decodeURIComponent(match[1]);
  } catch {
    sendJson(res, 400, { error: 'Invalid hackathon identifier.' }, origin);
    return true;
  }
  const hackathon = await getHackathonByIdOrSlug(idOrSlug);
  if (!hackathon) {
    sendJson(res, 404, { error: 'Hackathon not found.' }, origin);
    return true;
  }

  const report = await getHistoricalIntelligence(hackathon.id);
  sendJson(res, 200, { hackathon: { id: hackathon.id, slug: hackathon.slug, title: hackathon.title }, report }, origin);
  return true;
}
