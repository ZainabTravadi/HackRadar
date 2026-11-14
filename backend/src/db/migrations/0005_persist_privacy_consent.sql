ALTER TABLE "initiative_applications" ADD COLUMN "privacy_consent_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "initiative_applications" ADD COLUMN "privacy_policy_version" text;
