import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { getPool } from '../db';
import { sendSmtpMail } from './smtp';

type Filters = { query?: string; mode?: string; theme?: string; country?: string; status?: string };
const hash = (value: string) => createHash('sha256').update(value).digest('hex');
function signUnsubscribe(id: string): string {
  const secret = process.env.NOTIFICATION_TOKEN_SECRET;
  if (!secret || secret.length < 32) throw new Error('NOTIFICATION_TOKEN_SECRET must contain at least 32 characters.');
  return createHmac('sha256', secret).update(id).digest('hex');
}
const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export async function subscribeToDeadlineAlerts(input: unknown): Promise<void> {
  if (!input || typeof input !== 'object') throw new Error('Invalid subscription.');
  const body = input as Record<string, unknown>;
  const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
  const daysBefore = Number(body.daysBefore ?? 3);
  const filters = body.filters && typeof body.filters === 'object' && !Array.isArray(body.filters) ? body.filters as Filters : {};
  if (!emailPattern.test(email) || email.length > 254) throw new Error('Enter a valid email address.');
  if (![1, 3, 7].includes(daysBefore)) throw new Error('Choose an alert window of 1, 3, or 7 days.');
  signUnsubscribe('00000000-0000-0000-0000-000000000000');
  const apiBase = process.env.API_PUBLIC_URL?.trim().replace(/\/$/, '');
  if (!apiBase) throw new Error('Email alerts are not configured yet.');
  const safeFilters: Filters = {
    query: typeof filters.query === 'string' ? filters.query.slice(0, 120) : '',
    mode: ['all', 'Online', 'In-person', 'Hybrid'].includes(String(filters.mode)) ? String(filters.mode) : 'all',
    theme: typeof filters.theme === 'string' ? filters.theme.slice(0, 80) : 'all',
    country: typeof filters.country === 'string' ? filters.country.slice(0, 80) : 'all',\n    status: ['all', 'Open', 'Closing Soon', 'Ended'].includes(String(filters.status)) ? String(filters.status) : 'all',
  };
  const token = randomBytes(32).toString('hex');
  await getPool().query(
    `INSERT INTO notification_subscriptions (email, filters, days_before, verification_token_hash, verified_at, enabled)
     VALUES ($1, $2::jsonb, $3, $4, NULL, true)
     ON CONFLICT (email) DO UPDATE SET filters = EXCLUDED.filters, days_before = EXCLUDED.days_before,
       verification_token_hash = EXCLUDED.verification_token_hash, verified_at = NULL, enabled = true, updated_at = now()`,
    [email, JSON.stringify(safeFilters), daysBefore, hash(token)],
  );
  await sendSmtpMail({
    from: email, to: email, subject: 'Confirm your HackRadar deadline alerts',
    text: `Confirm your opt-in for HackRadar deadline alerts by opening:\n\n${apiBase}/api/notifications/confirm?token=${token}\n\nNo alerts will be sent until you confirm. If you did not request this, ignore this email.`,
  });
}

export async function confirmDeadlineAlerts(token: string): Promise<boolean> {
  if (!/^[a-f0-9]{64}$/.test(token)) return false;
  const result = await getPool().query(
    `UPDATE notification_subscriptions SET verified_at = now(), verification_token_hash = NULL, updated_at = now()
      WHERE verification_token_hash = $1 AND enabled = true RETURNING id`, [hash(token)],
  );
  return (result.rowCount ?? 0) === 1;
}

export async function unsubscribeDeadlineAlerts(token: string): Promise<boolean> {
  const [id, signature] = token.split('.');
  if (!id || !/^[a-f0-9-]{36}$/.test(id) || !signature || !/^[a-f0-9]{64}$/.test(signature)) return false;
  const expected = Buffer.from(signUnsubscribe(id), 'hex');
  const supplied = Buffer.from(signature, 'hex');
  if (expected.length !== supplied.length || !timingSafeEqual(expected, supplied)) return false;
  const result = await getPool().query(
    `UPDATE notification_subscriptions SET enabled = false, verification_token_hash = NULL, updated_at = now()
      WHERE id = $1 AND enabled = true RETURNING id`, [id],
  );
  return (result.rowCount ?? 0) === 1;
}

export async function runDeadlineAlertBatch(now = new Date()): Promise<{ sent: number; failed: number; skipped: number }> {
  const client = await getPool().connect();
  let locked = false;
  const summary = { sent: 0, failed: 0, skipped: 0 };
  try {
    const lock = await client.query<{ locked: boolean }>('SELECT pg_try_advisory_lock(194723891, 91) AS locked');
    locked = lock.rows[0]?.locked === true;
    if (!locked) return summary;
    const subscriptions = await client.query<{ id: string; email: string; filters: Filters; days_before: number }>(
      'SELECT id, email, filters, days_before FROM notification_subscriptions WHERE enabled = true AND verified_at IS NOT NULL',
    );
    const apiBase = process.env.API_PUBLIC_URL?.trim().replace(/\/$/, '');
    for (const sub of subscriptions.rows) {
      const f = sub.filters || {};
      const mode = f.mode === 'Online' ? 'online' : f.mode === 'In-person' ? 'in_person' : f.mode === 'Hybrid' ? 'hybrid' : null;\n      const status = f.status === 'Open' ? 'open' : f.status === 'Closing Soon' ? 'closing_soon' : f.status === 'Ended' ? 'ended' : null;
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
           AND ($7::text IS NULL OR h.status::text = $7)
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
          const unsubscribe = apiBase ? `${apiBase}/api/notifications/unsubscribe?token=${sub.id}.${signUnsubscribe(sub.id)}` : '';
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
    }
    return summary;
  } finally {
    if (locked) await client.query('SELECT pg_advisory_unlock(194723891, 91)').catch(() => undefined);
    client.release();
  }
}
