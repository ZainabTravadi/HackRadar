import type { IncomingMessage, ServerResponse } from 'node:http';
import type { URL } from 'node:url';
import { sanitizeString } from '../teams/validation';
import { assessEventTrust } from '../trust/engine';

type SendJson = (res: ServerResponse, statusCode: number, body: unknown, origin?: string | null) => void;
type ParseBody = (req: IncomingMessage, maxBytes?: number) => Promise<unknown>;

export async function handleTrustRoute(
  req: IncomingMessage,
  res: ServerResponse,
  url: URL,
  origin: string | undefined,
  sendJson: SendJson,
  parseBody: ParseBody
): Promise<boolean> {
  if (url.pathname !== '/api/trust/assess' || req.method !== 'POST') {
    return false;
  }

  try {
    const body = (await parseBody(req, 16 * 1024)) as Record<string, unknown>;
    const eventTitle = sanitizeString(body.eventTitle, 150);
    if (!eventTitle || eventTitle.length < 2) {
      sendJson(res, 400, { error: 'Event title is required.' }, origin);
      return true;
    }

    const report = assessEventTrust({
      eventTitle,
      organizerName: sanitizeString(body.organizerName, 120),
      organizerWebsite: sanitizeString(body.organizerWebsite, 300),
      contactEmail: sanitizeString(body.contactEmail, 254),
      registrationUrl: sanitizeString(body.registrationUrl, 500),
      hasPublishedRules: body.hasPublishedRules === true,
      hasPrizeDetails: body.hasPrizeDetails === true,
      hasEligibility: body.hasEligibility === true,
      hasFeeDisclosure: body.hasFeeDisclosure === true,
      hasSponsorEvidence: body.hasSponsorEvidence === true,
    });

    sendJson(res, 200, { report }, origin);
  } catch (error) {
    sendJson(res, 400, { error: error instanceof Error ? error.message : 'Invalid payload.' }, origin);
  }

  return true;
}
