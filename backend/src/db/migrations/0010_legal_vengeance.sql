-- 0002 used an inline reference, so fresh installs have PostgreSQL's default name.
ALTER TABLE "fellowship_contributions" DROP CONSTRAINT IF EXISTS "fellowship_contributions_application_id_fkey";
--> statement-breakpoint
ALTER TABLE "fellowship_contributions" DROP CONSTRAINT IF EXISTS "fellowship_contributions_application_id_initiative_applications_id_fk";
--> statement-breakpoint
ALTER TABLE "fellowship_contributions" ALTER COLUMN "application_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "fellowship_contributions" ALTER COLUMN "issue_number" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "fellowship_contributions" ALTER COLUMN "difficulty" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "fellowship_contributions" ADD CONSTRAINT "fellowship_contributions_application_id_initiative_applications_id_fk" FOREIGN KEY ("application_id") REFERENCES "public"."initiative_applications"("id") ON DELETE set null ON UPDATE no action;