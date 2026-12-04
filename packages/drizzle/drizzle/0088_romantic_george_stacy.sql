CREATE TABLE "hub_analytics_note" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"project_id" uuid NOT NULL,
	"date" text NOT NULL,
	"title" text NOT NULL,
	"detail" text DEFAULT '' NOT NULL,
	"created_by" text,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "hub_project" ADD COLUMN "gsc_site_url" text;--> statement-breakpoint
ALTER TABLE "hub_project" ADD COLUMN "gsc_connected_user_id" text;--> statement-breakpoint
CREATE INDEX "hub_analytics_note_project_date_idx" ON "hub_analytics_note" USING btree ("project_id","date");