import { and, desc, eq, inArray, ne, or, sql } from 'drizzle-orm';
import { db } from '../db';
import {
  hackathons,
  mentorProfiles,
  mentorshipFeedback,
  mentorshipRequests,
  mentorshipRequirements,
  mentorshipSessions,
  teamMembers,
  teams,
  users,
  type MentorProfileRecord,
  type MentorshipRequestRecord,
  type MentorshipRequirementRecord,
  type MentorshipSessionRecord,
} from '../db/schema';
import {
  computeCapacityStatus,
  inferProjectContextCategories,
  rankMentorMatches,
} from './matchingEngine';
import { detectScheduleConflicts } from './scheduling';
import type {
  ActionItem,
  AvailabilitySlot,
  CreateRequestInput,
  CreateRequirementInput,
  MatchCriteria,
  MentorDiscoveryFilters,
  MentorMatchDTO,
  MentorPersonalAnalyticsDTO,
  MentorProfileDTO,
  MentorReputationSummary,
  MentorshipFeedbackDTO,
  MentorshipPlatformSummaryDTO,
  MentorshipRequestDTO,
  MentorshipRequirementDTO,
  MentorshipSessionDTO,
  ReferenceLink,
  RequestActionInput,
  SessionTimeSlot,
  SubmitFeedbackInput,
  UpdateRequirementInput,
  UpdateSessionInput,
  UpsertMentorProfileInput,
} from './types';
import { MentorRequestError, safeJsonParse } from './validation';

const ACTIVE_REQUEST_STATUSES = ['pending', 'proposed'] as const;
const ACTIVE_SESSION_STATUSES = ['scheduled', 'rescheduled'] as const;

function emptyReputation(): MentorReputationSummary {
  return {
    reviewCount: 0,
    completedSessionsCount: 0,
    avgTechnicalRelevance: null,
    avgCommunicationQuality: null,
    avgHelpfulness: null,
    avgPracticalRecommendations: null,
    avgOverallRating: null,
  };
}

function round1(value: number | null | undefined): number | null {
  if (value === null || value === undefined || Number.isNaN(Number(value))) return null;
  return Math.round(Number(value) * 10) / 10;
}

function toIso(value: Date | string): string {
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}

function toIsoOrNull(value: Date | string | null | undefined): string | null {
  if (!value) return null;
  return toIso(value);
}

async function getMentorStatsMap(mentorUserIds: string[]): Promise<{
  activeCounts: Map<string, number>;
  reputationMap: Map<string, MentorReputationSummary>;
}> {
  const activeCounts = new Map<string, number>();
  const reputationMap = new Map<string, MentorReputationSummary>();
  if (mentorUserIds.length === 0) return { activeCounts, reputationMap };

  const [activeRows, completedRows, feedbackRows] = await Promise.all([
    db
      .select({
        mentorUserId: mentorshipSessions.mentorUserId,
        count: sql<number>`count(*)::int`,
      })
      .from(mentorshipSessions)
      .where(
        and(
          inArray(mentorshipSessions.mentorUserId, mentorUserIds),
          inArray(mentorshipSessions.status, [...ACTIVE_SESSION_STATUSES])
        )
      )
      .groupBy(mentorshipSessions.mentorUserId),
    db
      .select({
        mentorUserId: mentorshipSessions.mentorUserId,
        count: sql<number>`count(*)::int`,
      })
      .from(mentorshipSessions)
      .where(
        and(
          inArray(mentorshipSessions.mentorUserId, mentorUserIds),
          eq(mentorshipSessions.status, 'completed')
        )
      )
      .groupBy(mentorshipSessions.mentorUserId),
    db
      .select({
        revieweeId: mentorshipFeedback.revieweeId,
        reviewCount: sql<number>`count(*)::int`,
        avgTechnical: sql<number>`avg(${mentorshipFeedback.technicalRelevance})::float`,
        avgComm: sql<number>`avg(${mentorshipFeedback.communicationQuality})::float`,
        avgHelpful: sql<number>`avg(${mentorshipFeedback.helpfulness})::float`,
        avgPractical: sql<number>`avg(${mentorshipFeedback.practicalRecommendations})::float`,
        avgOverall: sql<number>`avg(${mentorshipFeedback.overallRating})::float`,
      })
      .from(mentorshipFeedback)
      .where(
        and(
          inArray(mentorshipFeedback.revieweeId, mentorUserIds),
          eq(mentorshipFeedback.reviewerRole, 'participant')
        )
      )
      .groupBy(mentorshipFeedback.revieweeId),
  ]);

  for (const row of activeRows) {
    activeCounts.set(row.mentorUserId, row.count);
  }
  const completedMap = new Map<string, number>();
  for (const row of completedRows) {
    completedMap.set(row.mentorUserId, row.count);
  }
  for (const id of mentorUserIds) {
    reputationMap.set(id, {
      ...emptyReputation(),
      completedSessionsCount: completedMap.get(id) ?? 0,
    });
  }
  for (const row of feedbackRows) {
    reputationMap.set(row.revieweeId, {
      reviewCount: row.reviewCount,
      completedSessionsCount: completedMap.get(row.revieweeId) ?? 0,
      avgTechnicalRelevance: round1(row.avgTechnical),
      avgCommunicationQuality: round1(row.avgComm),
      avgHelpfulness: round1(row.avgHelpful),
      avgPracticalRecommendations: round1(row.avgPractical),
      avgOverallRating: round1(row.avgOverall),
    });
  }

  return { activeCounts, reputationMap };
}

function toMentorDTO(
  row: MentorProfileRecord,
  activeMentorships: number,
  reputation: MentorReputationSummary
): MentorProfileDTO {
  const remainingCapacity = Math.max(0, row.maxCapacity - activeMentorships);
  const capacityStatus = computeCapacityStatus(
    row.isAcceptingRequests,
    activeMentorships,
    row.maxCapacity
  );
  return {
    id: row.id,
    userId: row.userId,
    displayName: row.displayName,
    headline: row.headline,
    bio: row.bio,
    technicalSkills: row.technicalSkills,
    expertiseAreas: row.expertiseAreas,
    domains: row.domains,
    preferredTopics: row.preferredTopics,
    experienceLevel: row.experienceLevel,
    programmingLanguages: row.programmingLanguages,
    techStacks: row.techStacks,
    mentoringFormat: row.mentoringFormat,
    spokenLanguages: row.spokenLanguages,
    timezone: row.timezone,
    availabilitySlots: safeJsonParse<AvailabilitySlot[]>(row.availabilitySlots, []),
    maxCapacity: row.maxCapacity,
    activeMentorships,
    remainingCapacity,
    capacityStatus,
    isAcceptingRequests: row.isAcceptingRequests,
    isPublic: row.isPublic,
    reputation,
    createdAt: toIso(row.createdAt),
    updatedAt: toIso(row.updatedAt),
  };
}

async function hydrateMentors(rows: MentorProfileRecord[]): Promise<MentorProfileDTO[]> {
  if (rows.length === 0) return [];
  const { activeCounts, reputationMap } = await getMentorStatsMap(rows.map((r) => r.userId));
  return rows.map((row) =>
    toMentorDTO(row, activeCounts.get(row.userId) ?? 0, reputationMap.get(row.userId) ?? emptyReputation())
  );
}

