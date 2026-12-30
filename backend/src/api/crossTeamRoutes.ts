import type { IncomingMessage, ServerResponse } from 'node:http';
import type { URL } from 'node:url';
import { getAuthUser } from '../teams/auth';
import { sanitizeString, sanitizeStringArray } from '../teams/validation';
import { matchCrossHackathonTeammates } from '../crossTeam/engine';
import type { ParticipantProfileInput } from '../crossTeam/types';

type SendJson = (res: ServerResponse, statusCode: number, body: unknown, origin?: string | null) => void;
type ParseBody = (req: IncomingMessage, maxBytes?: number) => Promise<unknown>;

function toProfile(raw: Record<string, unknown>, fallbackId: string): ParticipantProfileInput {
  return {
    id: sanitizeString(raw.id, 64) ?? fallbackId,
    displayName: sanitizeString(raw.displayName, 80) ?? 'Participant',
    skills: sanitizeStringArray(raw.skills, 25, 50),
    roles: sanitizeStringArray(raw.roles, 10, 50),
    interests: sanitizeStringArray(raw.interests, 15, 50),
    timezoneOffsetHours:
      typeof raw.timezoneOffsetHours === 'number' && Number.isFinite(raw.timezoneOffsetHours)
        ? Math.max(-12, Math.min(14, raw.timezoneOffsetHours))
        : null,
    availableDays: sanitizeStringArray(raw.availableDays, 7, 16),
    collaborationMode:
      raw.collaborationMode === 'sync' || raw.collaborationMode === 'async' || raw.collaborationMode === 'hybrid'
        ? raw.collaborationMode
        : null,
    experienceLevel:
      raw.experienceLevel === 'beginner' || raw.experienceLevel === 'intermediate' || raw.experienceLevel === 'advanced'
        ? raw.experienceLevel
        : null,
  };
}

export async function handleCrossTeamRoute(
  req: IncomingMessage,
  res: ServerResponse,
  url: URL,
  origin: string | undefined,
  sendJson: SendJson,
  parseBody: ParseBody
): Promise<boolean> {
  if (url.pathname !== '/api/cross-team/match' || req.method !== 'POST') {
    return false;
  }

  const auth = getAuthUser(req);
  if (!auth) {
    sendJson(res, 401, { error: 'Authentication required.' }, origin);
    return true;
  }

  try {
    const body = (await parseBody(req, 64 * 1024)) as Record<string, unknown>;
    const requesterRaw =
      body.requester && typeof body.requester === 'object' ? (body.requester as Record<string, unknown>) : null;
    const rawCandidates = Array.isArray(body.candidates) ? body.candidates : [];

    if (!requesterRaw) {
      sendJson(res, 400, { error: 'Requester profile is required.' }, origin);
      return true;
    }

    const requester = toProfile(requesterRaw, auth.userId);
    const candidates = rawCandidates
      .slice(0, 50)
      .filter((c): c is Record<string, unknown> => Boolean(c && typeof c === 'object'))
      .map((c, idx) => toProfile(c, `cand-${idx}`));

    const matches = matchCrossHackathonTeammates(requester, candidates);
    sendJson(res, 200, { matches }, origin);
  } catch (error) {
    sendJson(res, 400, { error: error instanceof Error ? error.message : 'Invalid payload.' }, origin);
  }

  return true;
}
