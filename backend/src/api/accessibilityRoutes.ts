import type { IncomingMessage, ServerResponse } from 'node:http';
import type { URL } from 'node:url';
import { getAuthUser } from '../teams/auth';
import { sanitizeString, sanitizeStringArray } from '../teams/validation';
import { evaluateAccessibility } from '../accessibility/engine';
import type { AccessibilityCategory, AccessibilityClaim, AccessibilityVerificationStatus } from '../accessibility/types';

type SendJson = (res: ServerResponse, statusCode: number, body: unknown, origin?: string | null) => void;
type ParseBody = (req: IncomingMessage, maxBytes?: number) => Promise<unknown>;

const VALID_CATEGORIES: AccessibilityCategory[] = [
  'physical',
  'digital',
  'communication',
  'participation_flexibility',
  'additional',
];

const VALID_STATUSES: AccessibilityVerificationStatus[] = [
  'organizer_verified',
  'organizer_claimed',
  'community_reported',
  'requires_confirmation',
  'unavailable',
];

export async function handleAccessibilityRoute(
  req: IncomingMessage,
  res: ServerResponse,
  url: URL,
  origin: string | undefined,
  sendJson: SendJson,
  parseBody: ParseBody
): Promise<boolean> {
  if (url.pathname !== '/api/accessibility/match' || req.method !== 'POST') {
    return false;
  }

  const auth = getAuthUser(req);
  if (!auth) {
    sendJson(res, 401, { error: 'Authentication required.' }, origin);
    return true;
  }

  try {
    const body = (await parseBody(req, 64 * 1024)) as Record<string, unknown>;
    const requirements = sanitizeStringArray(body.requirements, 30, 120);
    const rawClaims = Array.isArray(body.claims) ? body.claims : [];

    const claims: AccessibilityClaim[] = rawClaims
      .slice(0, 50)
      .filter((c): c is Record<string, unknown> => Boolean(c && typeof c === 'object'))
      .map((c) => ({
        key: sanitizeString(c.key, 80) ?? '',
        label: sanitizeString(c.label, 120) ?? '',
        category: VALID_CATEGORIES.includes(c.category as AccessibilityCategory)
          ? (c.category as AccessibilityCategory)
          : 'additional',
        available: typeof c.available === 'boolean' ? c.available : null,
        verificationStatus: VALID_STATUSES.includes(c.verificationStatus as AccessibilityVerificationStatus)
          ? (c.verificationStatus as AccessibilityVerificationStatus)
          : 'requires_confirmation',
        source: sanitizeString(c.source, 300),
        notes: sanitizeString(c.notes, 300),
      }))
      .filter((c) => c.key.length > 0 || c.label.length > 0);

    const report = evaluateAccessibility(requirements, claims);
    sendJson(res, 200, { report }, origin);
  } catch (error) {
    sendJson(res, 400, { error: error instanceof Error ? error.message : 'Invalid payload.' }, origin);
  }

  return true;
}