function arrayMatchesFilter(values: string[], needle: string): boolean {
  const norm = needle.trim().toLowerCase();
  if (!norm) return true;
  return values.some((v) => v.toLowerCase().includes(norm));
}

export async function listPublicMentors(filters: MentorDiscoveryFilters): Promise<MentorProfileDTO[]> {
  const rows = await db
    .select()
    .from(mentorProfiles)
    .where(eq(mentorProfiles.isPublic, true))
    .orderBy(desc(mentorProfiles.updatedAt));

  let mentors = await hydrateMentors(rows);

  if (filters.experience) {
    mentors = mentors.filter((m) => m.experienceLevel === filters.experience);
  }
  if (filters.format) {
    mentors = mentors.filter(
      (m) => m.mentoringFormat === filters.format || m.mentoringFormat === 'flexible'
    );
  }
  if (filters.skill) {
    const s = filters.skill;
    mentors = mentors.filter(
      (m) =>
        arrayMatchesFilter(m.technicalSkills, s) ||
        arrayMatchesFilter(m.programmingLanguages, s) ||
        arrayMatchesFilter(m.techStacks, s)
    );
  }
  if (filters.expertise) {
    mentors = mentors.filter((m) => arrayMatchesFilter(m.expertiseAreas, filters.expertise!));
  }
  if (filters.domain) {
    mentors = mentors.filter((m) => arrayMatchesFilter(m.domains, filters.domain!));
  }
  if (filters.language) {
    mentors = mentors.filter((m) => arrayMatchesFilter(m.spokenLanguages, filters.language!));
  }
  if (filters.availableOnly) {
    mentors = mentors.filter((m) => m.isAcceptingRequests);
  }
  if (filters.hasCapacity) {
    mentors = mentors.filter((m) => m.isAcceptingRequests && m.remainingCapacity > 0);
  }
  if (filters.q) {
    const q = filters.q.toLowerCase();
    mentors = mentors.filter((m) => {
      const haystack = [
        m.displayName,
        m.headline ?? '',
        m.bio ?? '',
        ...m.technicalSkills,
        ...m.expertiseAreas,
        ...m.domains,
        ...m.preferredTopics,
        ...m.programmingLanguages,
        ...m.techStacks,
      ]
        .join(' ')
        .toLowerCase();
      return haystack.includes(q);
    });
  }

  // Sort accepting & available mentors ahead of full/unavailable ones.
  mentors.sort((a, b) => {
    const score = (c: MentorProfileDTO['capacityStatus']) =>
      c === 'available' ? 3 : c === 'limited' ? 2 : c === 'full' ? 1 : 0;
    const diff = score(b.capacityStatus) - score(a.capacityStatus);
    if (diff !== 0) return diff;
    return (b.reputation.avgOverallRating ?? 0) - (a.reputation.avgOverallRating ?? 0);
  });

  return mentors;
}

export async function getPublicMentorByUserId(userId: string): Promise<{
  mentor: MentorProfileDTO;
  recentFeedback: Array<{
    id: string;
    technicalRelevance: number;
    communicationQuality: number;
    helpfulness: number;
    practicalRecommendations: number;
    overallRating: number;
    comment: string | null;
    createdAt: string;
  }>;
} | null> {
  const [row] = await db
    .select()
    .from(mentorProfiles)
    .where(and(eq(mentorProfiles.userId, userId), eq(mentorProfiles.isPublic, true)))
    .limit(1);

  if (!row) return null;
  const [mentor] = await hydrateMentors([row]);

  const feedbackRows = await db
    .select({
      id: mentorshipFeedback.id,
      technicalRelevance: mentorshipFeedback.technicalRelevance,
      communicationQuality: mentorshipFeedback.communicationQuality,
      helpfulness: mentorshipFeedback.helpfulness,
      practicalRecommendations: mentorshipFeedback.practicalRecommendations,
      overallRating: mentorshipFeedback.overallRating,
      comment: mentorshipFeedback.comment,
      createdAt: mentorshipFeedback.createdAt,
    })
    .from(mentorshipFeedback)
    .where(
      and(
        eq(mentorshipFeedback.revieweeId, userId),
        eq(mentorshipFeedback.reviewerRole, 'participant')
      )
    )
    .orderBy(desc(mentorshipFeedback.createdAt))
    .limit(10);

  return {
    mentor,
    recentFeedback: feedbackRows.map((f) => ({
      ...f,
      createdAt: toIso(f.createdAt),
    })),
  };
}

export async function getMyMentorProfile(userId: string): Promise<MentorProfileDTO | null> {
  const [row] = await db
    .select()
    .from(mentorProfiles)
    .where(eq(mentorProfiles.userId, userId))
    .limit(1);
  if (!row) return null;
  const [mentor] = await hydrateMentors([row]);
  return mentor;
}

export async function upsertMyMentorProfile(
  userId: string,
  input: UpsertMentorProfileInput
): Promise<MentorProfileDTO> {
  const now = new Date();
  const values = {
    userId,
    displayName: input.displayName,
    headline: input.headline ?? null,
    bio: input.bio ?? null,
    technicalSkills: input.technicalSkills,
    expertiseAreas: input.expertiseAreas,
    domains: input.domains,
    preferredTopics: input.preferredTopics,
    experienceLevel: input.experienceLevel,
    programmingLanguages: input.programmingLanguages,
    techStacks: input.techStacks,
    mentoringFormat: input.mentoringFormat,
    spokenLanguages: input.spokenLanguages,
    timezone: input.timezone,
    availabilitySlots: JSON.stringify(input.availabilitySlots),
    maxCapacity: input.maxCapacity,
    isAcceptingRequests: input.isAcceptingRequests,
    isPublic: input.isPublic,
    updatedAt: now,
  };

  const [row] = await db
    .insert(mentorProfiles)
    .values({ ...values, createdAt: now })
    .onConflictDoUpdate({
      target: mentorProfiles.userId,
      set: {
        displayName: values.displayName,
        headline: values.headline,
        bio: values.bio,
        technicalSkills: values.technicalSkills,
        expertiseAreas: values.expertiseAreas,
        domains: values.domains,
        preferredTopics: values.preferredTopics,
        experienceLevel: values.experienceLevel,
        programmingLanguages: values.programmingLanguages,
        techStacks: values.techStacks,
        mentoringFormat: values.mentoringFormat,
        spokenLanguages: values.spokenLanguages,
        timezone: values.timezone,
        availabilitySlots: values.availabilitySlots,
        maxCapacity: values.maxCapacity,
        isAcceptingRequests: values.isAcceptingRequests,
        isPublic: values.isPublic,
        updatedAt: now,
      },
    })
    .returning();

  const [mentor] = await hydrateMentors([row]);
  return mentor;
}

async function assertTeamMemberIfProvided(userId: string, teamId: string | null | undefined): Promise<void> {
  if (!teamId) return;
  const [membership] = await db
    .select({ id: teamMembers.id })
    .from(teamMembers)
    .where(and(eq(teamMembers.teamId, teamId), eq(teamMembers.userId, userId)))
    .limit(1);
  if (!membership) {
    throw new MentorRequestError('You must be a member of the specified team.', 403);
  }
}

async function assertHackathonExistsIfProvided(hackathonId: string | null | undefined): Promise<void> {
  if (!hackathonId) return;
  const [row] = await db
    .select({ id: hackathons.id })
    .from(hackathons)
    .where(eq(hackathons.id, hackathonId))
    .limit(1);
  if (!row) {
    throw new MentorRequestError('Referenced hackathon not found.', 404);
  }
}

