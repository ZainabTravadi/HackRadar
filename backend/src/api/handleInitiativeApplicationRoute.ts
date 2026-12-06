import { InitiativeSubmissionError, submitInitiativeApplication } from '../services/initiativeApplications';
import { getClientIp } from '../middleware/publicRateLimit';
import { logPrivacySafeFailure } from '../utils/safeLog';
import type { IncomingMessage, ServerResponse } from 'node:http';
type SendJson = (res: ServerResponse, statusCode: number, body: unknown, origin?: string | null) => void;

export async function handleInitiativeApplicationRoute(req: IncomingMessage, res: ServerResponse, url: URL, origin: string | undefined, sendJson: SendJson, parseBody: (req: IncomingMessage, maxBytes?: number) => Promise<unknown>): Promise<boolean> {
  if (url.pathname === '/api/initiative/applications' && req.method === 'POST') {
    try {
      const body = await parseBody(req);
      const result = await submitInitiativeApplication(body, getClientIp(req));
      sendJson(res, 201, {
        success: true,
        applicationId: result.application.id,
        emailSent: result.emailSent,
        message: 'Your application was received successfully.',
      }, origin);
      return true;
    } catch (err) {
      if (err instanceof InitiativeSubmissionError) {
        if (err.retryAfterSeconds) res.setHeader('Retry-After', String(err.retryAfterSeconds));
        sendJson(res, err.statusCode, { success: false, error: err.message }, origin);
        return true;
      }

      if (err instanceof Error && err.message === 'Invalid JSON payload') {
        sendJson(res, 400, { success: false, error: err.message }, origin);
        return true;
      }

      if (err instanceof Error && err.message === 'Request body too large') {
        sendJson(res, 413, { success: false, error: err.message }, origin);
        return true;
      }

      logPrivacySafeFailure('initiative_submission_failed');
      sendJson(res, 500, { success: false, error: 'Your application could not be saved. Please try again.' }, origin);
      return true;
    }
  }
  return false;
}
