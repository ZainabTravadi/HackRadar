import type { IncomingMessage, ServerResponse } from 'node:http';
import type { URL } from 'node:url';
import { getAuthUser } from '../teams/auth';
import {
  createMentorshipRequest,
  createRequirement,
  deleteRequirement,
  findMentorMatches,
  getMyMentorProfile,
  getPersonalAnalytics,
  getPlatformAnalyticsSummary,
  getPublicMentorByUserId,
  getSessionDetail,
  listMyRequests,
  listMyRequirements,
  listMySessions,
  listPublicMentors,
  respondToMentorshipRequest,
  submitSessionFeedback,
  updateRequirement,
  updateSession,
  upsertMyMentorProfile,
} from '../mentors/service';
import {
  isUuid,
  mapMentorError,
  parseCreateRequestBody,
  parseCreateRequirementBody,
  parseDiscoveryFilters,
  parseMatchRequestBody,
  parseRequestActionBody,
  parseSubmitFeedbackBody,
  parseUpdateRequirementBody,
  parseUpdateSessionBody,
  parseUpsertMentorProfileBody,
  safeDecodePathSegment,
} from '../mentors/validation';
import { logPrivacySafeFailure } from '../utils/safeLog';

type SendJson = (res: ServerResponse, statusCode: number, body: unknown, origin?: string | null) => void;
type ParseBody = (req: IncomingMessage, maxBytes?: number) => Promise<unknown>;

export interface MentorRouteDependencies {
  getAuthUser: typeof getAuthUser;
  listPublicMentors: typeof listPublicMentors;
  getPublicMentorByUserId: typeof getPublicMentorByUserId;
  getMyMentorProfile: typeof getMyMentorProfile;
  upsertMyMentorProfile: typeof upsertMyMentorProfile;
  listMyRequirements: typeof listMyRequirements;
  createRequirement: typeof createRequirement;
  updateRequirement: typeof updateRequirement;
  deleteRequirement: typeof deleteRequirement;
  findMentorMatches: typeof findMentorMatches;
  listMyRequests: typeof listMyRequests;
  createMentorshipRequest: typeof createMentorshipRequest;
  respondToMentorshipRequest: typeof respondToMentorshipRequest;
  listMySessions: typeof listMySessions;
  getSessionDetail: typeof getSessionDetail;
  updateSession: typeof updateSession;
  submitSessionFeedback: typeof submitSessionFeedback;
  getPersonalAnalytics: typeof getPersonalAnalytics;
  getPlatformAnalyticsSummary: typeof getPlatformAnalyticsSummary;
}

const defaultDeps: MentorRouteDependencies = {
  getAuthUser,
  listPublicMentors,
  getPublicMentorByUserId,
  getMyMentorProfile,
  upsertMyMentorProfile,
  listMyRequirements,
  createRequirement,
  updateRequirement,
  deleteRequirement,
  findMentorMatches,
  listMyRequests,
  createMentorshipRequest,
  respondToMentorshipRequest,
  listMySessions,
  getSessionDetail,
  updateSession,
  submitSessionFeedback,
  getPersonalAnalytics,
  getPlatformAnalyticsSummary,
};

function sendError(
  res: ServerResponse,
  error: unknown,
  origin: string | undefined,
  sendJson: SendJson
): void {
  const mapped = mapMentorError(error);
  if (mapped) {
    sendJson(
      res,
      mapped.statusCode,
      {
        error: mapped.message,
        ...(mapped.details ?? {}),
      },
      origin
    );
    return;
  }
  logPrivacySafeFailure('mentor_route_failed');
  sendJson(res, 500, { error: 'Unexpected server error.' }, origin);
}

function ensureAuthReady(
  req: IncomingMessage,
  res: ServerResponse,
  origin: string | undefined,
  sendJson: SendJson,
  deps: MentorRouteDependencies
) {
  if (
    process.env.NODE_ENV === 'production' &&
    (process.env.TEAM_AUTH_SECRET?.length ?? 0) < 16
  ) {
    sendJson(res, 503, { error: 'Mentorship authentication is unavailable.' }, origin);
    return null;
  }
  const auth = deps.getAuthUser(req);
  if (!auth) {
    sendJson(res, 401, { error: 'Authentication required.' }, origin);
    return null;
  }
  return auth;
}