function toRequirementDTO(
  row: MentorshipRequirementRecord,
  hackathonTitle: string | null,
  teamName: string | null
): MentorshipRequirementDTO {
  return {
    id: row.id,
    userId: row.userId,
    hackathonId: row.hackathonId,
    hackathonTitle,
    teamId: row.teamId,
    teamName,
    projectIdea: row.projectIdea,
    technicalChallenges: row.technicalChallenges,
    requiredTechnologies: row.requiredTechnologies,
    learningObjectives: row.learningObjectives,
    preferredTopics: row.preferredTopics,
    developmentStage: row.developmentStage,
    urgency: row.urgency,
    preferredFormat: row.preferredFormat,
    spokenLanguages: row.spokenLanguages,
    preferredTimeSlots: safeJsonParse<SessionTimeSlot[]>(row.preferredTimeSlots, []),
    shareProjectContext: row.shareProjectContext,
    isResolved: row.isResolved,
    createdAt: toIso(row.createdAt),
    updatedAt: toIso(row.updatedAt),
  };
}

export async function listMyRequirements(userId: string): Promise<MentorshipRequirementDTO[]> {
  const rows = await db
    .select()
    .from(mentorshipRequirements)
    .where(eq(mentorshipRequirements.userId, userId))
    .orderBy(desc(mentorshipRequirements.updatedAt));

  if (rows.length === 0) return [];

  const hackathonIds = [...new Set(rows.map((r) => r.hackathonId).filter((id): id is string => Boolean(id)))];
  const teamIds = [...new Set(rows.map((r) => r.teamId).filter((id): id is string => Boolean(id)))];

  const [hackRows, teamRows] = await Promise.all([
    hackathonIds.length > 0
      ? db.select({ id: hackathons.id, title: hackathons.title }).from(hackathons).where(inArray(hackathons.id, hackathonIds))
      : Promise.resolve([]),
    teamIds.length > 0
      ? db.select({ id: teams.id, name: teams.name }).from(teams).where(inArray(teams.id, teamIds))
      : Promise.resolve([]),
  ]);

  const hackMap = new Map(hackRows.map((h) => [h.id, h.title]));
  const teamMap = new Map(teamRows.map((t) => [t.id, t.name]));

  return rows.map((row) =>
    toRequirementDTO(
      row,
      row.hackathonId ? hackMap.get(row.hackathonId) ?? null : null,
      row.teamId ? teamMap.get(row.teamId) ?? null : null
    )
  );
}

export async function createRequirement(
  userId: string,
  input: CreateRequirementInput
): Promise<MentorshipRequirementDTO> {
  await Promise.all([
    assertHackathonExistsIfProvided(input.hackathonId),
    assertTeamMemberIfProvided(userId, input.teamId),
  ]);

  const [row] = await db
    .insert(mentorshipRequirements)
    .values({
      userId,
      hackathonId: input.hackathonId ?? null,
      teamId: input.teamId ?? null,
      projectIdea: input.projectIdea,
      technicalChallenges: input.technicalChallenges,
      requiredTechnologies: input.requiredTechnologies,
      learningObjectives: input.learningObjectives,
      preferredTopics: input.preferredTopics,
      developmentStage: input.developmentStage,
      urgency: input.urgency,
      preferredFormat: input.preferredFormat,
      spokenLanguages: input.spokenLanguages,
      preferredTimeSlots: JSON.stringify(input.preferredTimeSlots),
      shareProjectContext: input.shareProjectContext,
    })
    .returning();

  const list = await listMyRequirements(userId);
  return list.find((r) => r.id === row.id) ?? toRequirementDTO(row, null, null);
}

export async function updateRequirement(
  userId: string,
  requirementId: string,
  patch: UpdateRequirementInput
): Promise<MentorshipRequirementDTO> {
  const [existing] = await db
    .select()
    .from(mentorshipRequirements)
    .where(and(eq(mentorshipRequirements.id, requirementId), eq(mentorshipRequirements.userId, userId)))
    .limit(1);

  if (!existing) {
    throw new MentorRequestError('Mentorship requirement not found.', 404);
  }

  await Promise.all([
    patch.hackathonId !== undefined ? assertHackathonExistsIfProvided(patch.hackathonId) : Promise.resolve(),
    patch.teamId !== undefined ? assertTeamMemberIfProvided(userId, patch.teamId) : Promise.resolve(),
  ]);

  const updateValues: Partial<typeof mentorshipRequirements.$inferInsert> = {
    updatedAt: new Date(),
  };
  if (patch.hackathonId !== undefined) updateValues.hackathonId = patch.hackathonId;
  if (patch.teamId !== undefined) updateValues.teamId = patch.teamId;
  if (patch.projectIdea !== undefined) updateValues.projectIdea = patch.projectIdea;
  if (patch.technicalChallenges !== undefined) updateValues.technicalChallenges = patch.technicalChallenges;
  if (patch.requiredTechnologies !== undefined) updateValues.requiredTechnologies = patch.requiredTechnologies;
  if (patch.learningObjectives !== undefined) updateValues.learningObjectives = patch.learningObjectives;
  if (patch.preferredTopics !== undefined) updateValues.preferredTopics = patch.preferredTopics;
  if (patch.developmentStage !== undefined) updateValues.developmentStage = patch.developmentStage;
  if (patch.urgency !== undefined) updateValues.urgency = patch.urgency;
  if (patch.preferredFormat !== undefined) updateValues.preferredFormat = patch.preferredFormat;
  if (patch.spokenLanguages !== undefined) updateValues.spokenLanguages = patch.spokenLanguages;
  if (patch.preferredTimeSlots !== undefined) updateValues.preferredTimeSlots = JSON.stringify(patch.preferredTimeSlots);
  if (patch.shareProjectContext !== undefined) updateValues.shareProjectContext = patch.shareProjectContext;
  if (patch.isResolved !== undefined) updateValues.isResolved = patch.isResolved;

  await db
    .update(mentorshipRequirements)
    .set(updateValues)
    .where(eq(mentorshipRequirements.id, requirementId));

  const list = await listMyRequirements(userId);
  const updated = list.find((r) => r.id === requirementId);
  if (!updated) throw new MentorRequestError('Mentorship requirement not found.', 404);
  return updated;
}

export async function deleteRequirement(userId: string, requirementId: string): Promise<void> {
  const deleted = await db
    .delete(mentorshipRequirements)
    .where(and(eq(mentorshipRequirements.id, requirementId), eq(mentorshipRequirements.userId, userId)))
    .returning({ id: mentorshipRequirements.id });

  if (deleted.length === 0) {
    throw new MentorRequestError('Mentorship requirement not found.', 404);
  }
}

