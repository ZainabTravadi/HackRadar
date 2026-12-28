import { and, desc, gt, lte, arrayContains, eq, inArray, ne, or, sql } from 'drizzle-orm';
import { db } from '../db';
import {
  blockedUsers,
  developerProfiles,
  hackathons,
  teamInvitations,
  teamMembers,
  teams,
  users,
  type DeveloperProfile,
} from '../db/schema';
import type { PublicDeveloperProfile } from './types';
import type { ProfileInput } from './validation';

const INVITATION_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days

export function toPublicProfile(row: DeveloperProfile): PublicDeveloperProfile {
  return {
    id: row.id,
    userId: row.userId,
    displayName: row.displayName,
    bio: row.bio,
    avatarUrl: row.avatarUrl,
    languages: row.languages,
    frameworks: row.frameworks,
    databases: row.databases,
    tools: row.tools,
    domains: row.domains,
    experienceLevel: row.experienceLevel,
    preferredRoles: row.preferredRoles,
    collaborationStyle: row.collaborationStyle,
    availability: row.availability,
    participationMode: row.participationMode,
    githubUsername: row.githubUsername,
    githubUrl: row.githubUrl,
    githubSummary: row.githubSummary,
    isPublic: row.isPublic,
    openToMatching: row.openToMatching,
    updatedAt: row.updatedAt.toISOString(),
  };
}

export async function findUserByEmail(email: string) {
  const [user] = await db.select().from(users).where(eq(users.email, email)).limit(1);
  return user ?? null;
}

export async function createUserAccount(email: string, passwordHash: string, displayName: string) {
  return db.transaction(async (tx) => {
    const [user] = await tx
      .insert(users)
      .values({ email, passwordHash, displayName })
      .returning({
        id: users.id,
        email: users.email,
        displayName: users.displayName,
        avatarUrl: users.avatarUrl,
        createdAt: users.createdAt,
      });

    await tx.insert(developerProfiles).values({
      userId: user.id,
      displayName,
    });

    return user;
  });
}

export async function getProfileByUserId(userId: string): Promise<DeveloperProfile | null> {
  const [profile] = await db
    .select()
    .from(developerProfiles)
    .where(eq(developerProfiles.userId, userId))
    .limit(1);
  return profile ?? null;
}

export async function upsertProfile(userId: string, data: ProfileInput): Promise<DeveloperProfile> {
  const [existing] = await db
    .select({ id: developerProfiles.id })
    .from(developerProfiles)
    .where(eq(developerProfiles.userId, userId))
    .limit(1);

  if (existing) {
    const [updated] = await db
      .update(developerProfiles)
      .set({
        ...data,
        updatedAt: new Date(),
      })
      .where(eq(developerProfiles.userId, userId))
      .returning();
    return updated;
  }

  const [created] = await db
    .insert(developerProfiles)
    .values({
      userId,
      ...data,
    })
    .returning();
  return created;
}

export async function getHackathonByIdOrSlug(idOrSlug: string) {
  const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(idOrSlug);
  const [row] = await db
    .select({
      id: hackathons.id,
      slug: hackathons.slug,
      title: hackathons.title,
      themes: hackathons.themes,
      mode: hackathons.mode,
      status: hackathons.status,
      eligibility: hackathons.eligibility,
      registrationDeadline: hackathons.registrationDeadline,
      sourceUrl: hackathons.sourceUrl,
    })
    .from(hackathons)
    .where(isUuid ? eq(hackathons.id, idOrSlug) : eq(hackathons.slug, idOrSlug))
    .limit(1);
  return row ?? null;
}

export async function getHackathonAuditSource(id: string) {
  const [row] = await db
    .select({
      id: hackathons.id,
      title: hackathons.title,
      description: hackathons.description,
      submissionDeadline: hackathons.submissionDeadline,
      sourceUrl: hackathons.sourceUrl,
    })
    .from(hackathons)
    .where(eq(hackathons.id, id))
    .limit(1);
  return row ?? null;
}

export type HackathonEventInfo = NonNullable<Awaited<ReturnType<typeof getHackathonByIdOrSlug>>>;
type EventInfo = HackathonEventInfo;

export function needsConfirmation(event: EventInfo) {
  return ['student_only', 'regional', 'invite_only'].includes(event.eligibility);
}

export function isRequesterEligibleForEvent(event: EventInfo, eligibleHackathons: string[] | null | undefined) {
  return !needsConfirmation(event) || Boolean(eligibleHackathons?.includes(event.id));
}

