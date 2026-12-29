import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  index,
  integer,
  pgEnum,
  pgTable,
  primaryKey,
  real,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';

// Classification enums used across hackathon ingestion and analytics.
export const modeEnum = pgEnum('mode_enum', ['online', 'in_person', 'hybrid', 'unknown']);
export const sourceEnum = pgEnum('source_enum', [
  'devpost',
  'mlh',
  'devfolio',
  'unstop',
  'dorahacks',
  'taikai',
  'hackerearth',
  'hack2skill',
  'reskilll',
  'lablab',
  'ethglobal',
  'angelhack',
  'hackclub',
  'university',
  'eventbrite',
  'luma',
  'meetup',
  'github',
  'reddit',
  'discord',
  'telegram',
  'linkedin',
  'twitter',
  'facebook',
  'google',
  'manual',
]);
export const statusEnum = pgEnum('status_enum', ['upcoming', 'open', 'closing_soon', 'ended']);
export const prizeTypeEnum = pgEnum('prize_type_enum', ['cash', 'non_cash', 'mixed', 'none', 'unknown']);
export const eligibilityEnum = pgEnum('eligibility_enum', ['open', 'student_only', 'invite_only', 'regional', 'unknown']);
export const queueStatusEnum = pgEnum('queue_status_enum', ['queued', 'processing', 'completed', 'failed', 'dead_letter']);
export const lockTypeEnum = pgEnum('lock_type_enum', ['scheduler', 'crawl']);
export const sourceClassificationEnum = pgEnum('source_classification_enum', ['PRIMARY', 'AGGREGATOR', 'DISCOVERY']);
export const sourceHealthEnum = pgEnum('source_health_enum', ['healthy', 'degraded', 'unhealthy']);
export const difficultyEnum = pgEnum('difficulty_enum', ['easy', 'medium', 'hard', 'expert']);

