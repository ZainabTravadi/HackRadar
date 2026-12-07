import { getPool } from '../db';
import type { IncomingMessage, ServerResponse } from 'node:http';
type SendJson = (res: ServerResponse, statusCode: number, body: unknown, origin?: string | null) => void;

export async function handleInitiativeConclusionRoute(req: IncomingMessage, res: ServerResponse, url: URL, origin: string | undefined, sendJson: SendJson, checkMaintainerAuth: (req: IncomingMessage) => boolean): Promise<boolean> {
  if (url.pathname === '/internal/initiatives/community-contributors/conclude' && req.method === 'POST') {
    if (!checkMaintainerAuth(req)) { sendJson(res, 401, { error: 'Unauthorized' }, origin); return true; }
    const result = await getPool().query(
      `UPDATE initiatives SET status = 'concluded', concluded_at = now(), updated_at = now()
       WHERE slug = 'community-contributors' AND status = 'active' AND concluded_at IS NULL
       RETURNING id`,
    );
    if (result.rowCount !== 1) { sendJson(res, 409, { error: 'Initiative missing or already concluded.' }, origin); return true; }
    console.info(JSON.stringify({ event: 'initiative_concluded', initiative: 'community-contributors' }));
    sendJson(res, 200, { concluded: true }, origin);
    return true;
  }

  return false;
}
