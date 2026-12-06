CREATE TABLE IF NOT EXISTS notification_subscriptions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email text NOT NULL,
  filters jsonb NOT NULL DEFAULT '{}'::jsonb,
  days_before integer NOT NULL DEFAULT 3 CHECK (days_before IN (1, 3, 7)),
  verification_token_hash text UNIQUE,
  verified_at timestamptz,
  enabled boolean NOT NULL DEFAULT true,
  unsubscribe_token_version integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS notification_subscriptions_email_unique_idx ON notification_subscriptions (email);
CREATE INDEX IF NOT EXISTS notification_subscriptions_active_idx
  ON notification_subscriptions (verified_at, enabled)
  WHERE verified_at IS NOT NULL AND enabled = true;
CREATE INDEX IF NOT EXISTS notification_subscriptions_pending_updated_idx
  ON notification_subscriptions (updated_at)
  WHERE verified_at IS NULL AND enabled = true;

CREATE TABLE IF NOT EXISTS notification_deliveries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  subscription_id uuid NOT NULL REFERENCES notification_subscriptions(id) ON DELETE CASCADE,
  hackathon_id uuid NOT NULL REFERENCES hackathons(id) ON DELETE CASCADE,
  deadline_at timestamptz NOT NULL,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'sent', 'failed')),
  attempted_at timestamptz,
  sent_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (subscription_id, hackathon_id, deadline_at)
);
CREATE INDEX IF NOT EXISTS notification_deliveries_pending_idx ON notification_deliveries (status, attempted_at);
