DO $$ BEGIN
  CREATE TYPE "audit_status_enum" AS ENUM ('draft', 'in_progress', 'ready', 'incomplete');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE "requirement_category_enum" AS ENUM ('documentation', 'repository', 'demo_video', 'pitch_deck', 'deployment', 'technical', 'team', 'additional');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE "checklist_status_enum" AS ENUM ('pending', 'completed');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE "verification_status_enum" AS ENUM ('unverified', 'passed', 'failed');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

CREATE TABLE IF NOT EXISTS "submission_audits" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "user_id" uuid NOT NULL REFERENCES "users"("id") ON DELETE cascade,
  "hackathon_id" uuid NOT NULL REFERENCES "hackathons"("id") ON DELETE cascade,
  "project_name" text NOT NULL,
  "repository_url" text,
  "status" "audit_status_enum" DEFAULT 'draft' NOT NULL,
  "readiness_score" integer DEFAULT 0 NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE INDEX IF NOT EXISTS "submission_audits_user_id_idx" ON "submission_audits" ("user_id");
CREATE INDEX IF NOT EXISTS "submission_audits_hackathon_id_idx" ON "submission_audits" ("hackathon_id");

CREATE TABLE IF NOT EXISTS "submission_requirements" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "audit_id" uuid NOT NULL REFERENCES "submission_audits"("id") ON DELETE cascade,
  "title" text NOT NULL,
  "description" text,
  "category" "requirement_category_enum" DEFAULT 'additional' NOT NULL,
  "is_mandatory" boolean DEFAULT true NOT NULL,
  "source_url" text,
  "source_excerpt" text,
  "extraction_status" text DEFAULT 'manual' NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE INDEX IF NOT EXISTS "submission_requirements_audit_id_idx" ON "submission_requirements" ("audit_id");

CREATE TABLE IF NOT EXISTS "submission_checklist_items" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "audit_id" uuid NOT NULL REFERENCES "submission_audits"("id") ON DELETE cascade,
  "requirement_id" uuid NOT NULL REFERENCES "submission_requirements"("id") ON DELETE cascade,
  "status" "checklist_status_enum" DEFAULT 'pending' NOT NULL,
  "verification_status" "verification_status_enum" DEFAULT 'unverified' NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE INDEX IF NOT EXISTS "submission_checklist_items_audit_id_idx" ON "submission_checklist_items" ("audit_id");
CREATE UNIQUE INDEX IF NOT EXISTS "submission_checklist_items_req_unique_idx" ON "submission_checklist_items" ("requirement_id");

CREATE TABLE IF NOT EXISTS "submission_evidence" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "audit_id" uuid NOT NULL REFERENCES "submission_audits"("id") ON DELETE cascade,
  "checklist_item_id" uuid NOT NULL REFERENCES "submission_checklist_items"("id") ON DELETE cascade,
  "evidence_type" text NOT NULL,
  "evidence_url" text NOT NULL,
  "verification_status" "verification_status_enum" DEFAULT 'unverified' NOT NULL,
  "verification_details" text,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE INDEX IF NOT EXISTS "submission_evidence_audit_id_idx" ON "submission_evidence" ("audit_id");
CREATE INDEX IF NOT EXISTS "submission_evidence_item_id_idx" ON "submission_evidence" ("checklist_item_id");
