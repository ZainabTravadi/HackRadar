import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { sql } from 'drizzle-orm';
import { PgDialect } from 'drizzle-orm/pg-core';
import { getPool } from '../db';
import { hackathonStatusSql } from '../pipeline/status';
import { escapeLikePattern } from '../utils/escapeLikePattern';
import { resolvePlatformSource } from '../utils/platformSource';
import { sendSmtpMail } from './smtp';

const pgDialect = new PgDialect();

/**
 * Lifecycle status for alert filtering, computed from dates at `now` with the
 * same rule the public API uses (`hackathonStatusSql`). The stored
 * `hackathons.status` column is never read, so a deadline that passed after the
 * last crawl cannot leave the filter stale. Placeholders are renumbered so the
 * returned SQL can sit inside a query whose first parameter is `firstParam`.
 */
export function renderAlertLifecycleStatus(now: Date, firstParam: number): { sql: string; params: unknown[] } {
  const rendered = pgDialect.sqlToQuery(hackathonStatusSql({
    registrationDeadline: sql.raw('h.registration_deadline'),
    submissionDeadline: sql.raw('h.submission_deadline'),
    startDate: sql.raw('h.start_date'),
    endDate: sql.raw('h.end_date'),
  }, now));
  return {
    sql: rendered.sql.replace(/\$(\d+)/g, (_match, index: string) => `$${Number(index) + firstParam - 1}`),
    params: rendered.params,
  };
}

export type DeadlineAlertFilters = { query?: string; mode?: string; theme?: string; country?: string; status?: string; platform?: string };

export const ALERT_STATUS_MAP: Record<string, string | null> = {
  all: null,
  Open: 'open',
  'Closing Soon': 'closing_soon',
  Ended: 'ended',
  Upcoming: 'upcoming',
};

export function mapAlertStatusToDbStatus(status: unknown): string | null {
  if (typeof status !== 'string') return null;
  return Object.hasOwn(ALERT_STATUS_MAP, status) ? ALERT_STATUS_MAP[status] : null;
}

function validatePlatform(platform: unknown): string {
  if (platform === undefined || platform === null || platform === '') return 'all';
  if (typeof platform !== 'string') {
    throw new NotificationRequestError('Choose a valid platform filter.');
  }
  const trimmed = platform.trim();
  if (!trimmed || trimmed.toLowerCase() === 'all') return 'all';
  const source = resolvePlatformSource(trimmed);
  if (!source) {
    throw new NotificationRequestError('Choose a valid platform filter.');
  }
  return source;
}

function validateStatus(status: unknown): string {
  if (status === undefined || status === null || status === '') return 'all';
  if (typeof status === 'string') {
    const trimmed = status.trim();
    if (Object.hasOwn(ALERT_STATUS_MAP, trimmed)) return trimmed;
  }
  throw new NotificationRequestError('Choose a valid status filter (all, Open, Closing Soon, Ended, or Upcoming).');
}
const hash = (value: string) => createHash('sha256').update(value).digest('hex');
export class NotificationRequestError extends Error {
  constructor(message: string, public readonly statusCode = 400) {
    super(message);
    this.name = 'NotificationRequestError';
  }
}

function getTokenSecret(): string {
  const secret = process.env.NOTIFICATION_TOKEN_SECRET;
  if (!secret || secret.length < 32) throw new Error('NOTIFICATION_TOKEN_SECRET must contain at least 32 characters.');
  return secret;
}

function getApiPublicBase(): string {
  const configured = process.env.API_PUBLIC_URL?.trim();
  if (!configured) throw new Error('API_PUBLIC_URL is required for deadline alerts.');
  let url: URL;
  try {
    url = new URL(configured);
  } catch {
    throw new Error('API_PUBLIC_URL must be an absolute HTTPS URL.');
  }
  const localHost = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
  if (
    (url.protocol !== 'https:' && !(url.protocol === 'http:' && localHost))
    || url.username
    || url.password
    || url.pathname !== '/'
    || url.search
    || url.hash
  ) {
    throw new Error('API_PUBLIC_URL must be an absolute HTTPS URL.');
  }
  return url.origin;
}

function signUnsubscribe(id: string, version: number): string {
  return createHmac('sha256', getTokenSecret()).update(`${id}:${version}`).digest('hex');
}
const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export type DeadlineAlertSubscriptionTestDependencies = {
  getApiPublicBase: () => string;
  validateTokenSecret: () => void;
  savePendingSubscription: (email: string, filters: DeadlineAlertFilters, daysBefore: number, tokenHash: string) => Promise<boolean>;
  sendConfirmation: (email: string, confirmationUrl: string) => Promise<void>;
  releaseConfirmationCooldown: (email: string, tokenHash: string) => Promise<void>;
};

