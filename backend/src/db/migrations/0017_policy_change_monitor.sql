DO $$ BEGIN
  CREATE TYPE "policy_severity_enum" AS ENUM ('critical', 'high', 'medium', 'low');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE "policy_change_type_enum" AS ENUM ('added', 'removed', 'modified');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE "policy_category_enum" AS ENUM ('registration_deadline', 'submission_deadline', 'eligibility', 'team_size', 'deliverables', 'judging_criteria', 'prize_distribution', 'schedule', 'participation_rules', 'general');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

CREATE TABLE IF NOT EXISTS "policy_snapshots" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "hackathon_id" uuid NOT NULL REFERENCES "hackathons"("id") ON DELETE cascade,
  "source_url" text NOT NULL,
  "content_hash" text NOT NULL,
  "normalized_fields" text DEFAULT '{}' NOT NULL,
  "is_verified" boolean DEFAULT true NOT NULL,
  "captured_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE INDEX IF NOT EXISTS "policy_snapshots_hackathon_id_idx" ON "policy_snapshots" ("hackathon_id");
CREATE UNIQUE INDEX IF NOT EXISTS "policy_snapshots_hackathon_hash_unique_idx" ON "policy_snapshots" ("hackathon_id", "content_hash");

CREATE TABLE IF NOT EXISTS "policy_changes" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "hackathon_id" uuid NOT NULL REFERENCES "hackathons"("id") ON DELETE cascade,
  "snapshot_id" uuid NOT NULL REFERENCES "policy_snapshots"("id") ON DELETE cascade,
  "category" "policy_category_enum" DEFAULT 'general' NOT NULL,
  "change_type" "policy_change_type_enum" NOT NULL,
  "severity" "policy_severity_enum" DEFAULT 'low' NOT NULL,
  "field_key" text NOT NULL,
  "previous_value" text,
  "updated_value" text,
  "source_url" text NOT NULL,
  "detected_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE INDEX IF NOT EXISTS "policy_changes_hackathon_id_idx" ON "policy_changes" ("hackathon_id");
CREATE INDEX IF NOT EXISTS "policy_changes_severity_idx" ON "policy_changes" ("severity");
CREATE INDEX IF NOT EXISTS "policy_changes_detected_at_idx" ON "policy_changes" ("detected_at");

CREATE TABLE IF NOT EXISTS "policy_subscriptions" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "user_id" uuid NOT NULL REFERENCES "users"("id") ON DELETE cascade,
  "hackathon_id" uuid NOT NULL REFERENCES "hackathons"("id") ON DELETE cascade,
  "min_severity" "policy_severity_enum" DEFAULT 'medium' NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS "policy_subscriptions_user_hackathon_unique_idx" ON "policy_subscriptions" ("user_id", "hackathon_id");
CREATE INDEX IF NOT EXISTS "policy_subscriptions_user_id_idx" ON "policy_subscriptions" ("user_id");
