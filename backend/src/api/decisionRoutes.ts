import type { IncomingMessage, ServerResponse } from 'node:http';
import type { URL } from 'node:url';
import { getAuthUser } from '../teams/auth';
import { sanitizeString, sanitizeStringArray } from '../teams/validation';
import { evaluateOpportunities } from '../decision/engine';
import type { DecisionHackathonInput, DecisionProfileInput } from '../decision/types';

type SendJson = (res: ServerResponse, statusCode: number, body: unknown, origin?: string | null) => void;
type ParseBody = (req: IncomingMessage, maxBytes?: number) => Promise<unknown>;

export async function handleDecisionRoute(
  req: IncomingMessage,
  res: ServerResponse,
  url: URL,
  origin: string | undefined,
  sendJson: SendJson,
  parseBody: ParseBody
): Promise<boolean> {
  if (url.pathname !== '/api/decision/evaluate' || req.method !== 'POST') {
    return false;
  }

  const auth = getAuthUser(req);
  if (!auth) {
    sendJson(res, 401, { error: 'Authentication required.' }, origin);
    return true;
  }

  try {
    const body = (await parseBody(req, 64 * 1024)) as Record<string, unknown>;
    const profileRaw =
      body.profile && typeof body.profile === 'object' ? (body.profile as Record<string, unknown>) : null;
    const rawHackathons = Array.isArray(body.hackathons) ? body.hackathons : [];

    if (!profileRaw) {
      sendJson(res, 400, { error: 'Decision profile is required.' }, origin);
      return true;
    }

    const profile: DecisionProfileInput = {
      skills: sanitizeStringArray(profileRaw.skills, 30, 50),
      domains: sanitizeStringArray(profileRaw.domains, 20, 50),
      experienceLevel:
        profileRaw.experienceLevel === 'beginner' ||
        profileRaw.experienceLevel === 'intermediate' ||
        profileRaw.experienceLevel === 'advanced'
          ? profileRaw.experienceLevel
          : null,
      preferredFormat:
        profileRaw.preferredFormat === 'online' ||
        profileRaw.preferredFormat === 'in_person' ||
        profileRaw.preferredFormat === 'hybrid' ||
        profileRaw.preferredFormat === 'any'
          ? profileRaw.preferredFormat
          : null,
      isStudent: typeof profileRaw.isStudent === 'boolean' ? profileRaw.isStudent : null,
      countryCode: sanitizeString(profileRaw.countryCode, 4),
      availableHours:
        typeof profileRaw.availableHours === 'number' && Number.isFinite(profileRaw.availableHours)
          ? Math.max(0, Math.min(200, profileRaw.availableHours))
          : null,
    };

    const hackathons: DecisionHackathonInput[] = rawHackathons
      .slice(0, 30)
      .filter((h): h is Record<string, unknown> => Boolean(h && typeof h === 'object'))
      .map((h) => ({
        id: sanitizeString(h.id, 64) ?? '',
        title: sanitizeString(h.title, 150) ?? 'Untitled Hackathon',
        themes: sanitizeStringArray(h.themes, 15, 50),
        requiredSkills: sanitizeStringArray(h.requiredSkills, 20, 50),
        format:
          h.format === 'online' || h.format === 'in_person' || h.format === 'hybrid' || h.format === 'unknown'
            ? h.format
            : 'unknown',
        eligibility:
          h.eligibility === 'open' ||
          h.eligibility === 'student_only' ||
          h.eligibility === 'invite_only' ||
          h.eligibility === 'regional' ||
          h.eligibility === 'unknown'
            ? h.eligibility
            : 'unknown',
        experienceLevel:
          h.experienceLevel === 'beginner' ||
          h.experienceLevel === 'intermediate' ||
          h.experienceLevel === 'advanced' ||
          h.experienceLevel === 'open'
            ? h.experienceLevel
            : null,
        countryCode: sanitizeString(h.countryCode, 4),
        estimatedHours:
          typeof h.estimatedHours === 'number' && Number.isFinite(h.estimatedHours)
            ? Math.max(0, Math.min(200, h.estimatedHours))
            : null,
      }))
      .filter((h) => h.id.length > 0);

    const evaluations = evaluateOpportunities(profile, hackathons);
    sendJson(res, 200, { evaluations }, origin);
  } catch (error) {
    sendJson(res, 400, { error: error instanceof Error ? error.message : 'Invalid payload.' }, origin);
  }

  return true;
}