export async function findMentorMatches(
  userId: string,
  input: { requirementId: string | null; criteria: MatchCriteria; limit: number }
): Promise<{
  matches: MentorMatchDTO[];
  excludedUnavailableCount: number;
  projectContextTags: string[];
}> {
  let criteria: MatchCriteria = { ...input.criteria };

  if (input.requirementId) {
    const [reqRow] = await db
      .select()
      .from(mentorshipRequirements)
      .where(and(eq(mentorshipRequirements.id, input.requirementId), eq(mentorshipRequirements.userId, userId)))
      .limit(1);

    if (!reqRow) {
      throw new MentorRequestError('Mentorship requirement not found.', 404);
    }

    let hackathonThemes: string[] = [];
    let upcomingDeadlineDays: number | null = null;
    if (reqRow.hackathonId) {
      const [h] = await db
        .select({ themes: hackathons.themes, submissionDeadline: hackathons.submissionDeadline })
        .from(hackathons)
        .where(eq(hackathons.id, reqRow.hackathonId))
        .limit(1);
      if (h) {
        hackathonThemes = h.themes;
        if (h.submissionDeadline) {
          upcomingDeadlineDays = Math.ceil((h.submissionDeadline.getTime() - Date.now()) / (24 * 60 * 60 * 1000));
        }
      }
    }

    let missingTeamSkills: string[] = [];
    if (reqRow.teamId) {
      const [team] = await db
        .select({ requiredSkills: teams.requiredSkills })
        .from(teams)
        .where(eq(teams.id, reqRow.teamId))
        .limit(1);
      if (team) {
        missingTeamSkills = team.requiredSkills;
      }
    }

    criteria = {
      projectIdea: reqRow.projectIdea,
      technicalChallenges: reqRow.technicalChallenges,
      requiredTechnologies: reqRow.requiredTechnologies,
      learningObjectives: reqRow.learningObjectives,
      preferredTopics: reqRow.preferredTopics,
      developmentStage: reqRow.developmentStage,
      urgency: reqRow.urgency,
      preferredFormat: reqRow.preferredFormat,
      spokenLanguages: reqRow.spokenLanguages,
      preferredTimeSlots: safeJsonParse<SessionTimeSlot[]>(reqRow.preferredTimeSlots, []),
      hackathonThemes,
      missingTeamSkills,
      upcomingDeadlineDays,
      includeUnavailable: criteria.includeUnavailable,
    };
  }

  const rows = await db
    .select()
    .from(mentorProfiles)
    .where(and(eq(mentorProfiles.isPublic, true), ne(mentorProfiles.userId, userId)));

  const fourteenDaysAgo = new Date(Date.now() - 14 * 24 * 60 * 60 * 1000);
  const declinedRows = criteria.includeUnavailable
    ? []
    : await db
        .select({ mentorUserId: mentorshipRequests.mentorUserId })
        .from(mentorshipRequests)
        .where(
          and(
            eq(mentorshipRequests.participantUserId, userId),
            eq(mentorshipRequests.status, 'declined'),
            sql`${mentorshipRequests.respondedAt} >= ${fourteenDaysAgo}`
          )
        );
  const recentlyDeclinedIds = [...new Set(declinedRows.map((d) => d.mentorUserId))];

  const mentors = await hydrateMentors(rows);
  const excludedIds = new Set([userId, ...recentlyDeclinedIds]);
  const unavailableOrDeclinedCount = mentors.filter(
    (m) =>
      recentlyDeclinedIds.includes(m.userId) ||
      m.capacityStatus === 'unavailable' ||
      m.capacityStatus === 'full'
  ).length;

  const matches = rankMentorMatches(mentors, criteria, {
    excludeUserIds: [...excludedIds],
    limit: input.limit,
  });

  const projectContextTags = inferProjectContextCategories(
    [
      criteria.projectIdea ?? '',
      criteria.technicalChallenges ?? '',
      ...criteria.requiredTechnologies,
      ...(criteria.hackathonThemes ?? []),
    ].join(' ')
  );

  return {
    matches,
    excludedUnavailableCount: criteria.includeUnavailable ? 0 : unavailableOrDeclinedCount,
    projectContextTags,
  };
}

async function getAlternativeMentors(
  excludeUserIds: string[],
  challengeDescription: string,
  format: CreateRequestInput['format'],
  preferredSlots: SessionTimeSlot[]
): Promise<MentorMatchDTO[]> {
  const rows = await db
    .select()
    .from(mentorProfiles)
    .where(and(eq(mentorProfiles.isPublic, true), eq(mentorProfiles.isAcceptingRequests, true)));
  const mentors = await hydrateMentors(rows);
  return rankMentorMatches(
    mentors,
    {
      technicalChallenges: challengeDescription,
      requiredTechnologies: [],
      learningObjectives: [],
      preferredTopics: [],
      preferredFormat: format,
      spokenLanguages: [],
      preferredTimeSlots: preferredSlots,
      includeUnavailable: false,
    },
    { excludeUserIds, limit: 3 }
  );
}

async function getUserDisplayNames(userIds: string[]): Promise<Map<string, string>> {
  const unique = [...new Set(userIds)];
  if (unique.length === 0) return new Map();
  const [userRows, mentorRows] = await Promise.all([
    db.select({ id: users.id, displayName: users.displayName }).from(users).where(inArray(users.id, unique)),
    db.select({ userId: mentorProfiles.userId, displayName: mentorProfiles.displayName }).from(mentorProfiles).where(inArray(mentorProfiles.userId, unique)),
  ]);
  const map = new Map(userRows.map((u) => [u.id, u.displayName]));
  for (const m of mentorRows) {
    map.set(m.userId, m.displayName);
  }
  return map;
}

function toRequestDTO(
  row: MentorshipRequestRecord,
  names: Map<string, string>,
  reqMap: Map<string, MentorshipRequirementRecord>,
  sessionByRequest: Map<string, string>,
  viewerUserId: string
): MentorshipRequestDTO {
  const reqRecord = row.requirementId ? reqMap.get(row.requirementId) : undefined;
  const canSeeProjectContext =
    Boolean(reqRecord) &&
    (row.participantUserId === viewerUserId || (row.shareProjectContext && reqRecord!.shareProjectContext));

  return {
    id: row.id,
    mentorUserId: row.mentorUserId,
    mentorDisplayName: names.get(row.mentorUserId) ?? 'Mentor',
    participantUserId: row.participantUserId,
    participantDisplayName: names.get(row.participantUserId) ?? 'Participant',
    requirementId: row.requirementId,
    hackathonId: row.hackathonId,
    teamId: row.teamId,
    challengeDescription: row.challengeDescription,
    projectContext: canSeeProjectContext && reqRecord
      ? {
          projectIdea: reqRecord.projectIdea,
          technicalChallenges: reqRecord.technicalChallenges,
          developmentStage: reqRecord.developmentStage,
          urgency: reqRecord.urgency,
          requiredTechnologies: reqRecord.requiredTechnologies,
        }
      : null,
    preferredSlots: safeJsonParse<SessionTimeSlot[]>(row.preferredSlots, []),
    proposedSlots: safeJsonParse<SessionTimeSlot[]>(row.proposedSlots, []),
    selectedSlot: safeJsonParse<SessionTimeSlot | null>(row.selectedSlot, null),
    format: row.format,
    status: row.status,
    mentorResponseNote: row.mentorResponseNote,
    shareProjectContext: row.shareProjectContext,
    sessionId: sessionByRequest.get(row.id) ?? null,
    respondedAt: toIsoOrNull(row.respondedAt),
    createdAt: toIso(row.createdAt),
    updatedAt: toIso(row.updatedAt),
  };
}

