import type { IncomingMessage, ServerResponse } from 'node:http';
import type { URL } from 'node:url';
import { getAuthUser, hashPassword, signAuthToken, verifyPassword } from '../teams/auth';
import { analyzeGitHubProfile, GitHubIntegrationError } from '../teams/githubService';
import { scoreCompatibility } from '../teams/matchingEngine';
import {
  assertRequesterEligibleForEvent,
  confirmEligibility,
  needsConfirmation,
  createTeamWithOwner,
  createUserAccount,
  findUserByEmail,
  getHackathonByIdOrSlug,
  getProfileByUserId,
  getTeamDetails,
  getUserTeams,
  listEligibleCandidates,
  listUserInvitations,
  respondToInvitation,
  sendTeamInvitation,
  toPublicProfile,
  upsertProfile,
} from '../teams/service';
import { analyzeTeamSkillGaps, suggestBalancedTeams } from '../teams/teamFormation';
import { sanitizeString, sanitizeStringArray, validateEmail, validateProfileInput } from '../teams/validation';

export interface TeamRouteDependencies {
  getProfileByUserId: typeof getProfileByUserId;
  getHackathonByIdOrSlug: typeof getHackathonByIdOrSlug;
  confirmEligibility: typeof confirmEligibility;
  assertRequesterEligibleForEvent: typeof assertRequesterEligibleForEvent;
  createTeamWithOwner: typeof createTeamWithOwner;
  listEligibleCandidates: typeof listEligibleCandidates;
  sendTeamInvitation: typeof sendTeamInvitation;
}

const defaultTeamRouteDependencies: TeamRouteDependencies = {
  getProfileByUserId,
  getHackathonByIdOrSlug,
  confirmEligibility,
  assertRequesterEligibleForEvent,
  createTeamWithOwner,
  listEligibleCandidates,
  sendTeamInvitation,
};

type SendJson = (res: ServerResponse, statusCode: number, body: unknown, origin?: string | null) => void;
type ParseBody = (req: IncomingMessage, maxBytes?: number) => Promise<unknown>;

function isUuid(value: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
}

function getErrorStatus(error: unknown): number {
  if (error && typeof error === 'object' && 'statusCode' in error && typeof (error as { statusCode: unknown }).statusCode === 'number') {
    return (error as { statusCode: number }).statusCode;
  }
  if (error instanceof SyntaxError) return 400;
  if (error instanceof Error && error.message === 'Invalid JSON payload') return 400;
  if (error instanceof Error && error.message === 'Request body too large') return 413;
  if (error instanceof Error && (error.cause as { code?: string })?.code === '23505') return 409;
  return 500;
}

function getErrorMessage(error: unknown): string {
  if (error instanceof Error && 'statusCode' in error) return error.message;
  if (getErrorStatus(error) === 409) return 'This record already exists.';
  if (error instanceof Error && error.message === 'Request body too large') return 'Request body too large.';
  if (error instanceof Error && error.message === 'Invalid JSON payload') return 'Invalid JSON payload.';
  if (error instanceof SyntaxError) return 'Invalid request body.';
  return 'Unexpected server error.';
}

