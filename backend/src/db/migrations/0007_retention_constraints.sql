ALTER TABLE "initiative_applications" ALTER COLUMN "initiative_id" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "initiatives" ADD CONSTRAINT "initiatives_status_check" CHECK ("initiatives"."status" IN ('active', 'concluded'));--> statement-breakpoint
ALTER TABLE "initiatives" ADD CONSTRAINT "initiatives_conclusion_check" CHECK (("initiatives"."status" = 'concluded' AND "initiatives"."concluded_at" IS NOT NULL) OR ("initiatives"."status" = 'active' AND "initiatives"."concluded_at" IS NULL));