export function assertEligibilityConfirmed(
  event: EventInfo,
  eligibleHackathons: string[] | null | undefined,
  message = 'Confirm your eligibility for this hackathon before continuing.',
) {
  if (!isRequesterEligibleForEvent(event, eligibleHackathons)) {
    throw Object.assign(new Error(message), { statusCode: 403 });
  }
}

export async function assertRequesterEligibleForEvent(userId: string, event: EventInfo) {
  if (!needsConfirmation(event)) return;
  const profile = await getProfileByUserId(userId);
  assertEligibilityConfirmed(event, profile?.eligibleHackathons);
}

export async function confirmEligibility(userId: string, eventId: string) {
  return db.transaction(async (tx) => {
    const [profile] = await tx.select({
      userId: developerProfiles.userId,
      eligibleHackathons: developerProfiles.eligibleHackathons,
    })
      .from(developerProfiles)
      .where(eq(developerProfiles.userId, userId))
      .limit(1)
      .for('update');
    if (!profile) return 0;
    if (profile.eligibleHackathons.includes(eventId)) return 1;

    const updated = await tx.update(developerProfiles)
      .set({ eligibleHackathons: sql`array_append(${developerProfiles.eligibleHackathons}, ${eventId}::uuid)` })
      .where(eq(developerProfiles.userId, userId))
      .returning({ userId: developerProfiles.userId });
    return updated.length;
  });
}

export async function listEligibleCandidates(requesterUserId: string, event?: EventInfo | null) {
  const hackathonId = event?.id;
  const excludedIds = new Set<string>([requesterUserId]);

  const blocks = await db
    .select({ blockerId: blockedUsers.blockerId, blockedId: blockedUsers.blockedId })
    .from(blockedUsers)
    .where(or(eq(blockedUsers.blockerId, requesterUserId), eq(blockedUsers.blockedId, requesterUserId)));

  for (const b of blocks) {
    excludedIds.add(b.blockerId);
    excludedIds.add(b.blockedId);
  }

  if (hackathonId) {
    const members = await db
      .select({ userId: teamMembers.userId })
      .from(teamMembers)
      .where(eq(teamMembers.hackathonId, hackathonId));
    for (const m of members) {
      excludedIds.add(m.userId);
    }

    // Declines are team-sticky (#317): exclude developers who declined any
    // team the requester belongs to for this hackathon, not just invites
    // the requester personally sent.
    const requesterTeams = await db
      .select({ teamId: teamMembers.teamId })
      .from(teamMembers)
      .where(and(eq(teamMembers.userId, requesterUserId), eq(teamMembers.hackathonId, hackathonId)));
    const requesterTeamIds = requesterTeams.map((row) => row.teamId);
    const declinedInvites = requesterTeamIds.length === 0 ? [] : await db
      .select({ recipientId: teamInvitations.recipientId })
      .from(teamInvitations)
      .where(
        and(
          eq(teamInvitations.hackathonId, hackathonId),
          inArray(teamInvitations.teamId, requesterTeamIds),
          eq(teamInvitations.status, 'declined')
        )
      );
    for (const inv of declinedInvites) {
      excludedIds.add(inv.recipientId);
    }
  }

  const rows = await db
    .select()
    .from(developerProfiles)
    .where(
      and(
        event && needsConfirmation(event) ? arrayContains(developerProfiles.eligibleHackathons, [event.id]) : undefined,
        eq(developerProfiles.isPublic, true),
        eq(developerProfiles.openToMatching, true),
        ne(developerProfiles.userId, requesterUserId)
      )
    )
    .orderBy(desc(developerProfiles.updatedAt))
    .limit(200);

  return rows.filter((row) => !excludedIds.has(row.userId)).map(toPublicProfile);
}

export async function createTeamWithOwner(input: {
  hackathonId: string;
  ownerId: string;
  name: string;
  description: string | null;
  objectives: string | null;
  targetSize: number;
  requiredRoles: string[];
  requiredSkills: string[];
}) {
  return db.transaction(async (tx) => {
    const [existingMembership] = await tx
      .select({ id: teamMembers.id, teamId: teamMembers.teamId })
      .from(teamMembers)
      .where(and(eq(teamMembers.hackathonId, input.hackathonId), eq(teamMembers.userId, input.ownerId)))
      .limit(1);

    if (existingMembership) {
      throw Object.assign(new Error('You are already a member of a team for this hackathon.'), { statusCode: 409 });
    }

    const [team] = await tx
      .insert(teams)
      .values({
        hackathonId: input.hackathonId,
        ownerId: input.ownerId,
        name: input.name,
        description: input.description,
        objectives: input.objectives,
        targetSize: input.targetSize,
        requiredRoles: input.requiredRoles,
        requiredSkills: input.requiredSkills,
      })
      .returning();

    await tx.insert(teamMembers).values({
      teamId: team.id,
      hackathonId: input.hackathonId,
      userId: input.ownerId,
      role: 'owner',
    });

    return team;
  });
}

