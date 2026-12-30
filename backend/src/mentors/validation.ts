import type {
  ActionItem,
  AvailabilitySlot,
  CreateRequestInput,
  CreateRequirementInput,
  ExperienceLevel,
  MatchCriteria,
  MentorDiscoveryFilters,
  MentoringFormat,
  MentorshipStage,
  MentorshipUrgency,
  ReferenceLink,
  RequestActionInput,
  SessionTimeSlot,
  SubmitFeedbackInput,
  UpdateRequirementInput,
  UpdateSessionInput,
  UpsertMentorProfileInput,
} from './types';

export class MentorRequestError extends Error {
  constructor(
    message: string,
    public readonly statusCode: number = 400,
    public readonly details?: Record<string, unknown>
  ) {
    super(message);
    this.name = 'MentorRequestError';
  }
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const TIME_RE = /^([01]\d|2[0-3]):([0-5]\d)$/;

export const EXPERIENCE_LEVELS: readonly ExperienceLevel[] = ['beginner', 'intermediate', 'advanced', 'expert'];
export const MENTORING_FORMATS: readonly MentoringFormat[] = [
  'video_call',
  'audio_call',
  'text_chat',
  'async_review',
  'in_person',
  'flexible',
];
export const MENTORSHIP_STAGES: readonly MentorshipStage[] = [
  'ideation',
  'design',
  'prototype',
  'mvp',
  'deployment',
  'scaling',
];
export const MENTORSHIP_URGENCY_LEVELS: readonly MentorshipUrgency[] = ['low', 'medium', 'high', 'critical'];

export function isUuid(value: string): boolean {
  return UUID_RE.test(value);
}

export function safeDecodePathSegment(segment: string): string | null {
  try {
    return decodeURIComponent(segment);
  } catch {
    return null;
  }
}

function stripControlChars(value: string): string {
  // Remove non-printable ASCII control characters except newline and tab
  let out = '';
  for (let i = 0; i < value.length; i++) {
    const code = value.charCodeAt(i);
    if ((code >= 32 && code !== 127) || code === 10 || code === 9) {
      out += value[i];
    }
  }
  return out;
}

function asObject(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new MentorRequestError('Request body must be a JSON object.', 400);
  }
  return value as Record<string, unknown>;
}

function cleanString(value: unknown, maxLen: number, fieldName: string, required = false): string {
  if (value === undefined || value === null) {
    if (required) {
      throw new MentorRequestError(`${fieldName} is required.`, 400);
    }
    return '';
  }
  if (typeof value !== 'string') {
    throw new MentorRequestError(`${fieldName} must be a string.`, 400);
  }
  const cleaned = stripControlChars(value).trim();
  if (required && cleaned.length === 0) {
    throw new MentorRequestError(`${fieldName} is required.`, 400);
  }
  if (cleaned.length > maxLen) {
    throw new MentorRequestError(`${fieldName} must be at most ${maxLen} characters.`, 400);
  }
  return cleaned;
}

function cleanOptionalString(value: unknown, maxLen: number, fieldName: string): string | null {
  if (value === undefined || value === null || value === '') return null;
  return cleanString(value, maxLen, fieldName, false) || null;
}

function cleanStringArray(value: unknown, maxItems: number, maxItemLen: number, fieldName: string): string[] {
  if (value === undefined || value === null) return [];
  if (!Array.isArray(value)) {
    throw new MentorRequestError(`${fieldName} must be an array of strings.`, 400);
  }
  const seen = new Set<string>();
  const result: string[] = [];
  for (const item of value) {
    if (typeof item !== 'string') {
      throw new MentorRequestError(`${fieldName} entries must be strings.`, 400);
    }
    const cleaned = stripControlChars(item).trim();
    if (!cleaned) continue;
    if (cleaned.length > maxItemLen) {
      throw new MentorRequestError(`${fieldName} items must be at most ${maxItemLen} characters.`, 400);
    }
    const key = cleaned.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(cleaned);
    if (result.length >= maxItems) break;
  }
  return result;
}

