DO $$ BEGIN
  CREATE TYPE "participation_status_enum" AS ENUM ('registered', 'participating', 'completed', 'withdrawn');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE "submission_status_enum" AS ENUM ('draft', 'submitted', 'finalist', 'winner');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

CREATE TABLE IF NOT EXISTS "hackathon_participations" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "user_id" uuid NOT NULL,
  "hackathon_id" uuid NOT NULL,
  "status" "participation_status_enum" DEFAULT 'registered' NOT NULL,
  "registered_at" timestamp with time zone DEFAULT now() NOT NULL,
  "participated_at" timestamp with time zone,
  "completed_at" timestamp with time zone,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS "hackathon_participations_user_hackathon_unique_idx" ON "hackathon_participations" ("user_id", "hackathon_id");
CREATE INDEX IF NOT EXISTS "hackathon_participations_user_id_idx" ON "hackathon_participations" ("user_id");
CREATE INDEX IF NOT EXISTS "hackathon_participations_registered_at_idx" ON "hackathon_participations" ("registered_at");

CREATE TABLE IF NOT EXISTS "project_submissions" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "user_id" uuid NOT NULL,
  "hackathon_id" uuid NOT NULL,
  "title" text NOT NULL,
  "description" text,
  "status" "submission_status_enum" DEFAULT 'submitted' NOT NULL,
  "technologies" text[] DEFAULT '{}'::text[] NOT NULL,
  "languages" text[] DEFAULT '{}'::text[] NOT NULL,
  "frameworks" text[] DEFAULT '{}'::text[] NOT NULL,
  "repo_url" text,
  "live_url" text,
  "award_title" text,
  "is_finalist" boolean DEFAULT false NOT NULL,
  "is_verified" boolean DEFAULT false NOT NULL,
  "submitted_at" timestamp with time zone DEFAULT now() NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);

ALTER TABLE "hackathon_participations" ADD CONSTRAINT "hackathon_participations_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE cascade;
ALTER TABLE "hackathon_participations" ADD CONSTRAINT "hackathon_participations_hackathon_id_hackathons_id_fk" FOREIGN KEY ("hackathon_id") REFERENCES "hackathons"("id") ON DELETE cascade;
ALTER TABLE "project_submissions" ADD CONSTRAINT "project_submissions_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE cascade;
ALTER TABLE "project_submissions" ADD CONSTRAINT "project_submissions_hackathon_id_hackathons_id_fk" FOREIGN KEY ("hackathon_id") REFERENCES "hackathons"("id") ON DELETE cascade;

CREATE INDEX IF NOT EXISTS "project_submissions_user_id_idx" ON "project_submissions" ("user_id");
CREATE INDEX IF NOT EXISTS "project_submissions_hackathon_id_idx" ON "project_submissions" ("hackathon_id");
CREATE INDEX IF NOT EXISTS "project_submissions_submitted_at_idx" ON "project_submissions" ("submitted_at");
