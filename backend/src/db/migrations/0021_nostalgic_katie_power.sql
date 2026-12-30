CREATE TABLE "budget_expenses" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"plan_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"category" text NOT NULL,
	"planned_amount" real,
	"actual_amount" real,
	"mandatory" boolean DEFAULT true NOT NULL,
	"status" text DEFAULT 'estimated' NOT NULL,
	"notes" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "budget_plans" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"event_title" text NOT NULL,
	"format" text NOT NULL,
	"currency" text NOT NULL,
	"max_budget" real DEFAULT 0 NOT NULL,
	"event_duration_days" integer DEFAULT 1 NOT NULL,
	"location" text,
	"pricing_source" text,
	"pricing_updated_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "budget_expenses" ADD CONSTRAINT "budget_expenses_plan_id_budget_plans_id_fk" FOREIGN KEY ("plan_id") REFERENCES "public"."budget_plans"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "budget_expenses" ADD CONSTRAINT "budget_expenses_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "budget_plans" ADD CONSTRAINT "budget_plans_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "budget_expenses_plan_id_idx" ON "budget_expenses" USING btree ("plan_id");--> statement-breakpoint
CREATE INDEX "budget_expenses_user_id_idx" ON "budget_expenses" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "budget_plans_user_id_idx" ON "budget_plans" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "budget_plans_created_at_idx" ON "budget_plans" USING btree ("created_at");