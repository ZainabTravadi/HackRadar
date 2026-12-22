DO $$ BEGIN
  CREATE TYPE "skill_category_enum" AS ENUM ('language', 'framework', 'database', 'cloud', 'ai_ml', 'devops', 'tool', 'other');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE "skill_proficiency_enum" AS ENUM ('beginner', 'intermediate', 'advanced');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE "skill_evidence_source_enum" AS ENUM ('declared', 'project_verified', 'github_imported');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE "roadmap_status_enum" AS ENUM ('active', 'completed', 'archived');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE "milestone_status_enum" AS ENUM ('not_started', 'in_progress', 'completed');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

CREATE TABLE IF NOT EXISTS "user_skills" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "user_id" uuid NOT NULL REFERENCES "users"("id") ON DELETE cascade,
  "skill_name" text NOT NULL,
  "category" "skill_category_enum" DEFAULT 'other' NOT NULL,
  "proficiency_level" "skill_proficiency_enum" DEFAULT 'beginner' NOT NULL,
  "evidence_source" "skill_evidence_source_enum" DEFAULT 'declared' NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE INDEX IF NOT EXISTS "user_skills_user_id_idx" ON "user_skills" ("user_id");
CREATE UNIQUE INDEX IF NOT EXISTS "user_skills_user_skill_unique_idx" ON "user_skills" ("user_id", "skill_name");

CREATE TABLE IF NOT EXISTS "skill_gap_analyses" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "user_id" uuid NOT NULL REFERENCES "users"("id") ON DELETE cascade,
  "target_type" text NOT NULL,
  "target_id" text,
  "target_label" text NOT NULL,
  "matched_skills" text DEFAULT '[]' NOT NULL,
  "missing_skills" text DEFAULT '[]' NOT NULL,
  "partial_skills" text DEFAULT '[]' NOT NULL,
  "analysis_metadata" text DEFAULT '{}' NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE INDEX IF NOT EXISTS "skill_gap_analyses_user_id_idx" ON "skill_gap_analyses" ("user_id");
CREATE INDEX IF NOT EXISTS "skill_gap_analyses_created_at_idx" ON "skill_gap_analyses" ("created_at");

CREATE TABLE IF NOT EXISTS "learning_roadmaps" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "user_id" uuid NOT NULL REFERENCES "users"("id") ON DELETE cascade,
  "analysis_id" uuid REFERENCES "skill_gap_analyses"("id") ON DELETE set null,
  "title" text NOT NULL,
  "description" text,
  "target_goal" text NOT NULL,
  "status" "roadmap_status_enum" DEFAULT 'active' NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE INDEX IF NOT EXISTS "learning_roadmaps_user_id_idx" ON "learning_roadmaps" ("user_id");
CREATE INDEX IF NOT EXISTS "learning_roadmaps_status_idx" ON "learning_roadmaps" ("status");

CREATE TABLE IF NOT EXISTS "roadmap_milestones" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "roadmap_id" uuid NOT NULL REFERENCES "learning_roadmaps"("id") ON DELETE cascade,
  "title" text NOT NULL,
  "description" text,
  "phase" text NOT NULL,
  "topics" text[] DEFAULT '{}'::text[] NOT NULL,
  "exercises" text[] DEFAULT '{}'::text[] NOT NULL,
  "estimated_duration" text DEFAULT '2 hours' NOT NULL,
  "order_index" integer DEFAULT 0 NOT NULL,
  "status" "milestone_status_enum" DEFAULT 'not_started' NOT NULL,
  "resources" text DEFAULT '[]' NOT NULL,
  "completion_criteria" text,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE INDEX IF NOT EXISTS "roadmap_milestones_roadmap_id_idx" ON "roadmap_milestones" ("roadmap_id");
CREATE INDEX IF NOT EXISTS "roadmap_milestones_order_idx" ON "roadmap_milestones" ("roadmap_id", "order_index");
