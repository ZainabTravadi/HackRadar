CREATE TABLE "initiatives" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"slug" text NOT NULL,
	"status" text DEFAULT 'active' NOT NULL,
	"concluded_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "initiatives_slug_unique" UNIQUE("slug")
);
--> statement-breakpoint
ALTER TABLE "initiative_applications" ALTER COLUMN "name" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "initiative_applications" ADD COLUMN "initiative_id" uuid;--> statement-breakpoint
ALTER TABLE "initiative_applications" ADD COLUMN "retention_hold" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "initiative_applications" ADD CONSTRAINT "initiative_applications_initiative_id_initiatives_id_fk" FOREIGN KEY ("initiative_id") REFERENCES "public"."initiatives"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "initiative_applications_initiative_idx" ON "initiative_applications" USING btree ("initiative_id");--> statement-breakpoint
INSERT INTO "initiatives" ("id", "slug", "status") VALUES ('b2b2cc87-4f8f-4f31-aea1-f944e05d8f03', 'community-contributors', 'active');
--> statement-breakpoint
UPDATE "initiative_applications" SET "initiative_id" = 'b2b2cc87-4f8f-4f31-aea1-f944e05d8f03' WHERE "initiative_id" IS NULL;
