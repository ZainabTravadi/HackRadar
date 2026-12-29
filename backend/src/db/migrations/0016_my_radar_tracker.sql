CREATE TYPE "public"."tracked_priority_enum" AS ENUM('low', 'medium', 'high');--> statement-breakpoint
CREATE TYPE "public"."tracked_stage_enum" AS ENUM('saved', 'registered', 'participating', 'completed', 'withdrawn');--> statement-breakpoint
CREATE TABLE "tracked_hackathons" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"hackathon_id" uuid NOT NULL,
	"stage" "tracked_stage_enum" DEFAULT 'saved' NOT NULL,
	"priority" "tracked_priority_enum" DEFAULT 'medium' NOT NULL,
	"notes" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "tracked_hackathons" ADD CONSTRAINT "tracked_hackathons_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tracked_hackathons" ADD CONSTRAINT "tracked_hackathons_hackathon_id_hackathons_id_fk" FOREIGN KEY ("hackathon_id") REFERENCES "public"."hackathons"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "tracked_hackathons_user_hackathon_unique_idx" ON "tracked_hackathons" USING btree ("user_id","hackathon_id");--> statement-breakpoint
CREATE INDEX "tracked_hackathons_user_id_idx" ON "tracked_hackathons" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "tracked_hackathons_user_stage_idx" ON "tracked_hackathons" USING btree ("user_id","stage");