export async function listMyRequests(
  userId: string,
  role: 'all' | 'sent' | 'received' = 'all'
): Promise<MentorshipRequestDTO[]> {
  const condition =
    role === 'sent'
      ? eq(mentorshipRequests.participantUserId, userId)
      : role === 'received'
        ? eq(mentorshipRequests.mentorUserId, userId)
        : or(eq(mentorshipRequests.participantUserId, userId), eq(mentorshipRequests.mentorUserId, userId));

  const rows = await db
    .select()
    .from(mentorshipRequests)
    .where(condition)
    .orderBy(desc(mentorshipRequests.createdAt));

  if (rows.length === 0) return [];

  const userIds = rows.flatMap((r) => [r.mentorUserId, r.participantUserId]);
  const reqIds = [...new Set(rows.map((r) => r.requirementId).filter((id): id is string => Boolean(id)))];
  const requestIds = rows.map((r) => r.id);

  const [names, reqRows, sessionRows] = await Promise.all([
    getUserDisplayNames(userIds),
    reqIds.length > 0
      ? db.select().from(mentorshipRequirements).where(inArray(mentorshipRequirements.id, reqIds))
      : Promise.resolve([]),
    db
      .select({ id: mentorshipSessions.id, requestId: mentorshipSessions.requestId })
      .from(mentorshipSessions)
      .where(inArray(mentorshipSessions.requestId, requestIds)),
  ]);

  const reqMap = new Map(reqRows.map((r) => [r.id, r]));
  const sessionByRequest = new Map(sessionRows.map((s) => [s.requestId, s.id]));

  return rows.map((row) => toRequestDTO(row, names, reqMap, sessionByRequest, userId));
}

export async function createMentorshipRequest(
  participantUserId: string,
  input: CreateRequestInput
): Promise<MentorshipRequestDTO> {
  if (input.mentorUserId === participantUserId) {
    throw new MentorRequestError('You cannot send a mentorship request to yourself.', 400);
  }

  const [mentorRow] = await db
    .select()
    .from(mentorProfiles)
    .where(and(eq(mentorProfiles.userId, input.mentorUserId), eq(mentorProfiles.isPublic, true)))
    .limit(1);

  if (!mentorRow) {
    throw new MentorRequestError('Mentor profile not found.', 404);
  }

  const [mentorDto] = await hydrateMentors([mentorRow]);
  if (!mentorDto.isAcceptingRequests || mentorDto.remainingCapacity <= 0) {
    const alternatives = await getAlternativeMentors(
      [participantUserId, input.mentorUserId],
      input.challengeDescription,
      input.format,
      input.preferredSlots
    );
    throw new MentorRequestError(
      !mentorDto.isAcceptingRequests
        ? 'This mentor is currently not accepting new requests.'
        : 'This mentor has reached their declared mentorship capacity.',
      409,
      { alternatives }
    );
  }

  await Promise.all([
    assertHackathonExistsIfProvided(input.hackathonId),
    assertTeamMemberIfProvided(participantUserId, input.teamId),
  ]);

  if (input.requirementId) {
    const [reqRow] = await db
      .select({ id: mentorshipRequirements.id, userId: mentorshipRequirements.userId })
      .from(mentorshipRequirements)
      .where(eq(mentorshipRequirements.id, input.requirementId))
      .limit(1);
    if (!reqRow || reqRow.userId !== participantUserId) {
      throw new MentorRequestError('Referenced mentorship requirement not found.', 404);
    }
  }

  // Prevent duplicate active requests (handles both requirement-linked and standalone requests)
  const existingActive = await db
    .select({
      id: mentorshipRequests.id,
      requirementId: mentorshipRequests.requirementId,
      challengeDescription: mentorshipRequests.challengeDescription,
    })
    .from(mentorshipRequests)
    .where(
      and(
        eq(mentorshipRequests.mentorUserId, input.mentorUserId),
        eq(mentorshipRequests.participantUserId, participantUserId),
        inArray(mentorshipRequests.status, [...ACTIVE_REQUEST_STATUSES])
      )
    );

  const isDuplicate = existingActive.some((r) => {
    if (input.requirementId && r.requirementId === input.requirementId) return true;
    if (!input.requirementId && !r.requirementId) {
      return r.challengeDescription.trim().toLowerCase() === input.challengeDescription.trim().toLowerCase();
    }
    return false;
  });

  if (isDuplicate) {
    throw new MentorRequestError('You already have an active request with this mentor for this topic.', 409);
  }

  const [created] = await db
    .insert(mentorshipRequests)
    .values({
      mentorUserId: input.mentorUserId,
      participantUserId,
      requirementId: input.requirementId ?? null,
      hackathonId: input.hackathonId ?? null,
      teamId: input.teamId ?? null,
      challengeDescription: input.challengeDescription,
      preferredSlots: JSON.stringify(input.preferredSlots),
      proposedSlots: '[]',
      format: input.format,
      status: 'pending',
      shareProjectContext: input.shareProjectContext,
    })
    .returning();

  const requests = await listMyRequests(participantUserId, 'sent');
  const dto = requests.find((r) => r.id === created.id);
  if (!dto) throw new MentorRequestError('Failed to load created request.', 500);
  return dto;
}

async function getActiveSessionsForUsers(mentorUserId: string, participantUserId: string) {
  return db
    .select({
      id: mentorshipSessions.id,
      title: mentorshipSessions.title,
      mentorUserId: mentorshipSessions.mentorUserId,
      participantUserId: mentorshipSessions.participantUserId,
      scheduledStart: mentorshipSessions.scheduledStart,
      scheduledEnd: mentorshipSessions.scheduledEnd,
      status: mentorshipSessions.status,
    })
    .from(mentorshipSessions)
    .where(
      and(
        inArray(mentorshipSessions.status, [...ACTIVE_SESSION_STATUSES]),
        or(
          eq(mentorshipSessions.mentorUserId, mentorUserId),
          eq(mentorshipSessions.participantUserId, mentorUserId),
          eq(mentorshipSessions.mentorUserId, participantUserId),
          eq(mentorshipSessions.participantUserId, participantUserId)
        )
      )
    );
}

