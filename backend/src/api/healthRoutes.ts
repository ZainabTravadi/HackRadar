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
      const schema = await getPool().query(`
        SELECT column_name, is_nullable
        FROM information_schema.columns
        WHERE table_schema = 'public'
          AND table_name = 'fellowship_contributions'
          AND column_name IN ('application_id', 'issue_number', 'difficulty')
      `);
      const columns = new Map(
        (schema.rows as Array<{ column_name?: unknown; is_nullable?: unknown }>).map((row) => [
          String(row.column_name ?? ''),
          String(row.is_nullable ?? ''),
        ]),
      );
      if (
        columns.get('application_id') !== 'YES' ||
        columns.get('issue_number') !== 'YES' ||
        columns.get('difficulty') !== 'YES'
      ) {
        throw new Error('Fellowship contribution schema is incomplete.');
      }
      sendJson(res, 200, { status: 'ready', database: 'connected', timestamp: new Date().toISOString() }, origin);
    } catch {
      sendJson(res, 503, { status: 'not_ready', database: 'unavailable' }, origin);
    }
    return true;
  }
  return false;
}