export async function handleMentorRoute(
  req: IncomingMessage,
  res: ServerResponse,
  url: URL,
  origin: string | undefined,
  sendJson: SendJson,
  parseBody: ParseBody,
  deps: MentorRouteDependencies = defaultDeps
): Promise<boolean> {
  const path = url.pathname;
  const method = req.method ?? 'GET';

  const isMentorsPath = path === '/api/mentors' || path.startsWith('/api/mentors/');
  const isMentorshipPath = path === '/api/mentorship' || path.startsWith('/api/mentorship/');
  if (!isMentorsPath && !isMentorshipPath) {
    return false;
  }

  // Public: GET /api/mentors
  if (path === '/api/mentors') {
    if (method !== 'GET') {
      sendJson(res, 405, { error: 'Method not allowed' }, origin);
      return true;
    }
    try {
      const filters = parseDiscoveryFilters(url.searchParams);
      const mentors = await deps.listPublicMentors(filters);
      sendJson(res, 200, { mentors }, origin);
    } catch (error) {
      sendError(res, error, origin, sendJson);
    }
    return true;
  }

  // Authenticated: GET/PUT /api/mentors/me
  if (path === '/api/mentors/me') {
    const auth = ensureAuthReady(req, res, origin, sendJson, deps);
    if (!auth) return true;

    if (method === 'GET') {
      try {
        const mentor = await deps.getMyMentorProfile(auth.userId);
        sendJson(res, 200, { mentor }, origin);
      } catch (error) {
        sendError(res, error, origin, sendJson);
      }
      return true;
    }

    if (method === 'PUT') {
      try {
        const raw = await parseBody(req, 64 * 1024);
        const input = parseUpsertMentorProfileBody(raw);
        const mentor = await deps.upsertMyMentorProfile(auth.userId, input);
        sendJson(res, 200, { mentor }, origin);
      } catch (error) {
        sendError(res, error, origin, sendJson);
      }
      return true;
    }

    sendJson(res, 405, { error: 'Method not allowed' }, origin);
    return true;
  }

  // Public: GET /api/mentors/:userId
  const mentorDetailMatch = /^\/api\/mentors\/([^/]+)$/.exec(path);
  if (mentorDetailMatch) {
    if (method !== 'GET') {
      sendJson(res, 405, { error: 'Method not allowed' }, origin);
      return true;
    }
    const mentorUserId = safeDecodePathSegment(mentorDetailMatch[1]);
    if (!mentorUserId || !isUuid(mentorUserId)) {
      sendJson(res, 400, { error: 'Invalid mentor user ID.' }, origin);
      return true;
    }
    try {
      const detail = await deps.getPublicMentorByUserId(mentorUserId);
      if (!detail) {
        sendJson(res, 404, { error: 'Mentor profile not found.' }, origin);
        return true;
      }
      sendJson(res, 200, detail, origin);
    } catch (error) {
      sendError(res, error, origin, sendJson);
    }
    return true;
  }

  // Public: GET /api/mentorship/analytics/summary
  if (path === '/api/mentorship/analytics/summary') {
    if (method !== 'GET') {
      sendJson(res, 405, { error: 'Method not allowed' }, origin);
      return true;
    }
    try {
      const summary = await deps.getPlatformAnalyticsSummary();
      sendJson(res, 200, summary, origin);
    } catch (error) {
      sendError(res, error, origin, sendJson);
    }
    return true;
  }

  // All remaining /api/mentorship/* routes require authentication
  const auth = ensureAuthReady(req, res, origin, sendJson, deps);
  if (!auth) return true;

  // GET /api/mentorship/analytics/me
  if (path === '/api/mentorship/analytics/me') {
    if (method !== 'GET') {
      sendJson(res, 405, { error: 'Method not allowed' }, origin);
      return true;
    }
    try {
      const analytics = await deps.getPersonalAnalytics(auth.userId);
      sendJson(res, 200, analytics, origin);
    } catch (error) {
      sendError(res, error, origin, sendJson);
    }
    return true;
  }

  // GET/POST /api/mentorship/requirements
  if (path === '/api/mentorship/requirements') {
    if (method === 'GET') {
      try {
        const requirements = await deps.listMyRequirements(auth.userId);
        sendJson(res, 200, { requirements }, origin);
      } catch (error) {
        sendError(res, error, origin, sendJson);
      }
      return true;
    }
    if (method === 'POST') {
      try {
        const raw = await parseBody(req, 64 * 1024);
        const input = parseCreateRequirementBody(raw);
        const requirement = await deps.createRequirement(auth.userId, input);
        sendJson(res, 201, { requirement }, origin);
      } catch (error) {
        sendError(res, error, origin, sendJson);
      }
      return true;
    }
    sendJson(res, 405, { error: 'Method not allowed' }, origin);
    return true;
  }

  // PATCH/DELETE /api/mentorship/requirements/:id
  const reqItemMatch = /^\/api\/mentorship\/requirements\/([^/]+)$/.exec(path);
  if (reqItemMatch) {
    const id = safeDecodePathSegment(reqItemMatch[1]);
    if (!id || !isUuid(id)) {
      sendJson(res, 400, { error: 'Invalid requirement ID.' }, origin);
      return true;
    }
    if (method === 'PATCH') {
      try {
        const raw = await parseBody(req, 64 * 1024);
        const patch = parseUpdateRequirementBody(raw);
        const requirement = await deps.updateRequirement(auth.userId, id, patch);
        sendJson(res, 200, { requirement }, origin);
      } catch (error) {
        sendError(res, error, origin, sendJson);
      }
      return true;
    }
    if (method === 'DELETE') {
      try {
        await deps.deleteRequirement(auth.userId, id);
        sendJson(res, 200, { success: true }, origin);
      } catch (error) {
        sendError(res, error, origin, sendJson);
      }
      return true;
    }
    sendJson(res, 405, { error: 'Method not allowed' }, origin);
    return true;
  }

  // POST /api/mentorship/matches
  if (path === '/api/mentorship/matches') {
    if (method !== 'POST') {
      sendJson(res, 405, { error: 'Method not allowed' }, origin);
      return true;
    }
    try {
      const raw = await parseBody(req, 64 * 1024);
      const parsed = parseMatchRequestBody(raw);
      const result = await deps.findMentorMatches(auth.userId, parsed);
      sendJson(res, 200, result, origin);
    } catch (error) {
      sendError(res, error, origin, sendJson);
    }
    return true;
  }

  // GET/POST /api/mentorship/requests
  if (path === '/api/mentorship/requests') {
    if (method === 'GET') {
      try {
        const roleParam = url.searchParams.get('role');
        const role = roleParam === 'sent' || roleParam === 'received' ? roleParam : 'all';
        const requests = await deps.listMyRequests(auth.userId, role);
        sendJson(res, 200, { requests }, origin);
      } catch (error) {
        sendError(res, error, origin, sendJson);
      }
      return true;
    }
    if (method === 'POST') {
      try {
        const raw = await parseBody(req, 64 * 1024);
        const input = parseCreateRequestBody(raw);
        const request = await deps.createMentorshipRequest(auth.userId, input);
        sendJson(res, 201, { request }, origin);
      } catch (error) {
        sendError(res, error, origin, sendJson);
      }
      return true;
    }
    sendJson(res, 405, { error: 'Method not allowed' }, origin);
    return true;
  }

  // PATCH /api/mentorship/requests/:id
  const requestActionMatch = /^\/api\/mentorship\/requests\/([^/]+)$/.exec(path);
  if (requestActionMatch) {
    if (method !== 'PATCH') {
      sendJson(res, 405, { error: 'Method not allowed' }, origin);
      return true;
    }
    const id = safeDecodePathSegment(requestActionMatch[1]);
    if (!id || !isUuid(id)) {
      sendJson(res, 400, { error: 'Invalid request ID.' }, origin);
      return true;
    }
    try {
      const raw = await parseBody(req, 32 * 1024);
      const action = parseRequestActionBody(raw);
      const result = await deps.respondToMentorshipRequest(auth.userId, id, action);
      sendJson(res, 200, result, origin);
    } catch (error) {
      sendError(res, error, origin, sendJson);
    }
    return true;
  }

  // GET /api/mentorship/sessions
  if (path === '/api/mentorship/sessions') {
    if (method !== 'GET') {
      sendJson(res, 405, { error: 'Method not allowed' }, origin);
      return true;
    }
    try {
      const sessions = await deps.listMySessions(auth.userId);
      sendJson(res, 200, { sessions }, origin);
    } catch (error) {
      sendError(res, error, origin, sendJson);
    }
    return true;
  }

  // POST /api/mentorship/sessions/:id/feedback
  const feedbackMatch = /^\/api\/mentorship\/sessions\/([^/]+)\/feedback$/.exec(path);
  if (feedbackMatch) {
    if (method !== 'POST') {
      sendJson(res, 405, { error: 'Method not allowed' }, origin);
      return true;
    }
    const id = safeDecodePathSegment(feedbackMatch[1]);
    if (!id || !isUuid(id)) {
      sendJson(res, 400, { error: 'Invalid session ID.' }, origin);
      return true;
    }
    try {
      const raw = await parseBody(req, 32 * 1024);
      const input = parseSubmitFeedbackBody(raw);
      const feedback = await deps.submitSessionFeedback(auth.userId, id, input);
      sendJson(res, 201, { feedback }, origin);
    } catch (error) {
      sendError(res, error, origin, sendJson);
    }
    return true;
  }

  // GET/PATCH /api/mentorship/sessions/:id
  const sessionMatch = /^\/api\/mentorship\/sessions\/([^/]+)$/.exec(path);
  if (sessionMatch) {
    const id = safeDecodePathSegment(sessionMatch[1]);
    if (!id || !isUuid(id)) {
      sendJson(res, 400, { error: 'Invalid session ID.' }, origin);
      return true;
    }
    if (method === 'GET') {
      try {
        const detail = await deps.getSessionDetail(auth.userId, id);
        sendJson(res, 200, detail, origin);
      } catch (error) {
        sendError(res, error, origin, sendJson);
      }
      return true;
    }
    if (method === 'PATCH') {
      try {
        const raw = await parseBody(req, 64 * 1024);
        const patch = parseUpdateSessionBody(raw);
        const session = await deps.updateSession(auth.userId, id, patch);
        sendJson(res, 200, { session }, origin);
      } catch (error) {
        sendError(res, error, origin, sendJson);
      }
      return true;
    }
    sendJson(res, 405, { error: 'Method not allowed' }, origin);
    return true;
  }

  sendJson(res, 404, { error: 'Not found' }, origin);
  return true;
}