async function confirmSessionForRequest(
  requestRow: MentorshipRequestRecord,
  selectedSlot: SessionTimeSlot,
  options: { title?: string; meetingLink?: string | null; note?: string | null }
): Promise<string> {
  const [mentorProfile] = await db
    .select()
    .from(mentorProfiles)
    .where(eq(mentorProfiles.userId, requestRow.mentorUserId))
    .limit(1);

  if (!mentorProfile) {
    throw new MentorRequestError('Mentor profile not found.', 404);
  }

  const [mentorDto] = await hydrateMentors([mentorProfile]);
  if (mentorDto.activeMentorships >= mentorDto.maxCapacity) {
    const alternatives = await getAlternativeMentors(
      [requestRow.participantUserId, requestRow.mentorUserId],
      requestRow.challengeDescription,
      requestRow.format,
      [selectedSlot]
    );
    throw new MentorRequestError('Mentor has reached declared mentorship capacity.', 409, { alternatives });
  }

  const existingSessions = await getActiveSessionsForUsers(
    requestRow.mentorUserId,
    requestRow.participantUserId
  );
  const conflicts = detectScheduleConflicts(
    selectedSlot,
    requestRow.mentorUserId,
    requestRow.participantUserId,
    existingSessions
  );

  if (conflicts.length > 0) {
    const alternatives = await getAlternativeMentors(
      [requestRow.participantUserId, requestRow.mentorUserId],
      requestRow.challengeDescription,
      requestRow.format,
      [selectedSlot]
    );
    throw new MentorRequestError('Scheduling conflict detected for the selected time slot.', 409, {
      conflicts,
      alternatives,
    });
  }

  const sessionTitle =
    options.title?.trim() ||
    `Mentorship: ${requestRow.challengeDescription.slice(0, 72)}`;

  const now = new Date();
  const [session] = await db.transaction(async (tx) => {
    const [updatedReq] = await tx
      .update(mentorshipRequests)
      .set({
        status: 'accepted',
        selectedSlot: JSON.stringify(selectedSlot),
        mentorResponseNote: options.note ?? requestRow.mentorResponseNote,
        respondedAt: now,
        updatedAt: now,
      })
      .where(
        and(
          eq(mentorshipRequests.id, requestRow.id),
          inArray(mentorshipRequests.status, [...ACTIVE_REQUEST_STATUSES])
        )
      )
      .returning({ id: mentorshipRequests.id });

    if (!updatedReq) {
      throw new MentorRequestError('Request is no longer awaiting confirmation.', 409);
    }

    return tx
      .insert(mentorshipSessions)
      .values({
        requestId: requestRow.id,
        mentorUserId: requestRow.mentorUserId,
        participantUserId: requestRow.participantUserId,
        hackathonId: requestRow.hackathonId,
        teamId: requestRow.teamId,
        title: sessionTitle,
        scheduledStart: new Date(selectedSlot.start),
        scheduledEnd: new Date(selectedSlot.end),
        format: requestRow.format,
        status: 'scheduled',
        meetingLink: options.meetingLink ?? null,
        agenda: '',
        technicalQuestions: JSON.stringify([requestRow.challengeDescription]),
        referenceLinks: '[]',
        mentorRecommendations: '',
        actionItems: '[]',
        sessionNotes: '',
      })
      .returning({ id: mentorshipSessions.id });
  });

  return session.id;
}

export async function respondToMentorshipRequest(
  userId: string,
  requestId: string,
  input: RequestActionInput
): Promise<{ request: MentorshipRequestDTO; sessionId: string | null }> {
  const [row] = await db
    .select()
    .from(mentorshipRequests)
    .where(eq(mentorshipRequests.id, requestId))
    .limit(1);

  if (!row) {
    throw new MentorRequestError('Mentorship request not found.', 404);
  }

  const isMentor = row.mentorUserId === userId;
  const isParticipant = row.participantUserId === userId;
  if (!isMentor && !isParticipant) {
    throw new MentorRequestError('You are not authorized to manage this request.', 403);
  }

  if (row.status !== 'pending' && row.status !== 'proposed') {
    throw new MentorRequestError(`Cannot modify a request with status "${row.status}".`, 409);
  }

  let sessionId: string | null = null;
  const now = new Date();

  if (input.action === 'accept') {
    if (!isMentor) {
      throw new MentorRequestError('Only the mentor can accept a mentorship request.', 403);
    }
    sessionId = await confirmSessionForRequest(row, input.selectedSlot, {
      title: input.title,
      meetingLink: input.meetingLink,
      note: input.note,
    });
  } else if (input.action === 'decline') {
    if (!isMentor) {
      throw new MentorRequestError('Only the mentor can decline a mentorship request.', 403);
    }
    await db
      .update(mentorshipRequests)
      .set({
        status: 'declined',
        mentorResponseNote: input.note ?? null,
        respondedAt: now,
        updatedAt: now,
      })
      .where(eq(mentorshipRequests.id, requestId));
  } else if (input.action === 'propose_alternative') {
    if (!isMentor) {
      throw new MentorRequestError('Only the mentor can propose alternative time slots.', 403);
    }
    await db
      .update(mentorshipRequests)
      .set({
        status: 'proposed',
        proposedSlots: JSON.stringify(input.proposedSlots),
        mentorResponseNote: input.note ?? null,
        respondedAt: now,
        updatedAt: now,
      })
      .where(eq(mentorshipRequests.id, requestId));
  } else if (input.action === 'accept_proposal') {
    if (!isParticipant) {
      throw new MentorRequestError('Only the participant can accept proposed time slots.', 403);
    }
    if (row.status !== 'proposed') {
      throw new MentorRequestError('No alternative slots have been proposed for this request.', 409);
    }
    const proposed = safeJsonParse<SessionTimeSlot[]>(row.proposedSlots, []);
    const matchesProposed = proposed.some(
      (s) => new Date(s.start).getTime() === new Date(input.selectedSlot.start).getTime() &&
        new Date(s.end).getTime() === new Date(input.selectedSlot.end).getTime()
    );
    if (!matchesProposed) {
      throw new MentorRequestError('Selected slot must match one of the mentor-proposed alternatives.', 400);
    }
    sessionId = await confirmSessionForRequest(row, input.selectedSlot, { title: input.title });
  } else if (input.action === 'cancel') {
    if (!isParticipant) {
      throw new MentorRequestError('Only the participant can cancel this request.', 403);
    }
    await db
      .update(mentorshipRequests)
      .set({
        status: 'cancelled',
        mentorResponseNote: input.note ?? row.mentorResponseNote,
        updatedAt: now,
      })
      .where(eq(mentorshipRequests.id, requestId));
  }

  const all = await listMyRequests(userId, 'all');
  const updated = all.find((r) => r.id === requestId);
  if (!updated) throw new MentorRequestError('Mentorship request not found.', 404);
  return { request: updated, sessionId };
}

async function canAccessSession(userId: string, session: MentorshipSessionRecord): Promise<boolean> {
  if (session.mentorUserId === userId || session.participantUserId === userId) {
    return true;
  }
  if (session.teamId) {
    const [member] = await db
      .select({ id: teamMembers.id })
      .from(teamMembers)
      .where(and(eq(teamMembers.teamId, session.teamId), eq(teamMembers.userId, userId)))
      .limit(1);
    return Boolean(member);
  }
  return false;
}

function toSessionDTO(
  row: MentorshipSessionRecord,
  names: Map<string, string>,
  feedbackStats: { count: number; mySubmitted: boolean }
): MentorshipSessionDTO {
  return {
    id: row.id,
    requestId: row.requestId,
    mentorUserId: row.mentorUserId,
    mentorDisplayName: names.get(row.mentorUserId) ?? 'Mentor',
    participantUserId: row.participantUserId,
    participantDisplayName: names.get(row.participantUserId) ?? 'Participant',
    hackathonId: row.hackathonId,
    teamId: row.teamId,
    title: row.title,
    scheduledStart: toIso(row.scheduledStart),
    scheduledEnd: toIso(row.scheduledEnd),
    format: row.format,
    status: row.status,
    meetingLink: row.meetingLink,
    agenda: row.agenda,
    technicalQuestions: safeJsonParse<string[]>(row.technicalQuestions, []),
    referenceLinks: safeJsonParse<ReferenceLink[]>(row.referenceLinks, []),
    mentorRecommendations: row.mentorRecommendations,
    actionItems: safeJsonParse<ActionItem[]>(row.actionItems, []),
    sessionNotes: row.sessionNotes,
    completedAt: toIsoOrNull(row.completedAt),
    myFeedbackSubmitted: feedbackStats.mySubmitted,
    feedbackCount: feedbackStats.count,
    createdAt: toIso(row.createdAt),
    updatedAt: toIso(row.updatedAt),
  };
}

