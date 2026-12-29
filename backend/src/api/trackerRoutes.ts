import type { IncomingMessage, ServerResponse } from 'node:http';
import type { URL } from 'node:url';
import { getAuthUser } from '../teams/auth';
import { buildSafeIcsFilename, generateHackathonIcs } from '../tracker/icsGenerator';
import {
  getHackathonForIcs,
  getTrackedConflicts,
  listTrackedHackathons,
  trackHackathon,
  untrackHackathon,
  updateTrackedHackathon,
} from '../tracker/service';
import type { TrackedStage } from '../tracker/types';
import {
  isUuid,
  mapBodyParseError,
  parseCreateTrackerBody,
  parsePatchTrackerBody,
  parseProximityWindowHours,
  parseTrackedStage,
  safeDecodePathSegment,
  TrackerRequestError,
} from '../tracker/validation';
import { logPrivacySafeFailure } from '../utils/safeLog';

type SendJson = (res: ServerResponse, statusCode: number, body: unknown, origin?: string | null) => void;
type ParseBody = (req: IncomingMessage, maxBytes?: number) => Promise<unknown>;

export interface TrackerRouteDependencies {
  getAuthUser: typeof getAuthUser;
  listTrackedHackathons: typeof listTrackedHackathons;
  getTrackedConflicts: typeof getTrackedConflicts;
  trackHackathon: typeof trackHackathon;
  updateTrackedHackathon: typeof updateTrackedHackathon;
  untrackHackathon: typeof untrackHackathon;
  getHackathonForIcs: typeof getHackathonForIcs;
}

const defaultDeps: TrackerRouteDependencies = {
  getAuthUser,
  listTrackedHackathons,
  getTrackedConflicts,
  trackHackathon,
  updateTrackedHackathon,
  untrackHackathon,
  getHackathonForIcs,
};

function isLocalOrigin(origin: string): boolean {
  return (
    /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin) ||
    /^https?:\/\/\[::1\](?::\d+)?$/.test(origin)
  );
}

function getIcsCorsHeaders(origin?: string): Record<string, string> {
  const allowed = new Set(
    [
      process.env.FRONTEND_URL?.trim().replace(/\/$/, ''),
      ...(process.env.FRONTEND_ALLOWED_ORIGINS || '')
        .split(',')
        .map((v) => v.trim().replace(/\/$/, '')),
    ].filter((v): v is string => Boolean(v))
  );

  if (origin && (allowed.has(origin) || isLocalOrigin(origin))) {
    return { 'Access-Control-Allow-Origin': origin, Vary: 'Origin' };
  }
  return {};
}

function sendTrackerError(
  res: ServerResponse,
  error: unknown,
  origin: string | undefined,
  sendJson: SendJson
): void {
  const mapped = mapBodyParseError(error);
  if (mapped) {
    sendJson(res, mapped.statusCode, { error: mapped.message }, origin);
    return;
  }
  logPrivacySafeFailure('tracker_route_failed');
  sendJson(res, 500, { error: 'Unexpected server error.' }, origin);
}

