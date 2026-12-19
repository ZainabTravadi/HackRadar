DO $$ BEGIN
  CREATE TYPE "experience_level_enum" AS ENUM ('beginner', 'intermediate', 'advanced', 'expert');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE "participation_mode_enum" AS ENUM ('online', 'in_person', 'hybrid', 'flexible');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE "availability_enum" AS ENUM ('full_time', 'part_time', 'weekends', 'flexible');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE "invitation_status_enum" AS ENUM ('pending', 'accepted', 'declined', 'cancelled', 'expired');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE "team_member_role_enum" AS ENUM ('owner', 'member');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

CREATE TABLE IF NOT EXISTS "users" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "email" text NOT NULL UNIQUE,
  "password_hash" text NOT NULL,
  "display_name" text NOT NULL,
  "avatar_url" text,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS "users_email_unique_idx" ON "users" ("email");

CREATE TABLE IF NOT EXISTS "developer_profiles" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "user_id" uuid NOT NULL UNIQUE REFERENCES "users"("id") ON DELETE cascade,
  "display_name" text NOT NULL,
  "bio" text,
  "avatar_url" text,
  "languages" text[] DEFAULT '{}'::text[] NOT NULL,
  "frameworks" text[] DEFAULT '{}'::text[] NOT NULL,
  "databases" text[] DEFAULT '{}'::text[] NOT NULL,
  "tools" text[] DEFAULT '{}'::text[] NOT NULL,
  "domains" text[] DEFAULT '{}'::text[] NOT NULL,
  "experience_level" "experience_level_enum" DEFAULT 'intermediate' NOT NULL,
  "preferred_roles" text[] DEFAULT '{}'::text[] NOT NULL,
  "collaboration_style" text,
  "availability" "availability_enum" DEFAULT 'flexible' NOT NULL,
  "participation_mode" "participation_mode_enum" DEFAULT 'flexible' NOT NULL,
  "github_username" text,
  "github_url" text,
  "github_summary" text,
  "is_public" boolean DEFAULT true NOT NULL,
  "open_to_matching" boolean DEFAULT true NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS "developer_profiles_user_id_unique_idx" ON "developer_profiles" ("user_id");
CREATE INDEX IF NOT EXISTS "developer_profiles_matching_idx" ON "developer_profiles" ("is_public", "open_to_matching");
CREATE INDEX IF NOT EXISTS "developer_profiles_experience_idx" ON "developer_profiles" ("experience_level");

CREATE TABLE IF NOT EXISTS "teams" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "hackathon_id" uuid NOT NULL REFERENCES "hackathons"("id") ON DELETE cascade,
  "owner_id" uuid NOT NULL REFERENCES "users"("id") ON DELETE cascade,
  "name" text NOT NULL,
  "description" text,
  "objectives" text,
  "target_size" integer DEFAULT 4 NOT NULL CHECK ("target_size" >= 2 AND "target_size" <= 10),
  "required_roles" text[] DEFAULT '{}'::text[] NOT NULL,
  "required_skills" text[] DEFAULT '{}'::text[] NOT NULL,
  "is_open" boolean DEFAULT true NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE INDEX IF NOT EXISTS "teams_hackathon_id_idx" ON "teams" ("hackathon_id");
CREATE INDEX IF NOT EXISTS "teams_owner_id_idx" ON "teams" ("owner_id");

CREATE TABLE IF NOT EXISTS "team_members" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "team_id" uuid NOT NULL REFERENCES "teams"("id") ON DELETE cascade,
  "hackathon_id" uuid NOT NULL REFERENCES "hackathons"("id") ON DELETE cascade,
  "user_id" uuid NOT NULL REFERENCES "users"("id") ON DELETE cascade,
  "role" "team_member_role_enum" DEFAULT 'member' NOT NULL,
  "joined_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS "team_members_team_user_unique_idx" ON "team_members" ("team_id", "user_id");
CREATE UNIQUE INDEX IF NOT EXISTS "team_members_hackathon_user_unique_idx" ON "team_members" ("hackathon_id", "user_id");
CREATE INDEX IF NOT EXISTS "team_members_team_id_idx" ON "team_members" ("team_id");
CREATE INDEX IF NOT EXISTS "team_members_user_id_idx" ON "team_members" ("user_id");

CREATE TABLE IF NOT EXISTS "team_invitations" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "team_id" uuid NOT NULL REFERENCES "teams"("id") ON DELETE cascade,
  "hackathon_id" uuid NOT NULL REFERENCES "hackathons"("id") ON DELETE cascade,
  "sender_id" uuid NOT NULL REFERENCES "users"("id") ON DELETE cascade,
  "recipient_id" uuid NOT NULL REFERENCES "users"("id") ON DELETE cascade,
  "message" text,
  "status" "invitation_status_enum" DEFAULT 'pending' NOT NULL,
  "expires_at" timestamp with time zone NOT NULL,
  "responded_at" timestamp with time zone,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE INDEX IF NOT EXISTS "team_invitations_team_id_idx" ON "team_invitations" ("team_id");
CREATE INDEX IF NOT EXISTS "team_invitations_recipient_id_idx" ON "team_invitations" ("recipient_id");
CREATE INDEX IF NOT EXISTS "team_invitations_sender_id_idx" ON "team_invitations" ("sender_id");
CREATE INDEX IF NOT EXISTS "team_invitations_status_idx" ON "team_invitations" ("status");
CREATE UNIQUE INDEX IF NOT EXISTS "team_invitations_pending_unique_idx" ON "team_invitations" ("team_id", "recipient_id") WHERE "status" = 'pending';

CREATE TABLE IF NOT EXISTS "blocked_users" (
  "blocker_id" uuid NOT NULL REFERENCES "users"("id") ON DELETE cascade,
  "blocked_id" uuid NOT NULL REFERENCES "users"("id") ON DELETE cascade,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  PRIMARY KEY ("blocker_id", "blocked_id")
);