function cleanEnum<T extends string>(value: unknown, allowed: readonly T[], fieldName: string, fallback?: T): T {
  if ((value === undefined || value === null || value === '') && fallback !== undefined) {
    return fallback;
  }
  if (typeof value !== 'string' || !allowed.includes(value as T)) {
    throw new MentorRequestError(`Invalid ${fieldName}. Must be one of: ${allowed.join(', ')}.`, 400);
  }
  return value as T;
}

export function cleanSafeUrl(value: unknown, fieldName: string): string | null {
  if (value === undefined || value === null || value === '') return null;
  if (typeof value !== 'string') {
    throw new MentorRequestError(`${fieldName} must be a valid URL.`, 400);
  }
  const trimmed = value.trim();
  if (!trimmed) return null;
  if (trimmed.length > 500) {
    throw new MentorRequestError(`${fieldName} must be at most 500 characters.`, 400);
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      throw new MentorRequestError(`${fieldName} must use http:// or https://.`, 400);
    }
    return parsed.toString();
  } catch (err) {
    if (err instanceof MentorRequestError) throw err;
    throw new MentorRequestError(`${fieldName} must be a valid URL.`, 400);
  }
}

export function parseAvailabilitySlots(value: unknown): AvailabilitySlot[] {
  if (value === undefined || value === null) return [];
  if (!Array.isArray(value)) {
    throw new MentorRequestError('availabilitySlots must be an array.', 400);
  }
  if (value.length > 42) {
    throw new MentorRequestError('Too many availability slots (max 42).', 400);
  }
  const slots: AvailabilitySlot[] = [];
  for (const raw of value) {
    const obj = asObject(raw);
    const dayOfWeek = obj.dayOfWeek;
    const startTime = obj.startTime;
    const endTime = obj.endTime;
    if (typeof dayOfWeek !== 'number' || !Number.isInteger(dayOfWeek) || dayOfWeek < 0 || dayOfWeek > 6) {
      throw new MentorRequestError('availabilitySlots.dayOfWeek must be an integer between 0 (Sun) and 6 (Sat).', 400);
    }
    if (typeof startTime !== 'string' || !TIME_RE.test(startTime) || typeof endTime !== 'string' || !TIME_RE.test(endTime)) {
      throw new MentorRequestError('availabilitySlots startTime and endTime must use HH:MM (24h UTC).', 400);
    }
    if (endTime <= startTime) {
      throw new MentorRequestError('availabilitySlots.endTime must be after startTime.', 400);
    }
    slots.push({ dayOfWeek, startTime, endTime });
  }
  return slots;
}

export function parseSessionTimeSlot(value: unknown, fieldName = 'slot'): SessionTimeSlot {
  const obj = asObject(value);
  if (typeof obj.start !== 'string' || typeof obj.end !== 'string') {
    throw new MentorRequestError(`${fieldName} must include ISO start and end timestamps.`, 400);
  }
  const startDate = new Date(obj.start);
  const endDate = new Date(obj.end);
  if (Number.isNaN(startDate.getTime()) || Number.isNaN(endDate.getTime())) {
    throw new MentorRequestError(`${fieldName} contains invalid dates.`, 400);
  }
  if (endDate.getTime() <= startDate.getTime()) {
    throw new MentorRequestError(`${fieldName} end time must be after start time.`, 400);
  }
  const durationMinutes = (endDate.getTime() - startDate.getTime()) / 60_000;
  if (durationMinutes < 15 || durationMinutes > 480) {
    throw new MentorRequestError(`${fieldName} duration must be between 15 minutes and 8 hours.`, 400);
  }
  return { start: startDate.toISOString(), end: endDate.toISOString() };
}

export function parseSessionTimeSlots(value: unknown, fieldName = 'preferredSlots'): SessionTimeSlot[] {
  if (value === undefined || value === null) return [];
  if (!Array.isArray(value)) {
    throw new MentorRequestError(`${fieldName} must be an array.`, 400);
  }
  if (value.length > 10) {
    throw new MentorRequestError(`${fieldName} can include at most 10 time slots.`, 400);
  }
  return value.map((slot) => parseSessionTimeSlot(slot, fieldName));
}