export async function getUserTeams(userId: string) {
  const memberships = await db
    .select({ teamId: teamMembers.teamId })
    .from(teamMembers)
    .where(eq(teamMembers.userId, userId));

  if (memberships.length === 0) return [];
  const teamIds = memberships.map((m) => m.teamId);

  const teamRows = await db
    .select()
    .from(teams)
    .where(inArray(teams.id, teamIds))
    .orderBy(desc(teams.updatedAt));

  return teamRows;
}

function canViewAllTeamPendingInvitations(viewerId: string, membershipRole: string, ownerId: string) {
  return membershipRole === 'owner' || ownerId === viewerId;
}

export async function getTeamDetails(teamId: string, viewerId: string) {
  const [membership] = await db.select({ id: teamMembers.id, role: teamMembers.role }).from(teamMembers)
    .where(and(eq(teamMembers.teamId, teamId), eq(teamMembers.userId, viewerId)));
  if (!membership) return null;
  const [team] = await db.select().from(teams).where(eq(teams.id, teamId)).limit(1);
  if (!team) return null;

  const memberRows = await db
    .select({
      userId: teamMembers.userId,
      role: teamMembers.role,
      joinedAt: teamMembers.joinedAt,
      profile: developerProfiles,
    })
    .from(teamMembers)
    .innerJoin(developerProfiles, eq(teamMembers.userId, developerProfiles.userId))
    .where(eq(teamMembers.teamId, teamId));

  const pendingInvitationRows = await db
    .select({
      id: teamInvitations.id,
      senderId: teamInvitations.senderId,
      recipientId: teamInvitations.recipientId,
      message: teamInvitations.message,
      status: teamInvitations.status,
      expiresAt: teamInvitations.expiresAt,
      createdAt: teamInvitations.createdAt,
      recipientName: developerProfiles.displayName,
    })
    .from(teamInvitations)
    .leftJoin(developerProfiles, eq(teamInvitations.recipientId, developerProfiles.userId))
    .where(and(eq(teamInvitations.teamId, teamId), eq(teamInvitations.status, 'pending'), gt(teamInvitations.expiresAt, new Date())))
    .orderBy(desc(teamInvitations.createdAt));

  const canViewAllInvitations = canViewAllTeamPendingInvitations(viewerId, membership.role, team.ownerId);
  const pendingInvitations = pendingInvitationRows
    .filter((invitation) =>
      canViewAllInvitations || invitation.senderId === viewerId || invitation.recipientId === viewerId
    )
    .map(({ senderId: _senderId, ...invitation }) => invitation);

  const hackathon = await getHackathonByIdOrSlug(team.hackathonId);

  return {
    team,
    hackathon,
    members: memberRows.map((m) => ({
      role: m.role,
      joinedAt: m.joinedAt.toISOString(),
      profile: toPublicProfile(m.profile),
    })),
    pendingInvitations,
  };
}

async function expireInvitations(userId: string) {
  const now = new Date();
  await db.update(teamInvitations).set({ status: 'expired', updatedAt: now })
    .where(and(eq(teamInvitations.status, 'pending'), lte(teamInvitations.expiresAt, now),
      or(eq(teamInvitations.recipientId, userId), eq(teamInvitations.senderId, userId))));
}