export async function handleTeamRoute(
  req: IncomingMessage,
  res: ServerResponse,
  url: URL,
  origin: string | undefined,
  sendJson: SendJson,
  parseBody: ParseBody,
  dependencies: TeamRouteDependencies = defaultTeamRouteDependencies
): Promise<boolean> {
  const path = url.pathname;
  const method = req.method ?? 'GET';

  if (/^\/api\/(auth|teams|matching|profiles|invitations)(?:\/|$)/.test(path) &&
      process.env.NODE_ENV === 'production' && (process.env.TEAM_AUTH_SECRET?.length ?? 0) < 16) {
    sendJson(res, 503, { error: 'Team authentication is unavailable.' }, origin);
    return true;
  }

  // --- Auth Routes ---
  if (path === '/api/auth/register' && method === 'POST') {
    try {
      const body = (await parseBody(req)) as Record<string, unknown>;
      const email = validateEmail(body.email);
      const password = typeof body.password === 'string' ? body.password : '';
      const displayName = sanitizeString(body.displayName, 100);

      if (!email) {
        sendJson(res, 400, { error: 'Please provide a valid email address.' }, origin);
        return true;
      }
      if (password.length < 8) {
        sendJson(res, 400, { error: 'Password must be at least 8 characters.' }, origin);
        return true;
      }
      if (!displayName || displayName.length < 2) {
        sendJson(res, 400, { error: 'Display name must be at least 2 characters.' }, origin);
        return true;
      }

      const existing = await findUserByEmail(email);
      if (existing) {
        sendJson(res, 409, { error: 'An account with this email already exists.' }, origin);
        return true;
      }

      const user = await createUserAccount(email, await hashPassword(password), displayName);
      const token = signAuthToken(user.id, user.email);
      sendJson(res, 201, { token, user }, origin);
    } catch (error) {
      sendJson(res, getErrorStatus(error), { error: getErrorMessage(error) }, origin);
    }
    return true;
  }

  if (path === '/api/auth/login' && method === 'POST') {
    try {
      const body = (await parseBody(req)) as Record<string, unknown>;
      const email = validateEmail(body.email);
      const password = typeof body.password === 'string' ? body.password : '';

      if (!email || !password) {
        sendJson(res, 400, { error: 'Email and password are required.' }, origin);
        return true;
      }

      const user = await findUserByEmail(email);
      if (!user || !(await verifyPassword(password, user.passwordHash))) {
        sendJson(res, 401, { error: 'Invalid email or password.' }, origin);
        return true;
      }

      const token = signAuthToken(user.id, user.email);
      sendJson(res, 200, {
        token,
        user: {
          id: user.id,
          email: user.email,
          displayName: user.displayName,
          avatarUrl: user.avatarUrl,
        },
      }, origin);
    } catch (error) {
      sendJson(res, getErrorStatus(error), { error: getErrorMessage(error) }, origin);
    }
    return true;
  }

  if (path === '/api/auth/me' && method === 'GET') {
    const auth = getAuthUser(req);
    if (!auth) {
      sendJson(res, 401, { error: 'Authentication required.' }, origin);
      return true;
    }
    const profile = await getProfileByUserId(auth.userId);
    sendJson(res, 200, {
      user: { id: auth.userId, email: auth.email },
      profile: profile ? toPublicProfile(profile) : null,
    }, origin);
    return true;
  }

  // --- Profile Routes ---
  if (path === '/api/profiles/me' && method === 'GET') {
    const auth = getAuthUser(req);
    if (!auth) {
      sendJson(res, 401, { error: 'Authentication required.' }, origin);
      return true;
    }
    const profile = await getProfileByUserId(auth.userId);
    if (!profile) {
      sendJson(res, 404, { error: 'Profile not found.' }, origin);
      return true;
    }
    sendJson(res, 200, { profile: toPublicProfile(profile) }, origin);
    return true;
  }

  if (path === '/api/profiles/me' && (method === 'PUT' || method === 'POST')) {
    const auth = getAuthUser(req);
    if (!auth) {
      sendJson(res, 401, { error: 'Authentication required.' }, origin);
      return true;
    }
    try {
      const body = (await parseBody(req)) as Record<string, unknown>;
      const { data, error } = validateProfileInput(body);
      if (error || !data) {
        sendJson(res, 400, { error: error ?? 'Invalid profile payload.' }, origin);
        return true;
      }
      const saved = await upsertProfile(auth.userId, data);
      sendJson(res, 200, { profile: toPublicProfile(saved) }, origin);
    } catch (error) {
      sendJson(res, getErrorStatus(error), { error: getErrorMessage(error) }, origin);
    }
    return true;
  }

  if (path === '/api/profiles/github-analyze' && method === 'POST') {
    const auth = getAuthUser(req);
    if (!auth) {
      sendJson(res, 401, { error: 'Authentication required.' }, origin);
      return true;
    }
    try {
      const body = (await parseBody(req)) as Record<string, unknown>;
      const input = typeof body.username === 'string' ? body.username : (typeof body.githubUrl === 'string' ? body.githubUrl : '');
      const preview = await analyzeGitHubProfile(input);
      sendJson(res, 200, { preview }, origin);
    } catch (error) {
      if (error instanceof GitHubIntegrationError) {
        sendJson(res, error.statusCode, { error: error.message }, origin);
        return true;
      }
      const status = getErrorStatus(error);
      if (status === 400 || status === 413) {
        sendJson(res, status, { error: getErrorMessage(error) }, origin);
        return true;
      }
      sendJson(res, 502, { error: 'Failed to analyze GitHub profile.' }, origin);
    }
    return true;
  }

  const profileMatch = path.match(/^\/api\/profiles\/([^/]+)$/);
  if (profileMatch && method === 'GET') {
    const userId = profileMatch[1];
    if (!isUuid(userId)) {
      sendJson(res, 400, { error: 'Invalid profile ID.' }, origin);
      return true;
    }
    const profile = await getProfileByUserId(userId);
    if (!profile || !profile.isPublic) {
      sendJson(res, 404, { error: 'Profile not found.' }, origin);
      return true;
    }
    sendJson(res, 200, { profile: toPublicProfile(profile) }, origin);
    return true;
  }

  if (path === '/api/matching/eligibility' && method === 'POST') {
    const auth = getAuthUser(req);
    if (!auth) {
      sendJson(res, 401, { error: 'Authentication required.' }, origin);
      return true;
    }
    const event = await dependencies.getHackathonByIdOrSlug(url.searchParams.get('hackathon')?.trim() ?? '');
    if (!event) {
      sendJson(res, 404, { error: 'Hackathon not found.' }, origin);
      return true;
    }
    const rowsUpdated = await dependencies.confirmEligibility(auth.userId, event.id);
    if (rowsUpdated === 0) {
      sendJson(res, 400, { error: 'Developer profile required to confirm eligibility.' }, origin);
      return true;
    }
    sendJson(res, 200, { confirmed: true }, origin);
    return true;
  }

  // --- Matching Routes ---
  if (path === '/api/matching/recommendations' && method === 'GET') {
    const auth = getAuthUser(req);
    if (!auth) {
      sendJson(res, 401, { error: 'Authentication required.' }, origin);
      return true;
    }
    const myProfileRow = await dependencies.getProfileByUserId(auth.userId);
    if (!myProfileRow) {
      sendJson(res, 400, { error: 'Please complete your developer profile first.' }, origin);
      return true;
    }
    const myProfile = toPublicProfile(myProfileRow);
    const hackathonParam = url.searchParams.get('hackathon')?.trim();
    const skillFilter = url.searchParams.get('skill')?.trim().toLowerCase();
    const roleFilter = url.searchParams.get('role')?.trim().toLowerCase();
    const experienceFilter = url.searchParams.get('experience')?.trim().toLowerCase();
    const availabilityFilter = url.searchParams.get('availability')?.trim().toLowerCase();
    const requiredSkillsParam = sanitizeStringArray(url.searchParams.get('requiredSkills')?.split(','), 25, 50);

    let hackathon = null;
    if (hackathonParam) {
      hackathon = await dependencies.getHackathonByIdOrSlug(hackathonParam);
      if (!hackathon) {
        sendJson(res, 404, { error: 'Hackathon not found.' }, origin);
        return true;
      }
      if (needsConfirmation(hackathon) && !myProfileRow.eligibleHackathons.includes(hackathon.id)) {
        sendJson(res, 200, {
          hackathon: {
            id: hackathon.id,
            slug: hackathon.slug,
            title: hackathon.title,
            themes: hackathon.themes,
            mode: hackathon.mode,
            eligibility: hackathon.eligibility,
            needsConfirmation: true,
          },
          recommendations: [],
        }, origin);
        return true;
      }
    }

    const candidates = await dependencies.listEligibleCandidates(auth.userId, hackathon);
    const filtered = candidates.filter((c) => {
      if (skillFilter) {
        const allSkills = [...c.languages, ...c.frameworks, ...c.databases, ...c.tools].map((s) => s.toLowerCase());
        if (!allSkills.some((s) => s.includes(skillFilter))) return false;
      }
      if (roleFilter) {
        if (!c.preferredRoles.some((r) => r.toLowerCase().includes(roleFilter))) return false;
      }
      if (experienceFilter && c.experienceLevel.toLowerCase() !== experienceFilter) return false;
      if (availabilityFilter && c.availability.toLowerCase() !== availabilityFilter) return false;
      return true;
    });

    const recommendations = filtered
      .map((candidate) =>
        scoreCompatibility(myProfile, candidate, {
          hackathonThemes: hackathon?.themes ?? [],
          hackathonMode: hackathon?.mode,
          requiredSkills: requiredSkillsParam,
        })
      )
      .sort((a, b) => b.score - a.score)
      .slice(0, 30);

    sendJson(res, 200, {
      hackathon: hackathon ? { id: hackathon.id, slug: hackathon.slug, title: hackathon.title, themes: hackathon.themes, mode: hackathon.mode, eligibility: hackathon.eligibility, needsConfirmation: needsConfirmation(hackathon) && !myProfileRow.eligibleHackathons.includes(hackathon.id) } : null,
      recommendations,
    }, origin);
    return true;
  }

  // --- Team Routes ---
  if (path === '/api/teams' && method === 'GET') {
    const auth = getAuthUser(req);
    if (!auth) {
      sendJson(res, 401, { error: 'Authentication required.' }, origin);
      return true;
    }
    const teamsList = await getUserTeams(auth.userId);
    sendJson(res, 200, { teams: teamsList }, origin);
    return true;
  }

  if (path === '/api/teams' && method === 'POST') {
    const auth = getAuthUser(req);
    if (!auth) {
      sendJson(res, 401, { error: 'Authentication required.' }, origin);
      return true;
    }
    try {
      const myProfileRow = await dependencies.getProfileByUserId(auth.userId);
      if (!myProfileRow) {
        sendJson(res, 400, { error: 'Please complete your developer profile first.' }, origin);
        return true;
      }
      const body = (await parseBody(req)) as Record<string, unknown>;
      const hackathonRef = sanitizeString(body.hackathonId ?? body.hackathonSlug, 200);
      const name = sanitizeString(body.name, 100);
      if (!hackathonRef || !name) {
        sendJson(res, 400, { error: 'Hackathon and team name are required.' }, origin);
        return true;
      }
      const hackathon = await dependencies.getHackathonByIdOrSlug(hackathonRef);
      if (!hackathon) {
        sendJson(res, 404, { error: 'Hackathon not found.' }, origin);
        return true;
      }
      await dependencies.assertRequesterEligibleForEvent(auth.userId, hackathon);
      const targetSizeRaw = Number(body.targetSize ?? 4);
      const targetSize = Number.isFinite(targetSizeRaw) ? Math.max(2, Math.min(10, Math.round(targetSizeRaw))) : 4;

      const team = await dependencies.createTeamWithOwner({
        hackathonId: hackathon.id,
        ownerId: auth.userId,
        name,
        description: sanitizeString(body.description, 1000),
        objectives: sanitizeString(body.objectives, 1000),
        targetSize,
        requiredRoles: sanitizeStringArray(body.requiredRoles, 10, 50),
        requiredSkills: sanitizeStringArray(body.requiredSkills, 25, 50),
      });
      sendJson(res, 201, { team }, origin);
    } catch (error) {
      sendJson(res, getErrorStatus(error), { error: getErrorMessage(error) }, origin);
    }
    return true;
  }

  if (path === '/api/teams/suggest' && method === 'POST') {
    const auth = getAuthUser(req);
    if (!auth) {
      sendJson(res, 401, { error: 'Authentication required.' }, origin);
      return true;
    }
    try {
      const body = (await parseBody(req)) as Record<string, unknown>;
      const myProfileRow = await dependencies.getProfileByUserId(auth.userId);
      if (!myProfileRow) {
        sendJson(res, 400, { error: 'Please complete your developer profile first.' }, origin);
        return true;
      }
      const hackathonRef = sanitizeString(body.hackathonId ?? body.hackathonSlug, 200);
      let hackathon = null;
      if (hackathonRef) {
        hackathon = await dependencies.getHackathonByIdOrSlug(hackathonRef);
        if (!hackathon) {
          sendJson(res, 404, { error: 'Hackathon not found.' }, origin);
          return true;
        }
        await dependencies.assertRequesterEligibleForEvent(auth.userId, hackathon);
      }
      const targetSize = Math.max(2, Math.min(10, Math.round(Number(body.targetSize) || 4)));
      const requiredRoles = sanitizeStringArray(body.requiredRoles, 10, 50);
      const requiredSkills = sanitizeStringArray(body.requiredSkills, 25, 50);

      const candidates = await dependencies.listEligibleCandidates(auth.userId, hackathon);
      const suggestions = suggestBalancedTeams(toPublicProfile(myProfileRow), candidates, {
        targetSize,
        requiredRoles,
        requiredSkills,
        context: {
          hackathonThemes: hackathon?.themes ?? [],
          hackathonMode: hackathon?.mode,
          requiredSkills,
          requiredRoles,
        },
      });
      sendJson(res, 200, { suggestions }, origin);
    } catch (error) {
      sendJson(res, getErrorStatus(error), { error: getErrorMessage(error) }, origin);
    }
    return true;
  }

  const teamSkillGapMatch = path.match(/^\/api\/teams\/([^/]+)\/skill-gap$/);
  if (teamSkillGapMatch && method === 'GET') {
    const auth = getAuthUser(req);
    if (!auth) {
      sendJson(res, 401, { error: 'Authentication required.' }, origin);
      return true;
    }
    const teamId = teamSkillGapMatch[1];
    if (!isUuid(teamId)) {
      sendJson(res, 400, { error: 'Invalid team ID.' }, origin);
      return true;
    }
    const details = await getTeamDetails(teamId, auth.userId);
    if (!details) {
      sendJson(res, 404, { error: 'Team not found.' }, origin);
      return true;
    }
    const memberProfiles = details.members.map((m) => m.profile);
    const analysis = analyzeTeamSkillGaps(
      memberProfiles,
      details.team.requiredSkills,
      details.team.requiredRoles
    );
    sendJson(res, 200, { analysis }, origin);
    return true;
  }

  const teamDetailMatch = path.match(/^\/api\/teams\/([^/]+)$/);
  if (teamDetailMatch && method === 'GET') {
    const auth = getAuthUser(req);
    if (!auth) {
      sendJson(res, 401, { error: 'Authentication required.' }, origin);
      return true;
    }
    const teamId = teamDetailMatch[1];
    if (!isUuid(teamId)) {
      sendJson(res, 400, { error: 'Invalid team ID.' }, origin);
      return true;
    }
    const details = await getTeamDetails(teamId, auth.userId);
    if (!details) {
      sendJson(res, 404, { error: 'Team not found.' }, origin);
      return true;
    }
    const analysis = analyzeTeamSkillGaps(
      details.members.map((m) => m.profile),
      details.team.requiredSkills,
      details.team.requiredRoles
    );
    sendJson(res, 200, { ...details, skillGap: analysis }, origin);
    return true;
  }

  // --- Invitation Routes ---
  if (path === '/api/invitations' && method === 'GET') {
    const auth = getAuthUser(req);
    if (!auth) {
      sendJson(res, 401, { error: 'Authentication required.' }, origin);
      return true;
    }
    const invitations = await listUserInvitations(auth.userId);
    sendJson(res, 200, invitations, origin);
    return true;
  }

  if (path === '/api/invitations' && method === 'POST') {
    const auth = getAuthUser(req);
    if (!auth) {
      sendJson(res, 401, { error: 'Authentication required.' }, origin);
      return true;
    }
    try {
      const body = (await parseBody(req)) as Record<string, unknown>;
      const teamId = sanitizeString(body.teamId, 64);
      const recipientId = sanitizeString(body.recipientId, 64);
      if (!teamId || !isUuid(teamId) || !recipientId || !isUuid(recipientId)) {
        sendJson(res, 400, { error: 'Valid teamId and recipientId are required.' }, origin);
        return true;
      }
      const invitation = await dependencies.sendTeamInvitation({
        teamId,
        senderId: auth.userId,
        recipientId,
        message: sanitizeString(body.message, 500),
      });
      sendJson(res, 201, { invitation }, origin);
    } catch (error) {
      sendJson(res, getErrorStatus(error), { error: getErrorMessage(error) }, origin);
    }
    return true;
  }

  const inviteActionMatch = path.match(/^\/api\/invitations\/([^/]+)\/(accept|decline|cancel)$/);
  if (inviteActionMatch && method === 'POST') {
    const auth = getAuthUser(req);
    if (!auth) {
      sendJson(res, 401, { error: 'Authentication required.' }, origin);
      return true;
    }
    const invitationId = inviteActionMatch[1];
    const action = inviteActionMatch[2] as 'accept' | 'decline' | 'cancel';
    if (!isUuid(invitationId)) {
      sendJson(res, 400, { error: 'Invalid invitation ID.' }, origin);
      return true;
    }
    try {
      const invitation = await respondToInvitation(invitationId, auth.userId, action);
      sendJson(res, 200, { invitation }, origin);
    } catch (error) {
      sendJson(res, getErrorStatus(error), { error: getErrorMessage(error) }, origin);
    }
    return true;
  }

  return false;
}
