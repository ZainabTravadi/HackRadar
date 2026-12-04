import type { IncomingMessage, ServerResponse } from 'node:http';
import { URL } from 'node:url';
import { confirmDeadlineAlerts, subscribeToDeadlineAlerts, unsubscribeDeadlineAlerts } from './services/deadlineAlerts';

function respond(res: ServerResponse, status: number, body: unknown, origin?: string): void {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    ...(origin ? { 'Access-Control-Allow-Origin': origin, Vary: 'Origin' } : {}),
  });
  res.end(JSON.stringify(body));
}

async function readBody(req: IncomingMessage): Promise<unknown> {
  let raw = '';
  for await (const chunk of req) {
    raw += chunk.toString();
    if (Buffer.byteLength(raw) > 8192) throw new Error('too_large');
  }
  try { return JSON.parse(raw || '{}'); } catch { throw new Error('invalid_json'); }
}

export async function handleNotificationRoute(req: IncomingMessage, res: ServerResponse, url: URL, origin?: string): Promise<boolean> {
  if (url.pathname === '/api/notifications/subscribe' && req.method === 'POST') {
    try {
      await subscribeToDeadlineAlerts(await readBody(req));
      respond(res, 202, { success: true, message: 'Check your inbox to confirm deadline alerts.' }, origin);
    } catch (error) {
      const message = error instanceof Error ? error.message : '';
      const status = message === 'too_large' ? 413 : message === 'invalid_json' ? 400 : 400;
      respond(res, status, { error: message === 'too_large' ? 'Request too large.' : message === 'invalid_json' ? 'Invalid JSON.' : message || 'Unable to subscribe.' }, origin);
    }
    return true;
  }
  if (url.pathname === '/api/notifications/confirm' && req.method === 'GET') {
    const confirmed = await confirmDeadlineAlerts(url.searchParams.get('token') || '');
    respond(res, confirmed ? 200 : 400, { success: confirmed, message: confirmed ? 'Email alerts confirmed.' : 'This confirmation link is invalid or expired.' }, origin);
    return true;
  }
  if (url.pathname === '/api/notifications/unsubscribe' && req.method === 'GET') {
    const removed = await unsubscribeDeadlineAlerts(url.searchParams.get('token') || '');
    respond(res, removed ? 200 : 400, { success: removed, message: removed ? 'Deadline alerts have been turned off.' : 'This unsubscribe link is invalid.' }, origin);
    return true;
  }
  return false;
}
