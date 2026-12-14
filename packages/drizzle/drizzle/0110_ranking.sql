CREATE TABLE "hub_gbp_connection" (
	"project_id" uuid PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"account_id" text NOT NULL,
	"gbp_account" text NOT NULL,
	"location" text NOT NULL,
	"title" text,
	"snapshot" jsonb,
	"synced_at" timestamp,
	"last_error" text,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "hub_ranking_listing" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"project_id" uuid NOT NULL,
	"site" text NOT NULL,
	"name" text NOT NULL,
	"status" text DEFAULT 'not_started' NOT NULL,
	"url" text,
	"note" text,
	"values" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"pasted_at" timestamp,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "hub_ranking_step" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"project_id" uuid NOT NULL,
	"step_id" text NOT NULL,
	"period" text DEFAULT '' NOT NULL,
	"done" boolean DEFAULT false NOT NULL,
	"done_at" timestamp,
	"done_by" text,
	"note" text,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "hub_project" ADD COLUMN "business_category" text;--> statement-breakpoint
ALTER TABLE "hub_project" ADD COLUMN "short_bio" text;--> statement-breakpoint
ALTER TABLE "hub_project" ADD COLUMN "description" text;--> statement-breakpoint
ALTER TABLE "hub_project" ADD COLUMN "service_area" text;--> statement-breakpoint
CREATE INDEX "idx_hub_ranking_listing_project" ON "hub_ranking_listing" USING btree ("project_id");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_hub_ranking_step" ON "hub_ranking_step" USING btree ("project_id","step_id","period");--> statement-breakpoint
-- /ranking is a hub page now (RESERVED_SLUGS): a project already named "ranking" takes the next free -2, -3.
DO $$
DECLARE
  n int := 2;
BEGIN
  IF EXISTS (SELECT 1 FROM hub_project WHERE slug = 'ranking') THEN
    WHILE EXISTS (SELECT 1 FROM hub_project WHERE slug = 'ranking-' || n) LOOP
      n := n + 1;
    END LOOP;
    UPDATE hub_project SET slug = 'ranking-' || n WHERE slug = 'ranking';
  END IF;
END $$;
