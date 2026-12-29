CREATE TYPE "public"."mentoring_format_enum" AS ENUM('video_call', 'audio_call', 'text_chat', 'async_review', 'in_person', 'flexible');--> statement-breakpoint
CREATE TYPE "public"."mentorship_request_status_enum" AS ENUM('pending', 'proposed', 'accepted', 'declined', 'cancelled');--> statement-breakpoint
CREATE TYPE "public"."mentorship_reviewer_role_enum" AS ENUM('participant', 'mentor');--> statement-breakpoint
CREATE TYPE "public"."mentorship_session_status_enum" AS ENUM('scheduled', 'rescheduled', 'completed', 'cancelled');--> statement-breakpoint
CREATE TYPE "public"."mentorship_stage_enum" AS ENUM('ideation', 'design', 'prototype', 'mvp', 'deployment', 'scaling');--> statement-breakpoint
CREATE TYPE "public"."mentorship_urgency_enum" AS ENUM('low', 'medium', 'high', 'critical');--> statement-breakpoint
CREATE TABLE "mentor_profiles" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"display_name" text NOT NULL,
	"headline" text,
	"bio" text,
	"technical_skills" text[] DEFAULT '{}'::text[] NOT NULL,
	"expertise_areas" text[] DEFAULT '{}'::text[] NOT NULL,
	"domains" text[] DEFAULT '{}'::text[] NOT NULL,
	"preferred_topics" text[] DEFAULT '{}'::text[] NOT NULL,
	"experience_level" "experience_level_enum" DEFAULT 'intermediate' NOT NULL,
	"programming_languages" text[] DEFAULT '{}'::text[] NOT NULL,
	"tech_stacks" text[] DEFAULT '{}'::text[] NOT NULL,
	"mentoring_format" "mentoring_format_enum" DEFAULT 'flexible' NOT NULL,
	"spoken_languages" text[] DEFAULT '{}'::text[] NOT NULL,
	"timezone" text DEFAULT 'UTC' NOT NULL,
	"availability_slots" text DEFAULT '[]' NOT NULL,
	"max_capacity" integer DEFAULT 3 NOT NULL,
	"is_accepting_requests" boolean DEFAULT true NOT NULL,
	"is_public" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "mentor_profiles_user_id_unique" UNIQUE("user_id"),
	CONSTRAINT "mentor_profiles_max_capacity_check" CHECK ("mentor_profiles"."max_capacity" >= 1 AND "mentor_profiles"."max_capacity" <= 50)
);
--> statement-breakpoint
CREATE TABLE "mentorship_feedback" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"session_id" uuid NOT NULL,
	"reviewer_id" uuid NOT NULL,
	"reviewee_id" uuid NOT NULL,
	"reviewer_role" "mentorship_reviewer_role_enum" NOT NULL,
	"technical_relevance" integer NOT NULL,
	"communication_quality" integer NOT NULL,
	"helpfulness" integer NOT NULL,
	"practical_recommendations" integer NOT NULL,
	"overall_rating" integer NOT NULL,
	"comment" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "mentorship_feedback_no_self_check" CHECK ("mentorship_feedback"."reviewer_id" <> "mentorship_feedback"."reviewee_id"),
	CONSTRAINT "mentorship_feedback_ratings_check" CHECK ("mentorship_feedback"."technical_relevance" BETWEEN 1 AND 5 AND "mentorship_feedback"."communication_quality" BETWEEN 1 AND 5 AND "mentorship_feedback"."helpfulness" BETWEEN 1 AND 5 AND "mentorship_feedback"."practical_recommendations" BETWEEN 1 AND 5 AND "mentorship_feedback"."overall_rating" BETWEEN 1 AND 5)
);
--> statement-breakpoint
CREATE TABLE "mentorship_requests" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"mentor_user_id" uuid NOT NULL,
	"participant_user_id" uuid NOT NULL,
	"requirement_id" uuid,
	"hackathon_id" uuid,
	"team_id" uuid,
	"challenge_description" text NOT NULL,
	"preferred_slots" text DEFAULT '[]' NOT NULL,
	"proposed_slots" text DEFAULT '[]' NOT NULL,
	"selected_slot" text,
	"format" "mentoring_format_enum" DEFAULT 'flexible' NOT NULL,
	"status" "mentorship_request_status_enum" DEFAULT 'pending' NOT NULL,
	"mentor_response_note" text,
	"share_project_context" boolean DEFAULT false NOT NULL,
	"responded_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "mentorship_requests_no_self_check" CHECK ("mentorship_requests"."mentor_user_id" <> "mentorship_requests"."participant_user_id")
);
--> statement-breakpoint
CREATE TABLE "mentorship_requirements" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"hackathon_id" uuid,
	"team_id" uuid,
	"project_idea" text NOT NULL,
	"technical_challenges" text NOT NULL,
	"required_technologies" text[] DEFAULT '{}'::text[] NOT NULL,
	"learning_objectives" text[] DEFAULT '{}'::text[] NOT NULL,
	"preferred_topics" text[] DEFAULT '{}'::text[] NOT NULL,
	"development_stage" "mentorship_stage_enum" DEFAULT 'prototype' NOT NULL,
	"urgency" "mentorship_urgency_enum" DEFAULT 'medium' NOT NULL,
	"preferred_format" "mentoring_format_enum" DEFAULT 'flexible' NOT NULL,
	"spoken_languages" text[] DEFAULT '{}'::text[] NOT NULL,
	"preferred_time_slots" text DEFAULT '[]' NOT NULL,
	"share_project_context" boolean DEFAULT false NOT NULL,
	"is_resolved" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "mentorship_sessions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"request_id" uuid NOT NULL,
	"mentor_user_id" uuid NOT NULL,
	"participant_user_id" uuid NOT NULL,
	"hackathon_id" uuid,
	"team_id" uuid,
	"title" text NOT NULL,
	"scheduled_start" timestamp with time zone NOT NULL,
	"scheduled_end" timestamp with time zone NOT NULL,
	"format" "mentoring_format_enum" DEFAULT 'flexible' NOT NULL,
	"status" "mentorship_session_status_enum" DEFAULT 'scheduled' NOT NULL,
	"meeting_link" text,
	"agenda" text DEFAULT '' NOT NULL,
	"technical_questions" text DEFAULT '[]' NOT NULL,
	"reference_links" text DEFAULT '[]' NOT NULL,
	"mentor_recommendations" text DEFAULT '' NOT NULL,
	"action_items" text DEFAULT '[]' NOT NULL,
	"session_notes" text DEFAULT '' NOT NULL,
	"completed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "mentorship_sessions_request_id_unique" UNIQUE("request_id"),
	CONSTRAINT "mentorship_sessions_time_order_check" CHECK ("mentorship_sessions"."scheduled_end" > "mentorship_sessions"."scheduled_start")
);
--> statement-breakpoint
ALTER TABLE "mentor_profiles" ADD CONSTRAINT "mentor_profiles_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "mentorship_feedback" ADD CONSTRAINT "mentorship_feedback_session_id_mentorship_sessions_id_fk" FOREIGN KEY ("session_id") REFERENCES "public"."mentorship_sessions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "mentorship_feedback" ADD CONSTRAINT "mentorship_feedback_reviewer_id_users_id_fk" FOREIGN KEY ("reviewer_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "mentorship_feedback" ADD CONSTRAINT "mentorship_feedback_reviewee_id_users_id_fk" FOREIGN KEY ("reviewee_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "mentorship_requests" ADD CONSTRAINT "mentorship_requests_mentor_user_id_users_id_fk" FOREIGN KEY ("mentor_user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "mentorship_requests" ADD CONSTRAINT "mentorship_requests_participant_user_id_users_id_fk" FOREIGN KEY ("participant_user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "mentorship_requests" ADD CONSTRAINT "mentorship_requests_requirement_id_mentorship_requirements_id_fk" FOREIGN KEY ("requirement_id") REFERENCES "public"."mentorship_requirements"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "mentorship_requests" ADD CONSTRAINT "mentorship_requests_hackathon_id_hackathons_id_fk" FOREIGN KEY ("hackathon_id") REFERENCES "public"."hackathons"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "mentorship_requests" ADD CONSTRAINT "mentorship_requests_team_id_teams_id_fk" FOREIGN KEY ("team_id") REFERENCES "public"."teams"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "mentorship_requirements" ADD CONSTRAINT "mentorship_requirements_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "mentorship_requirements" ADD CONSTRAINT "mentorship_requirements_hackathon_id_hackathons_id_fk" FOREIGN KEY ("hackathon_id") REFERENCES "public"."hackathons"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "mentorship_requirements" ADD CONSTRAINT "mentorship_requirements_team_id_teams_id_fk" FOREIGN KEY ("team_id") REFERENCES "public"."teams"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "mentorship_sessions" ADD CONSTRAINT "mentorship_sessions_request_id_mentorship_requests_id_fk" FOREIGN KEY ("request_id") REFERENCES "public"."mentorship_requests"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "mentorship_sessions" ADD CONSTRAINT "mentorship_sessions_mentor_user_id_users_id_fk" FOREIGN KEY ("mentor_user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "mentorship_sessions" ADD CONSTRAINT "mentorship_sessions_participant_user_id_users_id_fk" FOREIGN KEY ("participant_user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "mentorship_sessions" ADD CONSTRAINT "mentorship_sessions_hackathon_id_hackathons_id_fk" FOREIGN KEY ("hackathon_id") REFERENCES "public"."hackathons"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "mentorship_sessions" ADD CONSTRAINT "mentorship_sessions_team_id_teams_id_fk" FOREIGN KEY ("team_id") REFERENCES "public"."teams"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "mentor_profiles_user_id_unique_idx" ON "mentor_profiles" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "mentor_profiles_discovery_idx" ON "mentor_profiles" USING btree ("is_public","is_accepting_requests");--> statement-breakpoint
CREATE INDEX "mentor_profiles_experience_idx" ON "mentor_profiles" USING btree ("experience_level");--> statement-breakpoint
CREATE UNIQUE INDEX "mentorship_feedback_session_reviewer_unique_idx" ON "mentorship_feedback" USING btree ("session_id","reviewer_id");--> statement-breakpoint
CREATE INDEX "mentorship_feedback_reviewee_id_idx" ON "mentorship_feedback" USING btree ("reviewee_id");--> statement-breakpoint
CREATE INDEX "mentorship_requests_mentor_user_id_idx" ON "mentorship_requests" USING btree ("mentor_user_id");--> statement-breakpoint
CREATE INDEX "mentorship_requests_participant_user_id_idx" ON "mentorship_requests" USING btree ("participant_user_id");--> statement-breakpoint
CREATE INDEX "mentorship_requests_status_idx" ON "mentorship_requests" USING btree ("status");--> statement-breakpoint
CREATE UNIQUE INDEX "mentorship_requests_active_req_unique_idx" ON "mentorship_requests" USING btree ("mentor_user_id","participant_user_id","requirement_id") WHERE "mentorship_requests"."status" IN ('pending', 'proposed');--> statement-breakpoint
CREATE INDEX "mentorship_requirements_user_id_idx" ON "mentorship_requirements" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "mentorship_requirements_hackathon_id_idx" ON "mentorship_requirements" USING btree ("hackathon_id");--> statement-breakpoint
CREATE INDEX "mentorship_requirements_team_id_idx" ON "mentorship_requirements" USING btree ("team_id");--> statement-breakpoint
CREATE INDEX "mentorship_sessions_mentor_time_idx" ON "mentorship_sessions" USING btree ("mentor_user_id","scheduled_start","scheduled_end");--> statement-breakpoint
CREATE INDEX "mentorship_sessions_participant_time_idx" ON "mentorship_sessions" USING btree ("participant_user_id","scheduled_start","scheduled_end");--> statement-breakpoint
CREATE INDEX "mentorship_sessions_status_idx" ON "mentorship_sessions" USING btree ("status");