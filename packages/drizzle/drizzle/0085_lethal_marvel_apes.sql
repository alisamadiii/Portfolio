CREATE TABLE "hub_review_ai" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"project_id" uuid NOT NULL,
	"connected_user_id" text,
	"gbp_account" text,
	"gbp_location" text,
	"location_title" text,
	"mode" text DEFAULT 'auto' NOT NULL,
	"auto_min_rating" smallint DEFAULT 4 NOT NULL,
	"wait_minutes" integer DEFAULT 30 NOT NULL,
	"footer" text,
	"style_note" text,
	"tone_examples" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"enabled_at" timestamp,
	"last_polled_at" timestamp,
	"last_error" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "hub_review_ai_project_id_unique" UNIQUE("project_id")
);
--> statement-breakpoint
CREATE TABLE "hub_review_ai_reply" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"project_id" uuid NOT NULL,
	"review_name" text NOT NULL,
	"reviewer_name" text NOT NULL,
	"rating" smallint NOT NULL,
	"comment" text,
	"review_created_at" timestamp NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"draft" text,
	"generations" smallint DEFAULT 0 NOT NULL,
	"due_at" timestamp NOT NULL,
	"posted_at" timestamp,
	"posted_by" text,
	"notified_at" timestamp,
	"error" text,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX "uq_hub_review_ai_reply_project_review" ON "hub_review_ai_reply" USING btree ("project_id","review_name");--> statement-breakpoint
CREATE INDEX "hub_review_ai_reply_project_status_idx" ON "hub_review_ai_reply" USING btree ("project_id","status");