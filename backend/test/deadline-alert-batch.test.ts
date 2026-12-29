import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import test from 'node:test';
import { Pool } from 'pg';
import * as db from '../src/db';
import { runDeadlineAlertBatch } from '../src/services/deadlineAlerts';
import * as smtp from '../src/services/smtp';

const connectionString = process.env.HACKRADAR_TEST_DATABASE_URL;

test('sends one alert per distinct upcoming milestone time', { skip: !connectionString }, async (t) => {
  // Keep all worker queries in the same temporary schema, isolated from application tables.
  const pool = new Pool({ connectionString, max: 1, options: '-c search_path=pg_temp' });
  t.after(() => pool.end());
  t.mock.method(db, 'getPool', () => pool);
  const messages: { subject: string; text: string }[] = [];
  t.mock.method(smtp, 'sendSmtpMail', async (mail: typeof messages[number]) => {
    messages.push(mail);
  });
  const env = process.env;
  process.env = { ...env, API_PUBLIC_URL: 'https://api.example.test', NOTIFICATION_TOKEN_SECRET: 'x'.repeat(32) };
  t.after(() => { process.env = env; });

  await pool.query(`
    CREATE TEMP TABLE hackathons (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(), title text, source_url text, is_duplicate boolean DEFAULT false,
      source text, mode text, description text, organizer_name text, themes text[], country_code text, location text,
      start_date timestamptz, registration_deadline timestamptz, submission_deadline timestamptz, end_date timestamptz
    )
  `);
  const migration = readFileSync(resolve(__dirname, '../src/db/migrations/0009_deadline_notifications.sql'), 'utf8');
  await pool.query(migration.replaceAll('CREATE TABLE IF NOT EXISTS', 'CREATE TEMP TABLE'));
  await pool.query(`
    INSERT INTO notification_subscriptions (email, verified_at, days_before)
    VALUES ('alerts@example.test', now(), 3);
    INSERT INTO hackathons (title, registration_deadline, submission_deadline, end_date) VALUES
      ('All three', '2030-06-17Z', '2030-06-16Z', '2030-06-18Z'),
      ('End only', '2030-06-14Z', NULL, '2030-06-16 12:00Z'),
      ('Shared', NULL, '2030-06-17 12:00Z', '2030-06-17 12:00Z'),
      ('Ended', '2030-06-17Z', NULL, '2030-06-14Z'),
      ('Outside window', NULL, '2030-06-15Z', '2030-06-18 00:00:01Z'),
      ('Missing', NULL, NULL, NULL)
  `);

  const now = new Date('2030-06-15T00:00:00Z');
  assert.deepEqual(await runDeadlineAlertBatch(now), { sent: 5, failed: 0, skipped: 0 });
  assert.deepEqual(messages.map(({ subject }) => subject), [
    'Submission deadline approaching: All three',
    'Event end approaching: End only',
    'Registration deadline approaching: All three',
    'Submission deadline and event end approaching: Shared',
    'Event end approaching: All three',
  ]);
  assert.match(messages[1].text, /event end for End only is approaching/);
  assert.match(messages[3].text, /submission deadline and event end for Shared are approaching/);
  assert.deepEqual(await runDeadlineAlertBatch(now), { sent: 0, failed: 0, skipped: 5 });
  assert.equal(messages.length, 5);

  // Exercise the actual PostgreSQL predicates, including lifecycle parameters.
  await pool.query('DELETE FROM notification_deliveries');
  await pool.query('DELETE FROM notification_subscriptions');
  await pool.query('DELETE FROM hackathons');
  for (const [literal, decoy] of [['A%B', 'AXXB'], ['A_B', 'AXB'], ['A\\B', 'AB'], ['ordinary', 'unrelated']]) {
    for (const field of ['query', 'theme', 'country']) {
      await pool.query('DELETE FROM notification_deliveries');
      await pool.query('DELETE FROM notification_subscriptions');
      await pool.query('DELETE FROM hackathons');
      messages.length = 0;
      await pool.query('INSERT INTO notification_subscriptions (email, verified_at, days_before, filters) VALUES ($1, now(), 3, $2::jsonb)',
        ['alerts@example.test', JSON.stringify({ [field]: literal, status: 'Closing Soon' })]);
      for (const [label, value] of [['literal', literal], ['decoy', decoy]]) {
        await pool.query('INSERT INTO hackathons (title, description, themes, country_code, registration_deadline) VALUES ($1, $2, $3, $4, $5)',
          [label, field === 'query' ? 'prefix ' + value + ' suffix' : '', field === 'theme' ? [value] : [], field === 'country' ? value : null, '2030-06-16Z']);
      }
      assert.deepEqual(await runDeadlineAlertBatch(now), { sent: 1, failed: 0, skipped: 0 }, field + ': ' + literal);
      assert.equal(messages[0].subject, 'Registration deadline approaching: literal');
    }
  }

  await pool.query('DELETE FROM notification_deliveries');
  await pool.query('DELETE FROM notification_subscriptions');
  await pool.query('DELETE FROM hackathons');
  messages.length = 0;
  await pool.query('INSERT INTO notification_subscriptions (email, verified_at, days_before, filters) VALUES ($1, now(), 3, $2::jsonb)',
    ['alerts@example.test', JSON.stringify({ platform: 'devpost' })]);
  await pool.query(`
    INSERT INTO hackathons (title, source, registration_deadline) VALUES
      ('Devpost match', 'devpost', '2030-06-16Z'),
      ('MLH decoy', 'mlh', '2030-06-16Z')
  `);
  assert.deepEqual(await runDeadlineAlertBatch(now), { sent: 1, failed: 0, skipped: 0 });
  assert.equal(messages[0].subject, 'Registration deadline approaching: Devpost match');
});