async function subscribeWithDependencies(
  input: unknown,
  dependencies: DeadlineAlertSubscriptionTestDependencies,
): Promise<void> {
  if (!input || typeof input !== 'object') throw new NotificationRequestError('Invalid subscription.');
  const body = input as Record<string, unknown>;
  const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
  const daysBefore = body.daysBefore ?? 3;
  const filters = body.filters && typeof body.filters === 'object' && !Array.isArray(body.filters) ? body.filters as DeadlineAlertFilters : {};
  if (!emailPattern.test(email) || email.length > 254) throw new NotificationRequestError('Enter a valid email address.');
  if (typeof daysBefore !== 'number' || ![1, 3, 7].includes(daysBefore)) {
    throw new NotificationRequestError('Choose an alert window of 1, 3, or 7 days.');
  }
  const safeFilters: DeadlineAlertFilters = {
    query: typeof filters.query === 'string' ? filters.query.trim().slice(0, 120) : '',
    mode: ['all', 'Online', 'In-person', 'Hybrid'].includes(String(filters.mode)) ? String(filters.mode) : 'all',
    theme: typeof filters.theme === 'string' ? filters.theme.slice(0, 80) : 'all',
    country: typeof filters.country === 'string' ? filters.country.slice(0, 80) : 'all',
    status: validateStatus(filters.status),
    platform: validatePlatform(filters.platform),
  };
  dependencies.validateTokenSecret();
  const apiBase = dependencies.getApiPublicBase();
  const token = randomBytes(32).toString('hex');
  const tokenHash = hash(token);
  const saved = await dependencies.savePendingSubscription(email, safeFilters, daysBefore, tokenHash);
  if (!saved) return;

  try {
    await dependencies.sendConfirmation(email, `${apiBase}/api/notifications/confirm?token=${token}`);
  } catch (error) {
    await dependencies.releaseConfirmationCooldown(email, tokenHash);
    throw error;
  }
}

export async function subscribeToDeadlineAlerts(input: unknown): Promise<void> {
  return subscribeWithDependencies(input, {
    getApiPublicBase,
    validateTokenSecret: () => { getTokenSecret(); },
    savePendingSubscription: async (email, filters, daysBefore, tokenHash) => {
      const saved = await getPool().query(
        `INSERT INTO notification_subscriptions
           (email, filters, days_before, verification_token_hash, verified_at, enabled, unsubscribe_token_version)
         VALUES ($1, $2::jsonb, $3, $4, NULL, true, 0)
         ON CONFLICT (email) DO UPDATE
           SET filters = EXCLUDED.filters, days_before = EXCLUDED.days_before,
               verification_token_hash = EXCLUDED.verification_token_hash, verified_at = NULL,
               enabled = true, unsubscribe_token_version = notification_subscriptions.unsubscribe_token_version + 1,
               updated_at = now()
           WHERE notification_subscriptions.enabled = false
              OR (notification_subscriptions.verified_at IS NULL
                  AND notification_subscriptions.updated_at < now() - interval '15 minutes')
         RETURNING id`,
        [email, JSON.stringify(filters), daysBefore, tokenHash],
      );
      return (saved.rowCount ?? 0) > 0;
    },
    sendConfirmation: async (email, confirmationUrl) => sendSmtpMail({
      from: email,
      to: email,
      subject: 'Confirm your HackRadar deadline alerts',
      text: `Confirm your opt-in for HackRadar deadline alerts by opening:\n\n${confirmationUrl}\n\nNo alerts will be sent until you confirm. If you did not request this, ignore this email.`,
    }),
    releaseConfirmationCooldown: async (email, tokenHash) => {
      await getPool().query(
        `UPDATE notification_subscriptions
            SET updated_at = now() - interval '15 minutes'
          WHERE email = $1 AND verification_token_hash = $2 AND verified_at IS NULL`,
        [email, tokenHash],
      );
    },
  });
}

export async function subscribeToDeadlineAlertsForTest(
  input: unknown,
  dependencies: DeadlineAlertSubscriptionTestDependencies,
): Promise<void> {
  return subscribeWithDependencies(input, dependencies);
}

export async function confirmDeadlineAlerts(token: string): Promise<boolean> {
  if (!/^[a-f0-9]{64}$/.test(token)) return false;
  const result = await getPool().query(
    `UPDATE notification_subscriptions SET verified_at = now(), verification_token_hash = NULL, updated_at = now()
      WHERE verification_token_hash = $1 AND enabled = true AND verified_at IS NULL
        AND updated_at > now() - interval '24 hours' RETURNING id`, [hash(token)],
  );
  return (result.rowCount ?? 0) === 1;
}

