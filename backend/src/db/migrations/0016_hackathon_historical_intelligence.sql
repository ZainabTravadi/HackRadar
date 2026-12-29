DO $$ BEGIN
  CREATE TYPE "outcome_type_enum" AS ENUM ('winner', 'finalist', 'honorable_mention', 'track_winner');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

CREATE TABLE IF NOT EXISTS "hackathon_editions" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "parent_hackathon_id" uuid NOT NULL REFERENCES "hackathons"("id") ON DELETE cascade,
  "edition_name" text NOT NULL,
  "year" integer NOT NULL,
  "start_date" timestamp with time zone,
  "end_date" timestamp with time zone,
  "location" text,
  "format" "mode_enum" DEFAULT 'unknown' NOT NULL,
  "themes" text[] DEFAULT '{}'::text[] NOT NULL,
  "prize_amount" real,
  "prize_currency" text,
  "source_url" text,
  "is_verified" boolean DEFAULT false NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE INDEX IF NOT EXISTS "hackathon_editions_parent_id_idx" ON "hackathon_editions" ("parent_hackathon_id");
CREATE UNIQUE INDEX IF NOT EXISTS "hackathon_editions_parent_year_name_unique_idx" ON "hackathon_editions" ("parent_hackathon_id", "year", "edition_name");

CREATE TABLE IF NOT EXISTS "historical_outcomes" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "edition_id" uuid NOT NULL REFERENCES "hackathon_editions"("id") ON DELETE cascade,
  "project_title" text NOT NULL,
  "project_description" text,
  "outcome_type" "outcome_type_enum" DEFAULT 'finalist' NOT NULL,
  "award_category" text,
  "team_name" text,
  "technologies" text[] DEFAULT '{}'::text[] NOT NULL,
  "repo_url" text,
  "announcement_url" text,
  "is_verified" boolean DEFAULT false NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE INDEX IF NOT EXISTS "historical_outcomes_edition_id_idx" ON "historical_outcomes" ("edition_id");

CREATE TABLE IF NOT EXISTS "historical_sponsors" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "edition_id" uuid NOT NULL REFERENCES "hackathon_editions"("id") ON DELETE cascade,
  "sponsor_name" text NOT NULL,
  "sponsor_category" text,
  "challenge_track" text,
  "source_url" text,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE INDEX IF NOT EXISTS "historical_sponsors_edition_id_idx" ON "historical_sponsors" ("edition_id");
