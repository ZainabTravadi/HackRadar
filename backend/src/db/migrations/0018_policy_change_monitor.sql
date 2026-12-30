CREATE TYPE "public"."policy_category_enum" AS ENUM('registration_deadline', 'submission_deadline', 'eligibility', 'team_size', 'deliverables', 'judging_criteria', 'prize_distribution', 'schedule', 'participation_rules', 'general');--> statement-breakpoint
CREATE TYPE "public"."policy_change_type_enum" AS ENUM('added', 'removed', 'modified');--> statement-breakpoint
CREATE TYPE "public"."policy_severity_enum" AS ENUM('critical', 'high', 'medium', 'low');--> statement-breakpoint
CREATE TABLE "policy_changes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"hackathon_id" uuid NOT NULL,
	"snapshot_id" uuid NOT NULL,
	"category" "policy_category_enum" DEFAULT 'general' NOT NULL,
	"change_type" "policy_change_type_enum" NOT NULL,
	"severity" "policy_severity_enum" DEFAULT 'low' NOT NULL,
	"field_key" text NOT NULL,
	"previous_value" text,
	"updated_value" text,
	"source_url" text NOT NULL,
	"detected_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "policy_snapshots" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"hackathon_id" uuid NOT NULL,
	"source_url" text NOT NULL,
	"content_hash" text NOT NULL,
	"normalized_fields" text DEFAULT '{}' NOT NULL,
	"is_verified" boolean DEFAULT true NOT NULL,
	"captured_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "policy_subscriptions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"hackathon_id" uuid NOT NULL,
	"min_severity" "policy_severity_enum" DEFAULT 'medium' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "policy_changes" ADD CONSTRAINT "policy_changes_hackathon_id_hackathons_id_fk" FOREIGN KEY ("hackathon_id") REFERENCES "public"."hackathons"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "policy_changes" ADD CONSTRAINT "policy_changes_snapshot_id_policy_snapshots_id_fk" FOREIGN KEY ("snapshot_id") REFERENCES "public"."policy_snapshots"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "policy_snapshots" ADD CONSTRAINT "policy_snapshots_hackathon_id_hackathons_id_fk" FOREIGN KEY ("hackathon_id") REFERENCES "public"."hackathons"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "policy_subscriptions" ADD CONSTRAINT "policy_subscriptions_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "policy_subscriptions" ADD CONSTRAINT "policy_subscriptions_hackathon_id_hackathons_id_fk" FOREIGN KEY ("hackathon_id") REFERENCES "public"."hackathons"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "policy_changes_hackathon_id_idx" ON "policy_changes" USING btree ("hackathon_id");--> statement-breakpoint
CREATE INDEX "policy_changes_severity_idx" ON "policy_changes" USING btree ("severity");--> statement-breakpoint
CREATE INDEX "policy_changes_detected_at_idx" ON "policy_changes" USING btree ("detected_at");--> statement-breakpoint
CREATE INDEX "policy_snapshots_hackathon_id_idx" ON "policy_snapshots" USING btree ("hackathon_id");--> statement-breakpoint
CREATE UNIQUE INDEX "policy_snapshots_hackathon_hash_unique_idx" ON "policy_snapshots" USING btree ("hackathon_id","content_hash");--> statement-breakpoint
CREATE UNIQUE INDEX "policy_subscriptions_user_hackathon_unique_idx" ON "policy_subscriptions" USING btree ("user_id","hackathon_id");--> statement-breakpoint
CREATE INDEX "policy_subscriptions_user_id_idx" ON "policy_subscriptions" USING btree ("user_id");