export async function unsubscribeDeadlineAlerts(token: string): Promise<boolean> {
  const match = /^([a-f0-9-]{36})\.(0|[1-9]\d*)\.([a-f0-9]{64})$/.exec(token);
  if (!match) return false;
  const [, id, versionValue, signature] = match;
  const version = Number(versionValue);
  if (!Number.isSafeInteger(version)) return false;
  const expected = Buffer.from(signUnsubscribe(id, version), 'hex');
  const supplied = Buffer.from(signature, 'hex');
  if (expected.length !== supplied.length || !timingSafeEqual(expected, supplied)) return false;
  const result = await getPool().query(
    `UPDATE notification_subscriptions SET enabled = false, verification_token_hash = NULL, updated_at = now()
      WHERE id = $1 AND unsubscribe_token_version = $2 AND enabled = true RETURNING id`, [id, version],
  );
  return (result.rowCount ?? 0) === 1;
}

type DeadlineAlertMatch = {
  id: string;
  title: string;
  source_url: string;
  deadline_at: Date;
  deadline_kind: string;
};

type DeadlineAlertMatchCursor = Pick<DeadlineAlertMatch, 'id' | 'deadline_at' | 'deadline_kind'>;

const deadlineList = new Intl.ListFormat('en');

export function formatDeadlineAlert(title: string, deadlineKind: string) {
  const kinds = deadlineKind.split(',');
  const labels = [];
  if (kinds.includes('registration')) labels.push('registration deadline');
  if (kinds.includes('submission')) labels.push('submission deadline');
  if (kinds.includes('event_end')) labels.push('event end');
  const label = deadlineList.format(labels);
  return {
    subject: `${label[0].toUpperCase()}${label.slice(1)} approaching: ${title}`,
    intro: `The ${label} for ${title} ${labels.length === 1 ? 'is' : 'are'} approaching.`,
  };
}

/**
 * Fetch and process matching deadlines in stable keyset-paginated batches.
 * Keeping only one page in memory prevents large result sets from accumulating.
 */
export async function processDeadlineAlertMatches(
  fetchBatch: (cursor: DeadlineAlertMatchCursor | null, limit: number) => Promise<DeadlineAlertMatch[]>,
  processMatch: (match: DeadlineAlertMatch) => Promise<void>,
  batchSize = 100,
): Promise<void> {
  if (!Number.isInteger(batchSize) || batchSize < 1) {
    throw new Error('Deadline alert batch size must be a positive integer.');
  }

  let cursor: DeadlineAlertMatchCursor | null = null;
  while (true) {
    const batch = await fetchBatch(cursor, batchSize);
    if (batch.length > batchSize) {
      throw new Error('Deadline alert query returned more rows than the requested batch size.');
    }

    for (const match of batch) {
      await processMatch(match);
    }

    if (batch.length < batchSize) return;
    const last = batch[batch.length - 1];
    cursor = {
      id: last.id,
      deadline_at: last.deadline_at,
      deadline_kind: last.deadline_kind,
    };
  }
}

