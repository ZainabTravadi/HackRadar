import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { getPool } from '../db';
import { sendSmtpMail } from './smtp';

export type DeadlineAlertFilters = { query?: string; mode?: string; theme?: string; country?: string; status?: string };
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
  dependencies.validateTokenSecret();
  const apiBase = dependencies.getApiPublicBase();
  const safeFilters: DeadlineAlertFilters = {
    query: typeof filters.query === 'string' ? filters.query.trim().slice(0, 120) : '',
    mode: ['all', 'Online', 'In-person', 'Hybrid'].includes(String(filters.mode)) ? String(filters.mode) : 'all',
    theme: typeof filters.theme === 'string' ? filters.theme.slice(0, 80) : 'all',
    country: typeof filters.country === 'string' ? filters.country.slice(0, 80) : 'all',
    status: ['all', 'Open', 'Closing Soon', 'Ended'].includes(String(filters.status)) ? String(filters.status) : 'all',
  };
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
      const status = f.status === 'Open' ? 'open' : f.status === 'Closing Soon' ? 'closing_soon' : f.status === 'Ended' ? 'ended' : null;
      let lastDeadlineAt: Date | null = null;
      let lastHackathonId: string | null = null;

      while (true) {
      const matches = await client.query<{ id: string; title: string; source_url: string; deadline_at: Date }>(
        `SELECT h.id, h.title, h.source_url,
           CASE WHEN h.registration_deadline > $1 THEN h.registration_deadline ELSE h.submission_deadline END AS deadline_at
         FROM hackathons h
         WHERE h.is_duplicate = false AND (h.registration_deadline > $1 OR h.submission_deadline > $1)
           AND CASE WHEN h.registration_deadline > $1 THEN h.registration_deadline ELSE h.submission_deadline END
             <= $1::timestamptz + ($2::text || ' days')::interval
           AND ($3::text IS NULL OR h.mode::text = $3)
           AND ($4::text = '' OR $4::text = 'all' OR h.title ILIKE '%' || $4 || '%' OR h.description ILIKE '%' || $4 || '%' OR h.organizer_name ILIKE '%' || $4 || '%' OR array_to_string(h.themes, ' ') ILIKE '%' || $4 || '%')
           AND ($5::text = 'all' OR $5::text = '' OR array_to_string(h.themes, ' ') ILIKE '%' || $5 || '%')
           AND ($6::text = 'all' OR $6::text = '' OR h.country_code ILIKE '%' || $6 || '%' OR h.location ILIKE '%' || $6 || '%')
fix/deadline-alerts-batch-pagination
           AND ($7::text IS NULL OR h.status::text = $7)
           AND (
             $8::timestamptz IS NULL
             OR (CASE WHEN h.registration_deadline > $1 THEN h.registration_deadline ELSE h.submission_deadline END, h.id) > ($8::timestamptz, $9::uuid)
           )
         ORDER BY deadline_at ASC, h.id ASC LIMIT 100`,
        [now, sub.days_before, mode, f.query || '', f.theme || 'all', f.country || 'all', status, lastDeadlineAt, lastHackathonId],

           AND (
             $7::text IS NULL
             OR CASE
               WHEN COALESCE(h.registration_deadline, h.submission_deadline, h.end_date) IS NULL THEN 'upcoming'
               WHEN COALESCE(h.registration_deadline, h.submission_deadline, h.end_date) < $1 THEN 'ended'
               WHEN COALESCE(h.registration_deadline, h.submission_deadline, h.end_date) <= $1::timestamptz + INTERVAL '3 days' THEN 'closing_soon'
               ELSE 'open'
             END = $7
           )
         ORDER BY deadline_at ASC LIMIT 100`,
        [now, sub.days_before, mode, f.query || '', f.theme || 'all', f.country || 'all', status],

      );
      for (const item of matches.rows) {
        const claim = await client.query<{ id: string }>(
          `INSERT INTO notification_deliveries (subscription_id, hackathon_id, deadline_at, status, attempted_at)
           VALUES ($1, $2, $3, 'pending', now())
           ON CONFLICT (subscription_id, hackathon_id, deadline_at) DO UPDATE\n             SET status = 'pending', attempted_at = now()\n             WHERE notification_deliveries.status = 'failed'\n                OR (notification_deliveries.status = 'pending' AND notification_deliveries.attempted_at < now() - interval '30 minutes')\n           RETURNING id`,
          [sub.id, item.id, item.deadline_at],
        );
        if (!claim.rowCount) { summary.skipped++; continue; }
        try {
          const unsubscribeToken = `${sub.id}.${sub.unsubscribe_token_version}.${signUnsubscribe(sub.id, sub.unsubscribe_token_version)}`;
          const unsubscribe = `${apiBase}/api/notifications/unsubscribe?token=${unsubscribeToken}`;
          await sendSmtpMail({
            from: sub.email, to: sub.email, subject: `Hackathon deadline approaching: ${item.title}`,
            text: `The deadline for ${item.title} is approaching.\n\nDeadline: ${new Date(item.deadline_at).toUTCString()}\nDetails: ${item.source_url}\n\nStop these alerts: ${unsubscribe}`,
          });
          await client.query("UPDATE notification_deliveries SET status = 'sent', sent_at = now() WHERE id = $1", [claim.rows[0].id]);
          summary.sent++;
        } catch {
          await client.query("UPDATE notification_deliveries SET status = 'failed', attempted_at = now() WHERE id = $1", [claim.rows[0].id]);
          summary.failed++;
        }
      }
        if (matches.rows.length === 0) break;
        if (matches.rows.length < 100) break;
        const lastMatch = matches.rows[matches.rows.length - 1];
        lastDeadlineAt = lastMatch.deadline_at;
        lastHackathonId = lastMatch.id;
      }
    }
    return summary;
  } finally {
    if (locked) await client.query('SELECT pg_advisory_unlock(194723891, 91)').catch(() => undefined);
    client.release();
  }
}