export function safeJsonParse<T>(raw: string | null | undefined, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function parseUpsertMentorProfileBody(raw: unknown): UpsertMentorProfileInput {
  const body = asObject(raw);
  const maxCapacityRaw = body.maxCapacity === undefined ? 3 : body.maxCapacity;
  if (typeof maxCapacityRaw !== 'number' || !Number.isInteger(maxCapacityRaw) || maxCapacityRaw < 1 || maxCapacityRaw > 50) {
    throw new MentorRequestError('maxCapacity must be an integer between 1 and 50.', 400);
  }

  return {
    displayName: cleanString(body.displayName, 100, 'displayName', true),
    headline: cleanOptionalString(body.headline, 160, 'headline'),
    bio: cleanOptionalString(body.bio, 2000, 'bio'),
    technicalSkills: cleanStringArray(body.technicalSkills, 30, 60, 'technicalSkills'),
    expertiseAreas: cleanStringArray(body.expertiseAreas, 20, 80, 'expertiseAreas'),
    domains: cleanStringArray(body.domains, 15, 60, 'domains'),
    preferredTopics: cleanStringArray(body.preferredTopics, 20, 80, 'preferredTopics'),
    experienceLevel: cleanEnum(body.experienceLevel, EXPERIENCE_LEVELS, 'experienceLevel', 'intermediate'),
    programmingLanguages: cleanStringArray(body.programmingLanguages, 20, 40, 'programmingLanguages'),
    techStacks: cleanStringArray(body.techStacks, 20, 60, 'techStacks'),
    mentoringFormat: cleanEnum(body.mentoringFormat, MENTORING_FORMATS, 'mentoringFormat', 'flexible'),
    spokenLanguages: cleanStringArray(body.spokenLanguages, 15, 40, 'spokenLanguages'),
    timezone: cleanString(body.timezone ?? 'UTC', 64, 'timezone', false) || 'UTC',
    availabilitySlots: parseAvailabilitySlots(body.availabilitySlots),
    maxCapacity: maxCapacityRaw,
    isAcceptingRequests: body.isAcceptingRequests === undefined ? true : Boolean(body.isAcceptingRequests),
    isPublic: body.isPublic === undefined ? true : Boolean(body.isPublic),
  };
}

export function parseDiscoveryFilters(params: URLSearchParams): MentorDiscoveryFilters {
  const experienceRaw = params.get('experience')?.trim();
  const formatRaw = params.get('format')?.trim();

  let experience: ExperienceLevel | null = null;
  if (experienceRaw && experienceRaw !== 'all') {
    experience = cleanEnum(experienceRaw, EXPERIENCE_LEVELS, 'experience');
  }

  let format: MentoringFormat | null = null;
  if (formatRaw && formatRaw !== 'all') {
    format = cleanEnum(formatRaw, MENTORING_FORMATS, 'format');
  }

  return {
    q: params.get('q')?.trim().slice(0, 120) || null,
    skill: params.get('skill')?.trim().slice(0, 60) || null,
    expertise: params.get('expertise')?.trim().slice(0, 80) || null,
    domain: params.get('domain')?.trim().slice(0, 60) || null,
    experience,
    format,
    language: params.get('language')?.trim().slice(0, 40) || null,
    availableOnly: params.get('availableOnly') === 'true',
    hasCapacity: params.get('hasCapacity') === 'true',
  };
}

function parseOptionalUuid(value: unknown, fieldName: string): string | null {
  if (value === undefined || value === null || value === '') return null;
  if (typeof value !== 'string' || !isUuid(value.trim())) {
    throw new MentorRequestError(`${fieldName} must be a valid UUID.`, 400);
  }
  return value.trim();
}

export function parseCreateRequirementBody(raw: unknown): CreateRequirementInput {
  const body = asObject(raw);
  return {
    hackathonId: parseOptionalUuid(body.hackathonId, 'hackathonId'),
    teamId: parseOptionalUuid(body.teamId, 'teamId'),
    projectIdea: cleanString(body.projectIdea, 1500, 'projectIdea', true),
    technicalChallenges: cleanString(body.technicalChallenges, 2000, 'technicalChallenges', true),
    requiredTechnologies: cleanStringArray(body.requiredTechnologies, 25, 60, 'requiredTechnologies'),
    learningObjectives: cleanStringArray(body.learningObjectives, 15, 120, 'learningObjectives'),
    preferredTopics: cleanStringArray(body.preferredTopics, 15, 80, 'preferredTopics'),
    developmentStage: cleanEnum(body.developmentStage, MENTORSHIP_STAGES, 'developmentStage', 'prototype'),
    urgency: cleanEnum(body.urgency, MENTORSHIP_URGENCY_LEVELS, 'urgency', 'medium'),
    preferredFormat: cleanEnum(body.preferredFormat, MENTORING_FORMATS, 'preferredFormat', 'flexible'),
    spokenLanguages: cleanStringArray(body.spokenLanguages, 10, 40, 'spokenLanguages'),
    preferredTimeSlots: parseSessionTimeSlots(body.preferredTimeSlots, 'preferredTimeSlots'),
    shareProjectContext: Boolean(body.shareProjectContext),
  };
}

export function parseUpdateRequirementBody(raw: unknown): UpdateRequirementInput {
  const body = asObject(raw);
  const patch: UpdateRequirementInput = {};
  if ('hackathonId' in body) patch.hackathonId = parseOptionalUuid(body.hackathonId, 'hackathonId');
  if ('teamId' in body) patch.teamId = parseOptionalUuid(body.teamId, 'teamId');
  if ('projectIdea' in body) patch.projectIdea = cleanString(body.projectIdea, 1500, 'projectIdea', true);
  if ('technicalChallenges' in body) patch.technicalChallenges = cleanString(body.technicalChallenges, 2000, 'technicalChallenges', true);
  if ('requiredTechnologies' in body) patch.requiredTechnologies = cleanStringArray(body.requiredTechnologies, 25, 60, 'requiredTechnologies');
  if ('learningObjectives' in body) patch.learningObjectives = cleanStringArray(body.learningObjectives, 15, 120, 'learningObjectives');
  if ('preferredTopics' in body) patch.preferredTopics = cleanStringArray(body.preferredTopics, 15, 80, 'preferredTopics');
  if ('developmentStage' in body) patch.developmentStage = cleanEnum(body.developmentStage, MENTORSHIP_STAGES, 'developmentStage');
  if ('urgency' in body) patch.urgency = cleanEnum(body.urgency, MENTORSHIP_URGENCY_LEVELS, 'urgency');
  if ('preferredFormat' in body) patch.preferredFormat = cleanEnum(body.preferredFormat, MENTORING_FORMATS, 'preferredFormat');
  if ('spokenLanguages' in body) patch.spokenLanguages = cleanStringArray(body.spokenLanguages, 10, 40, 'spokenLanguages');
  if ('preferredTimeSlots' in body) patch.preferredTimeSlots = parseSessionTimeSlots(body.preferredTimeSlots, 'preferredTimeSlots');
  if ('shareProjectContext' in body) patch.shareProjectContext = Boolean(body.shareProjectContext);
  if ('isResolved' in body) patch.isResolved = Boolean(body.isResolved);
  return patch;
}

export function parseMatchRequestBody(raw: unknown): {
  requirementId: string | null;
  criteria: MatchCriteria;
  limit: number;
} {
  const body = asObject(raw);
  const requirementId = parseOptionalUuid(body.requirementId, 'requirementId');
  const limitRaw = body.limit === undefined ? 10 : Number(body.limit);
  const limit = Number.isInteger(limitRaw) && limitRaw >= 1 && limitRaw <= 50 ? limitRaw : 10;

  return {
    requirementId,
    limit,
    criteria: {
      projectIdea: cleanOptionalString(body.projectIdea, 1500, 'projectIdea') ?? undefined,
      technicalChallenges: cleanOptionalString(body.technicalChallenges, 2000, 'technicalChallenges') ?? undefined,
      requiredTechnologies: cleanStringArray(body.requiredTechnologies, 25, 60, 'requiredTechnologies'),
      learningObjectives: cleanStringArray(body.learningObjectives, 15, 120, 'learningObjectives'),
      preferredTopics: cleanStringArray(body.preferredTopics, 15, 80, 'preferredTopics'),
      developmentStage: body.developmentStage
        ? cleanEnum(body.developmentStage, MENTORSHIP_STAGES, 'developmentStage')
        : undefined,
      urgency: body.urgency
        ? cleanEnum(body.urgency, MENTORSHIP_URGENCY_LEVELS, 'urgency')
        : undefined,
      preferredFormat: body.preferredFormat
        ? cleanEnum(body.preferredFormat, MENTORING_FORMATS, 'preferredFormat')
        : undefined,
      spokenLanguages: cleanStringArray(body.spokenLanguages, 10, 40, 'spokenLanguages'),
      preferredTimeSlots: parseSessionTimeSlots(body.preferredTimeSlots, 'preferredTimeSlots'),
      hackathonThemes: cleanStringArray(body.hackathonThemes, 15, 60, 'hackathonThemes'),
      missingTeamSkills: cleanStringArray(body.missingTeamSkills, 15, 60, 'missingTeamSkills'),
      includeUnavailable: Boolean(body.includeUnavailable),
    },
  };
}

export function parseCreateRequestBody(raw: unknown): CreateRequestInput {
  const body = asObject(raw);
  const mentorUserId = parseOptionalUuid(body.mentorUserId, 'mentorUserId');
  if (!mentorUserId) {
    throw new MentorRequestError('mentorUserId is required.', 400);
  }
  const preferredSlots = parseSessionTimeSlots(body.preferredSlots, 'preferredSlots');
  return {
    mentorUserId,
    requirementId: parseOptionalUuid(body.requirementId, 'requirementId'),
    hackathonId: parseOptionalUuid(body.hackathonId, 'hackathonId'),
    teamId: parseOptionalUuid(body.teamId, 'teamId'),
    challengeDescription: cleanString(body.challengeDescription, 2000, 'challengeDescription', true),
    preferredSlots,
    format: cleanEnum(body.format, MENTORING_FORMATS, 'format', 'flexible'),
    shareProjectContext: Boolean(body.shareProjectContext),
  };
}

export function parseRequestActionBody(raw: unknown): RequestActionInput {
  const body = asObject(raw);
  const action = cleanEnum(
    body.action,
    ['accept', 'decline', 'propose_alternative', 'accept_proposal', 'cancel'] as const,
    'action'
  );

  if (action === 'accept') {
    return {
      action,
      selectedSlot: parseSessionTimeSlot(body.selectedSlot, 'selectedSlot'),
      title: cleanOptionalString(body.title, 140, 'title') ?? undefined,
      meetingLink: cleanSafeUrl(body.meetingLink, 'meetingLink'),
      note: cleanOptionalString(body.note, 1000, 'note'),
    };
  }
  if (action === 'propose_alternative') {
    const proposedSlots = parseSessionTimeSlots(body.proposedSlots, 'proposedSlots');
    if (proposedSlots.length === 0) {
      throw new MentorRequestError('Provide at least one alternative time slot.', 400);
    }
    return {
      action,
      proposedSlots,
      note: cleanOptionalString(body.note, 1000, 'note'),
    };
  }
  if (action === 'accept_proposal') {
    return {
      action,
      selectedSlot: parseSessionTimeSlot(body.selectedSlot, 'selectedSlot'),
      title: cleanOptionalString(body.title, 140, 'title') ?? undefined,
    };
  }
  return {
    action,
    note: cleanOptionalString(body.note, 1000, 'note'),
  };
}

export function parseUpdateSessionBody(raw: unknown): UpdateSessionInput {
  const body = asObject(raw);
  const patch: UpdateSessionInput = {};

  if ('title' in body) patch.title = cleanString(body.title, 140, 'title', true);
  if ('scheduledStart' in body || 'scheduledEnd' in body) {
    const slot = parseSessionTimeSlot(
      { start: body.scheduledStart, end: body.scheduledEnd },
      'rescheduled slot'
    );
    patch.scheduledStart = slot.start;
    patch.scheduledEnd = slot.end;
  }
  if ('format' in body) patch.format = cleanEnum(body.format, MENTORING_FORMATS, 'format');
  if ('status' in body && body.status !== undefined) {
    patch.status = cleanEnum(body.status, ['completed', 'cancelled'] as const, 'status');
  }
  if ('meetingLink' in body) patch.meetingLink = cleanSafeUrl(body.meetingLink, 'meetingLink');
  if ('agenda' in body) patch.agenda = cleanString(body.agenda, 4000, 'agenda', false);
  if ('technicalQuestions' in body) {
    patch.technicalQuestions = cleanStringArray(body.technicalQuestions, 30, 300, 'technicalQuestions');
  }
  if ('referenceLinks' in body) {
    if (!Array.isArray(body.referenceLinks)) {
      throw new MentorRequestError('referenceLinks must be an array.', 400);
    }
    if (body.referenceLinks.length > 25) {
      throw new MentorRequestError('referenceLinks can contain at most 25 entries.', 400);
    }
    const links: ReferenceLink[] = [];
    for (const item of body.referenceLinks) {
      const obj = asObject(item);
      const url = cleanSafeUrl(obj.url, 'referenceLinks.url');
      if (!url) throw new MentorRequestError('referenceLinks.url is required.', 400);
      const label = cleanString(obj.label || url, 120, 'referenceLinks.label', true);
      links.push({ label, url });
    }
    patch.referenceLinks = links;
  }
  if ('mentorRecommendations' in body) {
    patch.mentorRecommendations = cleanString(body.mentorRecommendations, 4000, 'mentorRecommendations', false);
  }
  if ('actionItems' in body) {
    if (!Array.isArray(body.actionItems)) {
      throw new MentorRequestError('actionItems must be an array.', 400);
    }
    if (body.actionItems.length > 40) {
      throw new MentorRequestError('actionItems can contain at most 40 entries.', 400);
    }
    const items: ActionItem[] = [];
    for (const item of body.actionItems) {
      const obj = asObject(item);
      const id = cleanString(obj.id || `item-${items.length + 1}`, 64, 'actionItems.id', true);
      const text = cleanString(obj.text, 300, 'actionItems.text', true);
      items.push({ id, text, done: Boolean(obj.done) });
    }
    patch.actionItems = items;
  }
  if ('sessionNotes' in body) patch.sessionNotes = cleanString(body.sessionNotes, 6000, 'sessionNotes', false);

  return patch;
}

function cleanRating(value: unknown, fieldName: string): number {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 1 || value > 5) {
    throw new MentorRequestError(`${fieldName} must be an integer between 1 and 5.`, 400);
  }
  return value;
}