export async function listMySessions(userId: string): Promise<MentorshipSessionDTO[]> {
  const memberTeams = await db
    .select({ teamId: teamMembers.teamId })
    .from(teamMembers)
    .where(eq(teamMembers.userId, userId));
  const teamIds = memberTeams.map((t) => t.teamId);

  const condition =
    teamIds.length > 0
      ? or(
          eq(mentorshipSessions.mentorUserId, userId),
          eq(mentorshipSessions.participantUserId, userId),
          inArray(mentorshipSessions.teamId, teamIds)
        )
      : or(
          eq(mentorshipSessions.mentorUserId, userId),
          eq(mentorshipSessions.participantUserId, userId)
        );

  const rows = await db
    .select()
    .from(mentorshipSessions)
    .where(condition)
    .orderBy(desc(mentorshipSessions.scheduledStart));

  if (rows.length === 0) return [];

  const sessionIds = rows.map((r) => r.id);
  const [names, feedbackRows] = await Promise.all([
    getUserDisplayNames(rows.flatMap((r) => [r.mentorUserId, r.participantUserId])),
    db
      .select({
        sessionId: mentorshipFeedback.sessionId,
        reviewerId: mentorshipFeedback.reviewerId,
      })
      .from(mentorshipFeedback)
      .where(inArray(mentorshipFeedback.sessionId, sessionIds)),
  ]);

  const countMap = new Map<string, number>();
  const myMap = new Map<string, boolean>();
  for (const f of feedbackRows) {
    countMap.set(f.sessionId, (countMap.get(f.sessionId) ?? 0) + 1);
    if (f.reviewerId === userId) myMap.set(f.sessionId, true);
  }

  return rows.map((row) =>
    toSessionDTO(row, names, {
      count: countMap.get(row.id) ?? 0,
      mySubmitted: myMap.get(row.id) ?? false,
    })
  );
}

export async function getSessionDetail(
  userId: string,
  sessionId: string
): Promise<{ session: MentorshipSessionDTO; feedback: MentorshipFeedbackDTO[] }> {
  const [row] = await db
    .select()
    .from(mentorshipSessions)
    .where(eq(mentorshipSessions.id, sessionId))
    .limit(1);

  if (!row) {
    throw new MentorRequestError('Mentorship session not found.', 404);
  }
  if (!(await canAccessSession(userId, row))) {
    throw new MentorRequestError('You are not authorized to view this session workspace.', 403);
  }

  const [names, feedbackRows] = await Promise.all([
    getUserDisplayNames([row.mentorUserId, row.participantUserId]),
    db
      .select()
      .from(mentorshipFeedback)
      .where(eq(mentorshipFeedback.sessionId, sessionId))
      .orderBy(desc(mentorshipFeedback.createdAt)),
  ]);

  const feedback: MentorshipFeedbackDTO[] = feedbackRows.map((f) => ({
    id: f.id,
    sessionId: f.sessionId,
    reviewerId: f.reviewerId,
    revieweeId: f.revieweeId,
    reviewerRole: f.reviewerRole,
    technicalRelevance: f.technicalRelevance,
    communicationQuality: f.communicationQuality,
    helpfulness: f.helpfulness,
    practicalRecommendations: f.practicalRecommendations,
    overallRating: f.overallRating,
    comment: f.comment,
    createdAt: toIso(f.createdAt),
  }));

  return {
    session: toSessionDTO(row, names, {
      count: feedback.length,
      mySubmitted: feedback.some((f) => f.reviewerId === userId),
    }),
    feedback,
  };
}

export async function updateSession(
  userId: string,
  sessionId: string,
  patch: UpdateSessionInput
): Promise<MentorshipSessionDTO> {
  const [row] = await db
    .select()
    .from(mentorshipSessions)
    .where(eq(mentorshipSessions.id, sessionId))
    .limit(1);

  if (!row) {
    throw new MentorRequestError('Mentorship session not found.', 404);
  }
  if (!(await canAccessSession(userId, row))) {
    throw new MentorRequestError('You are not authorized to update this session workspace.', 403);
  }

  const now = new Date();
  const updateValues: Partial<typeof mentorshipSessions.$inferInsert> = {
    updatedAt: now,
  };

  if (patch.scheduledStart && patch.scheduledEnd) {
    if (row.status === 'completed' || row.status === 'cancelled') {
      throw new MentorRequestError(`Cannot reschedule a ${row.status} session.`, 409);
    }
    const existingSessions = await getActiveSessionsForUsers(row.mentorUserId, row.participantUserId);
    const conflicts = detectScheduleConflicts(
      { start: patch.scheduledStart, end: patch.scheduledEnd },
      row.mentorUserId,
      row.participantUserId,
      existingSessions,
      sessionId
    );
    if (conflicts.length > 0) {
      throw new MentorRequestError('Rescheduling conflicts with another active session.', 409, { conflicts });
    }
    updateValues.scheduledStart = new Date(patch.scheduledStart);
    updateValues.scheduledEnd = new Date(patch.scheduledEnd);
    updateValues.status = 'rescheduled';
  }

  if (patch.status) {
    if (row.status === 'completed' && patch.status === 'cancelled') {
      throw new MentorRequestError('Completed sessions cannot be cancelled.', 409);
    }
    if (row.status === 'cancelled' && patch.status === 'completed') {
      throw new MentorRequestError('Cancelled sessions cannot be marked completed.', 409);
    }
    updateValues.status = patch.status;
    if (patch.status === 'completed' && !row.completedAt) {
      updateValues.completedAt = now;
    }
  }

  if (patch.title !== undefined) updateValues.title = patch.title;
  if (patch.format !== undefined) updateValues.format = patch.format;
  if (patch.meetingLink !== undefined) updateValues.meetingLink = patch.meetingLink;
  if (patch.agenda !== undefined) updateValues.agenda = patch.agenda;
  if (patch.technicalQuestions !== undefined) updateValues.technicalQuestions = JSON.stringify(patch.technicalQuestions);
  if (patch.referenceLinks !== undefined) updateValues.referenceLinks = JSON.stringify(patch.referenceLinks);
  if (patch.mentorRecommendations !== undefined) updateValues.mentorRecommendations = patch.mentorRecommendations;
  if (patch.actionItems !== undefined) updateValues.actionItems = JSON.stringify(patch.actionItems);
  if (patch.sessionNotes !== undefined) updateValues.sessionNotes = patch.sessionNotes;

  await db
    .update(mentorshipSessions)
    .set(updateValues)
    .where(eq(mentorshipSessions.id, sessionId));

  const detail = await getSessionDetail(userId, sessionId);
  return detail.session;
}

