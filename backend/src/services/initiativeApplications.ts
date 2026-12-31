import { db } from '../db';
import {
  initiatives,
  initiativeApplications,
  type InitiativeApplication,
  type NewInitiativeApplication,
} from '../db/schema';
import { validateApplicationPayload } from '../validators/initiative';
import { eq } from 'drizzle-orm';
import { consumePublicRateLimit, getInitiativeRateLimitConfig } from '../middleware/publicRateLimit';
import { sendSmtpMail } from './smtp';
import { logPrivacySafeFailure } from '../utils/safeLog';

export const CONTRIBUTOR_INITIATIVE_ID = 'b2b2cc87-4f8f-4f31-aea1-f944e05d8f03';

export class InitiativeSubmissionError extends Error {
  statusCode: number;
  retryAfterSeconds?: number;

  constructor(message: string, statusCode = 400, retryAfterSeconds?: number) {
    super(message);
    this.name = 'InitiativeSubmissionError';
    this.statusCode = statusCode;
    this.retryAfterSeconds = retryAfterSeconds;
  }
}

export type InitiativeSubmissionResult = {
  application: InitiativeApplication;
  emailSent: boolean;
};

type Initiative = typeof initiatives.$inferSelect;

type InitiativeSubmissionDeps = {
  getInitiative: () => Promise<Initiative | null>;
  insertApplication: (values: NewInitiativeApplication) => Promise<InitiativeApplication>;
  sendNotification: (application: InitiativeApplication) => Promise<void>;
};

function formatField(value: string | null | undefined): string {
  const trimmed = value?.trim();
  return trimmed ? trimmed : 'Not provided';
}

function formatList(values: string[] | null | undefined): string {
  if (!values || values.length === 0) {
    return 'Not provided';
  }

  return values.join(', ');
}

export function buildInitiativeApplicationEmail(application: InitiativeApplication): { subject: string; text: string } {
  const submittedAt = application.createdAt ?? new Date();
  const subject = 'New HackRadar initiative application';
  const text = [
    'A new HackRadar initiative application was submitted.',
    '',
    `Application ID: ${application.id}`,
    `Submitted at: ${submittedAt.toISOString()}`,
    '',
    `Email: ${application.email}`,
    `GitHub username: ${formatField(application.githubUsername)}`,
    `Contribution areas: ${formatList(application.contributionAreas)}`,
    `Interests: ${formatList(application.interests)}`,
    `Experience level: ${formatField(application.experienceLevel)}`,
    `Availability: ${formatField(application.availability)}`,
    `Contribution types: ${formatList(application.contributionTypes)}`,
    '',
    'Motivation:',
    application.motivation?.trim() ? application.motivation.trim() : 'Not provided',
    '',
    'This message was generated automatically by HackRadar.',
  ].join('\n');

  return { subject, text };
}

function buildApplicationInsertValues(clean: ReturnType<typeof validateApplicationPayload>): NewInitiativeApplication {
  return {
    name: null,
    email: clean.email,
    initiativeId: CONTRIBUTOR_INITIATIVE_ID,
    githubUsername: clean.githubUsername ?? null,
    linkedinUrl: null,
    websiteUrl: null,
    interests: clean.interests,
    contributionAreas: clean.contributionAreas,
    experienceLevel: clean.experienceLevel ?? null,
    availability: clean.availability ?? null,
    contributionTypes: clean.contributionTypes,
    motivation: clean.motivation ?? null,
    privacyConsentAt: new Date(),
    privacyPolicyVersion: '2026-11-14',
    status: 'pending',
  };
}

export async function submitWithDeps(
  body: unknown,
  ip: string,
  deps: InitiativeSubmissionDeps,
): Promise<InitiativeSubmissionResult> {
  const rateLimit = await consumePublicRateLimit(ip, Date.now(), {
    bucket: 'initiative-applications',
    config: getInitiativeRateLimitConfig(),
  });
  if (rateLimit.limited) {
    throw new InitiativeSubmissionError('Too many requests', 429, rateLimit.retryAfterSeconds);
  }

  // Concluded initiatives no longer accept applications (#365).
  const initiative = await deps.getInitiative();
  if (!initiative || initiative.status !== 'active' || initiative.concludedAt !== null) {
    throw new InitiativeSubmissionError('This initiative is not accepting applications.', 409);
  }

  let clean;
  try {
    clean = validateApplicationPayload(body as Record<string, unknown>);
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Invalid submission';
    throw new InitiativeSubmissionError(message, 400);
  }

  const application = await deps.insertApplication(buildApplicationInsertValues(clean));

  let emailSent = false;
  try {
    await deps.sendNotification(application);
    emailSent = true;
  } catch (error) {
    logPrivacySafeFailure('initiative_notification_failed');
  }

  return { application, emailSent };
}

export async function submitInitiativeApplication(body: unknown, ip: string): Promise<InitiativeSubmissionResult> {
  return submitWithDeps(body, ip, {
    getInitiative: async () => {
      const [initiative] = await db
        .select()
        .from(initiatives)
        .where(eq(initiatives.id, CONTRIBUTOR_INITIATIVE_ID))
        .limit(1);
      return initiative;
    },
    insertApplication: async (values) => {
      const [application] = await db.insert(initiativeApplications).values(values).returning();
      return application;
    },
    sendNotification: async (application) => {
      const { subject, text } = buildInitiativeApplicationEmail(application);
      await sendSmtpMail({
        from: application.email,
        subject,
        text,
        replyTo: application.email,
      });
    },
  });
}

export async function submitInitiativeApplicationForTest(
  body: unknown,
  ip: string,
  deps: InitiativeSubmissionDeps,
): Promise<InitiativeSubmissionResult> {
  return submitWithDeps(body, ip, deps);
}
