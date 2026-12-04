import type { IncomingMessage, ServerResponse } from 'node:http';
import { URL } from 'node:url';
import {
  confirmDeadlineAlerts,
  NotificationRequestError,
  subscribeToDeadlineAlerts,
  unsubscribeDeadlineAlerts,
} from './services/deadlineAlerts';

function respond(res: ServerResponse, status: number, body: unknown, origin?: string): void {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    ...(origin ? { 'Access-Control-Allow-Origin': origin, Vary: 'Origin' } : {}),
  });
  res.end(JSON.stringify(body));
}

function respondHtml(res: ServerResponse, status: number, body: string): void {
  res.writeHead(status, {
    'Content-Type': 'text/html; charset=utf-8',
    'Cache-Control': 'no-store',
    'Content-Security-Policy': "default-src 'none'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'",
    'Referrer-Policy': 'no-referrer',
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
  });
  res.end(body);
}

async function readBody(req: IncomingMessage): Promise<unknown> {
  let raw = '';
  for await (const chunk of req) {
    raw += chunk.toString();
    if (Buffer.byteLength(raw) > 8192) throw new NotificationRequestError('Request too large.', 413);
  }
  try {
    return JSON.parse(raw || '{}');
  } catch {
    throw new NotificationRequestError('Invalid JSON.');
  }
}

async function readFormToken(req: IncomingMessage): Promise<string> {
  const contentType = req.headers['content-type']?.split(';', 1)[0].trim();
  if (contentType !== 'application/x-www-form-urlencoded') {
    throw new NotificationRequestError('Invalid form submission.');
  }
  let raw = '';
  for await (const chunk of req) {
    raw += chunk.toString();
    if (Buffer.byteLength(raw) > 8192) throw new NotificationRequestError('Request too large.', 413);
  }
  return new URLSearchParams(raw).get('token') || '';
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (character) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  })[character] || character);
}

function renderActionPage(action: 'confirm' | 'unsubscribe', token: string): string {
  const isConfirm = action === 'confirm';
  const title = isConfirm ? 'Confirm deadline alerts' : 'Turn off deadline alerts';
  const message = isConfirm
    ? 'Select the button below to confirm that you want to receive HackRadar deadline alerts.'
    : 'Select the button below to stop receiving HackRadar deadline alerts.';
  const button = isConfirm ? 'Confirm alerts' : 'Unsubscribe';
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${title}</title></head><body><main><h1>${title}</h1><p>${message}</p><form method="post" action="/api/notifications/${action}"><input type="hidden" name="token" value="${escapeHtml(token)}"><button type="submit">${button}</button></form></main></body></html>`;
}

function renderResultPage(title: string, message: string): string {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${title}</title></head><body><main><h1>${title}</h1><p>${message}</p></main></body></html>`;
}

function logOperationalFailure(operation: string, error: unknown): void {
  console.error(`[Notifications] ${operation} failed`, {
    errorName: error instanceof Error ? error.name : 'UnknownError',
  });
}

export async function handleNotificationRoute(req: IncomingMessage, res: ServerResponse, url: URL, origin?: string): Promise<boolean> {
  if (url.pathname === '/api/notifications/subscribe' && req.method === 'POST') {
    try {
      await subscribeToDeadlineAlerts(await readBody(req));
      respond(res, 202, { success: true, message: 'If confirmation is needed, check your inbox for instructions.' }, origin);
    } catch (error) {
      if (error instanceof NotificationRequestError) {
        respond(res, error.statusCode, { error: error.message }, origin);
      } else {
        logOperationalFailure('subscription', error);
        respond(res, 500, { error: 'Unable to subscribe right now. Please try again later.' }, origin);
      }
    }
    return true;
  }

  if (url.pathname === '/api/notifications/confirm' && req.method === 'GET') {
    respondHtml(res, 200, renderActionPage('confirm', url.searchParams.get('token') || ''));
    return true;
  }
  if (url.pathname === '/api/notifications/confirm' && req.method === 'POST') {
    try {
      const confirmed = await confirmDeadlineAlerts(await readFormToken(req));
      respondHtml(
        res,
        confirmed ? 200 : 400,
        renderResultPage(
          confirmed ? 'Email alerts confirmed' : 'Confirmation link invalid or expired',
          confirmed ? 'You will receive deadline alerts for your saved search.' : 'Request a new confirmation email and try again.',
        ),
      );
    } catch (error) {
      if (error instanceof NotificationRequestError) {
        respondHtml(res, error.statusCode, renderResultPage('Invalid request', error.message));
      } else {
        logOperationalFailure('confirmation', error);
        respondHtml(res, 500, renderResultPage('Unable to confirm alerts', 'Please try again later.'));
      }
    }
    return true;
  }

  if (url.pathname === '/api/notifications/unsubscribe' && req.method === 'GET') {
    respondHtml(res, 200, renderActionPage('unsubscribe', url.searchParams.get('token') || ''));
    return true;
  }
  if (url.pathname === '/api/notifications/unsubscribe' && req.method === 'POST') {
    try {
      const removed = await unsubscribeDeadlineAlerts(await readFormToken(req));
      respondHtml(
        res,
        removed ? 200 : 400,
        renderResultPage(
          removed ? 'Deadline alerts turned off' : 'Unsubscribe link invalid',
          removed ? 'You will no longer receive deadline alerts.' : 'This unsubscribe link is invalid or has already been used.',
        ),
      );
    } catch (error) {
      if (error instanceof NotificationRequestError) {
        respondHtml(res, error.statusCode, renderResultPage('Invalid request', error.message));
      } else {
        logOperationalFailure('unsubscribe', error);
        respondHtml(res, 500, renderResultPage('Unable to unsubscribe', 'Please try again later.'));
      }
    }
    return true;
  }

  return false;
}