export async function runDeadlineAlertBatch(now = new Date()): Promise<{ sent: number; failed: number; skipped: number }> {
  const apiBase = getApiPublicBase();
  getTokenSecret();
  const client = await getPool().connect();
  let locked = false;
  const summary = { sent: 0, failed: 0, skipped: 0 };
  try {
    const lock = await client.query<{ locked: boolean }>('SELECT pg_try_advisory_lock(194723891, 91) AS locked');
    locked = lock.rows[0]?.locked === true;
    if (!locked) return summary;
    await client.query(
      `DELETE FROM notification_subscriptions
        WHERE enabled = true AND verified_at IS NULL AND updated_at < now() - interval '24 hours'`,
    );
    const subscriptions = await client.query<{ id: string; email: string; filters: DeadlineAlertFilters; days_before: number; unsubscribe_token_version: number }>(
      'SELECT id, email, filters, days_before, unsubscribe_token_version FROM notification_subscriptions WHERE enabled = true AND verified_at IS NOT NULL',
    );
    for (const sub of subscriptions.rows) {
      const f = sub.filters || {};
      const mode = f.mode === 'Online' ? 'online' : f.mode === 'In-person' ? 'in_person' : f.mode === 'Hybrid' ? 'hybrid' : null;
      const statusFilter = mapAlertStatusToDbStatus(f.status);
      const platformSource = typeof f.platform === 'string' && f.platform.trim().toLowerCase() !== 'all'
        ? resolvePlatformSource(f.platform)
        : null;
      const lifecycle = renderAlertLifecycleStatus(now, 13);
      // Deliveries are unique per subscription, hackathon and timestamp.
      // Keep distinct times independent and name every milestone sharing a time.
      await processDeadlineAlertMatches(async (cursor, limit) => {
        const matches = await client.query<DeadlineAlertMatch>(
          `SELECT h.id, h.title, h.source_url, d.deadline_at, d.deadline_kind
           FROM hackathons h
           CROSS JOIN LATERAL (
             SELECT deadline_at, string_agg(kind, ',' ORDER BY kind) AS deadline_kind
             FROM (VALUES
               ('registration', h.registration_deadline),
               ('submission', h.submission_deadline),
               ('event_end', h.end_date)
             ) AS milestones(kind, deadline_at)
             GROUP BY deadline_at
           ) AS d
           WHERE h.is_duplicate = false
             AND (h.end_date IS NULL OR h.end_date >= $1)
             AND d.deadline_at > $1
             AND d.deadline_at <= $1::timestamptz + ($2::text || ' days')::interval
             AND ($3::text IS NULL OR h.mode::text = $3)
             AND ($4::text = '' OR $4::text = 'all' OR h.title ILIKE '%' || $4 || '%' ESCAPE '\\' OR h.description ILIKE '%' || $4 || '%' ESCAPE '\\' OR h.organizer_name ILIKE '%' || $4 || '%' ESCAPE '\\' OR array_to_string(h.themes, ' ') ILIKE '%' || $4 || '%' ESCAPE '\\')
             AND ($5::text = 'all' OR $5::text = '' OR array_to_string(h.themes, ' ') ILIKE '%' || $5 || '%' ESCAPE '\\')
             AND ($6::text = 'all' OR $6::text = '' OR h.country_code ILIKE '%' || $6 || '%' ESCAPE '\\' OR h.location ILIKE '%' || $6 || '%' ESCAPE '\\')
             AND ($7::text IS NULL OR (${lifecycle.sql}) = $7)
             AND ($12::text IS NULL OR h.source::text = $12)
             AND (
               $8::timestamptz IS NULL
               OR d.deadline_at > $8::timestamptz
               OR (d.deadline_at = $8::timestamptz AND h.id::text > $9::text)
               OR (d.deadline_at = $8::timestamptz AND h.id::text = $9::text AND d.deadline_kind > $10::text)
             )
           ORDER BY d.deadline_at ASC, h.id::text ASC, d.deadline_kind ASC LIMIT $11`,
          [
            now,
            sub.days_before,
            mode,
            escapeLikePattern(f.query || ''),
            escapeLikePattern(f.theme || 'all'),
            escapeLikePattern(f.country || 'all'),
            statusFilter,
            cursor?.deadline_at ?? null,
            cursor?.id ?? null,
            cursor?.deadline_kind ?? null,
            limit,
            platformSource,
            ...lifecycle.params,
          ],
        );
        return matches.rows;
      }, async (item) => {
        const claim = await client.query<{ id: string }>(
          `INSERT INTO notification_deliveries (subscription_id, hackathon_id, deadline_at, status, attempted_at)
           VALUES ($1, $2, $3, 'pending', now())
           ON CONFLICT (subscription_id, hackathon_id, deadline_at) DO UPDATE
             SET status = 'pending', attempted_at = now()
             WHERE notification_deliveries.status = 'failed'
                OR (notification_deliveries.status = 'pending' AND notification_deliveries.attempted_at < now() - interval '30 minutes')
           RETURNING id`,
          [sub.id, item.id, item.deadline_at],
        );
        if (!claim.rowCount) { summary.skipped++; return; }
        try {
          const unsubscribeToken = `${sub.id}.${sub.unsubscribe_token_version}.${signUnsubscribe(sub.id, sub.unsubscribe_token_version)}`;
          const unsubscribe = `${apiBase}/api/notifications/unsubscribe?token=${unsubscribeToken}`;
          const { subject, intro } = formatDeadlineAlert(item.title, item.deadline_kind);
          await sendSmtpMail({
            from: sub.email, to: sub.email, subject,
            text: `${intro}\n\nDeadline: ${new Date(item.deadline_at).toUTCString()}\nDetails: ${item.source_url}\n\nStop these alerts: ${unsubscribe}`,
          });
          await client.query("UPDATE notification_deliveries SET status = 'sent', sent_at = now() WHERE id = $1", [claim.rows[0].id]);
          summary.sent++;
        } catch {
          await client.query("UPDATE notification_deliveries SET status = 'failed', attempted_at = now() WHERE id = $1", [claim.rows[0].id]);
          summary.failed++;
        }
      });
    }
    return summary;
  } finally {
    if (locked) await client.query('SELECT pg_advisory_unlock(194723891, 91)').catch(() => undefined);
    client.release();
  }
}
