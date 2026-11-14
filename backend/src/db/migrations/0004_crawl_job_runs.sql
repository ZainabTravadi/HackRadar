CREATE TABLE "crawl_job_runs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"status" text DEFAULT 'running' NOT NULL,
	"started_at" timestamp with time zone DEFAULT now() NOT NULL,
	"completed_at" timestamp with time zone,
	"duration_ms" integer,
	"total_sources" integer DEFAULT 0 NOT NULL,
	"succeeded_sources" integer DEFAULT 0 NOT NULL,
	"failed_sources" integer DEFAULT 0 NOT NULL,
	"skipped_sources" integer DEFAULT 0 NOT NULL,
	"error_message" text
);
--> statement-breakpoint
CREATE INDEX "crawl_job_runs_started_at_idx" ON "crawl_job_runs" USING btree ("started_at");
--> statement-breakpoint
CREATE INDEX "crawl_job_runs_status_idx" ON "crawl_job_runs" USING btree ("status");