// Main entity for normalized hackathon records aggregated from multiple sources.
export const hackathons = pgTable(
  'hackathons',
  {
    // Identity
    id: uuid('id').defaultRandom().primaryKey(),
    sourceId: text('source_id').notNull(),
    source: sourceEnum('source').notNull(),
    sourceUrl: text('source_url').notNull(),

    // Core fields
    title: text('title').notNull(),
    slug: text('slug').notNull().unique(),
    description: text('description'),
    imageUrl: text('image_url'),
    organizerName: text('organizer_name'),

    // Dates
    registrationDeadline: timestamp('registration_deadline', { withTimezone: true }),
    submissionDeadline: timestamp('submission_deadline', { withTimezone: true }),
    startDate: timestamp('start_date', { withTimezone: true }),
    endDate: timestamp('end_date', { withTimezone: true }),

    // Classification
    mode: modeEnum('mode').notNull().default('unknown'),
    status: statusEnum('status').notNull().default('upcoming'),
    eligibility: eligibilityEnum('eligibility').notNull().default('unknown'),
    themes: text('themes').array().notNull().default(sql`'{}'::text[]`),
    countryCode: text('country_code'),
    location: text('location'),

    // Prize
    prizePool: real('prize_pool'),
    prizeType: prizeTypeEnum('prize_type').notNull().default('unknown'),
    prizeDescription: text('prize_description'),

    // Engagement
    participantCount: integer('participant_count'),

    // Deduplication
    canonicalId: uuid('canonical_id'),
    isDuplicate: boolean('is_duplicate').notNull().default(false),

    // Metadata
    scrapedAt: timestamp('scraped_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
    rawData: text('raw_data'),
  },
  (table) => ({
    sourceSourceIdUniqueIdx: uniqueIndex('hackathons_source_source_id_unique_idx').on(table.source, table.sourceId),
    statusIdx: index('hackathons_status_idx').on(table.status),
    modeIdx: index('hackathons_mode_idx').on(table.mode),
    registrationDeadlineIdx: index('hackathons_registration_deadline_idx').on(table.registrationDeadline),
    sourceIdx: index('hackathons_source_idx').on(table.source),
    themesIdx: index('hackathons_themes_idx').on(table.themes),
  })
);

// Stores operational metrics for each scraping run.
export const scrapeLogs = pgTable('scrape_logs', {
  id: uuid('id').defaultRandom().primaryKey(),
  source: sourceEnum('source').notNull(),
  startedAt: timestamp('started_at', { withTimezone: true }).notNull().defaultNow(),
  completedAt: timestamp('completed_at', { withTimezone: true }),
  recordsFound: integer('records_found').notNull().default(0),
  recordsNew: integer('records_new').notNull().default(0),
  recordsUpdated: integer('records_updated').notNull().default(0),
  success: boolean('success').notNull().default(false),
  errorMessage: text('error_message'),
});

export const discoveryQueue = pgTable('discovery_queue', {
  id: uuid('id').defaultRandom().primaryKey(),
  source: text('source').notNull(),
  discoveredUrl: text('discovered_url').notNull(),
  canonicalUrl: text('canonical_url').notNull().unique(),
  ownerAdapter: text('owner_adapter').notNull(),
  status: queueStatusEnum('status').notNull().default('queued'),
  discoveredAt: timestamp('discovered_at', { withTimezone: true }).notNull().defaultNow(),
  lastSeenAt: timestamp('last_seen_at', { withTimezone: true }).notNull().defaultNow(),
});

// Primary crawl queue for scheduling source crawls
export const crawlQueue = pgTable('crawl_queue', {
  id: uuid('id').defaultRandom().primaryKey(),
  source: sourceEnum('source').notNull(),
  classification: sourceClassificationEnum('classification').notNull(),
  priority: integer('priority').notNull().default(0),
  status: queueStatusEnum('status').notNull().default('queued'),
  scheduledAt: timestamp('scheduled_at', { withTimezone: true }).notNull().defaultNow(),
  startedAt: timestamp('started_at', { withTimezone: true }),
  completedAt: timestamp('completed_at', { withTimezone: true }),
  attempts: integer('attempts').notNull().default(0),
  maxAttempts: integer('max_attempts').notNull().default(3),
  lastError: text('last_error'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => ({
  sourceIdx: index('crawl_queue_source_idx').on(table.source),
  statusIdx: index('crawl_queue_status_idx').on(table.status),
  scheduledAtIdx: index('crawl_queue_scheduled_at_idx').on(table.scheduledAt),
}));

// Retry queue for failed crawl jobs with exponential backoff
export const retryQueue = pgTable('retry_queue', {
  id: uuid('id').defaultRandom().primaryKey(),
  crawlQueueId: uuid('crawl_queue_id').notNull().references(() => crawlQueue.id, { onDelete: 'cascade' }),
  source: sourceEnum('source').notNull(),
  attempt: integer('attempt').notNull(),
  maxAttempts: integer('max_attempts').notNull(),
  nextRetryAt: timestamp('next_retry_at', { withTimezone: true }).notNull(),
  backoffMs: integer('backoff_ms').notNull(),
  lastError: text('last_error'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => ({
  nextRetryAtIdx: index('retry_queue_next_retry_at_idx').on(table.nextRetryAt),
  sourceIdx: index('retry_queue_source_idx').on(table.source),
}));

// Dead letter queue for exhausted retries
export const deadLetterQueue = pgTable('dead_letter_queue', {
  id: uuid('id').defaultRandom().primaryKey(),
  crawlQueueId: uuid('crawl_queue_id').notNull().references(() => crawlQueue.id, { onDelete: 'cascade' }),
  source: sourceEnum('source').notNull(),
  attempts: integer('attempts').notNull(),
  maxAttempts: integer('max_attempts').notNull(),
  finalError: text('final_error'),
  payload: text('payload'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => ({
  sourceIdx: index('dead_letter_queue_source_idx').on(table.source),
  createdAtIdx: index('dead_letter_queue_created_at_idx').on(table.createdAt),
}));

// Distributed lock for scheduler coordination across Cloud Run instances
export const distributedLock = pgTable('distributed_lock', {
  id: uuid('id').defaultRandom().primaryKey(),
  lockType: lockTypeEnum('lock_type').notNull(),
  lockKey: text('lock_key').notNull().unique(),
  ownerId: text('owner_id').notNull(),
  acquiredAt: timestamp('acquired_at', { withTimezone: true }).notNull().defaultNow(),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  metadata: text('metadata'),
}, (table) => ({
  lockTypeKeyIdx: uniqueIndex('distributed_lock_type_key_idx').on(table.lockType, table.lockKey),
  expiresAtIdx: index('distributed_lock_expires_at_idx').on(table.expiresAt),
}));

// Source interval configuration (configurable per source)
export const sourceIntervals = pgTable('source_intervals', {
  id: uuid('id').defaultRandom().primaryKey(),
  source: sourceEnum('source').notNull().unique(),
  intervalMinutes: integer('interval_minutes').notNull(),
  classification: sourceClassificationEnum('classification').notNull(),
  enabled: boolean('enabled').notNull().default(false),
  maxConcurrency: integer('max_concurrency').notNull().default(1),
  requestTimeoutMs: integer('request_timeout_ms').notNull().default(30000),
  retryMaxAttempts: integer('retry_max_attempts').notNull().default(3),
  retryBaseBackoffMs: integer('retry_base_backoff_ms').notNull().default(5000),
  healthThresholdFailures: integer('health_threshold_failures').notNull().default(3),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => ({
  sourceIdx: uniqueIndex('source_intervals_source_idx').on(table.source),
}));

// Incremental crawl state tracking per source
export const crawlState = pgTable('crawl_state', {
  id: uuid('id').defaultRandom().primaryKey(),
  source: sourceEnum('source').notNull().unique(),
  lastCrawledAt: timestamp('last_crawled_at', { withTimezone: true }),
  lastSuccessfulCrawlAt: timestamp('last_successful_crawl_at', { withTimezone: true }),
  contentHash: text('content_hash'),
  etag: text('etag'),
  lastModified: timestamp('last_modified', { withTimezone: true }),
  consecutiveFailures: integer('consecutive_failures').notNull().default(0),
  totalCrawls: integer('total_crawls').notNull().default(0),
  totalSuccesses: integer('total_successes').notNull().default(0),
  totalFailures: integer('total_failures').notNull().default(0),
  health: sourceHealthEnum('health').notNull().default('healthy'),
  lastError: text('last_error'),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => ({
  sourceIdx: uniqueIndex('crawl_state_source_idx').on(table.source),
}));

// Metrics collection for observability
export const crawlerMetrics = pgTable('crawler_metrics', {
  id: uuid('id').defaultRandom().primaryKey(),
  source: sourceEnum('source').notNull(),
  crawlType: text('crawl_type').notNull(), // 'discovery', 'primary', 'incremental'
  startedAt: timestamp('started_at', { withTimezone: true }).notNull().defaultNow(),
  completedAt: timestamp('completed_at', { withTimezone: true }),
  durationMs: integer('duration_ms'),
  requests: integer('requests').notNull().default(0),
  avgResponseTimeMs: integer('avg_response_time_ms'),
  itemsFound: integer('items_found').notNull().default(0),
  itemsNew: integer('items_new').notNull().default(0),
  itemsUpdated: integer('items_updated').notNull().default(0),
  duplicates: integer('duplicates').notNull().default(0),
  rejected: integer('rejected').notNull().default(0),
  validationFailures: integer('validation_failures').notNull().default(0),
  retryCount: integer('retry_count').notNull().default(0),
  failureCount: integer('failure_count').notNull().default(0),
  success: boolean('success').notNull().default(false),
  errorMessage: text('error_message'),
  skipped: boolean('skipped').notNull().default(false),
  skipReason: text('skip_reason'),
}, (table) => ({
  sourceIdx: index('crawler_metrics_source_idx').on(table.source),
  startedAtIdx: index('crawler_metrics_started_at_idx').on(table.startedAt),
  crawlTypeIdx: index('crawler_metrics_crawl_type_idx').on(table.crawlType),
}));

// Cache refresh status tracking
export const cacheRefreshStatus = pgTable('cache_refresh_status', {
  id: uuid('id').defaultRandom().primaryKey(),
  cacheType: text('cache_type').notNull().unique(), // 'statistics', 'homepage_counters', 'search_cache', 'aggregated_filters'
  lastRefreshedAt: timestamp('last_refreshed_at', { withTimezone: true }).notNull().defaultNow(),
  lastSuccessfulAt: timestamp('last_successful_at', { withTimezone: true }),
  status: text('status').notNull().default('pending'), // 'pending', 'refreshing', 'completed', 'failed', 'unsupported'
  errorMessage: text('error_message'),
  itemsRefreshed: integer('items_refreshed').notNull().default(0),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => ({
  cacheTypeIdx: uniqueIndex('cache_refresh_status_cache_type_idx').on(table.cacheType),
}));

export type Hackathon = typeof hackathons.$inferSelect;
export type NewHackathon = typeof hackathons.$inferInsert;
export type ScrapeLog = typeof scrapeLogs.$inferSelect;

// Initiative applications table (Phase 3)
export const initiativeApplications = pgTable('initiative_applications', {
  id: uuid('id').defaultRandom().primaryKey(),
  name: text('name'),
  email: text('email').notNull(),
  githubUsername: text('github_username'),
  linkedinUrl: text('linkedin_url'),
  websiteUrl: text('website_url'),
  interests: text('interests').array().notNull().default(sql`'{}'::text[]`),
  contributionAreas: text('contribution_areas').array().notNull().default(sql`'{}'::text[]`),
  experienceLevel: text('experience_level'),
  availability: text('availability'),
  contributionTypes: text('contribution_types').array().notNull().default(sql`'{}'::text[]`),
  motivation: text('motivation'),
  privacyConsentAt: timestamp('privacy_consent_at', { withTimezone: true }),
  privacyPolicyVersion: text('privacy_policy_version'),
  status: text('status').notNull().default('pending'),
  initiativeId: uuid('initiative_id').notNull().references(() => initiatives.id, { onDelete: 'restrict' }),
  retentionHold: boolean('retention_hold').notNull().default(false),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({
  createdAtIdx: index('initiative_applications_created_at_idx').on(t.createdAt),
  initiativeIdx: index('initiative_applications_initiative_idx').on(t.initiativeId),
}));

export type InitiativeApplication = typeof initiativeApplications.$inferSelect;
export type NewInitiativeApplication = typeof initiativeApplications.$inferInsert;

// A verified maintainer conclusion is the only clock source for application expiry.
export const initiatives = pgTable('initiatives', {
  id: uuid('id').defaultRandom().primaryKey(),
  slug: text('slug').notNull().unique(),
  status: text('status').notNull().default('active'),
  concludedAt: timestamp('concluded_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({
  statusCheck: check('initiatives_status_check', sql`${t.status} IN ('active', 'concluded')`),
  conclusionCheck: check('initiatives_conclusion_check', sql`(${t.status} = 'concluded' AND ${t.concludedAt} IS NOT NULL) OR (${t.status} = 'active' AND ${t.concludedAt} IS NULL)`),
}));

// Fellowship contribution ledger used for public leaderboard aggregation.
export const fellowshipContributions = pgTable('fellowship_contributions', {
  id: uuid('id').defaultRandom().primaryKey(),
  repository: text('repository').notNull(),
  applicationId: uuid('application_id').references(() => initiativeApplications.id, { onDelete: 'set null' }),
  githubUsername: text('github_username').notNull(),
  issueNumber: integer('issue_number'),
  linkedIssueNumbers: text('linked_issue_numbers').array().notNull().default(sql`'{}'::text[]`),
  prNumber: integer('pr_number').notNull(),
  prUrl: text('pr_url').notNull(),
  difficulty: difficultyEnum('difficulty'),
  points: integer('points').notNull(),
  additions: integer('additions').notNull().default(0),
  deletions: integer('deletions').notNull().default(0),
  mergedAt: timestamp('merged_at', { withTimezone: true }).notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => ({
  repositoryPrUniqueIdx: uniqueIndex('fellowship_contributions_repository_pr_unique_idx').on(table.repository, table.prNumber),
  applicationIdx: index('fellowship_contributions_application_idx').on(table.applicationId),
  githubUsernameIdx: index('fellowship_contributions_github_username_idx').on(table.githubUsername),
  difficultyIdx: index('fellowship_contributions_difficulty_idx').on(table.difficulty),
  mergedAtIdx: index('fellowship_contributions_merged_at_idx').on(table.mergedAt),
}));

export type FellowshipContribution = typeof fellowshipContributions.$inferSelect;
export type NewFellowshipContribution = typeof fellowshipContributions.$inferInsert;

// Fixed-window counters shared by all Heroku dynos. IPs are stored as keyed hashes.
export const apiRateLimits = pgTable('api_rate_limits', {
  ipHash: text('ip_hash').notNull(),
  windowStart: timestamp('window_start', { withTimezone: true }).notNull(),
  requestCount: integer('request_count').notNull().default(0),
}, (table) => ({
  pk: primaryKey({ columns: [table.ipHash, table.windowStart] }),
  windowStartIdx: index('api_rate_limits_window_start_idx').on(table.windowStart),
}));

export const crawlJobRuns = pgTable('crawl_job_runs', {
  id: uuid('id').defaultRandom().primaryKey(),
  status: text('status').notNull().default('running'),
  startedAt: timestamp('started_at', { withTimezone: true }).notNull().defaultNow(),
  completedAt: timestamp('completed_at', { withTimezone: true }),
  durationMs: integer('duration_ms'),
  totalSources: integer('total_sources').notNull().default(0),
  succeededSources: integer('succeeded_sources').notNull().default(0),
  failedSources: integer('failed_sources').notNull().default(0),
  skippedSources: integer('skipped_sources').notNull().default(0),
  errorMessage: text('error_message'),
}, (table) => ({
  startedAtIdx: index('crawl_job_runs_started_at_idx').on(table.startedAt),
  statusIdx: index('crawl_job_runs_status_idx').on(table.status),
}));

// Team Compatibility & Smart Formation Engine
export const experienceLevelEnum = pgEnum('experience_level_enum', ['beginner', 'intermediate', 'advanced', 'expert']);
export const participationModeEnum = pgEnum('participation_mode_enum', ['online', 'in_person', 'hybrid', 'flexible']);
export const availabilityEnum = pgEnum('availability_enum', ['full_time', 'part_time', 'weekends', 'flexible']);
export const invitationStatusEnum = pgEnum('invitation_status_enum', ['pending', 'accepted', 'declined', 'cancelled', 'expired']);
export const teamMemberRoleEnum = pgEnum('team_member_role_enum', ['owner', 'member']);

export const users = pgTable('users', {
  id: uuid('id').defaultRandom().primaryKey(),
  email: text('email').notNull().unique(),
  passwordHash: text('password_hash').notNull(),
  displayName: text('display_name').notNull(),
  avatarUrl: text('avatar_url'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({
  emailIdx: uniqueIndex('users_email_unique_idx').on(t.email),
}));

export const developerProfiles = pgTable('developer_profiles', {
  id: uuid('id').defaultRandom().primaryKey(),
  userId: uuid('user_id').notNull().unique().references(() => users.id, { onDelete: 'cascade' }),
  displayName: text('display_name').notNull(),
  bio: text('bio'),
  avatarUrl: text('avatar_url'),
  languages: text('languages').array().notNull().default(sql`'{}'::text[]`),
  frameworks: text('frameworks').array().notNull().default(sql`'{}'::text[]`),
  databases: text('databases').array().notNull().default(sql`'{}'::text[]`),
  tools: text('tools').array().notNull().default(sql`'{}'::text[]`),
  domains: text('domains').array().notNull().default(sql`'{}'::text[]`),
  experienceLevel: experienceLevelEnum('experience_level').notNull().default('intermediate'),
  preferredRoles: text('preferred_roles').array().notNull().default(sql`'{}'::text[]`),
  collaborationStyle: text('collaboration_style'),
  availability: availabilityEnum('availability').notNull().default('flexible'),
  participationMode: participationModeEnum('participation_mode').notNull().default('flexible'),
  githubUsername: text('github_username'),
  githubUrl: text('github_url'),
  githubSummary: text('github_summary'),
  eligibleHackathons: uuid('eligible_hackathons').array().notNull().default(sql`'{}'::uuid[]`),
  isPublic: boolean('is_public').notNull().default(false),
  openToMatching: boolean('open_to_matching').notNull().default(false),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({
  userIdIdx: uniqueIndex('developer_profiles_user_id_unique_idx').on(t.userId),
  matchingIdx: index('developer_profiles_matching_idx').on(t.isPublic, t.openToMatching),
  experienceIdx: index('developer_profiles_experience_idx').on(t.experienceLevel),
}));

export const teams = pgTable('teams', {
  id: uuid('id').defaultRandom().primaryKey(),
  hackathonId: uuid('hackathon_id').notNull().references(() => hackathons.id, { onDelete: 'cascade' }),
  ownerId: uuid('owner_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  name: text('name').notNull(),
  description: text('description'),
  objectives: text('objectives'),
  targetSize: integer('target_size').notNull().default(4),
  requiredRoles: text('required_roles').array().notNull().default(sql`'{}'::text[]`),
  requiredSkills: text('required_skills').array().notNull().default(sql`'{}'::text[]`),
  isOpen: boolean('is_open').notNull().default(true),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({
  hackathonIdx: index('teams_hackathon_id_idx').on(t.hackathonId),
  ownerIdx: index('teams_owner_id_idx').on(t.ownerId),
  targetSizeCheck: check('teams_target_size_check', sql`${t.targetSize} >= 2 AND ${t.targetSize} <= 10`),
}));

export const teamMembers = pgTable('team_members', {
  id: uuid('id').defaultRandom().primaryKey(),
  teamId: uuid('team_id').notNull().references(() => teams.id, { onDelete: 'cascade' }),
  hackathonId: uuid('hackathon_id').notNull().references(() => hackathons.id, { onDelete: 'cascade' }),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  role: teamMemberRoleEnum('role').notNull().default('member'),
  joinedAt: timestamp('joined_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({
  teamUserUniqueIdx: uniqueIndex('team_members_team_user_unique_idx').on(t.teamId, t.userId),
  hackathonUserUniqueIdx: uniqueIndex('team_members_hackathon_user_unique_idx').on(t.hackathonId, t.userId),
  teamIdx: index('team_members_team_id_idx').on(t.teamId),
  userIdx: index('team_members_user_id_idx').on(t.userId),
}));

export const workloadTasks = pgTable('workload_tasks', {
  id: uuid('id').defaultRandom().primaryKey(),
  teamId: uuid('team_id').notNull().references(() => teams.id, { onDelete: 'cascade' }),
  createdBy: uuid('created_by').notNull().references(() => users.id, { onDelete: 'restrict' }),
  title: text('title').notNull(),
  description: text('description'),
  status: text('status').notNull().default('todo'),
  priority: text('priority').notNull().default('medium'),
  estimatedHours: real('estimated_hours').notNull().default(0),
  selfReportedHours: real('self_reported_hours'),
  deadline: timestamp('deadline', { withTimezone: true }),
  assigneeId: uuid('assignee_id').references(() => users.id, { onDelete: 'set null' }),
  requiredSkills: text('required_skills').array().notNull().default(sql`'{}'::text[]`),
  dependsOn: uuid('depends_on').array().notNull().default(sql`'{}'::uuid[]`),
  progress: integer('progress').notNull().default(0),
  blocker: text('blocker'),
  reviewApproved: boolean('review_approved').notNull().default(false),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({
  teamIdx: index('workload_tasks_team_id_idx').on(t.teamId),
  assigneeIdx: index('workload_tasks_assignee_id_idx').on(t.assigneeId),
  deadlineIdx: index('workload_tasks_deadline_idx').on(t.deadline),
  statusCheck: check('workload_tasks_status_check', sql`${t.status} IN ('backlog', 'todo', 'in_progress', 'in_review', 'completed', 'blocked')`),
  priorityCheck: check('workload_tasks_priority_check', sql`${t.priority} IN ('low', 'medium', 'high', 'critical')`),
  progressCheck: check('workload_tasks_progress_check', sql`${t.progress} >= 0 AND ${t.progress} <= 100`),
}));

export const teamInvitations = pgTable('team_invitations', {
  id: uuid('id').defaultRandom().primaryKey(),
  teamId: uuid('team_id').notNull().references(() => teams.id, { onDelete: 'cascade' }),
  hackathonId: uuid('hackathon_id').notNull().references(() => hackathons.id, { onDelete: 'cascade' }),
  senderId: uuid('sender_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  recipientId: uuid('recipient_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  message: text('message'),
  status: invitationStatusEnum('status').notNull().default('pending'),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  respondedAt: timestamp('responded_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({
  teamIdx: index('team_invitations_team_id_idx').on(t.teamId),
  recipientIdx: index('team_invitations_recipient_id_idx').on(t.recipientId),
  senderIdx: index('team_invitations_sender_id_idx').on(t.senderId),
  statusIdx: index('team_invitations_status_idx').on(t.status),
  pendingUniqueIdx: uniqueIndex('team_invitations_pending_unique_idx')
    .on(t.teamId, t.recipientId)
    .where(sql`${t.status} = 'pending'`),
}));

export const blockedUsers = pgTable('blocked_users', {
  blockerId: uuid('blocker_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  blockedId: uuid('blocked_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({
  pk: primaryKey({ columns: [t.blockerId, t.blockedId] }),
}));

export type User = typeof users.$inferSelect;
export type DeveloperProfile = typeof developerProfiles.$inferSelect;
export type Team = typeof teams.$inferSelect;
export type TeamMember = typeof teamMembers.$inferSelect;
export type TeamInvitation = typeof teamInvitations.$inferSelect;

// Skill Gap Analysis & Personalized Learning Roadmap Generator
export const skillCategoryEnum = pgEnum('skill_category_enum', [
  'language',
  'framework',
  'database',
  'cloud',
  'ai_ml',
  'devops',
  'tool',
  'other',
]);
export const skillProficiencyEnum = pgEnum('skill_proficiency_enum', ['beginner', 'intermediate', 'advanced']);
export const skillEvidenceSourceEnum = pgEnum('skill_evidence_source_enum', [
  'declared',
  'project_verified',
  'github_imported',
]);
export const roadmapStatusEnum = pgEnum('roadmap_status_enum', ['active', 'completed', 'archived']);
export const milestoneStatusEnum = pgEnum('milestone_status_enum', ['not_started', 'in_progress', 'completed']);

export const userSkills = pgTable('user_skills', {
  id: uuid('id').defaultRandom().primaryKey(),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  skillName: text('skill_name').notNull(),
  category: skillCategoryEnum('category').notNull().default('other'),
  proficiencyLevel: skillProficiencyEnum('proficiency_level').notNull().default('beginner'),
  evidenceSource: skillEvidenceSourceEnum('evidence_source').notNull().default('declared'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({
  userIdIdx: index('user_skills_user_id_idx').on(t.userId),
  userSkillUniqueIdx: uniqueIndex('user_skills_user_skill_unique_idx').on(t.userId, t.skillName),
}));

export const skillGapAnalyses = pgTable('skill_gap_analyses', {
  id: uuid('id').defaultRandom().primaryKey(),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  targetType: text('target_type').notNull(), // 'hackathon' | 'category' | 'goal' | 'role'
  targetId: text('target_id'),
  targetLabel: text('target_label').notNull(),
  matchedSkills: text('matched_skills').notNull().default('[]'),
  missingSkills: text('missing_skills').notNull().default('[]'),
  partialSkills: text('partial_skills').notNull().default('[]'),
  analysisMetadata: text('analysis_metadata').notNull().default('{}'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({
  userIdIdx: index('skill_gap_analyses_user_id_idx').on(t.userId),
  createdAtIdx: index('skill_gap_analyses_created_at_idx').on(t.createdAt),
}));

export const learningRoadmaps = pgTable('learning_roadmaps', {
  id: uuid('id').defaultRandom().primaryKey(),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  analysisId: uuid('analysis_id').references(() => skillGapAnalyses.id, { onDelete: 'set null' }),
  title: text('title').notNull(),
  description: text('description'),
  targetGoal: text('target_goal').notNull(),
  status: roadmapStatusEnum('status').notNull().default('active'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({
  userIdIdx: index('learning_roadmaps_user_id_idx').on(t.userId),
  statusIdx: index('learning_roadmaps_status_idx').on(t.status),
}));

export const roadmapMilestones = pgTable('roadmap_milestones', {
  id: uuid('id').defaultRandom().primaryKey(),
  roadmapId: uuid('roadmap_id').notNull().references(() => learningRoadmaps.id, { onDelete: 'cascade' }),
  title: text('title').notNull(),
  description: text('description'),
  phase: text('phase').notNull(),
  topics: text('topics').array().notNull().default(sql`'{}'::text[]`),
  exercises: text('exercises').array().notNull().default(sql`'{}'::text[]`),
  estimatedDuration: text('estimated_duration').notNull().default('2 hours'),
  orderIndex: integer('order_index').notNull().default(0),
  status: milestoneStatusEnum('status').notNull().default('not_started'),
  resources: text('resources').notNull().default('[]'),
  completionCriteria: text('completion_criteria'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({
  roadmapIdx: index('roadmap_milestones_roadmap_id_idx').on(t.roadmapId),
  orderIdx: index('roadmap_milestones_order_idx').on(t.roadmapId, t.orderIndex),
}));

export type UserSkill = typeof userSkills.$inferSelect;
export type SkillGapAnalysisRecord = typeof skillGapAnalyses.$inferSelect;
export type LearningRoadmap = typeof learningRoadmaps.$inferSelect;
export type RoadmapMilestone = typeof roadmapMilestones.$inferSelect;

// Personal Hackathon Performance Analytics Dashboard (Issue #269)
export const participationStatusEnum = pgEnum('participation_status_enum', [
  'registered',
  'participating',
  'completed',
  'withdrawn',
]);
export const submissionStatusEnum = pgEnum('submission_status_enum', [
  'draft',
  'submitted',
  'finalist',
  'winner',
]);

export const hackathonParticipations = pgTable('hackathon_participations', {
  id: uuid('id').defaultRandom().primaryKey(),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  hackathonId: uuid('hackathon_id').notNull().references(() => hackathons.id, { onDelete: 'cascade' }),
  status: participationStatusEnum('status').notNull().default('registered'),
  registeredAt: timestamp('registered_at', { withTimezone: true }).notNull().defaultNow(),
  participatedAt: timestamp('participated_at', { withTimezone: true }),
  completedAt: timestamp('completed_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({
  userHackathonUniqueIdx: uniqueIndex('hackathon_participations_user_hackathon_unique_idx').on(t.userId, t.hackathonId),
  userIdx: index('hackathon_participations_user_id_idx').on(t.userId),
  registeredAtIdx: index('hackathon_participations_registered_at_idx').on(t.registeredAt),
}));

export const projectSubmissions = pgTable('project_submissions', {
  id: uuid('id').defaultRandom().primaryKey(),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  hackathonId: uuid('hackathon_id').notNull().references(() => hackathons.id, { onDelete: 'cascade' }),
  title: text('title').notNull(),
  description: text('description'),
  status: submissionStatusEnum('status').notNull().default('submitted'),
  technologies: text('technologies').array().notNull().default(sql`'{}'::text[]`),
  languages: text('languages').array().notNull().default(sql`'{}'::text[]`),
  frameworks: text('frameworks').array().notNull().default(sql`'{}'::text[]`),
  repoUrl: text('repo_url'),
  liveUrl: text('live_url'),
  awardTitle: text('award_title'),
  isFinalist: boolean('is_finalist').notNull().default(false),
  isVerified: boolean('is_verified').notNull().default(false),
  submittedAt: timestamp('submitted_at', { withTimezone: true }).notNull().defaultNow(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({
  userIdx: index('project_submissions_user_id_idx').on(t.userId),
  hackathonIdx: index('project_submissions_hackathon_id_idx').on(t.hackathonId),
  submittedAtIdx: index('project_submissions_submitted_at_idx').on(t.submittedAt),
}));

export type HackathonParticipation = typeof hackathonParticipations.$inferSelect;
export type ProjectSubmission = typeof projectSubmissions.$inferSelect;

// Hackathon Submission Auditor
export const auditStatusEnum = pgEnum('audit_status_enum', ['draft', 'in_progress', 'ready', 'incomplete']);
export const requirementCategoryEnum = pgEnum('requirement_category_enum', [
  'documentation',
  'repository',
  'demo_video',
  'pitch_deck',
  'deployment',
  'technical',
  'team',
  'additional',
]);
export const checklistStatusEnum = pgEnum('checklist_status_enum', ['pending', 'completed']);
export const verificationStatusEnum = pgEnum('verification_status_enum', ['unverified', 'passed', 'failed']);

export const submissionAudits = pgTable('submission_audits', {
  id: uuid('id').defaultRandom().primaryKey(),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  hackathonId: uuid('hackathon_id').notNull().references(() => hackathons.id, { onDelete: 'cascade' }),
  projectName: text('project_name').notNull(),
  repositoryUrl: text('repository_url'),
  status: auditStatusEnum('status').notNull().default('draft'),
  readinessScore: integer('readiness_score').notNull().default(0),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({
  userIdx: index('submission_audits_user_id_idx').on(t.userId),
  hackathonIdx: index('submission_audits_hackathon_id_idx').on(t.hackathonId),
}));

export const submissionRequirements = pgTable('submission_requirements', {
  id: uuid('id').defaultRandom().primaryKey(),
  auditId: uuid('audit_id').notNull().references(() => submissionAudits.id, { onDelete: 'cascade' }),
  title: text('title').notNull(),
  description: text('description'),
  category: requirementCategoryEnum('category').notNull().default('additional'),
  isMandatory: boolean('is_mandatory').notNull().default(true),
  sourceUrl: text('source_url'),
  sourceExcerpt: text('source_excerpt'),
  extractionStatus: text('extraction_status').notNull().default('manual'), // 'extracted' | 'manual'
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({
  auditIdx: index('submission_requirements_audit_id_idx').on(t.auditId),
}));

export const submissionChecklistItems = pgTable('submission_checklist_items', {
  id: uuid('id').defaultRandom().primaryKey(),
  auditId: uuid('audit_id').notNull().references(() => submissionAudits.id, { onDelete: 'cascade' }),
  requirementId: uuid('requirement_id').notNull().references(() => submissionRequirements.id, { onDelete: 'cascade' }),
  status: checklistStatusEnum('status').notNull().default('pending'),
  verificationStatus: verificationStatusEnum('verification_status').notNull().default('unverified'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({
  auditIdx: index('submission_checklist_items_audit_id_idx').on(t.auditId),
  reqUniqueIdx: uniqueIndex('submission_checklist_items_req_unique_idx').on(t.requirementId),
}));

export const submissionEvidence = pgTable('submission_evidence', {
  id: uuid('id').defaultRandom().primaryKey(),
  auditId: uuid('audit_id').notNull().references(() => submissionAudits.id, { onDelete: 'cascade' }),
  checklistItemId: uuid('checklist_item_id').notNull().references(() => submissionChecklistItems.id, { onDelete: 'cascade' }),
  evidenceType: text('evidence_type').notNull(), // 'github_repo' | 'demo_video' | 'deployment' | 'document' | 'link'
  evidenceUrl: text('evidence_url').notNull(),
  verificationStatus: verificationStatusEnum('verification_status').notNull().default('unverified'),
  verificationDetails: text('verification_details'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({
  auditIdx: index('submission_evidence_audit_id_idx').on(t.auditId),
  itemIdx: index('submission_evidence_item_id_idx').on(t.checklistItemId),
}));

export type SubmissionAudit = typeof submissionAudits.$inferSelect;
export type SubmissionRequirement = typeof submissionRequirements.$inferSelect;
export type SubmissionChecklistItem = typeof submissionChecklistItems.$inferSelect;
export type SubmissionEvidence = typeof submissionEvidence.$inferSelect;

// Hackathon Historical Trends & Outcome Intelligence (Issue #326)
export const outcomeTypeEnum = pgEnum('outcome_type_enum', ['winner', 'finalist', 'honorable_mention', 'track_winner']);

export const hackathonEditions = pgTable('hackathon_editions', {
  id: uuid('id').defaultRandom().primaryKey(),
  parentHackathonId: uuid('parent_hackathon_id').notNull().references(() => hackathons.id, { onDelete: 'cascade' }),
  editionName: text('edition_name').notNull(),
  year: integer('year').notNull(),
  startDate: timestamp('start_date', { withTimezone: true }),
  endDate: timestamp('end_date', { withTimezone: true }),
  location: text('location'),
  format: modeEnum('format').notNull().default('unknown'),
  themes: text('themes').array().notNull().default(sql`'{}'::text[]`),
  prizeAmount: real('prize_amount'),
  prizeCurrency: text('prize_currency'),
  sourceUrl: text('source_url'),
  isVerified: boolean('is_verified').notNull().default(false),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({
  parentIdx: index('hackathon_editions_parent_id_idx').on(t.parentHackathonId),
  parentYearUniqueIdx: uniqueIndex('hackathon_editions_parent_year_name_unique_idx').on(t.parentHackathonId, t.year, t.editionName),
}));

export const historicalOutcomes = pgTable('historical_outcomes', {
  id: uuid('id').defaultRandom().primaryKey(),
  editionId: uuid('edition_id').notNull().references(() => hackathonEditions.id, { onDelete: 'cascade' }),
  projectTitle: text('project_title').notNull(),
  projectDescription: text('project_description'),
  outcomeType: outcomeTypeEnum('outcome_type').notNull().default('finalist'),
  awardCategory: text('award_category'),
  teamName: text('team_name'),
  technologies: text('technologies').array().notNull().default(sql`'{}'::text[]`),
  repoUrl: text('repo_url'),
  announcementUrl: text('announcement_url'),
  isVerified: boolean('is_verified').notNull().default(false),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({
  editionIdx: index('historical_outcomes_edition_id_idx').on(t.editionId),
}));

export const historicalSponsors = pgTable('historical_sponsors', {
  id: uuid('id').defaultRandom().primaryKey(),
  editionId: uuid('edition_id').notNull().references(() => hackathonEditions.id, { onDelete: 'cascade' }),
  sponsorName: text('sponsor_name').notNull(),
  sponsorCategory: text('sponsor_category'),
  challengeTrack: text('challenge_track'),
  sourceUrl: text('source_url'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({
  editionIdx: index('historical_sponsors_edition_id_idx').on(t.editionId),
}));

export type HackathonEdition = typeof hackathonEditions.$inferSelect;
export type HistoricalOutcome = typeof historicalOutcomes.$inferSelect;
export type HistoricalSponsor = typeof historicalSponsors.$inferSelect;

// Hackathon Rule Change & Policy Intelligence Monitor
export const policySeverityEnum = pgEnum('policy_severity_enum', ['critical', 'high', 'medium', 'low']);
export const policyChangeTypeEnum = pgEnum('policy_change_type_enum', ['added', 'removed', 'modified']);
export const policyCategoryEnum = pgEnum('policy_category_enum', [
  'registration_deadline',
  'submission_deadline',
  'eligibility',
  'team_size',
  'deliverables',
  'judging_criteria',
  'prize_distribution',
  'schedule',
  'participation_rules',
  'general',
]);

export const policySnapshots = pgTable('policy_snapshots', {
  id: uuid('id').defaultRandom().primaryKey(),
  hackathonId: uuid('hackathon_id').notNull().references(() => hackathons.id, { onDelete: 'cascade' }),
  sourceUrl: text('source_url').notNull(),
  contentHash: text('content_hash').notNull(),
  normalizedFields: text('normalized_fields').notNull().default('{}'),
  isVerified: boolean('is_verified').notNull().default(true),
  capturedAt: timestamp('captured_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({
  hackathonIdx: index('policy_snapshots_hackathon_id_idx').on(t.hackathonId),
  uniqueSnapshotIdx: uniqueIndex('policy_snapshots_hackathon_hash_unique_idx').on(t.hackathonId, t.contentHash),
}));

export const policyChanges = pgTable('policy_changes', {
  id: uuid('id').defaultRandom().primaryKey(),
  hackathonId: uuid('hackathon_id').notNull().references(() => hackathons.id, { onDelete: 'cascade' }),
  snapshotId: uuid('snapshot_id').notNull().references(() => policySnapshots.id, { onDelete: 'cascade' }),
  category: policyCategoryEnum('category').notNull().default('general'),
  changeType: policyChangeTypeEnum('change_type').notNull(),
  severity: policySeverityEnum('severity').notNull().default('low'),
  fieldKey: text('field_key').notNull(),
  previousValue: text('previous_value'),
  updatedValue: text('updated_value'),
  sourceUrl: text('source_url').notNull(),
  detectedAt: timestamp('detected_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({
  hackathonIdx: index('policy_changes_hackathon_id_idx').on(t.hackathonId),
  severityIdx: index('policy_changes_severity_idx').on(t.severity),
  detectedAtIdx: index('policy_changes_detected_at_idx').on(t.detectedAt),
}));

export const policySubscriptions = pgTable('policy_subscriptions', {
  id: uuid('id').defaultRandom().primaryKey(),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  hackathonId: uuid('hackathon_id').notNull().references(() => hackathons.id, { onDelete: 'cascade' }),
  minSeverity: policySeverityEnum('min_severity').notNull().default('medium'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({
  userHackathonUniqueIdx: uniqueIndex('policy_subscriptions_user_hackathon_unique_idx').on(t.userId, t.hackathonId),
  userIdx: index('policy_subscriptions_user_id_idx').on(t.userId),
}));

export type PolicySnapshot = typeof policySnapshots.$inferSelect;
export type PolicyChange = typeof policyChanges.$inferSelect;
export type PolicySubscription = typeof policySubscriptions.$inferSelect;

// Saved Idea Feasibility & Execution Simulator reports (Issue #339)
export const feasibilityReports = pgTable('feasibility_reports', {
  id: uuid('id').defaultRandom().primaryKey(),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  title: text('title').notNull(),
  input: text('input').notNull(),
  report: text('report').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({
  userIdx: index('feasibility_reports_user_id_idx').on(t.userId),
  createdAtIdx: index('feasibility_reports_created_at_idx').on(t.createdAt),
}));

export type FeasibilityReportRecord = typeof feasibilityReports.$inferSelect;
export type NewFeasibilityReportRecord = typeof feasibilityReports.$inferInsert;

// My Radar: Personal Hackathon Tracker & Deadline Conflict Planner (Issue #333)
export const trackedStageEnum = pgEnum('tracked_stage_enum', [
  'saved',
  'registered',
  'participating',
  'completed',
  'withdrawn',
]);
export const trackedPriorityEnum = pgEnum('tracked_priority_enum', ['low', 'medium', 'high']);

export const trackedHackathons = pgTable(
  'tracked_hackathons',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    hackathonId: uuid('hackathon_id')
      .notNull()
      .references(() => hackathons.id, { onDelete: 'cascade' }),
    stage: trackedStageEnum('stage').notNull().default('saved'),
    priority: trackedPriorityEnum('priority').notNull().default('medium'),
    notes: text('notes'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => ({
    userHackathonUniqueIdx: uniqueIndex('tracked_hackathons_user_hackathon_unique_idx').on(
      t.userId,
      t.hackathonId
    ),
    userIdx: index('tracked_hackathons_user_id_idx').on(t.userId),
    userStageIdx: index('tracked_hackathons_user_stage_idx').on(t.userId, t.stage),
  })
);

export type TrackedHackathon = typeof trackedHackathons.$inferSelect;
export type NewTrackedHackathon = typeof trackedHackathons.$inferInsert;

export const budgetPlans = pgTable('budget_plans', {
  id: uuid('id').defaultRandom().primaryKey(),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  eventTitle: text('event_title').notNull(),
  format: text('format').notNull(),
  currency: text('currency').notNull(),
  maxBudget: real('max_budget').notNull().default(0),
  eventDurationDays: integer('event_duration_days').notNull().default(1),
  location: text('location'),
  pricingSource: text('pricing_source'),
  pricingUpdatedAt: timestamp('pricing_updated_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({ userIdx: index('budget_plans_user_id_idx').on(t.userId), createdIdx: index('budget_plans_created_at_idx').on(t.createdAt) }));

export const budgetExpenses = pgTable('budget_expenses', {
  id: uuid('id').defaultRandom().primaryKey(),
  planId: uuid('plan_id').notNull().references(() => budgetPlans.id, { onDelete: 'cascade' }),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  category: text('category').notNull(),
  plannedAmount: real('planned_amount'),
  actualAmount: real('actual_amount'),
  mandatory: boolean('mandatory').notNull().default(true),
  status: text('status').notNull().default('estimated'),
  notes: text('notes'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({ planIdx: index('budget_expenses_plan_id_idx').on(t.planId), userIdx: index('budget_expenses_user_id_idx').on(t.userId) }));

// Mentor-Participant Intelligent Matching Network (Issue #343)
export const mentoringFormatEnum = pgEnum('mentoring_format_enum', [
  'video_call',
  'audio_call',
  'text_chat',
  'async_review',
  'in_person',
  'flexible',
]);
export const mentorshipStageEnum = pgEnum('mentorship_stage_enum', [
  'ideation',
  'design',
  'prototype',
  'mvp',
  'deployment',
  'scaling',
]);
export const mentorshipUrgencyEnum = pgEnum('mentorship_urgency_enum', [
  'low',
  'medium',
  'high',
  'critical',
]);
export const mentorshipRequestStatusEnum = pgEnum('mentorship_request_status_enum', [
  'pending',
  'proposed',
  'accepted',
  'declined',
  'cancelled',
]);
export const mentorshipSessionStatusEnum = pgEnum('mentorship_session_status_enum', [
  'scheduled',
  'rescheduled',
  'completed',
  'cancelled',
]);
export const mentorshipReviewerRoleEnum = pgEnum('mentorship_reviewer_role_enum', [
  'participant',
  'mentor',
]);

export const mentorProfiles = pgTable(
  'mentor_profiles',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .unique()
      .references(() => users.id, { onDelete: 'cascade' }),
    displayName: text('display_name').notNull(),
    headline: text('headline'),
    bio: text('bio'),
    technicalSkills: text('technical_skills').array().notNull().default(sql`'{}'::text[]`),
    expertiseAreas: text('expertise_areas').array().notNull().default(sql`'{}'::text[]`),
    domains: text('domains').array().notNull().default(sql`'{}'::text[]`),
    preferredTopics: text('preferred_topics').array().notNull().default(sql`'{}'::text[]`),
    experienceLevel: experienceLevelEnum('experience_level').notNull().default('intermediate'),
    programmingLanguages: text('programming_languages').array().notNull().default(sql`'{}'::text[]`),
    techStacks: text('tech_stacks').array().notNull().default(sql`'{}'::text[]`),
    mentoringFormat: mentoringFormatEnum('mentoring_format').notNull().default('flexible'),
    spokenLanguages: text('spoken_languages').array().notNull().default(sql`'{}'::text[]`),
    timezone: text('timezone').notNull().default('UTC'),
    availabilitySlots: text('availability_slots').notNull().default('[]'),
    maxCapacity: integer('max_capacity').notNull().default(3),
    isAcceptingRequests: boolean('is_accepting_requests').notNull().default(true),
    isPublic: boolean('is_public').notNull().default(true),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => ({
    userIdIdx: uniqueIndex('mentor_profiles_user_id_unique_idx').on(t.userId),
    discoveryIdx: index('mentor_profiles_discovery_idx').on(t.isPublic, t.isAcceptingRequests),
    experienceIdx: index('mentor_profiles_experience_idx').on(t.experienceLevel),
    capacityCheck: check('mentor_profiles_max_capacity_check', sql`${t.maxCapacity} >= 1 AND ${t.maxCapacity} <= 50`),
  })
);

export const mentorshipRequirements = pgTable(
  'mentorship_requirements',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    hackathonId: uuid('hackathon_id').references(() => hackathons.id, { onDelete: 'set null' }),
    teamId: uuid('team_id').references(() => teams.id, { onDelete: 'set null' }),
    projectIdea: text('project_idea').notNull(),
    technicalChallenges: text('technical_challenges').notNull(),
    requiredTechnologies: text('required_technologies').array().notNull().default(sql`'{}'::text[]`),
    learningObjectives: text('learning_objectives').array().notNull().default(sql`'{}'::text[]`),
    preferredTopics: text('preferred_topics').array().notNull().default(sql`'{}'::text[]`),
    developmentStage: mentorshipStageEnum('development_stage').notNull().default('prototype'),
    urgency: mentorshipUrgencyEnum('urgency').notNull().default('medium'),
    preferredFormat: mentoringFormatEnum('preferred_format').notNull().default('flexible'),
    spokenLanguages: text('spoken_languages').array().notNull().default(sql`'{}'::text[]`),
    preferredTimeSlots: text('preferred_time_slots').notNull().default('[]'),
    shareProjectContext: boolean('share_project_context').notNull().default(false),
    isResolved: boolean('is_resolved').notNull().default(false),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => ({
    userIdIdx: index('mentorship_requirements_user_id_idx').on(t.userId),
    hackathonIdx: index('mentorship_requirements_hackathon_id_idx').on(t.hackathonId),
    teamIdx: index('mentorship_requirements_team_id_idx').on(t.teamId),
  })
);

export const mentorshipRequests = pgTable(
  'mentorship_requests',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    mentorUserId: uuid('mentor_user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    participantUserId: uuid('participant_user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    requirementId: uuid('requirement_id').references(() => mentorshipRequirements.id, {
      onDelete: 'set null',
    }),
    hackathonId: uuid('hackathon_id').references(() => hackathons.id, { onDelete: 'set null' }),
    teamId: uuid('team_id').references(() => teams.id, { onDelete: 'set null' }),
    challengeDescription: text('challenge_description').notNull(),
    preferredSlots: text('preferred_slots').notNull().default('[]'),
    proposedSlots: text('proposed_slots').notNull().default('[]'),
    selectedSlot: text('selected_slot'),
    format: mentoringFormatEnum('format').notNull().default('flexible'),
    status: mentorshipRequestStatusEnum('status').notNull().default('pending'),
    mentorResponseNote: text('mentor_response_note'),
    shareProjectContext: boolean('share_project_context').notNull().default(false),
    respondedAt: timestamp('responded_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => ({
    mentorIdx: index('mentorship_requests_mentor_user_id_idx').on(t.mentorUserId),
    participantIdx: index('mentorship_requests_participant_user_id_idx').on(t.participantUserId),
    statusIdx: index('mentorship_requests_status_idx').on(t.status),
    noSelfRequestCheck: check('mentorship_requests_no_self_check', sql`${t.mentorUserId} <> ${t.participantUserId}`),
    activeReqUniqueIdx: uniqueIndex('mentorship_requests_active_req_unique_idx')
      .on(t.mentorUserId, t.participantUserId, t.requirementId)
      .where(sql`${t.status} IN ('pending', 'proposed')`),
  })
);

export const mentorshipSessions = pgTable(
  'mentorship_sessions',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    requestId: uuid('request_id')
      .notNull()
      .unique()
      .references(() => mentorshipRequests.id, { onDelete: 'cascade' }),
    mentorUserId: uuid('mentor_user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    participantUserId: uuid('participant_user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    hackathonId: uuid('hackathon_id').references(() => hackathons.id, { onDelete: 'set null' }),
    teamId: uuid('team_id').references(() => teams.id, { onDelete: 'set null' }),
    title: text('title').notNull(),
    scheduledStart: timestamp('scheduled_start', { withTimezone: true }).notNull(),
    scheduledEnd: timestamp('scheduled_end', { withTimezone: true }).notNull(),
    format: mentoringFormatEnum('format').notNull().default('flexible'),
    status: mentorshipSessionStatusEnum('status').notNull().default('scheduled'),
    meetingLink: text('meeting_link'),
    agenda: text('agenda').notNull().default(''),
    technicalQuestions: text('technical_questions').notNull().default('[]'),
    referenceLinks: text('reference_links').notNull().default('[]'),
    mentorRecommendations: text('mentor_recommendations').notNull().default(''),
    actionItems: text('action_items').notNull().default('[]'),
    sessionNotes: text('session_notes').notNull().default(''),
    completedAt: timestamp('completed_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => ({
    mentorTimeIdx: index('mentorship_sessions_mentor_time_idx').on(t.mentorUserId, t.scheduledStart, t.scheduledEnd),
    participantTimeIdx: index('mentorship_sessions_participant_time_idx').on(t.participantUserId, t.scheduledStart, t.scheduledEnd),
    statusIdx: index('mentorship_sessions_status_idx').on(t.status),
    timeOrderCheck: check('mentorship_sessions_time_order_check', sql`${t.scheduledEnd} > ${t.scheduledStart}`),
  })
);

export const mentorshipFeedback = pgTable(
  'mentorship_feedback',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    sessionId: uuid('session_id')
      .notNull()
      .references(() => mentorshipSessions.id, { onDelete: 'cascade' }),
    reviewerId: uuid('reviewer_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    revieweeId: uuid('reviewee_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    reviewerRole: mentorshipReviewerRoleEnum('reviewer_role').notNull(),
    technicalRelevance: integer('technical_relevance').notNull(),
    communicationQuality: integer('communication_quality').notNull(),
    helpfulness: integer('helpfulness').notNull(),
    practicalRecommendations: integer('practical_recommendations').notNull(),
    overallRating: integer('overall_rating').notNull(),
    comment: text('comment'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => ({
    sessionReviewerUniqueIdx: uniqueIndex('mentorship_feedback_session_reviewer_unique_idx').on(
      t.sessionId,
      t.reviewerId
    ),
    revieweeIdx: index('mentorship_feedback_reviewee_id_idx').on(t.revieweeId),
    noSelfReviewCheck: check('mentorship_feedback_no_self_check', sql`${t.reviewerId} <> ${t.revieweeId}`),
    ratingBoundsCheck: check(
      'mentorship_feedback_ratings_check',
      sql`${t.technicalRelevance} BETWEEN 1 AND 5 AND ${t.communicationQuality} BETWEEN 1 AND 5 AND ${t.helpfulness} BETWEEN 1 AND 5 AND ${t.practicalRecommendations} BETWEEN 1 AND 5 AND ${t.overallRating} BETWEEN 1 AND 5`
    ),
  })
);

export type MentorProfileRecord = typeof mentorProfiles.$inferSelect;
export type MentorshipRequirementRecord = typeof mentorshipRequirements.$inferSelect;
export type MentorshipRequestRecord = typeof mentorshipRequests.$inferSelect;
export type MentorshipSessionRecord = typeof mentorshipSessions.$inferSelect;
export type MentorshipFeedbackRecord = typeof mentorshipFeedback.$inferSelect;