export async function sendTeamInvitation(input: {
  teamId: string;
  senderId: string;
  recipientId: string;
  message: string | null;
}) {
  if (input.senderId === input.recipientId) {
    throw Object.assign(new Error('You cannot invite yourself.'), { statusCode: 400 });
  }

  const [team] = await db.select().from(teams).where(eq(teams.id, input.teamId)).limit(1);
  if (!team) throw Object.assign(new Error('Team not found.'), { statusCode: 404 });

  if (!team.isOpen) {
    throw Object.assign(new Error('This team is not accepting invitations.'), { statusCode: 409 });
  }

  const [senderMembership] = await db
    .select({ role: teamMembers.role })
    .from(teamMembers)
    .where(and(eq(teamMembers.teamId, input.teamId), eq(teamMembers.userId, input.senderId)))
    .limit(1);

  if (!senderMembership) {
    throw Object.assign(new Error('Only team members can send invitations.'), { statusCode: 403 });
  }

  const [{ count }] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(teamMembers)
    .where(eq(teamMembers.teamId, input.teamId));

  if (count >= team.targetSize) {
    throw Object.assign(new Error('Team is already at full capacity.'), { statusCode: 409 });
  }

  const recipient = await getProfileByUserId(input.recipientId);
  const event = await getHackathonByIdOrSlug(team.hackathonId);
  if (!event) {
    throw Object.assign(new Error('Hackathon not found.'), { statusCode: 404 });
  }
  if (needsConfirmation(event)) {
    const sender = await getProfileByUserId(input.senderId);
    assertEligibilityConfirmed(event, sender?.eligibleHackathons,
      'Confirm your eligibility for this hackathon before inviting teammates.');
  }
  const [block] = await db.select().from(blockedUsers).where(or(
    and(eq(blockedUsers.blockerId, input.senderId), eq(blockedUsers.blockedId, input.recipientId)),
    and(eq(blockedUsers.blockerId, input.recipientId), eq(blockedUsers.blockedId, input.senderId))
  ));
  if (!recipient?.isPublic || !recipient.openToMatching || block ||
      (needsConfirmation(event) && !recipient.eligibleHackathons.includes(event.id))) {
    throw Object.assign(new Error('Developer unavailable for invitations.'), { statusCode: 403 });
  }
  await expireInvitations(input.recipientId);
  const [recipientMembership] = await db
    .select({ id: teamMembers.id })
    .from(teamMembers)
    .where(and(eq(teamMembers.hackathonId, team.hackathonId), eq(teamMembers.userId, input.recipientId)))
    .limit(1);

  if (recipientMembership) {
    throw Object.assign(new Error('This developer is already in a team for this hackathon.'), { statusCode: 409 });
  }

  const [existingPending] = await db
    .select({ id: teamInvitations.id })
    .from(teamInvitations)
    .where(
      and(
        eq(teamInvitations.teamId, input.teamId),
        eq(teamInvitations.recipientId, input.recipientId),
        eq(teamInvitations.status, 'pending')
      )
    )
    .limit(1);

  if (existingPending) {
    throw Object.assign(new Error('A pending invitation already exists for this developer.'), { statusCode: 409 });
  }

  // Declines are team-sticky (#317): no member of this team may re-invite a
  // developer who already declined this team, regardless of who sent before.
  const [existingDeclined] = await db
    .select({ id: teamInvitations.id })
    .from(teamInvitations)
    .where(
      and(
        eq(teamInvitations.teamId, input.teamId),
        eq(teamInvitations.recipientId, input.recipientId),
        eq(teamInvitations.status, 'declined')
      )
    )
    .limit(1);

  if (existingDeclined) {
    throw Object.assign(new Error('This developer already declined an invitation from this team.'), { statusCode: 409 });
  }

  const [invitation] = await db
    .insert(teamInvitations)
    .values({
      teamId: team.id,
      hackathonId: team.hackathonId,
      senderId: input.senderId,
      recipientId: input.recipientId,
      message: input.message,
      status: 'pending',
      expiresAt: new Date(Date.now() + INVITATION_TTL_MS),
    })
    .returning();

  return invitation;
}

export async function listUserInvitations(userId: string) {
  await expireInvitations(userId);
  const received = await db
    .select({
      id: teamInvitations.id,
      teamId: teamInvitations.teamId,
      hackathonId: teamInvitations.hackathonId,
      senderId: teamInvitations.senderId,
      recipientId: teamInvitations.recipientId,
      message: teamInvitations.message,
      status: teamInvitations.status,
      expiresAt: teamInvitations.expiresAt,
      respondedAt: teamInvitations.respondedAt,
      createdAt: teamInvitations.createdAt,
      teamName: teams.name,
      senderName: developerProfiles.displayName,
    })
    .from(teamInvitations)
    .innerJoin(teams, eq(teamInvitations.teamId, teams.id))
    .leftJoin(developerProfiles, eq(teamInvitations.senderId, developerProfiles.userId))
    .where(eq(teamInvitations.recipientId, userId))
    .orderBy(desc(teamInvitations.createdAt));

  const sent = await db
    .select({
      id: teamInvitations.id,
      teamId: teamInvitations.teamId,
      hackathonId: teamInvitations.hackathonId,
      senderId: teamInvitations.senderId,
      recipientId: teamInvitations.recipientId,
      message: teamInvitations.message,
      status: teamInvitations.status,
      expiresAt: teamInvitations.expiresAt,
      respondedAt: teamInvitations.respondedAt,
      createdAt: teamInvitations.createdAt,
      teamName: teams.name,
      recipientName: developerProfiles.displayName,
    })
    .from(teamInvitations)
    .innerJoin(teams, eq(teamInvitations.teamId, teams.id))
    .leftJoin(developerProfiles, eq(teamInvitations.recipientId, developerProfiles.userId))
    .where(eq(teamInvitations.senderId, userId))
    .orderBy(desc(teamInvitations.createdAt));

  return { received, sent };
}

