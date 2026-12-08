CREATE TABLE "hub_review_widget" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"project_id" uuid NOT NULL,
	"layout" text DEFAULT 'carousel' NOT NULL,
	"accent" text,
	"theme" text DEFAULT 'light' NOT NULL,
	"count" smallint DEFAULT 12 NOT NULL,
	"title" text DEFAULT 'What our customers say' NOT NULL,
	"badge_side" text DEFAULT 'left' NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "hub_review_widget_project_id_unique" UNIQUE("project_id")
);