const SPAM_REPEAT_RE = /(.)\1{9,}/;

export function parseSubmitFeedbackBody(raw: unknown): SubmitFeedbackInput {
  const body = asObject(raw);
  const comment = cleanOptionalString(body.comment, 1200, 'comment');
  if (comment && SPAM_REPEAT_RE.test(comment)) {
    throw new MentorRequestError('Feedback comment appears repetitive or invalid.', 400);
  }
  return {
    technicalRelevance: cleanRating(body.technicalRelevance, 'technicalRelevance'),
    communicationQuality: cleanRating(body.communicationQuality, 'communicationQuality'),
    helpfulness: cleanRating(body.helpfulness, 'helpfulness'),
    practicalRecommendations: cleanRating(body.practicalRecommendations, 'practicalRecommendations'),
    overallRating: cleanRating(body.overallRating, 'overallRating'),
    comment,
  };
}

export function mapMentorError(error: unknown): { statusCode: number; message: string; details?: Record<string, unknown> } | null {
  if (error instanceof MentorRequestError) {
    return { statusCode: error.statusCode, message: error.message, details: error.details };
  }
  if (error instanceof Error) {
    if (error.message === 'Invalid JSON payload') {
      return { statusCode: 400, message: 'Invalid JSON payload.' };
    }
    if (error.message === 'Request body too large') {
      return { statusCode: 413, message: 'Request body too large.' };
    }
  }
  return null;
}
