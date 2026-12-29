import type { IncomingMessage, ServerResponse } from 'node:http';
import type { URL } from 'node:url';
import { getHackathonByIdOrSlug } from '../teams/service';
import { getHistoricalIntelligence } from '../historical/service';

type SendJson = (res: ServerResponse, statusCode: number, body: unknown, origin?: string | null) => void;

export async function handleHistoricalRoute(
  req: IncomingMessage,
  res: ServerResponse,
  url: URL,
  origin: string | undefined,
  sendJson: SendJson
): Promise<boolean> {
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