export async function respondToInvitation(
  invitationId: string,
  userId: string,
  action: 'accept' | 'decline' | 'cancel'
) {
  await expireInvitations(userId);
  return db.transaction(async (tx) => {
    const [invitation] = await tx
      .select()
      .from(teamInvitations)
      .where(eq(teamInvitations.id, invitationId))
      .for('update');

    if (!invitation) {
      throw Object.assign(new Error('Invitation not found.'), { statusCode: 404 });
    }

    if (invitation.status === 'expired' || invitation.expiresAt.getTime() <= Date.now()) {
      throw Object.assign(new Error('Invitation has expired.'), { statusCode: 410 });
    }
    if (invitation.status !== 'pending') {
      throw Object.assign(new Error('Invitation already resolved.'), { statusCode: 409 });
    }

    if (action === 'cancel') {
      const [team] = await tx.select({ ownerId: teams.ownerId }).from(teams).where(eq(teams.id, invitation.teamId)).limit(1);
      if (invitation.senderId !== userId && team?.ownerId !== userId) {
        throw Object.assign(new Error('Only the sender or team owner can cancel this invitation.'), { statusCode: 403 });
      }
      const [updated] = await tx
        .update(teamInvitations)
        .set({ status: 'cancelled', respondedAt: new Date(), updatedAt: new Date() })
        .where(eq(teamInvitations.id, invitationId))
        .returning();
      return updated;
    }

    if (invitation.recipientId !== userId) {
      throw Object.assign(new Error('Only the invited developer can accept or decline this invitation.'), { statusCode: 403 });
    }

    if (action === 'decline') {
      const [updated] = await tx
        .update(teamInvitations)
        .set({ status: 'declined', respondedAt: new Date(), updatedAt: new Date() })
        .where(eq(teamInvitations.id, invitationId))
        .returning();
      return updated;
    }

    // Serialize acceptances before counting remaining places.
    const [team] = await tx.select().from(teams).where(eq(teams.id, invitation.teamId)).for('update');
    if (!team) throw Object.assign(new Error('Team no longer exists.'), { statusCode: 404 });
    if (!team.isOpen) {
      throw Object.assign(new Error('This team is not accepting new members.'), { statusCode: 409 });
    }

    const event = await getHackathonByIdOrSlug(team.hackathonId);
    if (event && needsConfirmation(event)) {
      const [recipientProfile] = await tx
        .select({ eligibleHackathons: developerProfiles.eligibleHackathons })
        .from(developerProfiles)
        .where(eq(developerProfiles.userId, userId))
        .limit(1);
      if (!recipientProfile?.eligibleHackathons?.includes(event.id)) {
        throw Object.assign(new Error('Confirm your eligibility for this hackathon before accepting this invitation.'), { statusCode: 403 });
      }
    }

    const [{ count }] = await tx
      .select({ count: sql<number>`count(*)::int` })
      .from(teamMembers)
      .where(eq(teamMembers.teamId, team.id));

    if (count >= team.targetSize) {
      throw Object.assign(new Error('Team has reached its maximum capacity.'), { statusCode: 409 });
    }

    const [existingMember] = await tx
      .select({ id: teamMembers.id })
      .from(teamMembers)
      .where(and(eq(teamMembers.hackathonId, team.hackathonId), eq(teamMembers.userId, userId)))
      .limit(1);

    if (existingMember) {
      throw Object.assign(new Error('You are already in a team for this hackathon.'), { statusCode: 409 });
    }

    await tx.insert(teamMembers).values({
      teamId: team.id,
      hackathonId: team.hackathonId,
      userId,
      role: 'member',
    });

    const [updated] = await tx
      .update(teamInvitations)
      .set({ status: 'accepted', respondedAt: new Date(), updatedAt: new Date() })
      .where(eq(teamInvitations.id, invitationId))
      .returning();

    return updated;
  });
}