export async function submitSessionFeedback(
  userId: string,
  sessionId: string,
  input: SubmitFeedbackInput
): Promise<MentorshipFeedbackDTO> {
  const [session] = await db
    .select()
    .from(mentorshipSessions)
    .where(eq(mentorshipSessions.id, sessionId))
    .limit(1);

  if (!session) {
    throw new MentorRequestError('Mentorship session not found.', 404);
  }

  const isMentor = session.mentorUserId === userId;
  const isParticipant = session.participantUserId === userId;
  if (!isMentor && !isParticipant) {
    throw new MentorRequestError('Only session participants can submit feedback.', 403);
  }

  if (session.status !== 'completed') {
    throw new MentorRequestError('Feedback can only be submitted after a session is marked completed.', 409);
  }

  const [existing] = await db
    .select({ id: mentorshipFeedback.id })
    .from(mentorshipFeedback)
    .where(and(eq(mentorshipFeedback.sessionId, sessionId), eq(mentorshipFeedback.reviewerId, userId)))
    .limit(1);

  if (existing) {
    throw new MentorRequestError('You have already submitted feedback for this session.', 409);
  }

  const revieweeId = isMentor ? session.participantUserId : session.mentorUserId;
  const reviewerRole = isMentor ? 'mentor' : 'participant';

  const [created] = await db
    .insert(mentorshipFeedback)
    .values({
      sessionId,
      reviewerId: userId,
      revieweeId,
      reviewerRole,
      technicalRelevance: input.technicalRelevance,
      communicationQuality: input.communicationQuality,
      helpfulness: input.helpfulness,
      practicalRecommendations: input.practicalRecommendations,
      overallRating: input.overallRating,
      comment: input.comment ?? null,
    })
    .returning();

  return {
    id: created.id,
    sessionId: created.sessionId,
    reviewerId: created.reviewerId,
    revieweeId: created.revieweeId,
    reviewerRole: created.reviewerRole,
    technicalRelevance: created.technicalRelevance,
    communicationQuality: created.communicationQuality,
    helpfulness: created.helpfulness,
    practicalRecommendations: created.practicalRecommendations,
    overallRating: created.overallRating,
    comment: created.comment,
    createdAt: toIso(created.createdAt),
  };
}

export async function getPersonalAnalytics(userId: string): Promise<MentorPersonalAnalyticsDTO> {
  const [profile, receivedReqs, sentReqs, mentorSessions, participantSessions, myRequirements, stats] =
    await Promise.all([
      db.select().from(mentorProfiles).where(eq(mentorProfiles.userId, userId)).limit(1),
      db.select({ status: mentorshipRequests.status }).from(mentorshipRequests).where(eq(mentorshipRequests.mentorUserId, userId)),
      db.select({ status: mentorshipRequests.status }).from(mentorshipRequests).where(eq(mentorshipRequests.participantUserId, userId)),
      db.select({ status: mentorshipSessions.status }).from(mentorshipSessions).where(eq(mentorshipSessions.mentorUserId, userId)),
      db.select({ status: mentorshipSessions.status }).from(mentorshipSessions).where(eq(mentorshipSessions.participantUserId, userId)),
      db.select({ isResolved: mentorshipRequirements.isResolved }).from(mentorshipRequirements).where(eq(mentorshipRequirements.userId, userId)),
      getMentorStatsMap([userId]),
    ]);

  const countStatus = (rows: Array<{ status: string }>, status: string) =>
    rows.filter((r) => r.status === status).length;

  const activeMentorSessions = mentorSessions.filter(
    (s) => s.status === 'scheduled' || s.status === 'rescheduled'
  ).length;
  const activeParticipantSessions = participantSessions.filter(
    (s) => s.status === 'scheduled' || s.status === 'rescheduled'
  ).length;

  return {
    asMentor: {
      hasProfile: profile.length > 0,
      requestsReceived: receivedReqs.length,
      pendingRequests: countStatus(receivedReqs, 'pending'),
      proposedRequests: countStatus(receivedReqs, 'proposed'),
      acceptedRequests: countStatus(receivedReqs, 'accepted'),
      declinedRequests: countStatus(receivedReqs, 'declined'),
      cancelledRequests: countStatus(receivedReqs, 'cancelled'),
      scheduledSessions: activeMentorSessions,
      completedSessions: countStatus(mentorSessions, 'completed'),
      activeMentorships: activeMentorSessions,
      maxCapacity: profile[0]?.maxCapacity ?? 0,
      reputation: stats.reputationMap.get(userId) ?? emptyReputation(),
    },
    asParticipant: {
      requirementsCount: myRequirements.length,
      unresolvedRequirementsCount: myRequirements.filter((r) => !r.isResolved).length,
      requestsSent: sentReqs.length,
      pendingRequests: countStatus(sentReqs, 'pending'),
      proposedRequests: countStatus(sentReqs, 'proposed'),
      acceptedRequests: countStatus(sentReqs, 'accepted'),
      scheduledSessions: activeParticipantSessions,
      completedSessions: countStatus(participantSessions, 'completed'),
    },
  };
}

export async function getPlatformAnalyticsSummary(): Promise<MentorshipPlatformSummaryDTO> {
  const [mentorRows, requestRows, sessionRows, requirementRows, feedbackAgg] = await Promise.all([
    db
      .select({
        isAcceptingRequests: mentorProfiles.isAcceptingRequests,
      })
      .from(mentorProfiles)
      .where(eq(mentorProfiles.isPublic, true)),
    db.select({ status: mentorshipRequests.status }).from(mentorshipRequests),
    db.select({ status: mentorshipSessions.status }).from(mentorshipSessions),
    db
      .select({
        requiredTechnologies: mentorshipRequirements.requiredTechnologies,
        technicalChallenges: mentorshipRequirements.technicalChallenges,
        projectIdea: mentorshipRequirements.projectIdea,
      })
      .from(mentorshipRequirements),
    db
      .select({
        reviewCount: sql<number>`count(*)::int`,
        avgTechnical: sql<number>`avg(${mentorshipFeedback.technicalRelevance})::float`,
        avgComm: sql<number>`avg(${mentorshipFeedback.communicationQuality})::float`,
        avgHelpful: sql<number>`avg(${mentorshipFeedback.helpfulness})::float`,
        avgPractical: sql<number>`avg(${mentorshipFeedback.practicalRecommendations})::float`,
        avgOverall: sql<number>`avg(${mentorshipFeedback.overallRating})::float`,
      })
      .from(mentorshipFeedback)
      .where(eq(mentorshipFeedback.reviewerRole, 'participant')),
  ]);

  const skillCounts = new Map<string, number>();
  const challengeCounts = new Map<string, number>();
  for (const req of requirementRows) {
    for (const tech of req.requiredTechnologies) {
      const key = tech.trim();
      if (!key) continue;
      skillCounts.set(key, (skillCounts.get(key) ?? 0) + 1);
    }
    const categories = inferProjectContextCategories(`${req.projectIdea} ${req.technicalChallenges}`);
    for (const cat of categories) {
      challengeCounts.set(cat, (challengeCounts.get(cat) ?? 0) + 1);
    }
  }

  const highDemandSkills = [...skillCounts.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 8)
    .map(([skill, count]) => ({ skill, count }));

  const commonChallenges = [...challengeCounts.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 8)
    .map(([category, count]) => ({ category, count }));

  const agg = feedbackAgg[0];

  return {
    totalPublicMentors: mentorRows.length,
    acceptingMentors: mentorRows.filter((m) => m.isAcceptingRequests).length,
    totalRequests: requestRows.length,
    completedSessions: sessionRows.filter((s) => s.status === 'completed').length,
    pendingRequests: requestRows.filter((r) => r.status === 'pending' || r.status === 'proposed').length,
    highDemandSkills,
    commonChallenges,
    satisfaction: {
      reviewCount: agg?.reviewCount ?? 0,
      avgTechnicalRelevance: round1(agg?.avgTechnical),
      avgCommunicationQuality: round1(agg?.avgComm),
      avgHelpfulness: round1(agg?.avgHelpful),
      avgPracticalRecommendations: round1(agg?.avgPractical),
      avgOverallRating: round1(agg?.avgOverall),
    },
  };
}