export async function handleTrackerRoute(
  req: IncomingMessage,
  res: ServerResponse,
  url: URL,
  origin: string | undefined,
  sendJson: SendJson,
  parseBody: ParseBody,
  deps: TrackerRouteDependencies = defaultDeps
): Promise<boolean> {
  const path = url.pathname;
  const method = req.method ?? 'GET';

  // Public single-event RFC 5545 calendar export: GET /api/hackathons/:slug/calendar.ics
  const icsMatch = /^\/api\/hackathons\/([^/]+)\/calendar\.ics$/.exec(path);
  if (icsMatch) {
    if (method !== 'GET') {
      sendJson(res, 405, { error: 'Method not allowed' }, origin);
      return true;
    }

    const slug = safeDecodePathSegment(icsMatch[1]);
    if (!slug) {
      sendJson(res, 400, { error: 'Malformed URL path encoding.' }, origin);
      return true;
    }

    try {
      const hackathon = await deps.getHackathonForIcs(slug);
      if (!hackathon) {
        sendJson(res, 404, { error: 'Hackathon not found.' }, origin);
        return true;
      }

      const icsBody = generateHackathonIcs(hackathon);
      const filename = buildSafeIcsFilename(hackathon.slug || hackathon.title);
      res.writeHead(200, {
        'Content-Type': 'text/calendar; charset=utf-8',
        'Content-Disposition': `attachment; filename="${filename}"`,
        'Cache-Control': 'private, max-age=300',
        'X-Content-Type-Options': 'nosniff',
        'X-Frame-Options': 'DENY',
        'Referrer-Policy': 'no-referrer',
        ...getIcsCorsHeaders(origin),
      });
      res.end(icsBody);
    } catch (error) {
      sendTrackerError(res, error, origin, sendJson);
    }
    return true;
  }

  // All authenticated My Radar tracker routes
  if (path !== '/api/tracker' && !path.startsWith('/api/tracker/')) {
    return false;
  }

  if (
    process.env.NODE_ENV === 'production' &&
    (process.env.TEAM_AUTH_SECRET?.length ?? 0) < 16
  ) {
    sendJson(res, 503, { error: 'Tracker authentication is unavailable.' }, origin);
    return true;
  }

  const auth = deps.getAuthUser(req);
  if (!auth) {
    sendJson(res, 401, { error: 'Authentication required.' }, origin);
    return true;
  }

  // GET /api/tracker/conflicts
  if (path === '/api/tracker/conflicts') {
    if (method !== 'GET') {
      sendJson(res, 405, { error: 'Method not allowed' }, origin);
      return true;
    }
    try {
      const proximityWindowHours = parseProximityWindowHours(url.searchParams.get('windowHours'));
      const conflicts = await deps.getTrackedConflicts(auth.userId, proximityWindowHours);
      sendJson(res, 200, conflicts, origin);
    } catch (error) {
      sendTrackerError(res, error, origin, sendJson);
    }
    return true;
  }

  // GET /api/tracker and POST /api/tracker
  if (path === '/api/tracker') {
    if (method === 'GET') {
      try {
        const proximityWindowHours = parseProximityWindowHours(url.searchParams.get('windowHours'));
        const stageRaw = url.searchParams.get('stage');
        let stage: TrackedStage | null = null;
        if (stageRaw !== null && stageRaw.trim() !== '' && stageRaw.trim().toLowerCase() !== 'all') {
          stage = parseTrackedStage(stageRaw);
          if (!stage) {
            throw new TrackerRequestError(
              'Invalid stage filter. Must be one of: saved, registered, participating, completed, withdrawn.',
              400
            );
          }
        }
        const data = await deps.listTrackedHackathons(auth.userId, { stage, proximityWindowHours });
        sendJson(res, 200, data, origin);
      } catch (error) {
        sendTrackerError(res, error, origin, sendJson);
      }
      return true;
    }

    if (method === 'POST') {
      try {
        const raw = await parseBody(req, 32 * 1024);
        const input = parseCreateTrackerBody(raw);
        const item = await deps.trackHackathon(auth.userId, input);
        sendJson(res, 201, { item }, origin);
      } catch (error) {
        sendTrackerError(res, error, origin, sendJson);
      }
      return true;
    }

    sendJson(res, 405, { error: 'Method not allowed' }, origin);
    return true;
  }

  // PATCH /api/tracker/:hackathonId and DELETE /api/tracker/:hackathonId
  const itemMatch = /^\/api\/tracker\/([^/]+)$/.exec(path);
  if (itemMatch) {
    const hackathonId = safeDecodePathSegment(itemMatch[1]);
    if (!hackathonId || !isUuid(hackathonId)) {
      sendJson(res, 400, { error: 'Invalid hackathon ID.' }, origin);
      return true;
    }

    if (method === 'PATCH') {
      try {
        const raw = await parseBody(req, 32 * 1024);
        const patch = parsePatchTrackerBody(raw);
        const item = await deps.updateTrackedHackathon(auth.userId, hackathonId, patch);
        sendJson(res, 200, { item }, origin);
      } catch (error) {
        sendTrackerError(res, error, origin, sendJson);
      }
      return true;
    }

    if (method === 'DELETE') {
      try {
        await deps.untrackHackathon(auth.userId, hackathonId);
        sendJson(res, 200, { success: true }, origin);
      } catch (error) {
        sendTrackerError(res, error, origin, sendJson);
      }
      return true;
    }

    sendJson(res, 405, { error: 'Method not allowed' }, origin);
    return true;
  }

  sendJson(res, 404, { error: 'Not found' }, origin);
  return true;
}
