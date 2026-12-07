import type { IncomingMessage, ServerResponse } from 'node:http';
import { getPool } from '../db';

type SendJson = (res: ServerResponse, statusCode: number, body: unknown, origin?: string | null) => void;

export async function handleHealthRoute(req: IncomingMessage, res: ServerResponse, url: URL, origin: string | undefined, sendJson: SendJson): Promise<boolean> {
  if (url.pathname === '/health' && req.method === 'GET') {
    sendJson(res, 200, { status: 'healthy', timestamp: new Date().toISOString(), uptime: process.uptime() }, origin);
    return true;
  }

  if (url.pathname === '/health/ready' && req.method === 'GET') {
    try {
      await getPool().query('SELECT 1');
      sendJson(res, 200, { status: 'ready', database: 'connected', timestamp: new Date().toISOString() }, origin);
    } catch {
      sendJson(res, 503, { status: 'not_ready', database: 'unavailable' }, origin);
    }
    return true;
  }
  return false;
}
